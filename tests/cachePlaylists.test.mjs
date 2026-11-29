import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCache, hydrateCache } from '../electron/library.js';

const manual = { id: 'pl_abc', name: 'Galau', kind: 'manual', paths: ['E:\\a.mp3'], createdAt: 5 };

test('buildCache keeps manual playlists', () => {
  const out = buildCache([], [manual]);
  assert.equal(out.playlists.length, 1);
  assert.equal(out.playlists[0].name, 'Galau');
  assert.deepEqual(out.playlists[0].paths, ['E:\\a.mp3']);
});

test('buildCache defaults to an empty playlist list', () => {
  assert.deepEqual(buildCache([]).playlists, []);
});

test('hydrateCache restores manual playlists and tolerates old caches', () => {
  assert.equal(hydrateCache({ version: 2, sources: [], playlists: [manual] }).playlists.length, 1);
  assert.deepEqual(hydrateCache({ version: 2, sources: [] }).playlists, []);
  assert.deepEqual(hydrateCache(null).playlists, []);
});

test('hydrateCache repairs a playlist whose paths went bad', () => {
  const broken = { id: 'pl_x', name: 'Rusak', paths: null };
  assert.deepEqual(hydrateCache({ sources: [], playlists: [broken] }).playlists[0].paths, []);
});
