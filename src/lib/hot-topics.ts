/**
 * "Hot" topics: how often a topic appears in a course's past question papers.
 * Cards on frequently tested topics come up first and a little more often.
 */

export type TopicCount = { topic: string; count: number };

const STOP = new Set(['the', 'of', 'and', 'a', 'an', 'in', 'on', 'to', 'for', 'its', 'their', 'with', 'by', 'introduction', 'basic', 'basics']);

function tokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
      .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)),
  );
}

function similarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  // Overlap relative to the smaller set: "Thermodynamics" matches "Laws of thermodynamics".
  return shared / Math.min(a.size, b.size);
}

/** Heat 0..1 of a card topic: the matching past-paper topic's count relative to the most tested one. */
export function topicHeat(cardTopic: string | null | undefined, past: TopicCount[]): number {
  if (!cardTopic || !past.length) return 0;
  const max = Math.max(...past.map((p) => p.count));
  if (max <= 0) return 0;
  const t = tokens(cardTopic);
  let best = 0;
  for (const p of past) {
    if (similarity(t, tokens(p.topic)) >= 0.5) best = Math.max(best, p.count / max);
  }
  return best;
}

export const HOT = 0.5;

/** Shortens the next interval for hot topics (up to 30% sooner); learning steps under a day are left alone. */
export function tightenForHeat(due: Date, now: Date, heat: number): Date {
  const gap = due.getTime() - now.getTime();
  if (heat < HOT || gap < 86_400_000) return due;
  return new Date(now.getTime() + gap * (1 - 0.3 * heat));
}
