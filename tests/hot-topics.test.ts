/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { tightenForHeat, topicHeat } from '../src/lib/hot-topics';

const past = [
  { topic: 'Laws of Thermodynamics', count: 8 },
  { topic: 'Heat engines', count: 4 },
  { topic: 'Entropy', count: 1 },
];

test('matches by shared words, scaled to the most tested topic', () => {
  assert.equal(topicHeat('Thermodynamics', past), 1);
  assert.equal(topicHeat('heat engine efficiency', past), 0.5);
  assert.equal(topicHeat('Entropy', past), 1 / 8);
});

test('no match or no data is cold', () => {
  assert.equal(topicHeat('Organic chemistry', past), 0);
  assert.equal(topicHeat(null, past), 0);
  assert.equal(topicHeat('Entropy', []), 0);
});

test('hot cards come back sooner; cold and short intervals unchanged', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const due = new Date('2026-12-11T00:00:00Z'); // 10 days
  assert.equal(tightenForHeat(due, now, 1).getTime(), now.getTime() + 7 * 86_400_000);
  assert.equal(tightenForHeat(due, now, 0.2).getTime(), due.getTime());
  const soon = new Date('2026-12-01T00:10:00Z');
  assert.equal(tightenForHeat(soon, now, 1).getTime(), soon.getTime());
});
