/**
 * Recall games built from the student's own flashcards. Pure logic only;
 * screens live in src/app/games/.
 */

export type GameCard = { id: string; front: string; back: string; topic: string | null };
export type Rand = () => number;

export function shuffle<T>(arr: readonly T[], rand: Rand = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/** Cards whose answer is short enough to fit on a game tile. */
export const shortAnswer = (c: GameCard, maxChars = 70) => c.back.trim().length > 0 && c.back.length <= maxChars;

// ---------- Pair Up: tap a question, then its answer ----------

export type Tile = { key: string; pairId: string; side: 'q' | 'a'; text: string };

export function pairUpRound(cards: GameCard[], pairs = 5, rand: Rand = Math.random): { questions: Tile[]; answers: Tile[] } {
  // Distinct answers only, or two tiles would look identical.
  const seen = new Set<string>();
  const pick: GameCard[] = [];
  for (const c of shuffle(cards.filter((x) => shortAnswer(x)), rand)) {
    const k = c.back.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    pick.push(c);
    if (pick.length === pairs) break;
  }
  return {
    questions: pick.map((c) => ({ key: `q:${c.id}`, pairId: c.id, side: 'q', text: c.front })),
    answers: shuffle(pick.map((c): Tile => ({ key: `a:${c.id}`, pairId: c.id, side: 'a', text: c.back })), rand),
  };
}

// ---------- Right or Wrong: is this the answer? decide fast ----------

export type Judgement = { key: string; cardId: string; prompt: string; shown: string; correct: boolean };

export function rightOrWrongDeck(cards: GameCard[], n = 30, rand: Rand = Math.random): Judgement[] {
  const pool = cards.filter((x) => shortAnswer(x, 120));
  if (pool.length < 2) return [];
  const out: Judgement[] = [];
  for (let i = 0; i < n; i++) {
    const c = pool[Math.floor(rand() * pool.length)];
    const truthful = rand() < 0.5;
    let shown = c.back;
    if (!truthful) {
      const others = pool.filter((o) => o.back.trim().toLowerCase() !== c.back.trim().toLowerCase());
      if (others.length) shown = others[Math.floor(rand() * others.length)].back;
    }
    out.push({ key: `${i}:${c.id}`, cardId: c.id, prompt: c.front, shown, correct: shown === c.back });
  }
  return out;
}

/** Points for a right answer: streaks multiply, up to x4. */
export const streakPoints = (streak: number) => 10 * Math.min(4, 1 + Math.floor(streak / 3));

// ---------- Word Builder: rebuild the answer word by word ----------

export type Chip = { key: string; word: string };

export const buildable = (c: GameCard) => {
  const n = words(c.back).length;
  return n >= 3 && n <= 12;
};

export function wordBuilderTask(card: GameCard, rand: Rand = Math.random): { answer: string[]; chips: Chip[] } {
  const answer = words(card.back);
  let chips = answer.map((w, i) => ({ key: `${i}`, word: w }));
  // Make sure the shuffled order isn't already the answer.
  for (let tries = 0; tries < 5; tries++) {
    chips = shuffle(chips, rand);
    if (chips.some((ch, i) => ch.word !== answer[i])) break;
  }
  return { answer, chips };
}

/** Is `word` the right next word? Duplicate words are interchangeable. */
export const isNextWord = (answer: string[], placed: string[], word: string) =>
  placed.length < answer.length && answer[placed.length].toLowerCase() === word.toLowerCase();

// ---------- Pattern Tap: repeat a growing sequence of lit tiles ----------

export function extendPattern(seq: number[], size = 9, rand: Rand = Math.random): number[] {
  let next = Math.floor(rand() * size);
  // Avoid three of the same tile in a row; it's dull, not hard.
  if (seq.length >= 2 && seq[seq.length - 1] === next && seq[seq.length - 2] === next) next = (next + 1) % size;
  return [...seq, next];
}

/** Flash speed quickens as the pattern grows, but never below 280 ms. */
export const flashMs = (level: number) => Math.max(280, 650 - level * 30);
