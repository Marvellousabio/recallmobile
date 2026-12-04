import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GameOver } from '@/components/game-over';
import { Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { gameCards } from '@/db/games';
import { GameCard, pairUpRound, Tile } from '@/lib/games';

const ROUNDS = 3;
const nowMs = () => Date.now();
const PAIRS = 5;

export default function PairUp() {
  const { courseId } = useLocalSearchParams<{ courseId?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const pool = useRef<GameCard[]>([]);
  const [round, setRound] = useState(0);
  const [tiles, setTiles] = useState<{ questions: Tile[]; answers: Tile[] } | null>(null);
  const [picked, setPicked] = useState<Tile | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [wrong, setWrong] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [over, setOver] = useState(false);
  const [startedAt, setStartedAt] = useState(0);

  const deal = useCallback((r: number) => {
    setTiles(pairUpRound(pool.current, PAIRS));
    setMatched(new Set());
    setPicked(null);
    setRound(r);
  }, []);

  const begin = useCallback((cards: GameCard[]) => {
    pool.current = cards;
    setScore(0);
    setMisses(0);
    setOver(false);
    setStartedAt(nowMs());
    deal(1);
  }, [deal]);

  const start = useCallback(() => { gameCards(courseId).then(begin); }, [courseId, begin]);

  useEffect(() => {
    let alive = true;
    gameCards(courseId).then((cs) => alive && begin(cs));
    return () => { alive = false; };
  }, [courseId, begin]);

  const tap = (tile: Tile) => {
    if (matched.has(tile.pairId) || over) return;
    if (!picked || picked.side === tile.side) {
      setPicked(tile);
      return;
    }
    if (picked.pairId === tile.pairId) {
      const next = new Set(matched).add(tile.pairId);
      setMatched(next);
      setPicked(null);
      setScore((s) => s + 10);
      if (tiles && next.size === tiles.questions.length) {
        if (round >= ROUNDS) {
          // Speed bonus: up to 30 points for finishing all rounds within 90 seconds.
          const secs = (nowMs() - startedAt) / 1000;
          setScore((s) => s + Math.max(0, Math.round(30 - secs / 3)));
          setTimeout(() => setOver(true), 350);
        } else {
          setTimeout(() => deal(round + 1), 450);
        }
      }
    } else {
      setWrong(tile.key);
      setMisses((m) => m + 1);
      setScore((s) => Math.max(0, s - 3));
      setPicked(null);
      setTimeout(() => setWrong(null), 450);
    }
  };

  if (!tiles) return null;

  if (over) {
    return (
      <Screen>
        <GameOver game="pair-up" score={score} onAgain={start}>
          <T v="muted" style={{ textAlign: 'center' }}>{t('games.missCount', { count: misses })}</T>
        </GameOver>
      </Screen>
    );
  }

  const tileView = (tile: Tile) => {
    const done = matched.has(tile.pairId);
    const sel = picked?.key === tile.key;
    const bad = wrong === tile.key;
    return (
      <Pressable
        key={tile.key}
        onPress={() => tap(tile)}
        disabled={done}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.tile,
          {
            backgroundColor: done ? c.chip : sel ? c.primary : c.card,
            borderColor: bad ? c.danger : sel ? c.primary : c.border,
            opacity: done ? 0.35 : pressed ? 0.8 : 1,
          },
        ]}>
        <T v="small" numberOfLines={4} style={{ color: sel ? c.primaryText : c.text, fontSize: 13, lineHeight: 17 }}>
          {tile.text}
        </T>
      </Pressable>
    );
  };

  return (
    <Screen>
      <View style={styles.header}>
        <T v="small">{t('games.round', { n: round, total: ROUNDS })}</T>
        <T v="heading" style={{ color: c.primary }}>{score}</T>
      </View>
      <T v="small">{t('games.pair-up.prompt')}</T>
      <View style={styles.cols}>
        <View style={styles.col}>{tiles.questions.map(tileView)}</View>
        <View style={styles.col}>{tiles.answers.map(tileView)}</View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cols: { flexDirection: 'row', gap: Space.sm },
  col: { flex: 1, gap: Space.sm },
  tile: { minHeight: 76, borderWidth: 1.5, borderRadius: Radius.md, padding: Space.sm, justifyContent: 'center' },
});
