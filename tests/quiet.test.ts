/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { outsideQuiet, parseBlocks, type QuietBlock } from '../src/lib/quiet';

const work: QuietBlock = { id: 'w', label: 'Work', days: [1, 2, 3, 4, 5], start_min: 9 * 60, end_min: 17 * 60 };
const fellowship: QuietBlock = { id: 'f', label: 'Fellowship', days: [3], start_min: 17 * 60, end_min: 19 * 60 + 30 };
const sleep: QuietBlock = { id: 's', label: 'Sleep', days: [0, 1, 2, 3, 4, 5, 6], start_min: 22 * 60, end_min: 6 * 60 };

// 2026-12-07 is a Monday.
const at = (day: number, h: number, m = 0) => new Date(2026, 11, 7 + day, h, m);

test('outside any block: unchanged', () => {
  assert.deepEqual(outsideQuiet(at(0, 8), [work]), at(0, 8));
  assert.deepEqual(outsideQuiet(at(0, 17), [work]), at(0, 17)); // end is exclusive
  assert.deepEqual(outsideQuiet(at(5, 10), [work]), at(5, 10)); // Saturday
});

test('inside a block: moved to its end', () => {
  assert.deepEqual(outsideQuiet(at(0, 10, 30), [work]), at(0, 17));
  assert.deepEqual(outsideQuiet(at(0, 9), [work]), at(0, 17));
});

test('back-to-back blocks are skipped together', () => {
  assert.deepEqual(outsideQuiet(at(2, 12), [work, fellowship]), at(2, 19, 30)); // Wednesday
});

test('overnight block, both sides of midnight', () => {
  assert.deepEqual(outsideQuiet(at(0, 23), [sleep]), at(1, 6));
  assert.deepEqual(outsideQuiet(at(1, 2), [sleep]), at(1, 6));
  // Started Sunday night, still running Monday morning.
  const sunOnly: QuietBlock = { ...sleep, days: [0] };
  assert.deepEqual(outsideQuiet(at(0, 3), [sunOnly]), at(0, 6));
  assert.deepEqual(outsideQuiet(at(1, 3), [sunOnly]), at(1, 3));
});

test('no blocks, or bad saved data', () => {
  assert.deepEqual(outsideQuiet(at(0, 10), []), at(0, 10));
  assert.deepEqual(parseBlocks('nonsense'), []);
  assert.deepEqual(parseBlocks(null), []);
  assert.equal(parseBlocks(JSON.stringify([work])).length, 1);
});
