import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveName,
  uniqueName,
  sourceIdFor,
  addOrUpdateSource,
  removeSourceById,
  renameSource,
  flattenTracks,
  migrateCache,
  buildCache
} from '../electron/library.js';

test('deriveName uses the folder basename', () => {
  assert.equal(deriveName('E:\\Playlist\\Sunnify\\A - Antithesis - Dika'), 'A - Antithesis - Dika');
  assert.equal(deriveName('E:/Music/Chill Mix/'), 'Chill Mix');
  assert.equal(deriveName(''), 'Playlist');
});

test('uniqueName avoids collisions with a numeric suffix', () => {
  assert.equal(uniqueName([], 'Chill'), 'Chill');
  assert.equal(uniqueName(['Chill'], 'Chill'), 'Chill (2)');
  assert.equal(uniqueName(['Chill', 'Chill (2)'], 'Chill'), 'Chill (3)');
  // case-insensitive, because Windows paths are
  assert.equal(uniqueName(['chill'], 'Chill'), 'Chill (2)');
});

test('sourceIdFor is stable and case-insensitive on the path', () => {
  const a = sourceIdFor('E:\\Music\\Chill');
  const b = sourceIdFor('e:\\music\\chill');
  assert.equal(a, b);
  assert.equal(a.length, 16);
});

test('addOrUpdateSource appends a new folder without touching existing ones', () => {
  const first = addOrUpdateSource([], { path: 'E:\\Music\\A' });
  assert.equal(first.added, true);
  assert.equal(first.sources.length, 1);
  assert.equal(first.source.name, 'A');

  const second = addOrUpdateSource(first.sources, { path: 'E:\\Music\\B' });
  assert.equal(second.added, true);
  assert.equal(second.sources.length, 2);
  // folder lama tetap utuh
  assert.equal(second.sources[0].path, 'E:\\Music\\A');
  assert.equal(second.sources[1].path, 'E:\\Music\\B');
});

test('re-scanning the same folder updates it instead of duplicating', () => {
  const one = addOrUpdateSource([], { path: 'E:\\Music\\A', name: 'Lama' });
  const again = addOrUpdateSource(one.sources, { path: 'e:\\music\\a', name: 'Baru' });
  assert.equal(again.added, false);
  assert.equal(again.sources.length, 1);
  assert.equal(again.source.name, 'Baru');
});

test('a new folder with a duplicate name gets a distinct label', () => {
  const one = addOrUpdateSource([], { path: 'E:\\X\\Chill' });
  const two = addOrUpdateSource(one.sources, { path: 'E:\\Y\\Chill' });
  assert.equal(two.sources.length, 2);
  assert.equal(two.source.name, 'Chill (2)');
});

test('removeSourceById drops only the requested folder', () => {
  const one = addOrUpdateSource([], { path: 'E:\\Music\\A' });
  const two = addOrUpdateSource(one.sources, { path: 'E:\\Music\\B' });
  const left = removeSourceById(two.sources, sourceIdFor('E:\\Music\\A'));
  assert.equal(left.length, 1);
  assert.equal(left[0].path, 'E:\\Music\\B');
});

test('renameSource keeps the folder and rejects blank names', () => {
  const one = addOrUpdateSource([], { path: 'E:\\Music\\A' });
  const renamed = renameSource(one.sources, one.source.id, '  Malam  ');
  assert.equal(renamed[0].name, 'Malam');
  const blank = renameSource(one.sources, one.source.id, '   ');
  assert.equal(blank[0].name, 'A');
});

test('flattenTracks tags each track with its source and de-dupes paths', () => {
  const sources = [
    { id: 's1', name: 'A', path: 'E:\\A', addedAt: 1, tracks: [{ path: 'E:\\A\\1.mp3', title: 'One' }] },
    { id: 's2', name: 'B', path: 'E:\\B', addedAt: 2, tracks: [{ path: 'E:\\B\\2.mp3', title: 'Two' }] }
  ];
  const flat = flattenTracks(sources);
  assert.equal(flat.length, 2);
  assert.equal(flat[0].sourceId, 's1');
  assert.equal(flat[1].sourceId, 's2');
  assert.equal(flat[1].sourceName, 'B');
});

test('migrateCache turns a v1 single-folder cache into a named source', () => {
  const legacy = {
    version: 1,
    tracks: {
      'E:\\Music\\A\\1.mp3': { path: 'E:\\Music\\A\\1.mp3', title: 'One' }
    }
  };
  const migrated = migrateCache(legacy, 'E:\\Music\\A');
  assert.equal(migrated.version, 2);
  assert.equal(migrated.sources.length, 1);
  assert.equal(migrated.sources[0].name, 'A');
  assert.equal(migrated.sources[0].tracks.length, 1);
  assert.equal(migrated.sources[0].tracks[0].title, 'One');
});

test('migrateCache leaves a v2 cache alone', () => {
  const v2 = { version: 2, sources: [{ id: 's1', path: 'E:\\A', name: 'A', addedAt: 5, tracks: [] }] };
  const out = migrateCache(v2, null);
  assert.equal(out.sources.length, 1);
  assert.equal(out.sources[0].id, 's1');
});

test('buildCache writes a v2 document with tracks keyed per source', () => {
  const sources = [
    { id: 's1', name: 'A', path: 'E:\\A', addedAt: 1, tracks: [{ path: 'E:\\A\\1.mp3', mtimeMs: 10, size: 2 }] }
  ];
  const cache = buildCache(sources);
  assert.equal(cache.version, 2);
  assert.equal(cache.sources[0].tracks['E:\\A\\1.mp3'].mtimeMs, 10);
});
