import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import { getCourse } from '@/db/repo';
import {
  addAsset,
  Asset,
  deleteAsset,
  formatBytes,
  formatDuration,
  getLecture,
  Lecture,
  listAssets,
  queueProcessing,
  updateLecture,
} from '@/db/lectures';
import { countCards, getStudyPack, listQuestions, Question, saveRecallDump, StudyPack } from '@/db/study';
import { Announcement, listAnnouncements, listLiveNotes, LiveNote, setAnnouncementStatus } from '@/db/live';
import { useAnswerRecorder } from '@/hooks/use-answer-recorder';
import { explainChunk, LIVE_SEGMENT_MS } from '@/lib/live';
import { useLectureRecorder } from '@/hooks/use-lecture-recorder';
import { gradeRecall, GradeResult, RecallGrade } from '@/lib/grade';
import { scheduleQuickRecall } from '@/lib/reminders';
import { ensureLocalFiles } from '@/lib/sync';
import { useSync } from '@/state/sync';

export default function LectureCapture() {
  const { id, recall } = useLocalSearchParams<{ id: string; recall?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const { aiTick } = useSync();
  const [pack, setPack] = useState<StudyPack | null>(null);
  const [cardCount, setCardCount] = useState(0);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [dump, setDump] = useState('');
  const [dumpSaved, setDumpSaved] = useState(false);
  const answerRec = useAnswerRecorder();
  const [grading, setGrading] = useState(false);
  const [grade, setGrade] = useState<RecallGrade | null>(null);
  const [gradeMsg, setGradeMsg] = useState<string | null>(null);

  useEffect(() => {
    getStudyPack(id).then(setPack);
    countCards(id).then(setCardCount);
    listQuestions(id).then(setQuestions);
  }, [id, aiTick]);
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [courseCode, setCourseCode] = useState('');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const loaded = useRef(false);

  const reloadAssets = useCallback(() => {
    listAssets(id).then(setAssets);
  }, [id]);

  useEffect(() => {
    (async () => {
      const l = await getLecture(id);
      if (!l) return;
      setLecture(l);
      setTitle(l.title ?? '');
      setNotes(l.notes ?? '');
      setDump(l.recall_dump ?? '');
      const code = (await getCourse(l.course_id))?.code ?? '';
      setCourseCode(code);
      if (l.kind !== 'past_paper') scheduleQuickRecall(id, code).catch(() => {});
      reloadAssets();
      loaded.current = true;
      // Files recorded on another phone download when the lecture is opened.
      ensureLocalFiles(id).then((n) => n > 0 && reloadAssets()).catch(() => {});
    })();
  }, [id, reloadAssets]);

  // Autosave title + notes (debounced) — no save button to forget.
  useEffect(() => {
    if (!loaded.current) return;
    const h = setTimeout(() => updateLecture(id, { title: title.trim() || null, notes: notes.trim() || null }), 600);
    return () => clearTimeout(h);
  }, [id, title, notes]);

  // ---------- live explanations while recording ----------
  const [liveOn, setLiveOn] = useState(false);
  const liveRef = useRef(false);
  useEffect(() => { liveRef.current = liveOn; }, [liveOn]);
  const [liveNotes, setLiveNotes] = useState<LiveNote[]>([]);
  const liveNotesRef = useRef<LiveNote[]>([]);
  useEffect(() => { liveNotesRef.current = liveNotes; }, [liveNotes]);
  const [liveMsg, setLiveMsg] = useState<string | null>(null);
  const [anns, setAnns] = useState<Announcement[]>([]);

  const reloadLive = useCallback(() => {
    listLiveNotes(id).then(setLiveNotes);
    listAnnouncements({ lectureId: id, status: 'new' }).then(setAnns);
  }, [id]);
  useEffect(() => { reloadLive(); }, [reloadLive, aiTick]);

  const onSegmentSaved = useCallback((a: Asset) => {
    reloadAssets();
    queueProcessing(id);
    if (!liveRef.current || a.kind !== 'audio') return;
    setLiveMsg(t('live.thinking'));
    explainChunk(id, a.local_uri, liveNotesRef.current.map((n) => n.explanation))
      .then((r) => { setLiveMsg(r === 'ok' || r === 'empty' ? null : t(`live.${r}`)); reloadLive(); })
      .catch(() => setLiveMsg(t('live.error')));
  }, [id, reloadAssets, reloadLive, t]);

  const rec = useLectureRecorder(id, onSegmentSaved, liveOn ? LIVE_SEGMENT_MS : undefined);

  const addAnnouncement = async (a: Announcement) => {
    await setAnnouncementStatus(a.id, 'added');
    reloadLive();
    router.push({ pathname: '/exam/new', params: { courseId: a.course_id, kind: a.kind, date: a.due_date ?? '', title: a.detail.slice(0, 60) } });
  };
  const dismissAnnouncement = async (a: Announcement) => {
    await setAnnouncementStatus(a.id, 'dismissed');
    reloadLive();
  };

  usePreventRemove(rec.phase === 'recording' || rec.phase === 'paused', () => {
    Alert.alert(t('lecture.recording'), t('lecture.stop') + '?', [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('lecture.stop'), onPress: () => rec.stop() },
    ]);
  });

  // ---------- playback ----------
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const togglePlay = (a: Asset) => {
    if (playingId === a.id && status.playing) {
      player.pause();
      return;
    }
    if (playingId !== a.id) {
      player.replace({ uri: a.local_uri });
      setPlayingId(a.id);
    }
    player.play();
  };

  // ---------- slides & photos ----------
  const addFiles = async (kind: 'slide' | 'photo', items: { uri: string; name?: string | null; mimeType?: string | null }[]) => {
    for (const it of items) await addAsset(id, kind, it.uri, { name: it.name, mime: it.mimeType });
    reloadAssets();
    queueProcessing(id);
  };

  const pickSlides = async () => {
    const r = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/*'],
      multiple: true,
      copyToCacheDirectory: true,
    });
    if (!r.canceled) addFiles('slide', r.assets);
  };

  const takePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return Alert.alert(t('lecture.cameraDenied'));
    const r = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (!r.canceled) addFiles('photo', r.assets.map((a) => ({ uri: a.uri, name: a.fileName ?? 'board.jpg', mimeType: a.mimeType })));
  };

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.6 });
    if (!r.canceled) addFiles('photo', r.assets.map((a) => ({ uri: a.uri, name: a.fileName ?? 'photo.jpg', mimeType: a.mimeType })));
  };

  const confirmDelete = (a: Asset) =>
    Alert.alert(t('lecture.deleteAsset'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: async () => {
          if (playingId === a.id) player.pause();
          await deleteAsset(a);
          reloadAssets();
        },
      },
    ]);

  const runGrade = async (answer: { text: string } | { audioUri: string }) => {
    setGrading(true);
    setGradeMsg(null);
    const r: GradeResult = await gradeRecall(id, answer).catch((): GradeResult => ({ ok: false, reason: 'error' }));
    setGrading(false);
    if (!r.ok) { setGradeMsg(t(`grade.${r.reason}`)); return; }
    setGrade(r.grade);
    if ('audioUri' in answer && r.grade.transcript) {
      const text = dump.trim() ? `${dump.trim()}\n${r.grade.transcript}` : r.grade.transcript;
      setDump(text);
      await saveRecallDump(id, text);
      setDumpSaved(true);
    }
  };

  const toggleVoice = async () => {
    if (!answerRec.recording) {
      if (!(await answerRec.start())) setGradeMsg(t('grade.mic'));
      return;
    }
    const uri = await answerRec.stop();
    if (uri) await runGrade({ audioUri: uri });
  };

  if (!lecture) return null;

  const audio = assets.filter((a) => a.kind === 'audio');
  const files = assets.filter((a) => a.kind !== 'audio');
  const live = rec.phase !== 'idle';
  const isPast = lecture.kind === 'past_paper';
  const dateLabel = new Date(`${lecture.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });

  return (
    <Screen>
      <Stack.Screen options={{ title: courseCode }} />
      <T v="small">{dateLabel}</T>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={t('lecture.titlePh')}
        placeholderTextColor={c.muted}
        style={[styles.titleInput, { color: c.text }]}
      />

      {/* Tests/exams/assignments the lecturer announced */}
      {anns.map((a) => (
        <Card key={a.id} style={{ gap: Space.sm, borderColor: c.accent }}>
          <T v="heading" style={{ color: c.accent }}>{t(`live.ann_${a.kind}`)}</T>
          <T v="body">{a.detail}</T>
          {a.due_date && <T v="small">{new Date(`${a.due_date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}</T>}
          <View style={{ flexDirection: 'row', gap: Space.sm }}>
            {a.kind !== 'assignment' && <Button label={t('live.addToCalendar')} onPress={() => addAnnouncement(a)} style={{ flex: 1 }} />}
            <Button kind="ghost" label={a.kind === 'assignment' ? t('live.gotIt') : t('live.dismiss')} onPress={() => dismissAnnouncement(a)} style={{ flex: 1 }} />
          </View>
        </Card>
      ))}

      {/* Quick recall — free recall before re-reading is the strongest memory boost */}
      {!isPast && (recall === '1' || (!live && audio.length + files.length > 0)) && (
        <Card style={{ gap: Space.sm, borderColor: recall === '1' ? c.accent : c.border }}>
          <T v="heading">{t('recall.quickTitle')}</T>
          <T v="small">{t('recall.quickBody')}</T>
          <TextInput
            value={dump}
            onChangeText={(v) => { setDump(v); setDumpSaved(false); }}
            placeholder={t('recall.quickPh')}
            placeholderTextColor={c.muted}
            multiline
            textAlignVertical="top"
            style={[styles.notes, { minHeight: 110, color: c.text, borderColor: c.border, backgroundColor: c.bg }]}
          />
          <Button
            label={dumpSaved ? '✓' : t('common.save')}
            disabled={!dump.trim() || dumpSaved}
            onPress={async () => { await saveRecallDump(id, dump.trim()); setDumpSaved(true); }}
          />
          {pack && (
            <View style={{ flexDirection: 'row', gap: Space.sm }}>
              <Button
                kind="ghost"
                label={answerRec.recording ? t('grade.stop') : t('grade.speak')}
                disabled={grading}
                onPress={toggleVoice}
                style={{ flex: 1 }}
              />
              <Button
                kind="ghost"
                label={grading ? t('grade.checking') : t('grade.check')}
                disabled={grading || answerRec.recording || !dump.trim()}
                onPress={() => runGrade({ text: dump.trim() })}
                style={{ flex: 1 }}
              />
            </View>
          )}
          {gradeMsg && <T v="small">{gradeMsg}</T>}
          {grade && (
            <View style={{ gap: Space.sm }}>
              <T v="heading" style={{ color: grade.score >= 70 ? c.primary : c.accent }}>{t('grade.score', { score: grade.score })}</T>
              <T v="body">{grade.feedback}</T>
              {grade.covered.map((k, i) => <T key={`c${i}`} v="small">✓ {k}</T>)}
              {grade.missed.map((k, i) => <T key={`m${i}`} v="small">✗ {k}</T>)}
            </View>
          )}
        </Card>
      )}

      {/* AI study pack */}
      {isPast && pack ? (
        <Card style={{ gap: Space.sm }}>
          <T v="heading">{t('past.topics')}</T>
          <T v="body">{pack.summary}</T>
          {pack.key_points.map((k, i) => <T key={i} v="body">• {k}</T>)}
          {questions.length > 0 && (
            <Button
              label={t('past.practice', { count: questions.length })}
              onPress={() => router.push({ pathname: '/quiz', params: { lectureId: id } })}
              style={{ marginTop: Space.sm }}
            />
          )}
        </Card>
      ) : pack ? (
        <Card style={{ gap: Space.sm }}>
          <T v="heading">{t('ai.summary')}</T>
          <T v="body">{pack.summary}</T>
          {pack.emphasised.length > 0 && (
            <>
              <T v="heading" style={{ color: c.accent }}>{t('ai.emphasised')}</T>
              {pack.emphasised.map((e, i) => <T key={i} v="body">⚑ {e}</T>)}
            </>
          )}
          <T v="heading">{t('ai.keyPoints')}</T>
          {pack.key_points.map((k, i) => <T key={i} v="body">• {k}</T>)}
          {cardCount > 0 && (
            <Button
              label={t('ai.studyCards', { count: cardCount })}
              onPress={() => router.push({ pathname: '/review', params: { lectureId: id } })}
              style={{ marginTop: Space.sm }}
            />
          )}
          {questions.length > 0 && (
            <Button
              kind="ghost"
              label={t('ai.questionsReady', { count: questions.length })}
              onPress={() => router.push({ pathname: '/quiz', params: { lectureId: id } })}
            />
          )}
        </Card>
      ) : lecture.status === 'processing' ? (
        <Card><T v="muted">{t('ai.processing')}</T></Card>
      ) : lecture.status === 'quota' ? (
        <Card style={{ gap: Space.sm }}>
          <T v="muted">{t('premium.quotaLecture')}</T>
          <Button label={t('premium.see')} onPress={() => router.push('/premium')} />
        </Card>
      ) : lecture.status === 'failed' ? (
        <Card><T v="muted" style={{ color: c.danger }}>{t('ai.failed')}</T></Card>
      ) : null}

      {isPast && <T v="muted">{t('past.howTo')}</T>}

      {/* Live explanations, newest first */}
      {!isPast && liveNotes.length > 0 && (
        <Card style={{ gap: Space.md }}>
          <T v="heading">{t('live.title')}</T>
          {[...liveNotes].reverse().map((n) => (
            <View key={n.id} style={{ gap: Space.sm }}>
              <T v="small">{new Date(n.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</T>
              <T v="body">{n.explanation}</T>
              {n.terms.map((tm, i) => (
                <T key={i} v="small"><T v="small" style={{ fontWeight: '700' }}>{tm.term}</T>: {tm.meaning}</T>
              ))}
            </View>
          ))}
        </Card>
      )}

      {/* Recorder */}
      {!isPast && (
      <Card style={{ alignItems: 'center', gap: Space.md, paddingVertical: Space.lg }}>
        <View style={[styles.recDot, { backgroundColor: rec.phase === 'recording' ? c.danger : c.border }]} />
        <T v="title" style={{ fontVariant: ['tabular-nums'] }}>{formatDuration(rec.elapsedMs)}</T>
        <T v="small">
          {rec.phase === 'recording' ? t('lecture.recording') : rec.phase === 'paused' ? t('lecture.paused') : rec.phase === 'saving' ? t('lecture.saving') : t('lecture.recordHint')}
        </T>
        {rec.error === 'permission' && <T v="small" style={{ color: c.danger, textAlign: 'center' }}>{t('lecture.micDenied')}</T>}
        {rec.error === 'segment' && <T v="small" style={{ color: c.danger, textAlign: 'center' }}>{t('lecture.segmentError')}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md, alignSelf: 'stretch' }}>
          <View style={{ flex: 1 }}>
            <T v="body">{t('live.toggle')}</T>
            <T v="small">{t('live.hint')}</T>
          </View>
          <Switch value={liveOn} onValueChange={setLiveOn} trackColor={{ true: c.primary }} />
        </View>
        {liveMsg && <T v="small" style={{ textAlign: 'center' }}>{liveMsg}</T>}
        {!live ? (
          <Button label={t('lecture.record')} onPress={rec.start} style={{ alignSelf: 'stretch' }} />
        ) : (
          <View style={{ flexDirection: 'row', gap: Space.sm, alignSelf: 'stretch' }}>
            <Button
              kind="ghost"
              label={rec.phase === 'paused' ? t('lecture.resume') : t('lecture.pause')}
              onPress={rec.phase === 'paused' ? rec.resume : rec.pause}
              disabled={rec.phase === 'saving'}
              style={{ flex: 1 }}
            />
            <Button label={t('lecture.stop')} onPress={rec.stop} disabled={rec.phase === 'saving'} style={{ flex: 1 }} />
          </View>
        )}
      </Card>
      )}

      {audio.length > 0 && (
        <>
          <T v="heading">{t('lecture.recordings')}</T>
          {audio.map((a, i) => {
            const isCur = playingId === a.id;
            return (
              <Card key={a.id} onPress={() => togglePlay(a)} style={styles.row}>
                <View style={[styles.playBtn, { backgroundColor: c.primary }]}>
                  <T style={{ color: c.primaryText, fontSize: 14 }}>{isCur && status.playing ? '❚❚' : '▶'}</T>
                </View>
                <View style={{ flex: 1 }}>
                  <T v="body">{t('lecture.part', { n: i + 1 })}</T>
                  <T v="small">
                    {isCur && status.duration ? `${formatDuration(status.currentTime * 1000)} / ` : ''}
                    {formatDuration(a.duration_ms ?? 0)} · {formatBytes(a.size_bytes)}
                  </T>
                </View>
                <Pressable hitSlop={12} onPress={() => confirmDelete(a)}>
                  <T v="small">✕</T>
                </Pressable>
              </Card>
            );
          })}
        </>
      )}

      {/* Slides & photos */}
      <T v="heading">{t('lecture.slides')}</T>
      <View style={styles.thumbs}>
        {files.map((a) => (
          <Pressable key={a.id} onLongPress={() => confirmDelete(a)} onPress={() => confirmDelete(a)}>
            {a.kind === 'photo' || a.mime?.startsWith('image/') ? (
              <Image source={{ uri: a.local_uri }} style={[styles.thumb, { borderColor: c.border }]} contentFit="cover" />
            ) : (
              <View style={[styles.thumb, styles.docThumb, { borderColor: c.border, backgroundColor: c.card }]}>
                <T v="heading" style={{ color: c.accent }}>{(a.name?.split('.').pop() ?? 'DOC').toUpperCase()}</T>
                <T v="small" numberOfLines={2} style={{ textAlign: 'center' }}>{a.name}</T>
              </View>
            )}
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: Space.sm }}>
        <Button kind="ghost" label={t('lecture.takePhoto')} onPress={takePhoto} style={{ flex: 1, paddingHorizontal: Space.sm }} />
        <Button kind="ghost" label={t('lecture.pickPhoto')} onPress={pickPhoto} style={{ flex: 1, paddingHorizontal: Space.sm }} />
      </View>
      <Button kind="ghost" label={t('lecture.addSlides')} onPress={pickSlides} />

      {/* Notes */}
      <T v="heading">{t('lecture.notes')}</T>
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder={t('lecture.notesPh')}
        placeholderTextColor={c.muted}
        multiline
        textAlignVertical="top"
        style={[styles.notes, { color: c.text, borderColor: c.border, backgroundColor: c.card }]}
      />

      {assets.length > 0 && <T v="small" style={{ textAlign: 'center' }}>✓ {t('lecture.saved')} · {t('lecture.queued')}</T>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleInput: { fontSize: 22, fontWeight: '600', paddingVertical: Space.xs },
  recDot: { width: 14, height: 14, borderRadius: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md },
  playBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm },
  thumb: { width: 96, height: 96, borderRadius: Radius.sm, borderWidth: 1 },
  docThumb: { alignItems: 'center', justifyContent: 'center', padding: Space.xs, gap: 2 },
  notes: { minHeight: 140, borderWidth: 1, borderRadius: Radius.sm, padding: Space.md, fontSize: 16 },
});
