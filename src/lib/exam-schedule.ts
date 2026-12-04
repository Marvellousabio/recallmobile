/**
 * Exam-aware scheduling. FSRS happily pushes a card weeks out; if an exam sits
 * in between, the student would walk in without seeing it again. We pull such
 * cards into the final stretch before the exam so every card is reviewed once
 * in the last few days.
 */

const DAY = 86_400_000;
/** Reviews land in this window before the exam starts. */
export const EXAM_WINDOW_DAYS = 3;
/** Never schedule closer than this to the exam itself. */
const EXAM_BUFFER_MS = 12 * 3_600_000;

/** Stable 0..1 hash so cards spread across the window without randomness. */
function spread(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Returns `due`, or an earlier date inside the pre-exam window when `due`
 * would otherwise skip past the exam. `examAt` is the exam start.
 */
export function capForExam(due: Date, examAt: Date | null | undefined, now: Date, seed = ''): Date {
  if (!examAt) return due;
  const latest = examAt.getTime() - EXAM_BUFFER_MS;
  if (latest <= now.getTime()) return due; // exam is too close/past: leave FSRS alone
  if (due.getTime() <= latest) return due; // already reviewed before the exam
  const start = Math.max(now.getTime(), examAt.getTime() - EXAM_WINDOW_DAYS * DAY);
  return new Date(start + (latest - start) * spread(seed));
}

/** Allowed retention targets in settings (FSRS `request_retention`). */
export const RETENTION_OPTIONS = [0.85, 0.9, 0.95] as const;
export const DEFAULT_RETENTION = 0.9;

export function clampRetention(v: number | null | undefined): number {
  if (v == null || !Number.isFinite(v)) return DEFAULT_RETENTION;
  return Math.min(0.97, Math.max(0.8, v));
}
