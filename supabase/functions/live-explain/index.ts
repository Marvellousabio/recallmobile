// Supabase Edge Function: live class companion.
// While a lecture is being recorded, the app sends each ~2 minute chunk.
// Gemini listens to it and returns a transcript, a plain explanation with extra
// context, key terms, and any test/exam/assignment the lecturer announced.
//
// Body: { lecture_id: string, audio_base64: string, mime?: string, previous?: string[] }
// Returns: { transcript, explanation, terms: {term, meaning}[], announcements: {kind, when, detail}[] }

import { createClient } from 'npm:@supabase/supabase-js@2';

import { FAST_MODEL, gemini, GeminiError } from '../_shared/gemini.ts';

const MODEL = Deno.env.get('GEMINI_LIVE_MODEL') ?? FAST_MODEL;
const MAX_AUDIO_BASE64 = 2_700_000; // ~2 MB of audio
const LANGUAGE_NAMES: Record<string, string> = { en: 'English', pcm: 'Nigerian Pidgin', yo: 'Yoruba', ha: 'Hausa', ig: 'Igbo' };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Live = {
  transcript: string;
  explanation: string;
  terms: { term: string; meaning: string }[];
  announcements: { kind: 'test' | 'exam' | 'assignment'; when: string | null; detail: string }[];
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json({ error: 'unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const lectureId: string | undefined = body?.lecture_id;
  const audio = typeof body?.audio_base64 === 'string' ? body.audio_base64 : '';
  if (!lectureId || !audio) return json({ error: 'lecture_id and audio are required' }, 400);
  if (audio.length > MAX_AUDIO_BASE64) return json({ error: 'chunk too long' }, 413);

  // One quota unit per lecture: every chunk of the same class is free after the first.
  const { data: allowed, error: quotaErr } = await db.rpc('consume_ai', { p_kind: 'live', p_ref: lectureId });
  if (quotaErr) return json({ error: quotaErr.message, retryable: true }, 503);
  if (!allowed) return json({ error: 'quota' }, 402);

  const [{ data: lecture }, { data: profile }] = await Promise.all([
    db.from('lectures').select('title, courses(code, title)').eq('id', lectureId).maybeSingle(),
    db.from('profiles').select('language, interests, analogies_enabled, level').eq('id', auth.user.id).maybeSingle(),
  ]);

  const language = LANGUAGE_NAMES[profile?.language ?? 'en'] ?? 'English';
  const interests: string[] = profile?.analogies_enabled ? (profile?.interests ?? []) : [];
  // deno-lint-ignore no-explicit-any
  const course = (lecture as any)?.courses;
  const previous: string[] = Array.isArray(body.previous) ? body.previous.slice(-3).map(String) : [];

  try {
    const out = await gemini<Live>({
      model: MODEL,
      maxTokens: 4000,
      system: [
        `You sit beside a student in a live lecture${course ? ` for ${course.code} (${course.title})` : ''} at a Nigerian university${profile?.level ? `, ${profile.level} level` : ''}.`,
        'You get a recording of the last couple of minutes. It may be noisy, and the lecturer may mix English with Nigerian languages.',
        '"transcript": what was said, verbatim. "explanation": 3-6 short sentences explaining what is being taught so the student follows along: simpler words, the missing background, why it matters. Do not just repeat the transcript. Never invent facts the lecture does not support; if the audio is unclear, say so briefly.',
        '"terms": up to 4 technical terms used, each with a one-line meaning (term in English).',
        '"announcements": only tests, exams or assignments the lecturer clearly announced (usually empty). "when" is YYYY-MM-DD if it can be worked out from today, else null.',
        `Write "explanation" and meanings in ${language}; keep technical terms, formulas and units in English.`,
        interests.length ? `The student enjoys ${interests.join(', ')}; use a quick analogy from these only if it really helps.` : '',
        'If there is no lecture speech in the recording, return empty strings and empty arrays.',
        `Today is ${new Date().toISOString().slice(0, 10)}.`,
      ].filter(Boolean).join('\n'),
      parts: [
        {
          type: 'text',
          text: [
            lecture?.title ? `Lecture topic: ${lecture.title}` : '',
            previous.length ? `What you explained earlier in this class:\n- ${previous.join('\n- ')}` : '',
            'Latest recording attached.',
          ].filter(Boolean).join('\n\n'),
        },
        { type: 'audio', data: audio, mime_type: body.mime === 'audio/mp4' || !body.mime ? 'audio/m4a' : body.mime },
      ],
      schema: {
        type: 'object',
        properties: {
          transcript: { type: 'string' },
          explanation: { type: 'string' },
          terms: {
            type: 'array',
            items: { type: 'object', properties: { term: { type: 'string' }, meaning: { type: 'string' } }, required: ['term', 'meaning'] },
          },
          announcements: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['test', 'exam', 'assignment'] },
                when: { type: ['string', 'null'] },
                detail: { type: 'string' },
              },
              required: ['kind', 'when', 'detail'],
            },
          },
        },
        required: ['transcript', 'explanation', 'terms', 'announcements'],
      },
    });
    return json({
      transcript: out.transcript ?? '',
      explanation: out.explanation ?? '',
      terms: out.terms ?? [],
      announcements: out.announcements ?? [],
    });
  } catch (e) {
    const retryable = e instanceof GeminiError && e.retryable;
    console.error('live-explain failed', e);
    return json({ error: String((e as Error).message ?? e), retryable }, retryable ? 503 : 500);
  }
});
