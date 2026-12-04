import * as Notifications from 'expo-notifications';
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, StyleSheet, Switch, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Chip, Screen, T } from '@/components/ui';
import { Space, useColors } from '@/constants/theme';
import { endFocus, startFocus } from '@/db/focus';
import { Course, listCourses } from '@/db/repo';
import { blockState, getBlockedList, guardSupported, permissions, startBlocking, stopBlocking } from '@/lib/app-guard';
import { focusedSeconds, formatMinutes } from '@/lib/habits';

const LENGTHS = [15, 25, 45, 60];
const nowMs = () => Date.now();

type Phase = 'setup' | 'running' | 'done';
type Result = { focusedSec: number; leftCount: number; completed: boolean; blockedTries: number };

/**
 * A focus session: a countdown that only counts time spent in Recall.
 * Leaving the app is noticed, counted, and nudged with a notification.
 */
export default function Focus() {
  const params = useLocalSearchParams<{ courseId?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const navigation = useNavigation();
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | null>(params.courseId ?? null);
  const [minutes, setMinutes] = useState(25);
  const [phase, setPhase] = useState<Phase>('setup');
  const [clock, setClock] = useState(0);
  const [span, setSpan] = useState<{ startedAt: number; endsAt: number } | null>(null);
  const [leftCount, setLeftCount] = useState(0);
  const [result, setResult] = useState<Result | null>(null);

  const session = useRef<{ id: string; startedAt: number; endsAt: number; awayMs: number; awaySince: number | null; endNotif: string | null } | null>(null);

  // Block distracting apps (Android, once set up on the Screen time page).
  const [guardReady, setGuardReady] = useState(false);
  const [blockApps, setBlockApps] = useState(true);
  useEffect(() => {
    listCourses().then(setCourses);
    if (!guardSupported) return;
    getBlockedList().then((l) => {
      const p = permissions();
      setGuardReady(p.usage && p.overlay && !!l?.length);
    });
  }, []);

  const finish = useCallback(async (completed: boolean) => {
    const s = session.current;
    if (!s) return;
    session.current = null;
    if (s.endNotif) Notifications.cancelScheduledNotificationAsync(s.endNotif).catch(() => {});
    const blockedTries = blockState()?.attempts ?? 0;
    stopBlocking();
    const end = Math.min(nowMs(), s.endsAt);
    const away = s.awayMs + (s.awaySince != null ? end - s.awaySince : 0);
    const r = { focusedSec: focusedSeconds(s.startedAt, end, away), leftCount, completed, blockedTries };
    await endFocus(s.id, r);
    setResult(r);
    setPhase('done');
  }, [leftCount]);

  const start = async () => {
    const startedAt = nowMs();
    const endsAt = startedAt + minutes * 60_000;
    const id = await startFocus(courseId, minutes);
    const name = courses.find((co) => co.id === courseId)?.title ?? t('focus.general');
    // Tells the student the session is over even if the phone is locked.
    const endNotif = await Notifications.scheduleNotificationAsync({
      content: { title: t('focus.doneNotifTitle'), body: t('focus.doneNotifBody', { name }), data: { url: '/focus' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endsAt), channelId: 'recall' },
    }).catch(() => null);
    if (guardReady && blockApps) await startBlocking(endsAt, { title: t('guard.notifTitle'), body: t('guard.notifBody') });
    session.current = { id, startedAt, endsAt, awayMs: 0, awaySince: null, endNotif };
    setSpan({ startedAt, endsAt });
    setClock(startedAt);
    setLeftCount(0);
    setPhase('running');
  };

  // Clock.
  useEffect(() => {
    if (phase !== 'running') return;
    const iv = setInterval(() => {
      const t0 = nowMs();
      setClock(t0);
      const s = session.current;
      if (s && t0 >= s.endsAt) finish(true);
    }, 1000);
    return () => clearInterval(iv);
  }, [phase, finish]);

  // Leaving the app during a session: count it, don't count the time, nudge them back.
  useEffect(() => {
    if (phase !== 'running') return;
    const sub = AppState.addEventListener('change', (state) => {
      const s = session.current;
      if (!s) return;
      if (state === 'background' && s.awaySince == null) {
        s.awaySince = nowMs();
        setLeftCount((n) => n + 1);
        Notifications.scheduleNotificationAsync({
          content: { title: t('focus.leftTitle'), body: t('focus.leftBody'), data: { url: '/focus' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5, channelId: 'recall' },
        }).catch(() => {});
      } else if (state === 'active' && s.awaySince != null) {
        s.awayMs += nowMs() - s.awaySince;
        s.awaySince = null;
        Notifications.dismissAllNotificationsAsync().catch(() => {});
        if (nowMs() >= s.endsAt) finish(true);
      }
    });
    return () => sub.remove();
  }, [phase, finish, t]);

  usePreventRemove(phase === 'running', ({ data }) => {
    Alert.alert(t('focus.quitTitle'), t('focus.quitBody'), [
      { text: t('focus.keepGoing'), style: 'cancel' },
      { text: t('focus.quit'), style: 'destructive', onPress: async () => { await finish(false); navigation.dispatch(data.action); } },
    ]);
  });

  const selected = courses.find((co) => co.id === courseId);

  if (phase === 'setup') {
    return (
      <Screen>
        <T v="title">{t('focus.title')}</T>
        <T v="muted">{t('focus.intro')}</T>

        <T v="heading">{t('focus.what')}</T>
        <View style={styles.wrap}>
          <Chip label={t('focus.general')} selected={courseId == null} onPress={() => setCourseId(null)} />
          {courses.map((co) => (
            <Chip key={co.id} label={co.kind === 'personal' ? co.title : co.code} selected={courseId === co.id} onPress={() => setCourseId(co.id)} />
          ))}
        </View>

        <T v="heading">{t('focus.howLong')}</T>
        <View style={styles.wrap}>
          {LENGTHS.map((m) => (
            <Chip key={m} label={t('focus.min', { count: m })} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </View>

        {guardSupported && (
          guardReady ? (
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md }}>
              <View style={{ flex: 1 }}>
                <T v="body" style={{ fontWeight: '600' }}>🛡 {t('guard.duringFocus')}</T>
                <T v="small">{t('guard.duringFocusHint')}</T>
              </View>
              <Switch value={blockApps} onValueChange={setBlockApps} trackColor={{ true: c.primary }} />
            </Card>
          ) : (
            <Card onPress={() => router.push('/screen-time')} style={{ gap: Space.xs }}>
              <T v="body" style={{ fontWeight: '600' }}>🛡 {t('guard.setupInFocus')}</T>
              <T v="small">{t('guard.setupInFocusHint')}</T>
            </Card>
          )
        )}

        <Card style={{ gap: Space.xs }}>
          <T v="body" style={{ fontWeight: '600' }}>📵 {t('focus.tipTitle')}</T>
          <T v="small">{t('focus.tipBody')}</T>
        </Card>

        <Button label={t('focus.start')} onPress={start} />
      </Screen>
    );
  }

  if (phase === 'done' && result) {
    return (
      <Screen>
        <Card style={{ alignItems: 'center', gap: Space.sm, paddingVertical: Space.lg }}>
          <T style={{ fontSize: 44 }}>{result.completed ? '🎉' : '👍'}</T>
          <T v="title">{result.completed ? t('focus.doneTitle') : t('focus.stoppedTitle')}</T>
          <T v="body">{t('focus.focusedFor', { time: formatMinutes(result.focusedSec) })}</T>
          <T v="small" style={{ color: result.leftCount ? c.accent : c.primary }}>
            {result.leftCount ? t('focus.leftCount', { count: result.leftCount }) : t('focus.noLeaving')}
          </T>
          {result.blockedTries > 0 && <T v="small" style={{ color: c.accent }}>{t('guard.attempts', { count: result.blockedTries })}</T>}
        </Card>
        {courseId && (
          <Button label={t('focus.reviewNow')} onPress={() => router.replace({ pathname: '/review', params: { courseId } })} />
        )}
        <Button kind="ghost" label={t('focus.another')} onPress={() => { setResult(null); setPhase('setup'); }} />
        <Button kind="ghost" label={t('common.back')} onPress={() => router.back()} />
      </Screen>
    );
  }

  // Running
  const remaining = span ? Math.max(0, span.endsAt - clock) : 0;
  const mm = String(Math.floor(remaining / 60000)).padStart(2, '0');
  const ss = String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0');
  const progress = span ? 1 - remaining / (span.endsAt - span.startedAt) : 0;

  return (
    <Screen scroll={false}>
      <View style={styles.center}>
        <T v="small">{selected ? (selected.kind === 'personal' ? selected.title : `${selected.code} · ${selected.title}`) : t('focus.general')}</T>
        <T style={{ fontSize: 72, fontWeight: '700', color: c.text, fontVariant: ['tabular-nums'] }}>{mm}:{ss}</T>
        <View style={[styles.bar, { backgroundColor: c.border }]}>
          <View style={{ width: `${progress * 100}%`, height: '100%', backgroundColor: c.primary, borderRadius: 4 }} />
        </View>
        <T v="muted" style={{ textAlign: 'center' }}>{t('focus.stayHere')}</T>
        {leftCount > 0 && <T v="small" style={{ color: c.accent }}>{t('focus.leftCount', { count: leftCount })}</T>}
      </View>
      {courseId && (
        <Button kind="ghost" label={t('focus.studyCards')} onPress={() => router.push({ pathname: '/review', params: { courseId } })} />
      )}
      <Button kind="danger" label={t('focus.quit')} onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.md },
  bar: { width: '80%', height: 8, borderRadius: 4, overflow: 'hidden' },
});
