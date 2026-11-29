/**
 * Tes: penulisan state harus memakai patch, bukan menimpa seluruh objek.
 * Bug nyata: `persist()` membaca state lama lalu menulis ulang, sehingga
 * menghapus key yang baru saja ditulis penulis lain.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeState } from '../electron/stateMerge.js';

test('mergeState keeps keys written by another writer', () => {
  /* state di disk sudah punya favorites (ditulis penulis lain) */
  const onDisk = { volume: 0.5, favorites: ['a'] };
  /* persist() hanya bermaksud mengubah theme */
  const merged = mergeState(onDisk, { theme: 'light' });
  assert.deepEqual(merged.favorites, ['a']);
  assert.equal(merged.theme, 'light');
  assert.equal(merged.volume, 0.5);
});

test('mergeState overrides keys that are explicitly patched', () => {
  const onDisk = { theme: 'dark', favorites: ['a'] };
  const merged = mergeState(onDisk, { theme: 'light' });
  assert.equal(merged.theme, 'light');
});

test('mergeState ignores undefined values in patch', () => {
  const onDisk = { volume: 0.8, theme: 'dark' };
  const merged = mergeState(onDisk, { volume: undefined });
  assert.equal(merged.volume, 0.8);
});

test('mergeState survives missing or broken state', () => {
  assert.deepEqual(mergeState(null, { theme: 'light' }), { theme: 'light' });
  assert.deepEqual(mergeState({}, { theme: 'light' }), { theme: 'light' });
});
