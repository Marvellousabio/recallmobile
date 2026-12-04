import { dayKey as localDay, HabitKind } from '@/lib/habits';

import { getDb } from './index';

/**
 * Everything a student should do today, as one checklist: classes to capture,
 * quick recalls, due cards, exam-plan tasks and announced tests to save.
 */
export type TodayTask =
  | { key: string; kind: 'class'; done: boolean; course_id: string; slot_id: string; code: string; start_min: number }
  | { key: string; kind: 'quickRecall'; done: boolean; lecture_id: string; code: string }
  | { key: string; kind: 'review'; done: boolean; due: number; reviewed: number }
  | { key: string; kind: 'plan'; done: boolean; task_id: string; exam_id: string; course_id: string; code: string; plan_kind: string; ref_id: string | null; title: string }
  | { key: string; kind: 'announcement'; done: boolean; announcement_id: string; course_id: string; code: string; detail: string; ann_kind: string; due_date: string | null }
  | { key: string; kind: 'goal'; done: boolean; course_id: string; title: string; target_min: number; sec: number }
  | { key: string; kind: 'habit'; done: boolean; habit_id: string; title: string; icon: string; habit_kind: HabitKind };

const pad = (n: number) => String(n).padStart(2, '0');
const localISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export async function todayTasks(at = new Date()): Promise<TodayTask[]> {
  const db = await getDb();
  const day = localISO(at);
  const dayStart = new Date(`${day}T00:00:00`).toISOString();
  const tasks: TodayTask[] = [];

  // Classes on the timetable today; done once something was captured.
  const classes = await db.getAllAsync<{ slot_id: string; course_id: string; code: string; start_min: number; captured: number }>(
    `SELECT s.id slot_id, s.course_id, c.code, s.start_min,
       EXISTS (SELECT 1 FROM lectures l WHERE l.slot_id = s.id AND l.date = ? AND l.deleted = 0
               AND (l.notes IS NOT NULL OR EXISTS (SELECT 1 FROM assets a WHERE a.lecture_id = l.id))) captured
     FROM timetable_slots s JOIN courses c ON c.id = s.course_id
     WHERE s.weekday = ? AND s.deleted = 0 AND c.deleted = 0 ORDER BY s.start_min`,
    day, at.getDay(),
  );
  for (const r of classes)
    tasks.push({ key: `class:${r.slot_id}`, kind: 'class', done: !!r.captured, course_id: r.course_id, slot_id: r.slot_id, code: r.code, start_min: r.start_min });

  // Quick recall for lectures captured today.
  const recalls = await db.getAllAsync<{ id: string; code: string; recall_dump: string | null }>(
    `SELECT l.id, c.code, l.recall_dump FROM lectures l JOIN courses c ON c.id = l.course_id
     WHERE l.date = ? AND l.deleted = 0 AND l.kind = 'lecture'
       AND (l.notes IS NOT NULL OR EXISTS (SELECT 1 FROM assets a WHERE a.lecture_id = l.id))`,
    day,
  );
  for (const r of recalls)
    tasks.push({ key: `recall:${r.id}`, kind: 'quickRecall', done: !!r.recall_dump, lecture_id: r.id, code: r.code });

  // Spaced-repetition reviews.
  const rev = await db.getFirstAsync<{ due: number; reviewed: number }>(
    `SELECT
       (SELECT COUNT(*) FROM cards c JOIN courses co ON co.id = c.course_id WHERE c.due <= ? AND co.deleted = 0) due,
       (SELECT COUNT(*) FROM review_logs WHERE reviewed_at >= ?) reviewed`,
    at.toISOString(), dayStart,
  );
  if (rev && (rev.due > 0 || rev.reviewed > 0))
    tasks.push({ key: 'review', kind: 'review', done: rev.due === 0, due: rev.due, reviewed: rev.reviewed });

  // Exam-plan tasks for today.
  const plan = await db.getAllAsync<{ id: string; exam_id: string; course_id: string; code: string; kind: string; ref_id: string | null; title: string; done: number }>(
    `SELECT t.id, t.exam_id, e.course_id, c.code, t.kind, t.ref_id, t.title, t.done
     FROM plan_tasks t JOIN exams e ON e.id = t.exam_id JOIN courses c ON c.id = e.course_id
     WHERE t.date = ? AND e.deleted = 0 ORDER BY e.date`,
    day,
  );
  for (const p of plan)
    tasks.push({ key: `plan:${p.id}`, kind: 'plan', done: !!p.done, task_id: p.id, exam_id: p.exam_id, course_id: p.course_id, code: p.code, plan_kind: p.kind, ref_id: p.ref_id, title: p.title });

  // Tests the lecturer announced that aren't on the calendar yet.
  const anns = await db.getAllAsync<{ id: string; course_id: string; code: string; detail: string; kind: string; due_date: string | null }>(
    `SELECT a.id, a.course_id, c.code, a.detail, a.kind, a.due_date FROM announcements a JOIN courses c ON c.id = a.course_id
     WHERE a.status = 'new' AND c.deleted = 0 AND (a.due_date IS NULL OR a.due_date >= ?) ORDER BY a.created_at`,
    day,
  );
  for (const a of anns)
    tasks.push({ key: `ann:${a.id}`, kind: 'announcement', done: false, announcement_id: a.id, course_id: a.course_id, code: a.code, detail: a.detail, ann_kind: a.kind, due_date: a.due_date });

  // Personal learning goals with a daily focus target.
  const goals = await db.getAllAsync<{ id: string; title: string; target: number; sec: number }>(
    `SELECT c.id, c.title, c.daily_target_min target,
       COALESCE((SELECT SUM(f.focused_sec) FROM focus_sessions f WHERE f.course_id = c.id AND f.ended_at IS NOT NULL AND f.started_at >= ?), 0) sec
     FROM courses c WHERE c.kind = 'personal' AND c.deleted = 0 AND c.daily_target_min IS NOT NULL ORDER BY c.title`,
    dayStart,
  );
  for (const g of goals)
    tasks.push({ key: `goal:${g.id}`, kind: 'goal', done: g.sec >= g.target * 60, course_id: g.id, title: g.title, target_min: g.target, sec: g.sec });

  // Habits.
  const habits = await db.getAllAsync<{ id: string; title: string; icon: string; kind: HabitKind; done: number }>(
    `SELECT h.id, h.title, h.icon, h.kind, EXISTS (SELECT 1 FROM habit_checks k WHERE k.habit_id = h.id AND k.day = ?) done
     FROM habits h WHERE h.archived = 0 ORDER BY h.created_at`,
    localDay(at),
  );
  for (const h of habits)
    tasks.push({ key: `habit:${h.id}`, kind: 'habit', done: !!h.done, habit_id: h.id, title: h.title, icon: h.icon, habit_kind: h.kind });

  return tasks;
}
