/** Pure helpers for habits, streaks and focus time. Days are local YYYY-MM-DD strings. */

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** The last `n` days ending today, oldest first. */
export const lastDays = (today: string, n = 7) => Array.from({ length: n }, (_, i) => addDays(today, i - (n - 1)));

/**
 * Consecutive days done, counting back from today. If today isn't done yet the
 * streak still counts from yesterday, so it isn't "lost" before the day is over.
 */
export function streak(done: Set<string>, today: string): number {
  let day = done.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (done.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

/** Focused time = time on the clock minus time spent outside the app. */
export function focusedSeconds(startedAt: number, endedAt: number, awayMs: number): number {
  return Math.max(0, Math.round((endedAt - startedAt - awayMs) / 1000));
}

/** "1h 05m", "25m", "40s" */
export function formatMinutes(sec: number): string {
  if (sec < 60) return `${Math.max(0, Math.round(sec))}s`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${pad(m % 60)}m`;
}

/** Splits [start, end) into seconds per local day, for time that crosses midnight. */
export function splitByDay(startMs: number, endMs: number): Record<string, number> {
  const out: Record<string, number> = {};
  let t = startMs;
  while (t < endMs) {
    const d = new Date(t);
    const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const stop = Math.min(next, endMs);
    const k = dayKey(d);
    out[k] = (out[k] ?? 0) + Math.round((stop - t) / 1000);
    t = stop;
  }
  return out;
}

export type HabitKind = 'build' | 'quit';

/** Ready-made habits to pick from; titles are i18n keys under habits.suggest.* */
export const HABIT_SUGGESTIONS: { key: string; kind: HabitKind; icon: string }[] = [
  { key: 'noSocialMorning', kind: 'quit', icon: '📵' },
  { key: 'phoneAway', kind: 'quit', icon: '📴' },
  { key: 'noScrollBed', kind: 'quit', icon: '🛌' },
  { key: 'read30', kind: 'build', icon: '📖' },
  { key: 'reviewDaily', kind: 'build', icon: '🧠' },
  { key: 'sleepEarly', kind: 'build', icon: '🌙' },
];
