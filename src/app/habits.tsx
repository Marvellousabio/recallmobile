import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Chip, Empty, Field, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { addHabit, archiveHabit, HabitStatus, listHabits, setHabitDone } from '@/db/habits';
import { guardSupported } from '@/lib/app-guard';
import { HABIT_SUGGESTIONS, HabitKind } from '@/lib/habits';

const REMINDERS: (number | null)[] = [null, 7 * 60, 12 * 60, 18 * 60, 21 * 60];
const ICONS = ['✅', '📵', '📖', '🧠', '🏃', '🌙', '💧', '🙏'];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export default function Habits() {
  const { t } = useTranslation();
  const c = useColors();
  const [habits, setHabits] = useState<HabitStatus[]>([]);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<HabitKind>('build');
  const [icon, setIcon] = useState('✅');
  const [reminder, setReminder] = useState<number | null>(null);

  const load = useCallback(() => { listHabits().then(setHabits); }, []);
  useFocusEffect(load);

  const toggle = async (h: HabitStatus) => {
    await setHabitDone(h.id, !h.doneToday);
    load();
  };

  const save = async () => {
    await addHabit({ title, kind, icon, reminderMin: reminder, reminderBody: kind === 'quit' ? t('habits.remindQuit') : t('habits.remindBuild') });
    setTitle('');
    setReminder(null);
    setAdding(false);
    load();
  };

  const confirmArchive = (h: HabitStatus) =>
    Alert.alert(h.title, t('habits.removeConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.delete'), style: 'destructive', onPress: async () => { await archiveHabit(h); load(); } },
    ]);

  const days = t('daysShort', { returnObjects: true }) as string[];
  const todayIdx = new Date().getDay();
  const weekLabels = Array.from({ length: 7 }, (_, i) => days[(todayIdx - 6 + i + 7) % 7]);

  return (
    <Screen>
      <T v="title">{t('habits.title')}</T>
      <T v="muted">{t('habits.intro')}</T>

      {guardSupported && (
        <Card onPress={() => router.push('/screen-time')} style={{ gap: 2 }}>
          <T v="body" style={{ fontWeight: '600' }}>📱 {t('guard.title')}</T>
          <T v="small">{t('guard.fromHabits')}</T>
        </Card>
      )}

      {habits.length === 0 && !adding && <Empty text={t('habits.empty')} />}

      {habits.map((h) => (
        <Card key={h.id} style={{ gap: Space.sm }}>
          <Pressable onPress={() => toggle(h)} onLongPress={() => confirmArchive(h)} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: h.doneToday }}>
            <View style={[styles.check, { borderColor: h.doneToday ? c.primary : c.border, backgroundColor: h.doneToday ? c.primary : 'transparent' }]}>
              <T style={{ color: c.primaryText, fontWeight: '700' }}>{h.doneToday ? '✓' : ''}</T>
            </View>
            <View style={{ flex: 1 }}>
              <T v="body" style={{ fontWeight: '600' }}>{h.icon} {h.title}</T>
              <T v="small">
                {h.kind === 'quit' ? t('habits.quitHint') : t('habits.buildHint')}
                {h.reminder_min != null ? `  ·  ⏰ ${hhmm(h.reminder_min)}` : ''}
              </T>
            </View>
            {h.streak > 0 && <T v="heading" style={{ color: c.accent }}>🔥{h.streak}</T>}
          </Pressable>
          <View style={styles.week}>
            {h.last7.map((d, i) => (
              <View key={i} style={{ alignItems: 'center', gap: 2 }}>
                <View style={[styles.dot, { backgroundColor: d ? c.primary : c.chip }]} />
                <T v="small" style={{ fontSize: 10 }}>{weekLabels[i]}</T>
              </View>
            ))}
          </View>
        </Card>
      ))}
      {habits.length > 0 && <T v="small" style={{ textAlign: 'center' }}>{t('habits.longPress')}</T>}

      {adding ? (
        <Card style={{ gap: Space.md }}>
          <T v="heading">{t('habits.new')}</T>
          <View style={styles.wrap}>
            {HABIT_SUGGESTIONS.map((s) => (
              <Chip
                key={s.key}
                label={`${s.icon} ${t(`habits.suggest.${s.key}`)}`}
                onPress={() => { setTitle(t(`habits.suggest.${s.key}`)); setKind(s.kind); setIcon(s.icon); }}
              />
            ))}
          </View>
          <Field label={t('habits.name')} value={title} onChangeText={setTitle} placeholder={t('habits.namePh')} />
          <View style={styles.wrap}>
            <Chip label={`💪 ${t('habits.build')}`} selected={kind === 'build'} onPress={() => setKind('build')} />
            <Chip label={`🚫 ${t('habits.quit')}`} selected={kind === 'quit'} onPress={() => setKind('quit')} />
          </View>
          <View style={styles.wrap}>
            {ICONS.map((i) => <Chip key={i} label={i} selected={icon === i} onPress={() => setIcon(i)} />)}
          </View>
          <T v="small">{t('habits.reminder')}</T>
          <View style={styles.wrap}>
            {REMINDERS.map((r) => (
              <Chip key={String(r)} label={r == null ? t('habits.noReminder') : hhmm(r)} selected={reminder === r} onPress={() => setReminder(r)} />
            ))}
          </View>
          <Button label={t('common.save')} onPress={save} disabled={!title.trim()} />
          <Button kind="ghost" label={t('common.cancel')} onPress={() => setAdding(false)} />
        </Card>
      ) : (
        <Button label={`+ ${t('habits.add')}`} onPress={() => setAdding(true)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  check: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: Space.xs },
  dot: { width: 22, height: 22, borderRadius: Radius.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
});
