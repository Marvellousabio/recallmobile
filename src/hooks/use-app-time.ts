import { useEffect } from 'react';
import { AppState } from 'react-native';

import { addAppTime } from '@/db/focus';

/** Records how long Recall is open each day (foreground time only). */
export function useAppTimeTracker(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let since: number | null = AppState.currentState === 'active' ? Date.now() : null;
    const flush = () => {
      if (since != null) addAppTime(since, Date.now()).catch(() => {});
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        since = Date.now();
      } else {
        flush();
        since = null;
      }
    });
    // Save every minute too, so a crash or kill loses at most a minute.
    const iv = setInterval(() => {
      if (since == null) return;
      const n = Date.now();
      addAppTime(since, n).catch(() => {});
      since = n;
    }, 60_000);
    return () => {
      flush();
      sub.remove();
      clearInterval(iv);
    };
  }, [enabled]);
}
