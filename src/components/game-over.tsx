import { router } from 'expo-router';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, T } from '@/components/ui';
import { Space, useColors } from '@/constants/theme';
import { GameId, saveScore } from '@/db/games';

/** End-of-game screen: score, best, play again. Saves the score once. */
export function GameOver({ game, score, unit, onAgain, children }: {
  game: GameId;
  score: number;
  unit?: string;
  onAgain: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const [result, setResult] = useState<{ best: number; isNew: boolean } | null>(null);

  // Save once per result (dev StrictMode runs effects twice; the 2nd run would say "not a new best").
  const saved = useRef<string | null>(null);
  useEffect(() => {
    const key = `${game}:${score}`;
    if (saved.current === key) return;
    saved.current = key;
    saveScore(game, score).then(setResult);
  }, [game, score]);

  return (
    <View style={{ gap: Space.md }}>
      <Card style={{ alignItems: 'center', gap: Space.sm, paddingVertical: Space.lg }}>
        <T v="small">{t('games.score')}</T>
        <T v="title" style={{ fontSize: 48, lineHeight: 56, color: c.primary }}>{score}{unit ? ` ${unit}` : ''}</T>
        {result && (
          <T v="body" style={{ color: result.isNew ? c.accent : c.muted, fontWeight: result.isNew ? '700' : '400' }}>
            {result.isNew ? `🏆 ${t('games.newBest')}` : t('games.best', { score: result.best })}
          </T>
        )}
      </Card>
      {children}
      <Button label={t('games.again')} onPress={onAgain} />
      <Button kind="ghost" label={t('games.back')} onPress={() => router.back()} />
    </View>
  );
}
