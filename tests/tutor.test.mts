import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MODES, MODE_LABELS, MODE_PROMPTS, todayLine, trimHistory } from '../src/lib/tutor-modes.ts';

test('every mode has a label and a prompt', () => {
  for (const m of MODES) assert.ok(MODE_LABELS[m].hint && MODE_PROMPTS[m].startsWith('MODE: '));
});

test('a long lesson keeps its opening and latest turns, in order, with no repeats', () => {
  const all = Array.from({ length: 60 }, (_, i) => i);
  const kept = trimHistory(all);
  assert.deepEqual(kept.slice(0, 4), [0, 1, 2, 3]);
  assert.deepEqual(kept.slice(4), all.slice(40));
  for (const n of [0, 5, 24, 25]) assert.equal(new Set(trimHistory(all.slice(0, n))).size, Math.min(n, 24));
});

test('the date is the one in Riyadh', () => {
  assert.equal(todayLine(new Date('2026-12-31T22:00:00Z')), 'TODAY: Friday, 1 January 2027.');
});
