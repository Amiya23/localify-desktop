import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrateCache } from '../electron/library.js';

test('hydrateCache turns stored track maps back into arrays', () => {
  const stored = {
    version: 2,
    sources: [
      {
        id: 'a',
        path: 'E:\\Music\\A',
        name: 'A',
        addedAt: 1,
        tracks: {
          'E:\\Music\\A\\1.mp3': { path: 'E:\\Music\\A\\1.mp3', title: 'Satu', duration: 10 },
          'E:\\Music\\A\\2.mp3': { path: 'E:\\Music\\A\\2.mp3', title: 'Dua', duration: 20 }
        }
      }
    ]
  };
  const out = hydrateCache(stored);
  assert.equal(out.sources.length, 1);
  assert.ok(Array.isArray(out.sources[0].tracks));
  assert.equal(out.sources[0].tracks.length, 2);
  assert.equal(out.sources[0].tracks[0].title, 'Satu');
});

test('hydrateCache keeps arrays untouched', () => {
  const stored = {
    version: 2,
    sources: [{ id: 'a', path: 'p', name: 'A', addedAt: 1, tracks: [{ path: 'x', title: 'X' }] }]
  };
  const out = hydrateCache(stored);
  assert.equal(out.sources[0].tracks.length, 1);
});

test('hydrateCache survives a missing or broken cache', () => {
  assert.deepEqual(hydrateCache(null).sources, []);
  assert.deepEqual(hydrateCache({}).sources, []);
  assert.deepEqual(hydrateCache({ version: 2, sources: null }).sources, []);
});

test('hydrated sources flatten into the full track list', () => {
  const stored = {
    version: 2,
    sources: [
      {
        id: 'a',
        path: 'p',
        name: 'A',
        addedAt: 1,
        tracks: { x: { path: 'x', title: 'X' }, y: { path: 'y', title: 'Y' } }
      }
    ]
  };
  const out = hydrateCache(stored);
  const flat = out.sources.flatMap((s) => s.tracks);
  assert.equal(flat.length, 2);
});
