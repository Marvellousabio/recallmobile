import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Chip, Field, Screen, T } from '@/components/ui';
import { Space } from '@/constants/theme';
import { addCourse } from '@/db/repo';

const TARGETS = [15, 30, 45, 60];
const GOAL_IDEAS = ['excel', 'french', 'coding', 'driving', 'ielts', 'design'];

/** Short code for a personal goal: "Learn Excel" → "EXCEL". */
const codeFor = (title: string) =>
  (title.trim().split(/\s+/).filter((w) => w.length > 2).pop() ?? title.trim()).slice(0, 8).toUpperCase() || 'GOAL';

function NewPersonalGoal() {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState<number | null>(30);

  const save = async () => {
    const id = await addCourse({ code: codeFor(title), title, lecturer: null, units: null, kind: 'personal', daily_target_min: target });
    router.replace(`/course/${id}`);
  };

  return (
    <Screen>
      <T v="muted">{t('personal.intro')}</T>
      <Field label={t('personal.what')} placeholder={t('personal.whatPh')} value={title} onChangeText={setTitle} autoFocus />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
        {GOAL_IDEAS.map((g) => <Chip key={g} label={t(`personal.ideas.${g}`)} onPress={() => setTitle(t(`personal.ideas.${g}`))} />)}
      </View>
      <T v="heading">{t('personal.target')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
        <Chip label={t('personal.noTarget')} selected={target == null} onPress={() => setTarget(null)} />
        {TARGETS.map((m) => <Chip key={m} label={t('focus.min', { count: m })} selected={target === m} onPress={() => setTarget(m)} />)}
      </View>
      <Button label={t('common.save')} onPress={save} disabled={!title.trim()} />
    </Screen>
  );
}

export default function NewCourse() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  return kind === 'personal' ? <NewPersonalGoal /> : <NewUniversityCourse />;
}

function NewUniversityCourse() {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [lecturer, setLecturer] = useState('');
  const [units, setUnits] = useState('');

  const save = async () => {
    const id = await addCourse({
      code,
      title,
      lecturer: lecturer.trim() || null,
      units: units ? parseInt(units, 10) || null : null,
    });
    router.replace(`/course/${id}`);
  };

  return (
    <Screen>
      <Field label={t('courses.code')} placeholder={t('courses.codePh')} value={code} onChangeText={setCode} autoCapitalize="characters" autoFocus />
      <Field label={t('courses.name')} placeholder={t('courses.namePh')} value={title} onChangeText={setTitle} />
      <Field label={t('courses.lecturer')} value={lecturer} onChangeText={setLecturer} />
      <Field label={t('courses.units')} value={units} onChangeText={setUnits} keyboardType="number-pad" maxLength={1} />
      <Button label={t('common.save')} onPress={save} disabled={!code.trim() || !title.trim()} />
    </Screen>
  );
}
