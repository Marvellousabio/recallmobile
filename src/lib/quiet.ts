/**
 * Quiet hours: times the student is busy (work, fellowship, sleep) when the app
 * must not send its own reminders. Pure logic only, so it can be unit-tested.
 */

export type QuietBlock = {
  id: string;
  label: string;
  /** 0 = Sunday … 6 = Saturday: the day the block STARTS. */
  days: number[];
  /** Minutes after midnight. If end <= start the block runs past midnight. */
  start_min: number;
  end_min: number;
};

const DAY = 24 * 60;

/** Minutes since midnight, local time. */
const minOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * If `at` falls inside a block, return when that block ends; otherwise null.
 * Checks blocks that started today and ones that started yesterday and run past midnight.
 */
function quietUntil(at: Date, blocks: QuietBlock[]): Date | null {
  const m = minOfDay(at);
  const today = at.getDay();
  const yesterday = (today + 6) % 7;
  let latest: Date | null = null;
  for (const b of blocks) {
    const overnight = b.end_min <= b.start_min;
    const len = overnight ? b.end_min + DAY - b.start_min : b.end_min - b.start_min;
    // Started today?
    let startOffset: number | null = null;
    if (b.days.includes(today) && m >= b.start_min && m < b.start_min + len) startOffset = b.start_min;
    // Started yesterday and still running?
    else if (overnight && b.days.includes(yesterday) && m < b.end_min) startOffset = b.start_min - DAY;
    if (startOffset == null) continue;
    const end = new Date(at);
    end.setHours(0, 0, 0, 0);
    end.setMinutes(startOffset + len);
    if (!latest || end > latest) latest = end;
  }
  return latest;
}

/**
 * The first moment at or after `at` that is outside every quiet block.
 * Back-to-back blocks (work then fellowship) are skipped together.
 */
export function outsideQuiet(at: Date, blocks: QuietBlock[]): Date {
  let t = new Date(at);
  for (let i = 0; i < 20; i++) {
    const until = quietUntil(t, blocks);
    if (!until) return t;
    t = until;
  }
  return t; // blocks cover the whole week: give up and keep the last time
}

/** "Mon–Fri" style label is done in the UI; this checks a block is usable. */
export const validBlock = (b: Pick<QuietBlock, 'days' | 'start_min' | 'end_min'>) =>
  b.days.length > 0 && b.start_min !== b.end_min;

export function parseBlocks(json: string | null): QuietBlock[] {
  if (!json) return [];
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((b) => b && Array.isArray(b.days) && typeof b.start_min === 'number') : [];
  } catch {
    return [];
  }
}
