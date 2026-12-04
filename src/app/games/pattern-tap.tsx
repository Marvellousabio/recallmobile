import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GameOver } from '@/components/game-over';
import { Button, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { extendPattern, flashMs } from '@/lib/games';

const SIZE = 9; // 3 x 3

type Phase = 'ready' | 'show' | 'input' | 'over';

export default function PatternTap() {
  const { t } = useTranslation();
  const c = useColors();
  const [seq, setSeq] = useState<number[]>([]);
  const [phase, setPhase] = useState<Phase>('ready');
  const [lit, setLit] = useState<number | null>(null);
  const [pos, setPos] = useState(0);
  const [miss, setMiss] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);

  /** Plays the sequence, then hands over to the student. */
  const show = useCallback((s: number[]) => {
    clearTimers();
    setPhase('show');
    setPos(0);
    const ms = flashMs(s.length);
    s.forEach((tile, i) => {
      timers.current.push(setTimeout(() => setLit(tile), 600 + i * (ms + 150)));
      timers.current.push(setTimeout(() => setLit(null), 600 + i * (ms + 150) + ms));
    });
    timers.current.push(setTimeout(() => setPhase('input'), 600 + s.length * (ms + 150)));
  }, []);

  const start = () => {
    const s = extendPattern(extendPattern([], SIZE), SIZE); // start at length 2
    setSeq(s);
    setMiss(null);
    show(s);
  };

  const tap = (tile: number) => {
    if (phase !== 'input') return;
    setLit(tile);
    timers.current.push(setTimeout(() => setLit(null), 150));
    if (tile !== seq[pos]) {
      setMiss(tile);
      timers.current.push(setTimeout(() => setPhase('over'), 600));
      setPhase('show'); // lock input
      return;
    }
    if (pos + 1 === seq.length) {
      const s = extendPattern(seq, SIZE);
      setSeq(s);
      timers.current.push(setTimeout(() => show(s), 500));
      setPhase('show');
    } else {
      setPos(pos + 1);
    }
  };

  // Score = longest pattern repeated correctly.
  const reached = Math.max(0, seq.length - 1);

  if (phase === 'over') {
    return (
      <Screen>
        <GameOver game="pattern-tap" score={reached} unit={t('games.pattern-tap.unit')} onAgain={start} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false}>
      <View style={styles.header}>
        <T v="small">{t('games.pattern-tap.level', { n: seq.length })}</T>
        <T v="small" style={{ fontWeight: '700', color: phase === 'input' ? c.primary : c.muted }}>
          {phase === 'show' ? t('games.pattern-tap.watch') : phase === 'input' ? t('games.pattern-tap.yourTurn') : ''}
        </T>
      </View>

      <View style={styles.grid}>
        {Array.from({ length: SIZE }, (_, i) => (
          <Pressable
            key={i}
            onPress={() => tap(i)}
            accessibilityRole="button"
            accessibilityLabel={`${i + 1}`}
            style={[
              styles.cell,
              {
                backgroundColor: miss === i ? c.danger : lit === i ? c.accent : c.card,
                borderColor: lit === i ? c.accent : c.border,
              },
            ]}
          />
        ))}
      </View>

      {phase === 'ready' && (
        <View style={{ gap: Space.sm }}>
          <T v="muted" style={{ textAlign: 'center' }}>{t('games.pattern-tap.rules')}</T>
          <Button label={t('games.start')} onPress={start} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.md, justifyContent: 'center', marginVertical: Space.lg },
  cell: { width: '29%', aspectRatio: 1, borderWidth: 2, borderRadius: Radius.lg },
});
