// Minimal Gemini client (Interactions API) shared by every Edge Function.
// Secret: GEMINI_API_KEY. Optional: GEMINI_MODEL (main work), GEMINI_FAST_MODEL (cheap/live tasks).

const URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const API_REVISION = '2026-05-20';

/** Default for heavy work (lecture packs, past papers, tutor). */
export const MAIN_MODEL = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.8-flash';
/** Default for quick, frequent calls (transcription, live notes, grading). */
export const FAST_MODEL = Deno.env.get('GEMINI_FAST_MODEL') ?? 'gemini-3.5-flash-lite';

export type Part =
  | { type: 'text'; text: string }
  | { type: 'audio' | 'image' | 'document'; data: string; mime_type: string };

export type Turn = { role: 'user' | 'model'; parts: Part[] };

export class GeminiError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

export const text = (t: string): Part => ({ type: 'text', text: t });

/**
 * One call. Pass `parts` for a single user message or `turns` for a chat.
 * With `schema` (JSON Schema) the reply is parsed JSON; otherwise it is text.
 */
export async function gemini<T = string>(opts: {
  model?: string;
  system?: string;
  parts?: Part[];
  turns?: Turn[];
  schema?: Record<string, unknown>;
  maxTokens?: number;
  thinking?: 'minimal' | 'low' | 'medium' | 'high';
}): Promise<T> {
  const key = Deno.env.get('GEMINI_API_KEY');
  if (!key) throw new GeminiError('GEMINI_API_KEY is not set', false);

  const input = opts.turns
    ? opts.turns.map((t) => ({ type: t.role === 'user' ? 'user_input' : 'model_output', content: t.parts }))
    : (opts.parts ?? []);

  const body: Record<string, unknown> = {
    model: opts.model ?? MAIN_MODEL,
    input,
    store: false,
    generation_config: {
      max_output_tokens: opts.maxTokens ?? 8000,
      ...(opts.thinking ? { thinking_level: opts.thinking } : {}),
    },
  };
  if (opts.system) body.system_instruction = opts.system;
  if (opts.schema) body.response_format = { type: 'text', mime_type: 'application/json', schema: opts.schema };

  let res: Response;
  try {
    res = await fetch(URL, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', 'Api-Revision': API_REVISION },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new GeminiError(`network: ${(e as Error).message}`, true);
  }
  if (!res.ok) {
    const retryable = res.status === 429 || res.status >= 500;
    throw new GeminiError(`gemini ${res.status}: ${(await res.text()).slice(0, 500)}`, retryable);
  }

  // deno-lint-ignore no-explicit-any
  const out: any = await res.json();
  if (out.status === 'failed' || out.status === 'cancelled') {
    throw new GeminiError(`gemini ${out.status}: ${JSON.stringify(out.errors ?? []).slice(0, 500)}`, false);
  }
  if (out.status === 'incomplete') throw new GeminiError('output truncated', false);

  // Text from the last model_output step.
  // deno-lint-ignore no-explicit-any
  const steps: any[] = Array.isArray(out.steps) ? out.steps : [];
  const last = [...steps].reverse().find((s) => s?.type === 'model_output');
  const reply = (last?.content ?? [])
    // deno-lint-ignore no-explicit-any
    .filter((c: any) => c?.type === 'text')
    // deno-lint-ignore no-explicit-any
    .map((c: any) => c.text as string)
    .join('')
    .trim();
  if (!reply) throw new GeminiError('empty reply', true);

  if (!opts.schema) return reply as T;
  try {
    return JSON.parse(reply.replace(/^```(?:json)?\s*|\s*```$/g, '')) as T;
  } catch {
    throw new GeminiError('reply was not valid JSON', true);
  }
}

/** Speech-to-text with Gemini (replaces Whisper). */
export async function transcribe(base64: string, mime: string, context: string): Promise<string> {
  return gemini({
    model: FAST_MODEL,
    system:
      'Transcribe the audio verbatim. The speakers are Nigerian and may mix English with Yoruba, Hausa, Igbo or Pidgin: keep the words as spoken. ' +
      'Start a new paragraph at least every 30 seconds and begin each paragraph with its time offset as [mm:ss]. ' +
      'Output only the transcript, no speaker labels or commentary. If there is no speech, output a single dash.',
    parts: [text(context), { type: 'audio', data: base64, mime_type: normaliseAudioMime(mime) }],
    maxTokens: 16000,
    thinking: 'minimal',
  }).then((t) => (t === '-' ? '' : t));
}

/**
 * Read the text off a slide deck (PDF) or a photo of slides / the board.
 * Handwriting and diagrams are common: describe diagrams briefly instead of skipping them.
 */
export async function readSlides(base64: string, mime: string): Promise<string> {
  return gemini({
    model: FAST_MODEL,
    system:
      'Copy out all text from these lecture slides or board photo, in reading order. ' +
      'Read handwriting as best you can; write [unclear] for words you cannot read. ' +
      'Write formulas in plain text (e.g. V = I * R, x^2). For a diagram or graph, add one line starting "Diagram:" saying what it shows. ' +
      'For a PDF, start each page with "--- Page N ---". Output only the content, no commentary. If there is nothing readable, output a single dash.',
    parts: [{ type: mime === 'application/pdf' ? 'document' : 'image', data: base64, mime_type: mime }],
    maxTokens: 8000,
    thinking: 'minimal',
  }).then((t) => (t.trim() === '-' ? '' : t.trim()));
}

/** Recordings are AAC in .m4a; Gemini lists audio/aac and audio/m4a. */
function normaliseAudioMime(mime: string): string {
  if (mime === 'audio/mp4' || mime === 'audio/x-m4a') return 'audio/m4a';
  return mime;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}
