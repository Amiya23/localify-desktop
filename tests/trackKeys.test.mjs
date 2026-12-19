import test from 'node:test';
import assert from 'node:assert/strict';
import { trackKeyAction } from '../src/trackKeys.mjs';

const ctx = { index: 2, count: 5 };

test('panah, Home/End, PageUp/PageDown memindah fokus dan dijepit di batas', () => {
  assert.deepEqual(trackKeyAction({ key: 'ArrowDown' }, ctx), { type: 'focus', index: 3 });
  assert.deepEqual(trackKeyAction({ key: 'ArrowUp' }, ctx), { type: 'focus', index: 1 });
  assert.deepEqual(trackKeyAction({ key: 'Home' }, ctx), { type: 'focus', index: 0 });
  assert.deepEqual(trackKeyAction({ key: 'End' }, ctx), { type: 'focus', index: 4 });
  assert.deepEqual(trackKeyAction({ key: 'PageDown' }, ctx), { type: 'focus', index: 4 });
  assert.equal(trackKeyAction({ key: 'ArrowUp' }, { index: 0, count: 5 }), null);
  assert.equal(trackKeyAction({ key: 'End' }, { index: 4, count: 5 }), null);
});

test('Enter memutar, Shift+F10 / tombol Menu membuka menu', () => {
  assert.deepEqual(trackKeyAction({ key: 'Enter' }, ctx), { type: 'play' });
  assert.deepEqual(trackKeyAction({ key: 'F10', shiftKey: true }, ctx), { type: 'menu' });
  assert.deepEqual(trackKeyAction({ key: 'ContextMenu' }, ctx), { type: 'menu' });
  assert.equal(trackKeyAction({ key: 'F10' }, ctx), null);
});

test('Delete dan Alt+panah hanya kalau daftar bisa diedit', () => {
  assert.equal(trackKeyAction({ key: 'Delete' }, ctx), null);
  assert.deepEqual(trackKeyAction({ key: 'Delete' }, { ...ctx, canRemove: true }), { type: 'remove' });
  assert.equal(trackKeyAction({ key: 'ArrowDown', altKey: true }, ctx), null);
  const edit = { ...ctx, canReorder: true };
  assert.deepEqual(trackKeyAction({ key: 'ArrowDown', altKey: true }, edit), { type: 'move', targetIndex: 3, placement: 'after' });
  assert.deepEqual(trackKeyAction({ key: 'ArrowUp', altKey: true }, edit), { type: 'move', targetIndex: 1, placement: 'before' });
  assert.equal(trackKeyAction({ key: 'ArrowUp', altKey: true }, { index: 0, count: 5, canReorder: true }), null);
});

test('Ctrl+panah dibiarkan untuk pintasan global; indeks tidak valid diabaikan', () => {
  assert.equal(trackKeyAction({ key: 'ArrowDown', ctrlKey: true }, ctx), null);
  assert.equal(trackKeyAction({ key: 'ArrowDown' }, { index: -1, count: 5 }), null);
  assert.equal(trackKeyAction({ key: 'ArrowDown' }, { index: 0, count: 0 }), null);
});
