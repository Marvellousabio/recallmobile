import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Chip, Screen, T } from '@/components/ui';
import { Radius, Space, useColors } from '@/constants/theme';
import {
  AppUsage,
  blockState,
  BlockState,
  COMMON_DISTRACTIONS,
  getBlockedList,
  guardSupported,
  openOverlaySettings,
  openUsageSettings,
  permissions,
  recentApps,
  setBlockedList,
  startBlocking,
  stopBlocking,
  usageBetween,
} from '@/lib/app-guard';
import { formatMinutes } from '@/lib/habits';

const BLOCK_FOR = [30, 60, 120];
const nowMs = () => Date.now();

/** Phone screen time per app + choosing and blocking distracting apps (Android). */
export default function ScreenTime() {
  const { t } = useTranslation();
  const c = useColors();
  const [perm, setPerm] = useState(permissions());
  const [range, setRange] = useState<'today' | 'week'>('today');
  const [usage, setUsage] = useState<AppUsage[]>([]);
  const [apps, setApps] = useState<AppUsage[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [state, setState] = useState<BlockState | null>(blockState());

  const refresh = useCallback(async () => {
    const p = permissions();
    setPerm(p);
    setState(blockState());
    if (!p.usage) return;
    const now = nowMs();
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    setUsage(await usageBetween(range === 'today' ? midnight.getTime() : now - 7 * 86_400_000, now));
    const recent = await recentApps(now);
    setApps(recent);
    const saved = await getBlockedList();
    // First time: pre-select the usual distractions the student actually has.
    setBlocked(saved ?? recent.filter((a) => COMMON_DISTRACTIONS.includes(a.packageName)).map((a) => a.packageName));
  }, [range]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  // Coming back from Android Settings after granting a permission.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  if (!guardSupported) {
    return (
      <Screen>
        <T v="title">{t('guard.title')}</T>
        <Card><T v="muted">{t('guard.unsupported')}</T></Card>
      </Screen>
    );
  }

  const toggle = async (pkg: string) => {
    const next = blocked.includes(pkg) ? blocked.filter((p) => p !== pkg) : [...blocked, pkg];
    setBlocked(next);
    await setBlockedList(next);
  };

  const blockNow = async (min: number) => {
    await setBlockedList(blocked);
    await startBlocking(nowMs() + min * 60_000, { title: t('guard.notifTitle'), body: t('guard.notifBody') });
    setState(blockState());
  };

  const total = usage.reduce((n, a) => n + a.ms, 0);
  const max = Math.max(1, ...usage.map((a) => a.ms));
  const ready = perm.usage && perm.overlay;

  return (
    <Screen>
      <T v="title">{t('guard.title')}</T>
      <T v="muted">{t('guard.intro')}</T>

      {/* Setup */}
      {!ready && (
        <Card style={{ gap: Space.md }}>
          <T v="heading">{t('guard.setupTitle')}</T>
          <Step done={perm.usage} n={1} title={t('guard.step1')} body={t('guard.step1Body')} action={t('guard.allow')} onPress={openUsageSettings} />
          <Step done={perm.overlay} n={2} title={t('guard.step2')} body={t('guard.step2Body')} action={t('guard.allow')} onPress={openOverlaySettings} />
          <T v="small">{t('guard.privacy')}</T>
        </Card>
      )}

      {/* Active block */}
      {state?.active && (
        <Card style={{ gap: Space.sm, borderColor: c.primary }}>
          <T v="heading">🛡 {t('guard.activeTitle')}</T>
          <T v="body">{t('guard.activeUntil', { time: new Date(state.untilMs).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) })}</T>
          {state.attempts > 0 && <T v="small" style={{ color: c.accent }}>{t('guard.attempts', { count: state.attempts })}</T>}
          <Button kind="ghost" label={t('guard.stop')} onPress={() => { stopBlocking(); setState(blockState()); }} />
        </Card>
      )}

      {/* Screen time */}
      {perm.usage && (
        <Card style={{ gap: Space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
            <T v="heading" style={{ flex: 1 }}>📱 {t('guard.usageTitle')}</T>
            <Chip label={t('guard.today')} selected={range === 'today'} onPress={() => setRange('today')} />
            <Chip label={t('guard.week')} selected={range === 'week'} onPress={() => setRange('week')} />
          </View>
          <T v="title">{formatMinutes(total / 1000)}</T>
          {usage.slice(0, 10).map((a) => (
            <View key={a.packageName} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row' }}>
                <T v="body" style={{ flex: 1 }} numberOfLines={1}>
                  {blocked.includes(a.packageName) ? '🚫 ' : ''}{a.label}
                </T>
                <T v="small">{formatMinutes(a.ms / 1000)}</T>
              </View>
              <View style={[styles.track, { backgroundColor: c.chip }]}>
                <View style={{ width: `${(a.ms / max) * 100}%`, height: 6, borderRadius: 3, backgroundColor: blocked.includes(a.packageName) ? c.danger : c.primary }} />
              </View>
            </View>
          ))}
          {usage.length === 0 && <T v="small">{t('guard.noUsage')}</T>}
        </Card>
      )}

      {/* Choose apps to block */}
      {perm.usage && apps.length > 0 && (
        <Card style={{ gap: Space.sm }}>
          <T v="heading">{t('guard.chooseTitle')}</T>
          <T v="small">{t('guard.chooseBody')}</T>
          {apps.map((a) => {
            const on = blocked.includes(a.packageName);
            return (
              <Pressable key={a.packageName} onPress={() => toggle(a.packageName)} style={styles.row} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <View style={[styles.box, { borderColor: on ? c.danger : c.border, backgroundColor: on ? c.danger : 'transparent' }]}>
                  <T style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{on ? '✓' : ''}</T>
                </View>
                <T v="body" style={{ flex: 1 }}>{a.label}</T>
              </Pressable>
            );
          })}
        </Card>
      )}

      {/* Block now */}
      {ready && !state?.active && (
        <Card style={{ gap: Space.sm }}>
          <T v="heading">{t('guard.blockNowTitle')}</T>
          <T v="small">{t('guard.blockNowBody')}</T>
          <View style={{ flexDirection: 'row', gap: Space.sm }}>
            {BLOCK_FOR.map((m) => (
              <Button key={m} label={formatMinutes(m * 60)} onPress={() => blockNow(m)} disabled={!blocked.length} style={{ flex: 1 }} />
            ))}
          </View>
        </Card>
      )}
    </Screen>
  );
}

function Step({ done, n, title, body, action, onPress }: { done: boolean; n: number; title: string; body: string; action: string; onPress: () => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: Space.md }}>
      <View style={[styles.step, { backgroundColor: done ? c.primary : c.chip }]}>
        <T style={{ color: done ? c.primaryText : c.text, fontWeight: '700' }}>{done ? '✓' : n}</T>
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <T v="body" style={{ fontWeight: '600' }}>{title}</T>
        <T v="small">{body}</T>
        {!done && <Button kind="ghost" label={action} onPress={onPress} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Space.md, paddingVertical: 4 },
  box: { width: 24, height: 24, borderRadius: Radius.sm, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  step: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
