// Supabase Edge Function: grade a free-recall answer ("explain it back").
// The student says or types what they remember from a lecture. We transcribe
// the audio if needed, then grade it against the lecture's key points.
//
// Body: { lecture_id: string, ref: string, text?: string, audio_base64?: string, mime?: string }
// Returns: { transcript, score (0-100), covered: string[], missed: string[], feedback }

import Anthropic from 'npm:@anthropic-ai/sdk@1.6.0';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = Deno.env.get('CLAUDE_GRADE_MODEL') ?? 'claude-haiku-5-5';
const MAX_AUDIO_BYTES = 3_000_000; // ~15 min at 24 kbps; answers are short
const LANGUAGE_NAMES: Record<string, string> = { en: 'English', pcm: 'Nigerian Pidgin', yo: 'Yoruba', ha: 'Hausa', ig: 'Igbo' };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json({ error: 'unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const lectureId: string | undefined = body?.lecture_id;
  if (!lectureId || (!body?.text && !body?.audio_base64)) return json({ error: 'lecture_id and text or audio are required' }, 400);

  const [{ data: pack }, { data: profile }] = await Promise.all([
    db.from('lecture_ai').select('summary, key_points, emphasised').eq('lecture_id', lectureId).maybeSingle(),
    db.from('profiles').select('language').eq('id', auth.user.id).maybeSingle(),
  ]);
  if (!pack) return json({ error: 'not ready' }, 409);

  const ref = typeof body.ref === 'string' ? body.ref : crypto.randomUUID();
  const { data: allowed, error: quotaErr } = await db.rpc('consume_ai', { p_kind: 'grade', p_ref: ref });
  if (quotaErr) return json({ error: quotaErr.message, retryable: true }, 503);
  if (!allowed) return json({ error: 'quota' }, 402);

  try {
    let transcript = typeof body.text === 'string' ? body.text.trim() : '';
    if (!transcript && body.audio_base64) {
      const bytes = Uint8Array.from(atob(body.audio_base64), (ch) => ch.charCodeAt(0));
      if (bytes.length > MAX_AUDIO_BYTES) return json({ error: 'audio too long' }, 413);
      transcript = await transcribe(bytes, body.mime ?? 'audio/mp4');
    }
    if (!transcript) return json({ error: 'empty answer' }, 422);

    const language = LANGUAGE_NAMES[profile?.language ?? 'en'] ?? 'English';
    const points = [...(pack.emphasised ?? []).map((e: string) => `[stressed] ${e}`), ...(pack.key_points ?? [])];

    const claude = new Anthropic();
    const res = await claude.messages.create({
      model: MODEL,
      max_tokens: 1500,
      tools: [{
        name: 'grade',
        description: 'Report the grade for the student answer.',
        input_schema: {
          type: 'object',
          properties: {
            score: { type: 'integer', minimum: 0, maximum: 100, description: 'Share of the key ideas recalled correctly.' },
            covered: { type: 'array', items: { type: 'string' }, description: 'Key points the student got right (short).' },
            missed: { type: 'array', items: { type: 'string' }, description: 'Important key points missing or wrong (short).' },
            feedback: { type: 'string', description: `2-3 encouraging sentences in ${language}, naming one thing to fix.` },
          },
          required: ['score', 'covered', 'missed', 'feedback'],
        },
      }],
      tool_choice: { type: 'tool', name: 'grade' },
      system: [
        'You grade a university student\'s free recall of a lecture against its key points.',
        'The answer may be a speech transcript with mis-heard words or a mix of English and Nigerian languages: judge meaning, not wording or grammar.',
        'Count a point as covered only if the idea is correct. Points marked [stressed] were emphasised by the lecturer and matter most.',
        `Write "covered", "missed" and "feedback" in ${language}; keep technical terms in English.`,
      ].join('\n'),
      messages: [{
        role: 'user',
        content: `Lecture summary: ${pack.summary}\n\nKey points:\n- ${points.join('\n- ')}\n\nStudent answer:\n${transcript}`,
      }],
    });
    const call = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (!call) return json({ error: 'no grade' }, 502);
    return json({ transcript, ...(call.input as object) });
  } catch (e) {
    const retryable = e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError;
    console.error('grade failed', e);
    return json({ error: String((e as Error).message ?? e), retryable }, retryable ? 503 : 500);
  }
});

/** Speech-to-text; same provider as process-lecture. */
async function transcribe(bytes: Uint8Array, mime: string): Promise<string> {
  const form = new FormData();
  form.append('file', new File([bytes], 'answer.m4a', { type: mime }));
  form.append('model', 'whisper-1');
  form.append('prompt', 'A Nigerian university student explaining a lecture. May mix English with Yoruba, Hausa, Igbo or Pidgin.');
  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}` },
    body: form,
  });
  if (!res.ok) throw new Error(`transcription failed ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { text: string }).text;
}
