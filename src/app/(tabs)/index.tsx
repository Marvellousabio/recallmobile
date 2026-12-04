import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { SlotRow } from '@/components/slot-row';
import { Button, Card, Empty, Screen, T } from '@/components/ui';
import { Space, useColors } from '@/constants/theme';
import { daysUntil, ExamWithCourse, PlanTask, refreshAllPlans, upcomingExams } from '@/db/exams';
import { setHabitDone } from '@/db/habits';
import { setAnnouncementStatus } from '@/db/live';
import { formatMinutes } from '@/lib/habits';
import { TodayTask, todayTasks } from '@/db/today';
import { openTask, useTaskLabel } from '@/lib/plan-ui';
import { openLecture } from '@/db/lectures';
import { listSlots, SlotWithCourse } from '@/db/repo';
import { DueByCourse, dueByCourse } from '@/db/study';
import { useApp } from '@/state/app';
import { useSync } from '@/state/sync';

export default function Today() {
  const { t } = useTranslation();
  const { profile } = useApp();
  const { aiTick } = useSync();
  const [slots, setSlots] = useState<SlotWithCourse[]>([]);
  const [due, setDue] = useState<DueByCourse[]>([]);
  const [exams, setExams] = useState<ExamWithCourse[]>([]);
  const [checklist, setChecklist] = useState<TodayTask[]>([]);
  const c = useColors();
  const label = useTaskLabel();
  const today = new Date().getDay();
  const days = t('days', { returnObjects: true }) as string[];
  const totalDue = due.reduce((n, d) => n + d.due, 0);

  useFocusEffect(
    useCallback(() => {
      listSlots().then((all) => setSlots(all.filter((s) => s.weekday === today)));
      dueByCourse().then(setDue);
      (async () => {
        await refreshAllPlans(); // new lectures, missed days → plans stay current
        setExams(await upcomingExams());
        setChecklist(await todayTasks());
      })();
    }, [today, aiTick]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const asPlanTask = (x: Extract<TodayTask, { kind: 'plan' }>) =>
    ({ id: x.task_id, exam_id: x.exam_id, date: '', kind: x.plan_kind as PlanTask['kind'], ref_id: x.ref_id, title: x.title, done: x.done ? 1 : 0 }) satisfies PlanTask;

  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  const taskText = (x: TodayTask): string => {
    switch (x.kind) {
      case 'class': return t('tasks.class', { code: x.code, time: hhmm(x.start_min) });
      case 'quickRecall': return t('tasks.quickRecall', { code: x.code });
      case 'review': return x.done ? t('tasks.reviewDone', { count: x.reviewed }) : t('tasks.review', { count: x.due });
      case 'plan': return `${x.code} · ${label(asPlanTask(x))}`;
      case 'announcement': return t(x.ann_kind === 'assignment' ? 'tasks.assignment' : 'tasks.announcement', { code: x.code, detail: x.detail });
      case 'goal': return t('tasks.goal', { title: x.title, done: formatMinutes(x.sec), target: x.target_min });
      case 'habit': return `${x.icon} ${x.title}`;
    }
  };

  const openTodayTask = async (x: TodayTask) => {
    switch (x.kind) {
      case 'class': return router.push(`/lecture/${await openLecture(x.course_id, x.slot_id)}`);
      case 'quickRecall': return router.push({ pathname: '/lecture/[id]', params: { id: x.lecture_id, recall: '1' } });
      case 'review': return router.push('/review');
      case 'plan': return openTask(asPlanTask(x), x.course_id);
      case 'announcement':
        if (x.ann_kind === 'assignment') {
          await setAnnouncementStatus(x.announcement_id, 'dismissed');
          setChecklist(await todayTasks());
          return;
        }
        await setAnnouncementStatus(x.announcement_id, 'added');
        return router.push({ pathname: '/exam/new', params: { courseId: x.course_id, kind: x.ann_kind, date: x.due_date ?? '', title: x.detail.slice(0, 60) } });
      case 'goal': return router.push({ pathname: '/focus', params: { courseId: x.course_id } });
      case 'habit':
        await setHabitDone(x.habit_id, !x.done);
        setChecklist(await todayTasks());
        return;
    }
  };

  return (
    <Screen>
      <T v="small">{days[today]}</T>
      <T v="title">{t('today.greeting', { name: profile?.name?.split(' ')[0] ?? '' })}</T>

      <T v="heading">{t('tasks.title')}</T>
      {checklist.length === 0 ? (
        <Empty text={t('tasks.empty')} />
      ) : (
        <Card style={{ gap: Space.sm }}>
          <T v="small">{t('tasks.progress', { done: checklist.filter((x) => x.done).length, total: checklist.length })}</T>
          {checklist.map((task) => (
            <Pressable key={task.key} onPress={() => openTodayTask(task)} style={{ flexDirection: 'row', gap: Space.sm, alignItems: 'center', paddingVertical: 2 }}>
              <T style={{ color: task.done ? c.primary : c.muted }}>{task.done ? '✓' : '○'}</T>
              <T v="body" style={{ flex: 1, color: task.done ? c.muted : c.text, textDecorationLine: task.done ? 'line-through' : 'none' }}>{taskText(task)}</T>
            </Pressable>
          ))}
        </Card>
      )}

      <T v="heading">{t('today.recallDue')}</T>
      {totalDue === 0 ? (
        <Empty text={t('today.recallEmpty')} />
      ) : (
        <Card style={{ gap: Space.sm }}>
          <T v="title">{t('recall.cardsDue', { count: totalDue })}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
            {due.map((d) => (
              <Card key={d.course_id} onPress={() => router.push({ pathname: '/review', params: { courseId: d.course_id } })} style={{ flexDirection: 'row', gap: Space.sm, alignItems: 'center', paddingVertical: Space.sm }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: d.color }} />
                <T v="body">{d.code}</T>
                <T v="small">{d.due}</T>
              </Card>
            ))}
          </View>
          <Button label={t('recall.start')} onPress={() => router.push('/review')} />
        </Card>
      )}

      {exams.length > 0 && (
        <>
          <T v="heading">{t('plan.todaysPlan')}</T>
          {exams.map((e) => {
            const left = daysUntil(e.date);
            return (
              <Card key={e.id}>
                <Pressable onPress={() => router.push(`/exam/${e.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: e.color }} />
                  <T v="body" style={{ fontWeight: '700', flex: 1 }}>{e.code} · {e.title || (e.kind === 'exam' ? t('exam.exam') : t('exam.test'))}</T>
                  <T v="small" style={{ color: c.accent, fontWeight: '700' }}>{left === 0 ? t('plan.today') : t('exam.inDays', { count: left })}</T>
                </Pressable>
              </Card>
            );
          })}
        </>
      )}

      <View style={{ flexDirection: 'row', gap: Space.sm }}>
        <Card onPress={() => router.push('/focus')} style={{ flex: 1, gap: 2 }}>
          <T style={{ fontSize: 24 }}>⏱</T>
          <T v="body" style={{ fontWeight: '700' }}>{t('focus.title')}</T>
          <T v="small">{t('focus.todayPitch')}</T>
        </Card>
        <Card onPress={() => router.push('/habits')} style={{ flex: 1, gap: 2 }}>
          <T style={{ fontSize: 24 }}>🔥</T>
          <T v="body" style={{ fontWeight: '700' }}>{t('habits.title')}</T>
          <T v="small">{t('habits.todayPitch')}</T>
        </Card>
      </View>

      <Card onPress={() => router.push('/games')} style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md }}>
        <T style={{ fontSize: 30 }}>🎮</T>
        <View style={{ flex: 1 }}>
          <T v="body" style={{ fontWeight: '700' }}>{t('games.title')}</T>
          <T v="small">{t('games.todayPitch')}</T>
        </View>
        <T v="heading" style={{ color: c.primary }}>›</T>
      </Card>

      <T v="heading">{t('today.classesToday')}</T>
      {slots.length === 0 ? (
        <Empty text={t('today.noClasses')} />
      ) : (
        slots.map((s) => (
          <SlotRow
            key={s.id}
            s={s}
            onPress={async () => router.push(`/lecture/${await openLecture(s.course_id, s.id)}`)}
          />
        ))
      )}
    </Screen>
  );
}
