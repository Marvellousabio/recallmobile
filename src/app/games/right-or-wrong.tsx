import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GameOver } from '@/components/game-over';
import { Card, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { gameCards } from '@/db/games';
import { GameCard, Judgement, rightOrWrongDeck, streakPoints } from '@/lib/games';

const SECONDS = 60;

export default function RightOrWrong() {
  const { courseId } = useLocalSearchParams<{ courseId?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const [cards, setCards] = useState<GameCard[]>([]);
  const [deck, setDeck] = useState<Judgement[]>([]);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [left, setLeft] = useState(SECONDS);
  const [flash, setFlash] = useState<'ok' | 'bad' | null>(null);
  const [missed, setMissed] = useState<Judgement[]>([]);
  const [running, setRunning] = useState(false);

  const begin = useCallback((cs: GameCard[]) => {
    setCards(cs);
    setDeck(rightOrWrongDeck(cs, 80));
    setI(0);
    setScore(0);
    setStreak(0);
    setMissed([]);
    setLeft(SECONDS);
    setRunning(true);
  }, []);

  const start = useCallback(() => { gameCards(courseId).then(begin); }, [courseId, begin]);

  useEffect(() => {
    let alive = true;
    gameCards(courseId).then((cs) => alive && begin(cs));
    return () => { alive = false; };
  }, [courseId, begin]);

  // Countdown.
  useEffect(() => {
    if (!running) return;
    const iv = setInterval(() => {
      setLeft((s) => {
        if (s <= 1) {
          setRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [running]);

  const card = deck[i];
  const over = !running && deck.length > 0;

  const answer = (saysRight: boolean) => {
    if (!running || !card) return;
    if (saysRight === card.correct) {
      setScore((s) => s + streakPoints(streak));
      setStreak((s) => s + 1);
      setFlash('ok');
    } else {
      setStreak(0);
      setMissed((m) => (m.some((x) => x.cardId === card.cardId) ? m : [...m, card]));
      setFlash('bad');
    }
    setTimeout(() => setFlash(null), 220);
    if (i + 1 >= deck.length) setRunning(false);
    else setI(i + 1);
  };

  if (!deck.length) return null;

  if (over) {
    return (
      <Screen>
        <GameOver game="right-or-wrong" score={score} onAgain={start}>
          {missed.length > 0 && (
            <Card style={{ gap: Space.sm }}>
              <T v="heading">{t('games.reviewThese')}</T>
              {missed.slice(0, 8).map((m) => {
                const real = cards.find((x) => x.id === m.cardId)?.back ?? '';
                return (
                  <View key={m.key} style={{ gap: 2 }}>
                    <T v="body" style={{ fontWeight: '600' }}>{m.prompt}</T>
                    <T v="small">→ {real}</T>
                  </View>
                );
              })}
            </Card>
          )}
        </GameOver>
      </Screen>
    );
  }

  const mult = streakPoints(streak) / 10;

  return (
    <Screen scroll={false}>
      <View style={styles.header}>
        <T v="heading" style={{ color: left <= 10 ? c.danger : c.text }}>⏱ {left}s</T>
        <T v="small" style={{ color: c.accent, fontWeight: '700' }}>{mult > 1 ? `x${mult}` : ''}</T>
        <T v="heading" style={{ color: c.primary }}>{score}</T>
      </View>
      <View style={[styles.bar, { backgroundColor: c.border }]}>
        <View style={{ width: `${(left / SECONDS) * 100}%`, height: '100%', backgroundColor: c.primary, borderRadius: 3 }} />
      </View>

      <Card style={{ ...styles.card, borderColor: flash === 'ok' ? c.primary : flash === 'bad' ? c.danger : c.border }}>
        <T v="small">{t('games.right-or-wrong.prompt')}</T>
        <T v="heading" style={{ fontSize: 20, lineHeight: 27 }}>{card?.prompt}</T>
        <View style={[styles.divider, { backgroundColor: c.border }]} />
        <T v="body" style={{ fontSize: 18, lineHeight: 25 }}>{card?.shown}</T>
      </Card>

      <View style={styles.row}>
        <Pressable onPress={() => answer(false)} accessibilityRole="button" style={({ pressed }) => [styles.btn, { borderColor: c.danger, opacity: pressed ? 0.7 : 1 }]}>
          <T style={{ fontSize: 28, color: c.danger }}>✗</T>
          <T v="body" style={{ color: c.danger, fontWeight: '700' }}>{t('games.wrong')}</T>
        </Pressable>
        <Pressable onPress={() => answer(true)} accessibilityRole="button" style={({ pressed }) => [styles.btn, { borderColor: c.primary, opacity: pressed ? 0.7 : 1 }]}>
          <T style={{ fontSize: 28, color: c.primary }}>✓</T>
          <T v="body" style={{ color: c.primary, fontWeight: '700' }}>{t('games.right')}</T>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  card: { flex: 1, gap: Space.sm, borderWidth: 2, justifyContent: 'center' },
  divider: { height: 1, marginVertical: Space.sm },
  row: { flexDirection: 'row', gap: Space.md },
  btn: { flex: 1, borderWidth: 2, borderRadius: Radius.lg, paddingVertical: Space.lg, alignItems: 'center', gap: 2 },
});
