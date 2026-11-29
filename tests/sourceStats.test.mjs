import test from 'node:test';
import assert from 'node:assert/strict';
import { sourceStats, formatTotalDuration } from '../electron/library.js';

test('sourceStats counts tracks and sums duration', () => {
  const src = { tracks: [{ duration: 100 }, { duration: 200 }, { duration: 50 }] };
  assert.deepEqual(sourceStats(src), { count: 3, totalSeconds: 350 });
});

test('sourceStats ignores missing or non-numeric durations', () => {
  const src = { tracks: [{ duration: 100 }, {}, { duration: 'x' }, { duration: 20 }] };
  assert.deepEqual(sourceStats(src), { count: 4, totalSeconds: 120 });
});

test('sourceStats handles empty or broken sources', () => {
  assert.deepEqual(sourceStats({ tracks: [] }), { count: 0, totalSeconds: 0 });
  assert.deepEqual(sourceStats(null), { count: 0, totalSeconds: 0 });
  assert.deepEqual(sourceStats({}), { count: 0, totalSeconds: 0 });
});

test('formatTotalDuration prints hours and minutes', () => {
  assert.equal(formatTotalDuration(3720), '1 jam 2 mnt');
  assert.equal(formatTotalDuration(3600), '1 jam');
  assert.equal(formatTotalDuration(900), '15 mnt');
  assert.equal(formatTotalDuration(30), 'kurang dari 1 mnt');
  assert.equal(formatTotalDuration(0), '—');
});
