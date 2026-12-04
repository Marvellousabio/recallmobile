import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Screen, T } from '@/components/ui';
import { Space, useColors } from '@/constants/theme';
import { blockState } from '@/lib/app-guard';

/** Shown when the student opens an app they blocked for this focus time. */
export default function Blocked() {
  const { blocked, app } = useLocalSearchParams<{ blocked?: string; app?: string }>();
  const { t } = useTranslation();
  const c = useColors();
  const state = useMemo(() => blockState(), []);
  const until = state?.active ? new Date(state.untilMs).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : null;
  const name = app || blocked || '';

  const back = () => (router.canGoBack() ? router.back() : router.replace('/focus'));

  return (
    <Screen scroll={false}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: Space.md }}>
        <T style={{ fontSize: 64 }}>🛑</T>
        <T v="title" style={{ textAlign: 'center' }}>{t('guard.blockedTitle')}</T>
        <T v="body" style={{ textAlign: 'center' }}>
          {until ? t('guard.blockedUntil', { app: name, time: until }) : t('guard.blockedNow', { app: name })}
        </T>
        <T v="muted" style={{ textAlign: 'center' }}>{t('guard.blockedNudge')}</T>
        {state && state.attempts > 1 && (
          <T v="small" style={{ color: c.accent }}>{t('guard.attempts', { count: state.attempts })}</T>
        )}
      </View>
      <Button label={t('guard.backToFocus')} onPress={back} />
    </Screen>
  );
}
