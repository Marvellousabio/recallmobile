import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GameOver } from '@/components/game-over';
import { Button, Card, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { gameCards } from '@/db/games';
import { buildable, Chip, GameCard, isNextWord, shuffle, wordBuilderTask } from '@/lib/games';

const TASKS = 6;

export default function WordBuilder() {
  const { courseId } = useLocalSearchParams<{ courseId?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const [queue, setQueue] = useState<GameCard[]>([]);
  const [n, setN] = useState(0);
  const [task, setTask] = useState<{ answer: string[]; chips: Chip[] } | null>(null);
  const [placed, setPlaced] = useState<Chip[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);
  const [taskMisses, setTaskMisses] = useState(0);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);

  const load = useCallback((q: GameCard[], idx: number) => {
    setTask(wordBuilderTask(q[idx]));
    setPlaced([]);
    setTaskMisses(0);
    setN(idx);
  }, []);

  const begin = useCallback((cards: GameCard[]) => {
    const q = shuffle(cards.filter(buildable)).slice(0, TASKS);
    setQueue(q);
    setScore(0);
    setOver(false);
    if (q.length) load(q, 0);
  }, [load]);

  const start = useCallback(() => { gameCards(courseId).then(begin); }, [courseId, begin]);

  useEffect(() => {
    let alive = true;
    gameCards(courseId).then((cs) => alive && begin(cs));
    return () => { alive = false; };
  }, [courseId, begin]);

  const card = queue[n];
  const complete = !!task && placed.length === task.answer.length;

  const tap = (chip: Chip) => {
    if (!task || complete) return;
    if (isNextWord(task.answer, placed.map((p) => p.word), chip.word)) {
      const next = [...placed, chip];
      setPlaced(next);
      if (next.length === task.answer.length) setScore((s) => s + Math.max(2, 10 - taskMisses * 2));
    } else {
      setWrong(chip.key);
      setTaskMisses((m) => m + 1);
      setTimeout(() => setWrong(null), 400);
    }
  };

  const next = () => {
    if (n + 1 >= queue.length) setOver(true);
    else load(queue, n + 1);
  };

  if (!task || !card) return null;

  if (over) {
    return (
      <Screen>
        <GameOver game="word-builder" score={score} onAgain={start} />
      </Screen>
    );
  }

  const usedKeys = new Set(placed.map((p) => p.key));

  return (
    <Screen>
      <View style={styles.header}>
        <T v="small">{t('games.round', { n: n + 1, total: queue.length })}</T>
        <T v="heading" style={{ color: c.primary }}>{score}</T>
      </View>

      <Card style={{ gap: Space.sm }}>
        {card.topic && <T v="small" style={{ color: c.accent }}>{card.topic}</T>}
        <T v="heading" style={{ fontSize: 20, lineHeight: 27 }}>{card.front}</T>
      </Card>

      {/* The answer being built */}
      <View style={[styles.answer, { borderColor: complete ? c.primary : c.border, backgroundColor: c.card }]}>
        {placed.length === 0 ? (
          <T v="small">{t('games.word-builder.prompt')}</T>
        ) : (
          <T v="body" style={{ fontSize: 18, lineHeight: 26, color: complete ? c.primary : c.text }}>
            {placed.map((p) => p.word).join(' ')}
          </T>
        )}
      </View>

      {/* Word chips */}
      <View style={styles.chips}>
        {task.chips.map((chip) => {
          const used = usedKeys.has(chip.key);
          return (
            <Pressable
              key={chip.key}
              onPress={() => tap(chip)}
              disabled={used || complete}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: used ? 'transparent' : c.chip,
                  borderColor: wrong === chip.key ? c.danger : used ? c.border : c.chip,
                  opacity: used ? 0.3 : pressed ? 0.7 : 1,
                },
              ]}>
              <T v="body">{chip.word}</T>
            </Pressable>
          );
        })}
      </View>

      {complete && <Button label={n + 1 >= queue.length ? t('games.finish') : t('games.next')} onPress={next} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  answer: { minHeight: 90, borderWidth: 1.5, borderRadius: Radius.md, padding: Space.md, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  chip: { borderWidth: 1.5, borderRadius: Radius.pill, paddingVertical: Space.sm, paddingHorizontal: Space.md },
});
