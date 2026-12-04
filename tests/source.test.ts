/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resolveSource } from '../supabase/functions/_shared/source';

const parts = ['a1', 'a2'];
const atts = ['s1', 's2'];

test('recording part with time', () => {
  assert.deepEqual(resolveSource('P2@04:30', parts, atts), { asset_id: 'a2', at_sec: 270, page: null });
  assert.deepEqual(resolveSource('p1 @ 1:02:03', parts, atts), { asset_id: 'a1', at_sec: 3723, page: null });
});

test('recording part without time', () => {
  assert.deepEqual(resolveSource('P1', parts, atts), { asset_id: 'a1', at_sec: null, page: null });
});

test('attachment with and without page', () => {
  assert.deepEqual(resolveSource('S1#3', parts, atts), { asset_id: 's1', at_sec: null, page: 3 });
  assert.deepEqual(resolveSource('S2', parts, atts), { asset_id: 's2', at_sec: null, page: null });
});

test('unknown or out of range refs are dropped', () => {
  assert.equal(resolveSource('P9@00:10', parts, atts), null);
  assert.equal(resolveSource('S3', parts, atts), null);
  assert.equal(resolveSource('notes', parts, atts), null);
  assert.equal(resolveSource(null, parts, atts), null);
});
