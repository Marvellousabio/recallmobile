import { File } from 'expo-file-system';
import * as Network from 'expo-network';

import { addAnnouncements, addLiveNote, RawAnnouncement } from '@/db/live';
import { isQuotaError } from '@/lib/billing';
import { supabase } from '@/lib/supabase';

/** Segment length while live explanations are on: short enough to keep up with the class. */
export const LIVE_SEGMENT_MS = 2 * 60 * 1000;

export type LiveResult = 'ok' | 'empty' | 'offline' | 'signed-out' | 'quota' | 'error';

/**
 * Sends one recorded chunk for a live explanation and stores the result.
 * The full recording is still processed after class as usual; this is extra.
 */
export async function explainChunk(lectureId: string, audioUri: string, previous: string[]): Promise<LiveResult> {
  if (!supabase) return 'signed-out';
  const { data } = await supabase.auth.getSession();
  if (!data.session) return 'signed-out';
  const net = await Network.getNetworkStateAsync();
  if (!net.isConnected || net.isInternetReachable === false) return 'offline';

  const audio_base64 = await new File(audioUri).base64();
  const { data: res, error } = await supabase.functions.invoke('live-explain', {
    body: { lecture_id: lectureId, audio_base64, mime: 'audio/mp4', previous: previous.slice(-3) },
  });
  if (isQuotaError(error)) return 'quota';
  if (error || typeof res?.explanation !== 'string') return 'error';
  if (!res.explanation.trim()) return 'empty';
  await addLiveNote(lectureId, { transcript: res.transcript ?? '', explanation: res.explanation, terms: res.terms ?? [] });
  await addAnnouncements(lectureId, (res.announcements ?? []) as RawAnnouncement[]);
  return 'ok';
}
