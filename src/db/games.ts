import type { GameCard } from '@/lib/games';

import { getDb } from './index';
import { kvGet, kvSet } from './kv';

export type GameId = 'pair-up' | 'right-or-wrong' | 'word-builder' | 'pattern-tap';

/** Cards to play with: ones already studied first (games reinforce, they don't introduce). */
export async function gameCards(courseId?: string, limit = 300): Promise<GameCard[]> {
  const db = await getDb();
  return db.getAllAsync<GameCard>(
    `SELECT c.id, c.front, c.back, c.topic FROM cards c
     JOIN lectures l ON l.id = c.lecture_id JOIN courses co ON co.id = c.course_id
     WHERE l.deleted = 0 AND co.deleted = 0 ${courseId ? 'AND c.course_id = ?' : ''}
     ORDER BY (c.reps > 0) DESC, c.lapses DESC, RANDOM() LIMIT ?`,
    ...(courseId ? [courseId, limit] : [limit]),
  );
}

export async function getBest(game: GameId): Promise<number> {
  return Number((await kvGet(`games.best.${game}`)) ?? 0) || 0;
}

export async function getBests(): Promise<Record<GameId, number>> {
  const ids: GameId[] = ['pair-up', 'right-or-wrong', 'word-builder', 'pattern-tap'];
  const vals = await Promise.all(ids.map(getBest));
  return Object.fromEntries(ids.map((id, i) => [id, vals[i]])) as Record<GameId, number>;
}

/** Saves the score if it beats the best. */
export async function saveScore(game: GameId, score: number): Promise<{ best: number; isNew: boolean }> {
  const best = await getBest(game);
  if (score > best) {
    await kvSet(`games.best.${game}`, String(score));
    return { best: score, isNew: true };
  }
  return { best, isNew: false };
}
