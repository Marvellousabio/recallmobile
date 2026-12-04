/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { capForExam, clampRetention } from '../src/lib/exam-schedule';

const now = new Date('2026-12-01T10:00:00Z');
const exam = new Date('2026-12-10T08:00:00Z');
const DAY = 86_400_000;

test('no exam leaves due untouched', () => {
  const due = new Date('2027-01-01T00:00:00Z');
  assert.equal(capForExam(due, null, now).getTime(), due.getTime());
});

test('due before exam is untouched', () => {
  const due = new Date('2026-12-05T00:00:00Z');
  assert.equal(capForExam(due, exam, now, 'a').getTime(), due.getTime());
});

test('due after exam is pulled into the last 3 days', () => {
  for (const seed of ['a', 'b', 'card-123', 'xyz']) {
    const d = capForExam(new Date('2027-01-01T00:00:00Z'), exam, now, seed).getTime();
    assert.ok(d >= exam.getTime() - 3 * DAY, seed);
    assert.ok(d <= exam.getTime() - 12 * 3_600_000, seed);
  }
});

test('inside the window, never earlier than now', () => {
  const late = new Date('2026-12-08T12:00:00Z');
  const d = capForExam(new Date('2027-01-01T00:00:00Z'), exam, late, 'q').getTime();
  assert.ok(d >= late.getTime());
});

test('exam already imminent: leave FSRS alone', () => {
  const due = new Date('2027-01-01T00:00:00Z');
  const close = new Date('2026-12-10T00:00:00Z');
  assert.equal(capForExam(due, exam, close).getTime(), due.getTime());
});

test('retention clamps', () => {
  assert.equal(clampRetention(null), 0.9);
  assert.equal(clampRetention(NaN), 0.9);
  assert.equal(clampRetention(0.5), 0.8);
  assert.equal(clampRetention(0.99), 0.97);
});
