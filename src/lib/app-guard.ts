import { requireOptionalNativeModule } from 'expo';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { kvGet, kvSet } from '@/db/kv';

/**
 * Android-only: per-app screen time and blocking distracting apps during focus.
 * Native code: modules/app-guard. Missing in Expo Go / iOS / web → `supported` is false.
 */

export type AppUsage = { packageName: string; label: string; ms: number };
export type BlockState = { active: boolean; untilMs: number; packages: string[]; attempts: number; lastBlocked: string | null };

type Native = {
  hasUsageAccess(): boolean;
  canDrawOverlays(): boolean;
  openUsageAccessSettings(): void;
  openOverlaySettings(): void;
  getUsage(startMs: number, endMs: number): Promise<AppUsage[]>;
  startBlocking(packages: string[], untilMs: number, returnUrl: string, title: string, body: string): void;
  stopBlocking(): void;
  getBlockState(): BlockState;
};

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('AppGuard') : null;

export const guardSupported = !!native;

export function permissions() {
  if (!native) return { usage: false, overlay: false };
  return { usage: native.hasUsageAccess(), overlay: native.canDrawOverlays() };
}

export const openUsageSettings = () => native?.openUsageAccessSettings();
export const openOverlaySettings = () => native?.openOverlaySettings();

export async function usageBetween(startMs: number, endMs: number): Promise<AppUsage[]> {
  if (!native || !native.hasUsageAccess()) return [];
  return native.getUsage(startMs, endMs);
}

/** Apps the student uses most often in the last week: the list to pick blocked apps from. */
export async function recentApps(now = Date.now()): Promise<AppUsage[]> {
  const own = (await usageBetween(now - 7 * 86_400_000, now)).filter((a) => !a.packageName.includes('recall'));
  return own.slice(0, 25);
}

/** Packages students most often want blocked; pre-selected when they're installed. */
export const COMMON_DISTRACTIONS = [
  'com.instagram.android',
  'com.zhiliaoapp.musically', // TikTok
  'com.ss.android.ugc.trill', // TikTok (some regions)
  'com.twitter.android', // X
  'com.facebook.katana',
  'com.snapchat.android',
  'com.whatsapp',
  'com.google.android.youtube',
  'com.facebook.orca',
  'org.telegram.messenger',
];

const KEY = 'guard.blocked';

export async function getBlockedList(): Promise<string[] | null> {
  const v = await kvGet(KEY);
  return v ? (JSON.parse(v) as string[]) : null;
}

export const setBlockedList = (pkgs: string[]) => kvSet(KEY, JSON.stringify(pkgs));

/** Starts blocking until `untilMs`; opening a blocked app shows /blocked over it. */
export async function startBlocking(untilMs: number, text: { title: string; body: string }): Promise<boolean> {
  if (!native) return false;
  const p = permissions();
  if (!p.usage || !p.overlay) return false;
  const list = (await getBlockedList()) ?? [];
  if (!list.length) return false;
  native.startBlocking(list, untilMs, Linking.createURL('/blocked'), text.title, text.body);
  return true;
}

export const stopBlocking = () => native?.stopBlocking();

export const blockState = (): BlockState | null => native?.getBlockState() ?? null;
