import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPlaylist,
  addTracksToPlaylist,
  removeTrackFromPlaylist,
  playlistTrackIds,
  removePlaylist
} from '../electron/playlists.js';

test('createPlaylist builds a manual playlist with a stable id', () => {
  const p = createPlaylist('Lagu Galau', []);
  assert.equal(p.name, 'Lagu Galau');
  assert.equal(p.kind, 'manual');
  assert.deepEqual(p.paths, []);
  assert.match(p.id, /^pl_/);
});

test('createPlaylist avoids duplicate names', () => {
  const existing = [{ id: 'pl_1', name: 'Rock' }];
  assert.equal(createPlaylist('Rock', existing).name, 'Rock (2)');
});

test('addTracksToPlaylist appends new paths and skips duplicates', () => {
  const p = createPlaylist('Mix', []);
  const one = addTracksToPlaylist(p, ['E:\\a.mp3', 'E:\\b.mp3']);
  assert.deepEqual(one.paths, ['E:\\a.mp3', 'E:\\b.mp3']);
  const two = addTracksToPlaylist(one, ['E:\\b.mp3', 'E:\\c.mp3']);
  assert.deepEqual(two.paths, ['E:\\a.mp3', 'E:\\b.mp3', 'E:\\c.mp3']);
});

test('addTracksToPlaylist ignores empty input', () => {
  const p = createPlaylist('Mix', []);
  assert.deepEqual(addTracksToPlaylist(p, []).paths, []);
  assert.deepEqual(addTracksToPlaylist(p, null).paths, []);
});

test('removeTrackFromPlaylist drops only the requested path', () => {
  const p = { ...createPlaylist('Mix', []), paths: ['E:\\a.mp3', 'E:\\b.mp3'] };
  assert.deepEqual(removeTrackFromPlaylist(p, 'E:\\a.mp3').paths, ['E:\\b.mp3']);
});

test('playlistTrackIds maps paths to track ids through the library', () => {
  const p = { ...createPlaylist('Mix', []), paths: ['E:\\a.mp3', 'E:\\zzz.mp3'] };
  const byPath = new Map([['e:\\a.mp3', { id: 't1', path: 'E:\\a.mp3' }]]);
  assert.deepEqual(playlistTrackIds(p, byPath), ['t1']);
});

test('removePlaylist drops it by id', () => {
  const list = [{ id: 'pl_1', name: 'A' }, { id: 'pl_2', name: 'B' }];
  assert.deepEqual(removePlaylist(list, 'pl_1').map((p) => p.id), ['pl_2']);
});
