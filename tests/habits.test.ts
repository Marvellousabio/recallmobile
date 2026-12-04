/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, focusedSeconds, formatMinutes, lastDays, splitByDay, streak } from '../src/lib/habits';

test('day arithmetic across month ends', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.deepEqual(lastDays('2026-12-04', 3), ['2026-12-02', '2026-12-03', '2026-12-04']);
});

test('streak counts back from today, or from yesterday if today not done yet', () => {
  const done = new Set(['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.equal(streak(done, '2026-12-03'), 3);
  assert.equal(streak(done, '2026-12-04'), 3); // today still open
  assert.equal(streak(done, '2026-12-05'), 0); // missed yesterday
  assert.equal(streak(new Set(), '2026-12-05'), 0);
});

test('focused time excludes time away', () => {
  assert.equal(focusedSeconds(0, 25 * 60_000, 5 * 60_000), 20 * 60);
  assert.equal(focusedSeconds(0, 1000, 5000), 0);
});

test('format', () => {
  assert.equal(formatMinutes(40), '40s');
  assert.equal(formatMinutes(25 * 60), '25m');
  assert.equal(formatMinutes(65 * 60), '1h 05m');
});

test('time crossing midnight is split per day', () => {
  const start = new Date(2026, 11, 4, 23, 50).getTime();
  const end = new Date(2026, 11, 5, 0, 20).getTime();
  assert.deepEqual(splitByDay(start, end), { '2026-12-04': 600, '2026-12-05': 1200 });
});
