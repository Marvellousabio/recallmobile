/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  buildable,
  extendPattern,
  GameCard,
  isNextWord,
  pairUpRound,
  rightOrWrongDeck,
  streakPoints,
  wordBuilderTask,
} from '../src/lib/games';

// Deterministic "random" for repeatable tests.
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

const card = (id: string, back: string): GameCard => ({ id, front: `Q ${id}`, back, topic: null });
const cards = [
  card('1', 'Mitochondria'),
  card('2', 'Ribosome'),
  card('3', 'Nucleus'),
  card('4', 'Golgi body'),
  card('5', 'Cell membrane'),
  card('6', 'Mitochondria'), // duplicate answer
  card('7', 'x'.repeat(200)), // too long for a tile
];

test('pair up: distinct short answers, every question has its answer', () => {
  const r = pairUpRound(cards, 5, seeded(3));
  assert.equal(r.questions.length, 5);
  assert.equal(r.answers.length, 5);
  assert.equal(new Set(r.answers.map((a) => a.text.toLowerCase())).size, 5);
  assert.deepEqual(new Set(r.questions.map((q) => q.pairId)), new Set(r.answers.map((a) => a.pairId)));
  assert.ok(!r.answers.some((a) => a.text.length > 70));
});

test('right or wrong: flags match whether the shown answer is the real one', () => {
  const deck = rightOrWrongDeck(cards, 50, seeded(7));
  assert.equal(deck.length, 50);
  for (const j of deck) {
    const real = cards.find((c) => c.id === j.cardId)!.back;
    assert.equal(j.correct, j.shown === real);
  }
  assert.ok(deck.some((j) => j.correct) && deck.some((j) => !j.correct));
  assert.deepEqual(rightOrWrongDeck([card('1', 'a')], 5), []);
});

test('streak points', () => {
  assert.equal(streakPoints(0), 10);
  assert.equal(streakPoints(3), 20);
  assert.equal(streakPoints(100), 40);
});

test('word builder: shuffled, same words, duplicates interchangeable', () => {
  const c = card('w', 'the cell is the basic unit');
  assert.ok(buildable(c));
  assert.ok(!buildable(card('s', 'two words')));
  const { answer, chips } = wordBuilderTask(c, seeded(5));
  assert.deepEqual([...chips.map((x) => x.word)].sort(), [...answer].sort());
  assert.ok(chips.some((ch, i) => ch.word !== answer[i]));
  assert.ok(isNextWord(answer, [], 'The'));
  assert.ok(isNextWord(answer, ['the', 'cell', 'is'], 'the'));
  assert.ok(!isNextWord(answer, ['the'], 'unit'));
});

test('pattern grows by one and never repeats a tile three times', () => {
  let seq: number[] = [];
  const r = () => 0; // always tile 0
  for (let i = 0; i < 6; i++) seq = extendPattern(seq, 9, r);
  assert.equal(seq.length, 6);
  for (let i = 2; i < seq.length; i++) assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]));
});
