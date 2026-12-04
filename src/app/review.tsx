import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Grade } from 'ts-fsrs';

import { Button, Card, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { setTaskDone } from '@/db/exams';
import { Asset, getAsset } from '@/db/lectures';
import { HOT } from '@/lib/hot-topics';
import { cardHeat, dueCards, formatInterval, parseSource, previewIntervals, Rating, reviewCard, StudyCard, weakCards } from '@/db/study';

export default function Review() {
  const { courseId, lectureId, mode, taskId } = useLocalSearchParams<{
    courseId?: string;
    lectureId?: string;
    mode?: 'weak';
    taskId?: string;
  }>();
  const { t } = useTranslation();
  const c = useColors();
  const [queue, setQueue] = useState<StudyCard[] | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [doneCount, setDoneCount] = useState(0);

  useEffect(() => {
    (mode === 'weak' && courseId ? weakCards(courseId) : dueCards({ courseId, lectureId })).then(setQueue);
  }, [courseId, lectureId, mode]);

  const card = queue?.[0];
  const previews = useMemo(() => (card ? previewIntervals(card) : null), [card]);

  // ---------- "where was this taught?" ----------
  const source = useMemo(() => parseSource(card?.source ?? null), [card]);
  const [loadedAsset, setLoadedAsset] = useState<Asset | null>(null);
  const srcAsset = source && loadedAsset?.id === source.asset_id ? loadedAsset : null;
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  useEffect(() => {
    player.pause();
    if (source) getAsset(source.asset_id).then(setLoadedAsset);
  }, [source, player]);

  const mmss = (sec: number) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const sourceLabel = (() => {
    if (!source || !srcAsset) return null;
    if (srcAsset.kind === 'audio')
      return source.at_sec != null
        ? t('source.audioAt', { part: srcAsset.seq + 1, time: mmss(source.at_sec) })
        : t('source.audio', { part: srcAsset.seq + 1 });
    const name = srcAsset.name ?? t('source.slides');
    return source.page != null ? t('source.page', { name, page: source.page }) : t('source.file', { name });
  })();

  const openSource = async () => {
    if (!source || !srcAsset) return;
    if (srcAsset.kind === 'audio' && srcAsset.local_uri) {
      if (status.playing) return player.pause();
      player.replace({ uri: srcAsset.local_uri });
      // Start a few seconds early so the sentence isn't cut off.
      await player.seekTo(Math.max(0, (source.at_sec ?? 0) - 3));
      player.play();
      return;
    }
    router.push(`/lecture/${srcAsset.lecture_id}`);
  };

  // Finishing a session completes the study-plan task that opened it.
  useEffect(() => {
    if (taskId && queue && queue.length === 0 && doneCount > 0) setTaskDone(taskId, true);
  }, [taskId, queue, doneCount]);

  const rate = async (r: Grade) => {
    if (!card) return;
    player.pause();
    const updated = await reviewCard(card, r);
    setRevealed(false);
    setDoneCount((n) => n + 1);
    setQueue((q) => {
      const rest = (q ?? []).slice(1);
      // Cards due again within this session (e.g. "Forgot" → 1 min) go to the back.
      return new Date(updated.due).getTime() - Date.now() < 10 * 60 * 1000 ? [...rest, updated] : rest;
    });
  };

  if (!queue) return null;

  if (!card) {
    return (
      <Screen>
        <T v="title">{doneCount ? t('recall.doneTitle') : t('recall.nothingDue')}</T>
        <T v="muted">{doneCount ? t('recall.doneBody', { count: doneCount }) : t('recall.nothingDueBody')}</T>
        <Button label={t('common.back')} onPress={() => router.back()} />
      </Screen>
    );
  }

  const buttons: { r: Grade; label: string; color: string }[] = [
    { r: Rating.Again, label: t('recall.again'), color: c.danger },
    { r: Rating.Hard, label: t('recall.hard'), color: c.accent },
    { r: Rating.Good, label: t('recall.good'), color: c.primary },
    { r: Rating.Easy, label: t('recall.easy'), color: c.primary },
  ];

  return (
    <Screen>
      <T v="small">{t('recall.left', { count: queue.length })}</T>
      <Pressable onPress={() => setRevealed(true)} accessibilityRole="button" accessibilityHint={t('recall.tapToReveal')}>
        <Card style={styles.card}>
          {card.topic && (
            <T v="small" style={{ color: c.accent }}>
              {card.topic}{cardHeat(card) >= HOT ? `  ·  🔥 ${t('hot.often')}` : ''}
            </T>
          )}
          <T v="heading" style={styles.front}>{card.front}</T>
          {revealed ? (
            <>
              <View style={[styles.divider, { backgroundColor: c.border }]} />
              <T v="body">{card.back}</T>
              {sourceLabel && (
                <Pressable onPress={openSource} accessibilityRole="button" style={{ marginTop: Space.sm }}>
                  <T v="small" style={{ color: c.primary, fontWeight: '600' }}>
                    {srcAsset?.kind === 'audio' ? (status.playing ? '■ ' : '▶ ') : '📄 '}{sourceLabel}
                  </T>
                </Pressable>
              )}
            </>
          ) : (
            <T v="small" style={{ textAlign: 'center', marginTop: Space.lg }}>{t('recall.thinkFirst')}</T>
          )}
        </Card>
      </Pressable>

      {!revealed ? (
        <Button label={t('recall.show')} onPress={() => setRevealed(true)} />
      ) : (
        <>
          <T v="small" style={{ textAlign: 'center' }}>{t('recall.howWell')}</T>
          <View style={styles.row}>
            {buttons.map((b) => (
              <Pressable
                key={b.r}
                onPress={() => rate(b.r)}
                style={({ pressed }) => [styles.rateBtn, { borderColor: b.color, opacity: pressed ? 0.7 : 1 }]}>
                <T v="body" style={{ color: b.color, fontWeight: '700' }}>{b.label}</T>
                <T v="small">{previews && formatInterval(previews[b.r])}</T>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { minHeight: 260, padding: Space.lg, gap: Space.sm },
  front: { fontSize: 21, lineHeight: 29 },
  divider: { height: 1, marginVertical: Space.sm },
  row: { flexDirection: 'row', gap: Space.sm },
  rateBtn: { flex: 1, borderWidth: 1.5, borderRadius: Radius.md, paddingVertical: Space.sm, alignItems: 'center', gap: 2 },
});
