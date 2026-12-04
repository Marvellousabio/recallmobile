// Supabase Edge Function: live class companion.
// While a lecture is being recorded, the app sends each ~2 minute chunk.
// We transcribe it and return a plain explanation with extra context, key
// terms, and any test/exam/assignment the lecturer announced.
//
// Body: { lecture_id: string, audio_base64: string, mime?: string, previous?: string[] }
// Returns: { transcript, explanation, terms: {term, meaning}[], announcements: {kind, when, detail}[] }

import Anthropic from 'npm:@anthropic-ai/sdk@1.6.0';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MODEL = Deno.env.get('CLAUDE_LIVE_MODEL') ?? 'claude-haiku-5-5';
const MAX_AUDIO_BYTES = 2_000_000;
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
  if (!lectureId || !body?.audio_base64) return json({ error: 'lecture_id and audio are required' }, 400);

  // One quota unit per lecture: every chunk of the same class is free after the first.
  const { data: allowed, error: quotaErr } = await db.rpc('consume_ai', { p_kind: 'live', p_ref: lectureId });
  if (quotaErr) return json({ error: quotaErr.message, retryable: true }, 503);
  if (!allowed) return json({ error: 'quota' }, 402);

  const [{ data: lecture }, { data: profile }] = await Promise.all([
    db.from('lectures').select('title, courses(code, title)').eq('id', lectureId).maybeSingle(),
    db.from('profiles').select('language, interests, analogies_enabled, level').eq('id', auth.user.id).maybeSingle(),
  ]);

  try {
    const bytes = Uint8Array.from(atob(body.audio_base64), (ch) => ch.charCodeAt(0));
    if (bytes.length > MAX_AUDIO_BYTES) return json({ error: 'chunk too long' }, 413);
    const transcript = (await transcribe(bytes, body.mime ?? 'audio/mp4')).trim();
    if (transcript.length < 20) return json({ transcript, explanation: '', terms: [], announcements: [] });

    const language = LANGUAGE_NAMES[profile?.language ?? 'en'] ?? 'English';
    const interests: string[] = profile?.analogies_enabled ? (profile?.interests ?? []) : [];
    // deno-lint-ignore no-explicit-any
    const course = (lecture as any)?.courses;
    const previous: string[] = Array.isArray(body.previous) ? body.previous.slice(-3).map(String) : [];

    const claude = new Anthropic();
    const res = await claude.messages.create({
      model: MODEL,
      max_tokens: 1500,
      tools: [{
        name: 'explain',
        description: 'Live notes for the student on what the lecturer just said.',
        input_schema: {
          type: 'object',
          properties: {
            explanation: { type: 'string', description: `3-6 short sentences in ${language}: what the lecturer is saying, explained more simply, with the background or context a student needs to follow it.` },
            terms: {
              type: 'array',
              items: { type: 'object', properties: { term: { type: 'string' }, meaning: { type: 'string' } }, required: ['term', 'meaning'] },
              description: 'Up to 4 technical terms used, with a one-line meaning. Term in English.',
            },
            announcements: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  kind: { type: 'string', enum: ['test', 'exam', 'assignment'] },
                  when: { type: ['string', 'null'], description: 'Date as YYYY-MM-DD if it can be worked out from today, else null.' },
                  detail: { type: 'string', description: 'What was said, e.g. "Test on chapters 1-3 next Tuesday".' },
                },
                required: ['kind', 'when', 'detail'],
              },
              description: 'Only tests, exams or assignments the lecturer clearly announced. Usually empty.',
            },
          },
          required: ['explanation', 'terms', 'announcements'],
        },
      }],
      tool_choice: { type: 'tool', name: 'explain' },
      system: [
        `You sit beside a student in a live lecture${course ? ` for ${course.code} (${course.title})` : ''} at a Nigerian university${profile?.level ? `, ${profile.level} level` : ''}.`,
        'You get the transcript of the last couple of minutes. It may be noisy, mis-heard, or mix English with Nigerian languages.',
        'Explain what is being taught so the student follows along: simpler words, the missing background, why it matters. Do not just repeat the transcript. Never invent facts the lecture does not support; if the audio is unclear, say so briefly.',
        `Write in ${language}; keep technical terms, formulas and units in English.`,
        interests.length ? `The student enjoys ${interests.join(', ')}; use a quick analogy from these only if it really helps.` : '',
        `Today is ${new Date().toISOString().slice(0, 10)}.`,
      ].filter(Boolean).join('\n'),
      messages: [{
        role: 'user',
        content: [
          lecture?.title ? `Lecture topic: ${lecture.title}` : '',
          previous.length ? `What you explained earlier in this class:\n- ${previous.join('\n- ')}` : '',
          `Latest transcript:\n${transcript}`,
        ].filter(Boolean).join('\n\n'),
      }],
    });
    const call = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    if (!call) return json({ error: 'no output' }, 502);
    return json({ transcript, ...(call.input as object) });
  } catch (e) {
    const retryable = e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError;
    console.error('live-explain failed', e);
    return json({ error: String((e as Error).message ?? e), retryable }, retryable ? 503 : 500);
  }
});

/** Speech-to-text; same provider as process-lecture. */
async function transcribe(bytes: Uint8Array, mime: string): Promise<string> {
  const form = new FormData();
  form.append('file', new File([bytes], 'chunk.m4a', { type: mime }));
  form.append('model', 'whisper-1');
  form.append('prompt', 'Nigerian university lecture. Speakers may mix English with Yoruba, Hausa, Igbo or Pidgin.');
  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}` },
    body: form,
  });
  if (!res.ok) throw new Error(`transcription failed ${res.status}: ${await res.text()}`);
  return ((await res.json()) as { text: string }).text;
}
