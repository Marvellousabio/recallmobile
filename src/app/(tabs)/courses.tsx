import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Empty, Screen, T } from '@/components/ui';
import { Space } from '@/constants/theme';
import { Course, listCourses } from '@/db/repo';

export default function Courses() {
  const { t } = useTranslation();
  const [courses, setCourses] = useState<Course[]>([]);

  useFocusEffect(
    useCallback(() => {
      listCourses().then(setCourses);
    }, []),
  );

  const uni = courses.filter((c) => c.kind !== 'personal');
  const personal = courses.filter((c) => c.kind === 'personal');

  return (
    <Screen>
      <T v="title">{t('courses.title')}</T>
      {uni.length === 0 && <Empty text={t('courses.empty')} />}
      {uni.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/course/${c.id}`)} style={{ flexDirection: 'row', gap: Space.md, alignItems: 'center' }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.color }} />
          <View style={{ flex: 1 }}>
            <T v="heading">{c.code}</T>
            <T v="muted" numberOfLines={1}>{c.title}</T>
          </View>
          {c.units != null && <T v="small">{c.units}u</T>}
        </Card>
      ))}
      <Button label={t('courses.add')} onPress={() => router.push('/course/new')} />

      <T v="heading" style={{ marginTop: Space.md }}>🎯 {t('personal.section')}</T>
      <T v="small">{t('personal.sectionHint')}</T>
      {personal.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/course/${c.id}`)} style={{ flexDirection: 'row', gap: Space.md, alignItems: 'center' }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.color }} />
          <View style={{ flex: 1 }}>
            <T v="heading" numberOfLines={1}>{c.title}</T>
            {c.daily_target_min != null && <T v="small">{t('personal.perDay', { count: c.daily_target_min })}</T>}
          </View>
        </Card>
      ))}
      <Button kind="ghost" label={`+ ${t('personal.add')}`} onPress={() => router.push({ pathname: '/course/new', params: { kind: 'personal' } })} />
    </Screen>
  );
}
