import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  relativeKey,
  matchMovedTracks,
  idMapOf,
  pathMapOf,
  remapIds,
  remapStateIds
} = require('../electron/relink.js');
const {
  removeTracksFromPlaylist,
  movePlaylistTrack,
  remapPlaylistPaths
} = require('../electron/playlists.js');

const track = (id, path, extra = {}) => ({
  id,
  path,
  title: id,
  size: 1000,
  mtimeMs: 1,
  duration: 200,
  ...extra
});

/* ---------------- relink ---------------- */

test('relativeKey: path di dalam root, tanpa membedakan huruf dan garis miring', () => {
  assert.equal(relativeKey('C:\\Musik', 'c:/musik/Album/01.mp3'), 'album\\01.mp3');
  assert.equal(relativeKey('C:\\Musik\\', 'C:\\Musik\\a.mp3'), 'a.mp3');
  assert.equal(relativeKey('C:\\Musik', 'C:\\Musik2\\a.mp3'), null);
  assert.equal(relativeKey('C:\\Musik', 'C:\\Musik'), null);
});

test('folder dipindah: lagu dicocokkan lewat path relatif walau ukuran/waktu sama semua', () => {
  const olds = [
    track('a', 'C:\\Lama\\x\\1.mp3'),
    track('b', 'C:\\Lama\\x\\2.mp3'),
    track('c', 'C:\\Lama\\3.mp3')
  ];
  const news = [
    track('A', 'D:\\Baru\\x\\1.mp3'),
    track('B', 'D:\\Baru\\x\\2.mp3'),
    track('C', 'D:\\Baru\\3.mp3')
  ];
  const map = idMapOf(matchMovedTracks(olds, news, { oldRoot: 'C:\\Lama', newRoot: 'D:\\Baru' }));
  assert.deepEqual(map, { a: 'A', b: 'B', c: 'C' });
});

test('file di-rename: dicocokkan lewat ukuran + waktu modifikasi', () => {
  const olds = [track('a', 'C:\\M\\lama.mp3', { size: 111, mtimeMs: 5 }), track('k', 'C:\\M\\tetap.mp3', { size: 9 })];
  const news = [track('n', 'C:\\M\\baru.mp3', { size: 111, mtimeMs: 5 }), track('k', 'C:\\M\\tetap.mp3', { size: 9 })];
  const matches = matchMovedTracks(olds, news);
  assert.deepEqual(idMapOf(matches), { a: 'n' });
  assert.deepEqual([...pathMapOf(olds, matches)], [['c:\\m\\lama.mp3', 'C:\\M\\baru.mp3']]);
});

test('waktu modifikasi berubah: cadangan ukuran + durasi + judul', () => {
  const olds = [track('a', 'C:\\M\\a.mp3', { size: 50, mtimeMs: 1, title: 'Lagu' })];
  const news = [track('n', 'C:\\M\\b.mp3', { size: 50, mtimeMs: 99, title: 'lagu' })];
  assert.deepEqual(idMapOf(matchMovedTracks(olds, news)), { a: 'n' });
});

test('kecocokan ambigu tidak pernah ditebak', () => {
  const olds = [track('a', 'C:\\M\\a.mp3'), track('b', 'C:\\M\\b.mp3')];
  const news = [track('x', 'C:\\M\\x.mp3'), track('y', 'C:\\M\\y.mp3')];
  assert.equal(matchMovedTracks(olds, news).size, 0);

  /* satu lama, dua baru yang identik: juga tidak */
  assert.equal(matchMovedTracks([olds[0]], news).size, 0);
});

test('lagu yang tidak berubah dan lagu yang benar-benar dihapus tidak dipetakan', () => {
  const olds = [track('same', 'C:\\M\\s.mp3', { size: 1 }), track('gone', 'C:\\M\\g.mp3', { size: 2 })];
  const news = [track('same', 'C:\\M\\s.mp3', { size: 1 }), track('new', 'C:\\M\\n.mp3', { size: 3 })];
  assert.equal(matchMovedTracks(olds, news).size, 0);
});

test('remapIds mengganti id dan membuang duplikat', () => {
  assert.deepEqual(remapIds(['a', 'b', 'B'], { b: 'B' }), ['a', 'B']);
});

test('remapStateIds: favorit, antrian, dan lagu terakhir; field lain utuh', () => {
  const state = { favorites: ['a', 'x'], queue: ['x', 'a'], queueBase: null, lastTrackId: 'a', volume: 0.5 };
  assert.deepEqual(remapStateIds(state, { a: 'A' }), {
    favorites: ['A', 'x'],
    queue: ['x', 'A'],
    queueBase: null,
    lastTrackId: 'A',
    volume: 0.5
  });
  assert.equal(remapStateIds(state, {}), state);
});

/* ---------------- edit playlist manual ---------------- */

const pl = (paths) => ({ id: 'pl_1', name: 'P', paths });

test('removeTracksFromPlaylist tanpa membedakan huruf', () => {
  const next = removeTracksFromPlaylist(pl(['C:\\a.mp3', 'C:\\B.mp3', 'C:\\c.mp3']), ['c:\\b.mp3']);
  assert.deepEqual(next.paths, ['C:\\a.mp3', 'C:\\c.mp3']);
});

test('movePlaylistTrack sebelum/sesudah, melewati path yang filenya hilang', () => {
  const p = pl(['a', 'hilang', 'b', 'c']);
  assert.deepEqual(movePlaylistTrack(p, 'c', 'a', 'before').paths, ['c', 'a', 'hilang', 'b']);
  assert.deepEqual(movePlaylistTrack(p, 'a', 'c', 'after').paths, ['hilang', 'b', 'c', 'a']);
  assert.deepEqual(movePlaylistTrack(p, 'a', 'b', 'after').paths, ['hilang', 'b', 'a', 'c']);
  /* tidak valid: objek yang sama dikembalikan */
  assert.equal(movePlaylistTrack(p, 'a', 'a'), p);
  assert.equal(movePlaylistTrack(p, 'x', 'a'), p);
  assert.equal(movePlaylistTrack(p, 'a', 'x'), p);
});

test('remapPlaylistPaths mengganti path lama dan membuang duplikat', () => {
  const map = new Map([['c:\\lama.mp3', 'D:\\baru.mp3']]);
  assert.deepEqual(remapPlaylistPaths(pl(['C:\\Lama.mp3', 'D:\\baru.mp3', 'x']), map).paths, ['D:\\baru.mp3', 'x']);
  const untouched = pl(['x']);
  assert.equal(remapPlaylistPaths(untouched, map), untouched);
});
