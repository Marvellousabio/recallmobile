import * as Notifications from 'expo-notifications';

import { dayKey, HabitKind, lastDays, streak } from '@/lib/habits';

import { getDb, newId, now } from './index';

export type Habit = {
  id: string;
  title: string;
  kind: HabitKind;
  icon: string;
  reminder_min: number | null; // minutes from midnight
  notif_id: string | null;
};

export type HabitStatus = Habit & { doneToday: boolean; streak: number; last7: boolean[] };

export async function listHabits(at = new Date()): Promise<HabitStatus[]> {
  const db = await getDb();
  const habits = await db.getAllAsync<Habit>('SELECT id, title, kind, icon, reminder_min, notif_id FROM habits WHERE archived = 0 ORDER BY created_at');
  const today = dayKey(at);
  const week = lastDays(today, 7);
  const out: HabitStatus[] = [];
  for (const h of habits) {
    const rows = await db.getAllAsync<{ day: string }>('SELECT day FROM habit_checks WHERE habit_id = ? ORDER BY day DESC LIMIT 120', h.id);
    const done = new Set(rows.map((r) => r.day));
    out.push({ ...h, doneToday: done.has(today), streak: streak(done, today), last7: week.map((d) => done.has(d)) });
  }
  return out;
}

export async function addHabit(h: { title: string; kind: HabitKind; icon: string; reminderMin: number | null; reminderBody: string }): Promise<string> {
  const db = await getDb();
  const id = newId();
  let notifId: string | null = null;
  if (h.reminderMin != null) {
    const perm = await Notifications.getPermissionsAsync();
    const granted = perm.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (granted) {
      notifId = await Notifications.scheduleNotificationAsync({
        content: { title: `${h.icon} ${h.title}`, body: h.reminderBody, data: { url: '/habits' } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: Math.floor(h.reminderMin / 60),
          minute: h.reminderMin % 60,
          channelId: 'recall',
        },
      });
    }
  }
  await db.runAsync(
    'INSERT INTO habits (id, title, kind, icon, reminder_min, notif_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    id, h.title.trim(), h.kind, h.icon, h.reminderMin, notifId, now(),
  );
  return id;
}

export async function setHabitDone(habitId: string, done: boolean, day = dayKey(new Date())) {
  const db = await getDb();
  if (done) await db.runAsync('INSERT OR IGNORE INTO habit_checks (habit_id, day) VALUES (?, ?)', habitId, day);
  else await db.runAsync('DELETE FROM habit_checks WHERE habit_id = ? AND day = ?', habitId, day);
}

export async function archiveHabit(h: Habit) {
  const db = await getDb();
  if (h.notif_id) await Notifications.cancelScheduledNotificationAsync(h.notif_id).catch(() => {});
  await db.runAsync('UPDATE habits SET archived = 1 WHERE id = ?', h.id);
}
