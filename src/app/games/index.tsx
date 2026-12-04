import { Href, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Chip, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { gameCards, GameId, getBests } from '@/db/games';
import { Course, listCourses } from '@/db/repo';
import { buildable, GameCard, shortAnswer } from '@/lib/games';

type GameInfo = { id: GameId; icon: string; needs: (cards: GameCard[]) => boolean };

/** Order = suggested path: recognise → discriminate → produce → train working memory. */
const GAMES: GameInfo[] = [
  { id: 'pair-up', icon: '🔗', needs: (cs) => cs.filter((c) => shortAnswer(c)).length >= 4 },
  { id: 'right-or-wrong', icon: '⚡', needs: (cs) => cs.filter((c) => shortAnswer(c, 120)).length >= 2 },
  { id: 'word-builder', icon: '🧩', needs: (cs) => cs.some(buildable) },
  { id: 'pattern-tap', icon: '🟩', needs: () => true },
];

export default function GamesHub() {
  const params = useLocalSearchParams<{ courseId?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState<string | undefined>(params.courseId);
  const [cards, setCards] = useState<GameCard[]>([]);
  const [bests, setBests] = useState<Partial<Record<GameId, number>>>({});
  const [open, setOpen] = useState<GameId | null>(null);

  useFocusEffect(
    useCallback(() => {
      listCourses().then(setCourses);
      getBests().then(setBests);
      gameCards(courseId).then(setCards);
    }, [courseId]),
  );

  const play = (id: GameId) =>
    router.push({ pathname: `/games/${id}` as Href as never, params: courseId ? { courseId } : {} });

  return (
    <Screen>
      <T v="title">{t('games.title')}</T>
      <T v="muted">{t('games.intro')}</T>

      {/* How to use */}
      <Card style={{ gap: Space.sm }}>
        <T v="heading">{t('games.howTitle')}</T>
        {[1, 2, 3].map((n) => (
          <View key={n} style={{ flexDirection: 'row', gap: Space.sm }}>
            <T v="body" style={{ color: c.primary, fontWeight: '700' }}>{n}.</T>
            <T v="body" style={{ flex: 1 }}>{t(`games.how${n}`)}</T>
          </View>
        ))}
      </Card>

      {courses.length > 1 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
          <Chip label={t('games.allCourses')} selected={!courseId} onPress={() => setCourseId(undefined)} />
          {courses.map((co) => (
            <Chip key={co.id} label={co.code} selected={courseId === co.id} onPress={() => setCourseId(co.id)} />
          ))}
        </View>
      )}

      {GAMES.map((g) => {
        const ready = g.needs(cards);
        const best = bests[g.id] ?? 0;
        return (
          <Card key={g.id} style={{ gap: Space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md }}>
              <View style={{ width: 48, height: 48, borderRadius: Radius.md, backgroundColor: c.chip, alignItems: 'center', justifyContent: 'center' }}>
                <T style={{ fontSize: 26 }}>{g.icon}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T v="heading">{t(`games.${g.id}.name`)}</T>
                <T v="small">{t(`games.${g.id}.tagline`)}</T>
              </View>
              {best > 0 && <T v="small" style={{ color: c.accent, fontWeight: '700' }}>🏆 {best}</T>}
            </View>

            <Pressable onPress={() => setOpen(open === g.id ? null : g.id)} accessibilityRole="button">
              <T v="small" style={{ color: c.primary, fontWeight: '600' }}>
                {open === g.id ? '▾' : '▸'} {t('games.howToPlay')}
              </T>
            </Pressable>
            {open === g.id && (
              <View style={{ gap: Space.xs }}>
                <T v="body">{t(`games.${g.id}.rules`)}</T>
                <T v="small" style={{ fontStyle: 'italic' }}>💡 {t(`games.${g.id}.why`)}</T>
              </View>
            )}

            {ready ? (
              <Button label={t('games.play')} onPress={() => play(g.id)} />
            ) : (
              <T v="small" style={{ color: c.muted }}>{t('games.needCards')}</T>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
