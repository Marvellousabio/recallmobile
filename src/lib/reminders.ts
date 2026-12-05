import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { getDb } from '@/db';
import { kvGet, kvSet } from '@/db/kv';
import i18n from '@/i18n';
import { outsideQuiet, parseBlocks, type QuietBlock } from '@/lib/quiet';

/**
 * All reminders are LOCAL notifications: scheduled on the phone, delivered
 * with no internet. Push/email come later for re-engagement.
 */

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const DAILY_ID = 'daily-recall'; // old single daily reminder; now one per weekday (daily-recall-0 … 6)
const DAILY_HOUR = 19; // 7 PM — after lectures, before night reading
const QUIET_KEY = 'quiet_blocks';

export async function loadQuietBlocks(): Promise<QuietBlock[]> {
  return parseBlocks(await kvGet(QUIET_KEY));
}

/** Save quiet hours and move every reminder the app scheduled itself out of them. */
export async function saveQuietBlocks(blocks: QuietBlock[]) {
  await kvSet(QUIET_KEY, JSON.stringify(blocks));
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  await scheduleDaily();
  const db = await getDb();
  const exams = await db.getAllAsync<{ id: string; date: string; code: string }>(
    "SELECT e.id, e.date, c.code FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.deleted = 0 AND e.date >= date('now', 'localtime')",
  );
  for (const e of exams) await scheduleExamCountdown(e);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled.filter((x) => x.identifier.startsWith('quick-'))) {
    const lectureId = n.identifier.slice('quick-'.length);
    const code = await db.getFirstAsync<{ code: string }>(
      'SELECT c.code FROM lectures l JOIN courses c ON c.id = l.course_id WHERE l.id = ?', lectureId,
    );
    if (code) await scheduleQuickRecall(lectureId, code.code);
  }
}

export async function initReminders(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('recall', {
      name: 'Recall reminders',
      importance: 4, // AndroidImportance.HIGH (enum re-export trips eslint import/namespace)
    });
  }
  const cur = await Notifications.getPermissionsAsync();
  const granted = cur.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (granted) await scheduleDaily();
  return granted;
}

/** Re-run after a language change so the text matches. */
export async function scheduleDaily() {
  await Notifications.cancelScheduledNotificationAsync(DAILY_ID).catch(() => {});
  const blocks = await loadQuietBlocks();
  // One weekly reminder per weekday, so each day can move out of that day's quiet hours.
  const base = new Date();
  base.setHours(DAILY_HOUR, 0, 0, 0);
  for (let wd = 0; wd < 7; wd++) {
    const id = `${DAILY_ID}-${wd}`;
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    const day = new Date(base);
    day.setDate(base.getDate() + ((wd - base.getDay() + 7) % 7));
    const at = outsideQuiet(day, blocks);
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: { title: i18n.t('reminders.dailyTitle'), body: i18n.t('reminders.dailyBody'), data: { url: '/review' } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
        weekday: at.getDay() + 1, // expo: 1 = Sunday
        hour: at.getHours(),
        minute: at.getMinutes(),
        channelId: 'recall',
      },
    });
  }
}

/**
 * Morning countdown (8 AM) every day until a test: "5 days to EEG 413 — 3 tasks today".
 * Scheduled as one-off notifications so they stop on their own after the exam.
 */
export async function scheduleExamCountdown(exam: { id: string; date: string; code: string }, deleted = false) {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    all.filter((n) => n.identifier.startsWith(`exam-${exam.id}-`)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (deleted) return;
  const db = await getDb();
  const blocks = await loadQuietBlocks();
  const examDay = new Date(`${exam.date}T00:00:00`);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  for (let d = new Date(start), i = 0; d <= examDay && i < 60; d.setDate(d.getDate() + 1), i++) {
    const morning = new Date(d);
    morning.setHours(8, 0, 0, 0);
    const at = outsideQuiet(morning, blocks);
    if (at.getTime() <= Date.now() || at.toDateString() !== morning.toDateString()) continue;
    const left = Math.round((examDay.getTime() - d.getTime()) / 86400000);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const tasks = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) n FROM plan_tasks WHERE exam_id = ? AND date = ?', exam.id, iso))?.n ?? 0;
    await Notifications.scheduleNotificationAsync({
      identifier: `exam-${exam.id}-${iso}`,
      content: {
        title: left === 0 ? i18n.t('reminders.examToday', { code: exam.code }) : i18n.t('reminders.examIn', { code: exam.code, count: left }),
        body: left === 0 ? i18n.t('reminders.examTodayBody') : i18n.t('reminders.examTasks', { count: tasks }),
        data: { url: `/exam/${exam.id}` },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'recall' },
    });
  }
}

/**
 * Quick recall 30 minutes after a class ends: "close your notes and write
 * what you remember". Scheduled when the lecture is opened for capture.
 */
export async function scheduleQuickRecall(lectureId: string, courseCode: string) {
  const db = await getDb();
  const r = await db.getFirstAsync<{ date: string; end_min: number | null; recall_dump: string | null }>(
    'SELECT l.date, s.end_min, l.recall_dump FROM lectures l LEFT JOIN timetable_slots s ON s.id = l.slot_id WHERE l.id = ?',
    lectureId,
  );
  if (!r || r.end_min == null || r.recall_dump) return;
  const afterClass = new Date(`${r.date}T00:00:00`);
  afterClass.setMinutes(r.end_min + 30);
  const at = outsideQuiet(afterClass, await loadQuietBlocks());
  if (at.getTime() <= Date.now()) return;
  const id = `quick-${lectureId}`;
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: {
      title: i18n.t('reminders.quickTitle', { code: courseCode }),
      body: i18n.t('reminders.quickBody'),
      data: { url: `/lecture/${lectureId}?recall=1` },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: 'recall' },
  });
}
