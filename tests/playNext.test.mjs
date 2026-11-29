import test from 'node:test';
import assert from 'node:assert/strict';
import { queueAfterPlayNext } from '../src/queueOrder.mjs';

test('playNext inserts the track right after the current one', () => {
  const out = queueAfterPlayNext(['a', 'b', 'c'], 'a', 'c');
  assert.deepEqual(out, ['a', 'c', 'b']);
});

test('playNext moves a later track up to just after current', () => {
  const out = queueAfterPlayNext(['a', 'b', 'c', 'd'], 'b', 'd');
  assert.deepEqual(out, ['a', 'b', 'd', 'c']);
});

test('playNext on the current track keeps it in place', () => {
  const out = queueAfterPlayNext(['a', 'b', 'c'], 'b', 'b');
  assert.deepEqual(out, ['a', 'b', 'c']);
});

test('playNext inserts at the front when nothing is playing', () => {
  const out = queueAfterPlayNext(['a', 'b'], null, 'b');
  assert.deepEqual(out, ['b', 'a']);
});

test('playNext inserts at the front when current is not in the queue', () => {
  const out = queueAfterPlayNext(['a', 'b'], 'zzz', 'b');
  assert.deepEqual(out, ['b', 'a']);
});

test('playNext does not duplicate a track already queued', () => {
  const out = queueAfterPlayNext(['a', 'b', 'c'], 'a', 'c');
  assert.equal(out.filter((id) => id === 'c').length, 1);
});

test('playNext tolerates bad input', () => {
  assert.deepEqual(queueAfterPlayNext(null, 'a', 'b'), ['b']);
  assert.deepEqual(queueAfterPlayNext(['a'], 'a', null), ['a']);
});
