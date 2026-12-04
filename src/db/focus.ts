import { addDays, dayKey, lastDays, splitByDay, streak } from '@/lib/habits';

import { getDb, newId } from './index';

export type FocusSession = {
  id: string;
  course_id: string | null;
  started_at: string;
  ended_at: string | null;
  planned_min: number;
  focused_sec: number;
  left_count: number;
  completed: number;
};

export async function startFocus(courseId: string | null, plannedMin: number, at = new Date()): Promise<string> {
  const db = await getDb();
  const id = newId();
  await db.runAsync(
    'INSERT INTO focus_sessions (id, course_id, started_at, planned_min) VALUES (?, ?, ?, ?)',
    id, courseId, at.toISOString(), plannedMin,
  );
  return id;
}

export async function endFocus(id: string, r: { focusedSec: number; leftCount: number; completed: boolean }, at = new Date()) {
  const db = await getDb();
  await db.runAsync(
    'UPDATE focus_sessions SET ended_at = ?, focused_sec = ?, left_count = ?, completed = ? WHERE id = ?',
    at.toISOString(), r.focusedSec, r.leftCount, r.completed ? 1 : 0, id,
  );
}

const dayStartISO = (day: string) => new Date(`${day}T00:00:00`).toISOString();

/** Focused seconds per course for one local day (null course = general study). */
export async function focusByCourse(day: string): Promise<Map<string | null, number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ course_id: string | null; s: number }>(
    `SELECT course_id, SUM(focused_sec) s FROM focus_sessions
     WHERE started_at >= ? AND started_at < ? AND ended_at IS NOT NULL GROUP BY course_id`,
    dayStartISO(day), dayStartISO(addDays(day, 1)),
  );
  return new Map(rows.map((r) => [r.course_id, r.s]));
}

export type FocusOverview = {
  today: number; // focused seconds today
  week: { day: string; sec: number }[]; // last 7 days, oldest first
  streak: number; // days in a row with ≥ 10 focused minutes
  sessionsToday: number;
  byCourse: { course_id: string | null; code: string | null; title: string | null; color: string | null; sec: number }[]; // last 7 days
  appToday: number; // seconds Recall was open today
};

export async function focusOverview(now = new Date()): Promise<FocusOverview> {
  const db = await getDb();
  const today = dayKey(now);
  const days = lastDays(today, 7);
  const since = dayStartISO(days[0]);

  const sessions = await db.getAllAsync<{ started_at: string; focused_sec: number }>(
    "SELECT started_at, focused_sec FROM focus_sessions WHERE ended_at IS NOT NULL AND started_at >= ?",
    dayStartISO(addDays(today, -60)), // streaks look back up to 60 days
  );
  const perDay = new Map<string, number>();
  for (const s of sessions) {
    const k = dayKey(new Date(s.started_at));
    perDay.set(k, (perDay.get(k) ?? 0) + s.focused_sec);
  }
  const doneDays = new Set([...perDay].filter(([, sec]) => sec >= 600).map(([d]) => d));

  const byCourse = await db.getAllAsync<FocusOverview['byCourse'][number]>(
    `SELECT f.course_id, c.code, c.title, c.color, SUM(f.focused_sec) sec FROM focus_sessions f
     LEFT JOIN courses c ON c.id = f.course_id
     WHERE f.ended_at IS NOT NULL AND f.started_at >= ? GROUP BY f.course_id ORDER BY sec DESC`,
    since,
  );
  const sessionsToday = (await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) n FROM focus_sessions WHERE ended_at IS NOT NULL AND started_at >= ?', dayStartISO(today),
  ))?.n ?? 0;
  const appToday = (await db.getFirstAsync<{ seconds: number }>('SELECT seconds FROM app_time WHERE day = ?', today))?.seconds ?? 0;

  return {
    today: perDay.get(today) ?? 0,
    week: days.map((d) => ({ day: d, sec: perDay.get(d) ?? 0 })),
    streak: streak(doneDays, today),
    sessionsToday,
    byCourse: byCourse.filter((b) => b.sec > 0),
    appToday,
  };
}

/** Records time Recall was open, split across midnight if needed. */
export async function addAppTime(startMs: number, endMs: number) {
  if (endMs - startMs < 1000) return;
  const db = await getDb();
  for (const [day, sec] of Object.entries(splitByDay(startMs, endMs))) {
    await db.runAsync(
      'INSERT INTO app_time (day, seconds) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET seconds = seconds + excluded.seconds',
      day, sec,
    );
  }
}
