// Supabase Edge Function: grade a free-recall answer ("explain it back").
// The student says or types what they remember from a lecture. Gemini listens
// to the audio (if any) and grades it against the lecture's key points in one call.
//
// Body: { lecture_id: string, ref: string, text?: string, audio_base64?: string, mime?: string }
// Returns: { transcript, score (0-100), covered: string[], missed: string[], feedback }

import { createClient } from 'npm:@supabase/supabase-js@2';

import { FAST_MODEL, gemini, GeminiError, Part } from '../_shared/gemini.ts';

const MODEL = Deno.env.get('GEMINI_GRADE_MODEL') ?? FAST_MODEL;
const MAX_AUDIO_BASE64 = 4_000_000; // ~3 MB of audio; answers are short
const LANGUAGE_NAMES: Record<string, string> = { en: 'English', pcm: 'Nigerian Pidgin', yo: 'Yoruba', ha: 'Hausa', ig: 'Igbo' };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Grade = { transcript: string; score: number; covered: string[]; missed: string[]; feedback: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json({ error: 'unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const lectureId: string | undefined = body?.lecture_id;
  const typed = typeof body?.text === 'string' ? body.text.trim() : '';
  const audio = typeof body?.audio_base64 === 'string' ? body.audio_base64 : '';
  if (!lectureId || (!typed && !audio)) return json({ error: 'lecture_id and text or audio are required' }, 400);
  if (audio.length > MAX_AUDIO_BASE64) return json({ error: 'audio too long' }, 413);

  const [{ data: pack }, { data: profile }] = await Promise.all([
    db.from('lecture_ai').select('summary, key_points, emphasised').eq('lecture_id', lectureId).maybeSingle(),
    db.from('profiles').select('language').eq('id', auth.user.id).maybeSingle(),
  ]);
  if (!pack) return json({ error: 'not ready' }, 409);

  const ref = typeof body.ref === 'string' ? body.ref : crypto.randomUUID();
  const { data: allowed, error: quotaErr } = await db.rpc('consume_ai', { p_kind: 'grade', p_ref: ref });
  if (quotaErr) return json({ error: quotaErr.message, retryable: true }, 503);
  if (!allowed) return json({ error: 'quota' }, 402);

  const language = LANGUAGE_NAMES[profile?.language ?? 'en'] ?? 'English';
  const points = [...(pack.emphasised ?? []).map((e: string) => `[stressed] ${e}`), ...(pack.key_points ?? [])];

  const parts: Part[] = [{
    type: 'text',
    text: `Lecture summary: ${pack.summary}\n\nKey points:\n- ${points.join('\n- ')}\n\n` +
      (typed ? `Student answer:\n${typed}` : 'Student answer: the attached voice recording.'),
  }];
  if (!typed) parts.push({ type: 'audio', data: audio, mime_type: body.mime === 'audio/mp4' || !body.mime ? 'audio/m4a' : body.mime });

  try {
    const grade = await gemini<Grade>({
      model: MODEL,
      maxTokens: 3000,
      system: [
        "You grade a university student's free recall of a lecture against its key points.",
        typed
          ? 'Copy the student answer into "transcript" unchanged.'
          : 'First transcribe the voice recording verbatim into "transcript" (the student is Nigerian and may mix English with Yoruba, Hausa, Igbo or Pidgin).',
        'Judge meaning, not wording or grammar. Count a point as covered only if the idea is correct. Points marked [stressed] were emphasised by the lecturer and matter most.',
        `"score" is the share (0-100) of key ideas recalled correctly. Write "covered", "missed" and "feedback" in ${language}, keeping technical terms in English. Feedback: 2-3 encouraging sentences naming one thing to fix.`,
        'If the recording has no speech, return an empty transcript and score 0.',
      ].join('\n'),
      parts,
      schema: {
        type: 'object',
        properties: {
          transcript: { type: 'string' },
          score: { type: 'integer', minimum: 0, maximum: 100 },
          covered: { type: 'array', items: { type: 'string' } },
          missed: { type: 'array', items: { type: 'string' } },
          feedback: { type: 'string' },
        },
        required: ['transcript', 'score', 'covered', 'missed', 'feedback'],
      },
    });
    if (!typed && !grade.transcript?.trim()) return json({ error: 'empty answer' }, 422);
    return json({ ...grade, transcript: typed || grade.transcript, score: Math.max(0, Math.min(100, Math.round(grade.score))) });
  } catch (e) {
    const retryable = e instanceof GeminiError && e.retryable;
    console.error('grade failed', e);
    return json({ error: String((e as Error).message ?? e), retryable }, retryable ? 503 : 500);
  }
});
