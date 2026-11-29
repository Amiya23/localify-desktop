import test from 'node:test';
import assert from 'node:assert/strict';
import { reorderIds, moveId } from '../src/queueOrder.mjs';

test('reorderIds moves an item down to the target index', () => {
  assert.deepEqual(reorderIds(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd']);
});

test('reorderIds moves an item up', () => {
  assert.deepEqual(reorderIds(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
});

test('reorderIds returns the same order when source equals target', () => {
  assert.deepEqual(reorderIds(['a', 'b', 'c'], 'b', 'b'), ['a', 'b', 'c']);
});

test('reorderIds ignores ids that are not in the list', () => {
  assert.deepEqual(reorderIds(['a', 'b'], 'x', 'a'), ['a', 'b']);
  assert.deepEqual(reorderIds(['a', 'b'], 'a', 'x'), ['a', 'b']);
});

test('reorderIds does not mutate the input', () => {
  const list = ['a', 'b', 'c'];
  reorderIds(list, 'a', 'c');
  assert.deepEqual(list, ['a', 'b', 'c']);
});

test('moveId handles bad input without throwing', () => {
  assert.deepEqual(moveId(null, 'a', 'b'), []);
  assert.deepEqual(moveId(['a'], undefined, 'a'), ['a']);
});

test('moveId shifts by an offset, clamped to the list bounds', () => {
  assert.deepEqual(moveId(['a', 'b', 'c'], 'c', 1), ['a', 'b', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b']);
});
