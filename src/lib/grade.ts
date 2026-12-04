import { File } from 'expo-file-system';
import * as Network from 'expo-network';

import { newId } from '@/db';
import { isQuotaError } from '@/lib/billing';
import { supabase } from '@/lib/supabase';

export type RecallGrade = {
  transcript: string;
  score: number;
  covered: string[];
  missed: string[];
  feedback: string;
};

export type GradeResult =
  | { ok: true; grade: RecallGrade }
  | { ok: false; reason: 'offline' | 'signed-out' | 'quota' | 'not-ready' | 'error' };

/**
 * AI-grades a free-recall answer against the lecture's key points.
 * Pass typed text, or the uri of a short voice recording.
 */
export async function gradeRecall(lectureId: string, answer: { text: string } | { audioUri: string }): Promise<GradeResult> {
  if (!supabase) return { ok: false, reason: 'signed-out' };
  const { data } = await supabase.auth.getSession();
  if (!data.session) return { ok: false, reason: 'signed-out' };
  const net = await Network.getNetworkStateAsync();
  if (!net.isConnected || net.isInternetReachable === false) return { ok: false, reason: 'offline' };

  const body: Record<string, string> = { lecture_id: lectureId, ref: newId() };
  if ('text' in answer) body.text = answer.text;
  else {
    body.audio_base64 = await new File(answer.audioUri).base64();
    body.mime = 'audio/mp4';
  }
  const { data: res, error } = await supabase.functions.invoke('grade-recall', { body });
  if (isQuotaError(error)) return { ok: false, reason: 'quota' };
  if ((error as { context?: { status?: number } } | null)?.context?.status === 409) return { ok: false, reason: 'not-ready' };
  if (error || typeof res?.score !== 'number') return { ok: false, reason: 'error' };
  return { ok: true, grade: res as RecallGrade };
}
