// Supabase Edge Function: weekly email digest, sent through Resend.
// Called once a week by pg_cron (see docs/SETUP-DIGEST.md), never by the app.
//
// Secrets: RESEND_API_KEY, DIGEST_FROM (e.g. "Recall <hello@yourdomain.com>"), DIGEST_SECRET
// (the cron job sends it as `x-digest-secret`). GEMINI_API_KEY for the encouragement line.

import { createClient } from 'npm:@supabase/supabase-js@2';

import { FAST_MODEL, gemini } from '../_shared/gemini.ts';

const LANGUAGE_NAMES: Record<string, string> = { en: 'English', pcm: 'Nigerian Pidgin', yo: 'Yoruba', ha: 'Hausa', ig: 'Igbo' };
const STALE_DAYS = 14; // skip students who have not opened the app for two weeks

type Stats = {
  streak: number;
  reviewsWeek: number;
  retention: number | null;
  due: number;
  lecturesWeek: number;
  quizAccuracy: number | null;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Lagos date (UTC+1, no daylight saving) as YYYY-MM-DD. */
const lagosDay = (ms: number) => new Date(ms + 60 * 60 * 1000).toISOString().slice(0, 10);

function isoWeek(ms: number): string {
  const t = new Date(`${lagosDay(ms)}T00:00:00Z`);
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-${String(w).padStart(2, '0')}`;
}

/** One or two sentences in the student's language. Empty if the AI call fails. */
async function encouragement(name: string, language: string, s: Stats, exams: string[]): Promise<string> {
  try {
    const t = await gemini({
      model: FAST_MODEL,
      system:
        `Write ONE or TWO short, warm, specific sentences in ${LANGUAGE_NAMES[language] ?? 'English'} encouraging a Nigerian university student about their week of studying. ` +
        'No greeting, no emojis, no markdown. Be honest: if they did little, encourage a small restart instead of praising.',
      parts: [{ type: 'text', text: JSON.stringify({ name, ...s, upcomingTests: exams }) }],
      maxTokens: 200,
      thinking: 'minimal',
    });
    return t.trim();
  } catch (e) {
    console.error('encouragement failed', e);
    return '';
  }
}

function render(name: string, s: Stats, exams: { label: string; days: number }[], note: string) {
  const row = (k: string, v: string) =>
    `<tr><td style="padding:6px 0;color:#555">${k}</td><td style="padding:6px 0;text-align:right;font-weight:600">${v}</td></tr>`;
  const rows = [
    row('Cards reviewed this week', String(s.reviewsWeek)),
    row('Study streak', plural(s.streak, 'day')),
    s.retention != null ? row('Remembered (last 30 days)', `${s.retention}%`) : '',
    s.quizAccuracy != null ? row('Quiz accuracy', `${s.quizAccuracy}%`) : '',
    row('Lectures captured this week', String(s.lecturesWeek)),
    row('Cards due now', String(s.due)),
  ].join('');
  const examList = exams.length
    ? `<h3 style="margin:20px 0 6px">Coming up</h3><ul style="padding-left:18px;margin:0">${exams
        .map((e) => `<li>${esc(e.label)} — ${e.days === 0 ? 'today' : `in ${plural(e.days, 'day')}`}</li>`)
        .join('')}</ul>`
    : '';
  const cta = s.due > 0
    ? `Open Recall and clear your ${s.due} due cards. A few minutes a day keeps it all fresh.`
    : 'Open Recall to keep your streak going.';
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:480px;margin:auto;color:#111">
<h2 style="margin:0 0 4px">Your week, ${esc(name)}</h2>
${note ? `<p style="margin:8px 0 16px">${esc(note)}</p>` : ''}
<table style="width:100%;border-collapse:collapse">${rows}</table>
${examList}
<p style="margin-top:20px">${cta}</p>
<p style="color:#888;font-size:12px;margin-top:24px">You get this every Sunday. Turn it off in Recall → Profile → Weekly email.</p>
</div>`;
  const next = exams[0];
  const subject = next && next.days <= 7
    ? `${next.label} ${next.days === 0 ? 'is today' : `in ${plural(next.days, 'day')}`} — your Recall week`
    : `Your Recall week: ${plural(s.reviewsWeek, 'card')} reviewed`;
  return { subject, html };
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('DIGEST_SECRET');
  if (!secret || req.headers.get('x-digest-secret') !== secret) return json({ error: 'unauthorized' }, 401);
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('DIGEST_FROM');
  if (!resendKey || !from) return json({ error: 'RESEND_API_KEY and DIGEST_FROM must be set' }, 500);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const nowMs = Date.now();
  const week = isoWeek(nowMs);
  const since = new Date(nowMs - STALE_DAYS * 86400000).toISOString();
  const { data: rows, error } = await admin
    .from('study_stats')
    .select('user_id, stats')
    .eq('email_digest', true)
    .gte('updated_at', since);
  if (error) return json({ error: error.message }, 500);
  const { data: sentRows } = await admin.from('digest_log').select('user_id').eq('week', week);
  const sent = new Set((sentRows ?? []).map((r) => r.user_id));

  const today = lagosDay(nowMs);
  const until = lagosDay(nowMs + 14 * 86400000);
  let ok = 0;
  let failed = 0;

  for (const r of rows ?? []) {
    if (sent.has(r.user_id)) continue;
    const { data: u } = await admin.auth.admin.getUserById(r.user_id);
    const email = u?.user?.email;
    if (!email) continue;
    const [{ data: profile }, { data: exams }] = await Promise.all([
      admin.from('profiles').select('name, language').eq('id', r.user_id).maybeSingle(),
      admin
        .from('exams')
        .select('kind, date, title, courses(code)')
        .eq('user_id', r.user_id)
        .eq('deleted', false)
        .gte('date', today)
        .lte('date', until)
        .order('date'),
    ]);
    const s = r.stats as Stats;
    const name = profile?.name?.split(' ')[0] || 'there';
    // deno-lint-ignore no-explicit-any
    const upcoming = (exams ?? []).map((e: any) => ({
      label: `${e.courses?.code ?? ''} ${e.title || e.kind}`.trim(),
      days: Math.round((Date.parse(e.date) - Date.parse(today)) / 86400000),
    }));
    const note = await encouragement(name, profile?.language ?? 'en', s, upcoming.map((e) => e.label));
    const { subject, html } = render(name, s, upcoming, note);
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: email, subject, html }),
    });
    if (res.ok) {
      await admin.from('digest_log').insert({ user_id: r.user_id, week });
      ok++;
    } else {
      console.error('resend failed', r.user_id, res.status, await res.text());
      failed++;
    }
  }
  return json({ week, sent: ok, failed });
});
