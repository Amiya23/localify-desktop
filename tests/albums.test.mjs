import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { albumKeyOf, groupAlbums, recentlyAddedTracks } from '../src/albums.mjs';
import { sortTracks } from '../src/sortTracks.mjs';

const require = createRequire(import.meta.url);
const { scanFolder } = require('../electron/scanner.js');
const { buatWav } = require('./e2e/lib/fixtures.cjs');

test('album bernama sama dari artis berbeda tidak digabung', () => {
  const tracks = [
    { id: '1', album: 'Greatest Hits', albumArtist: 'Queen', artist: 'Queen' },
    { id: '2', album: 'Greatest Hits', albumArtist: 'ABBA', artist: 'ABBA' },
    { id: '3', album: 'greatest hits', albumArtist: 'QUEEN', artist: 'Freddie' }
  ];
  const albums = groupAlbums(tracks);
  assert.equal(albums.length, 2);
  const queen = albums.find((a) => a.artist === 'Queen');
  assert.deepEqual(queen.tracks.map((t) => t.id), ['1', '3']);
  assert.equal(albumKeyOf(tracks[0]), albumKeyOf(tracks[2]));
});

test('album tanpa nama/artis album jatuh ke artis lagu & "Unknown Album"', () => {
  const [a] = groupAlbums([{ id: '1', artist: 'X' }]);
  assert.equal(a.name, 'Unknown Album');
  assert.equal(a.artist, 'X');
});

test('Baru Ditambahkan memakai addedAt, lalu waktu modifikasi sebagai penentu seri', () => {
  const list = recentlyAddedTracks([
    { id: 'lama', addedAt: 100, mtimeMs: 999 },
    { id: 'baru-a', addedAt: 200, mtimeMs: 1 },
    { id: 'baru-b', addedAt: 200, mtimeMs: 5 },
    { id: 'cache-lama', mtimeMs: 150 }
  ]);
  assert.deepEqual(list.map((t) => t.id), ['baru-b', 'baru-a', 'cache-lama', 'lama']);
});

test('urutan "Ditambahkan"', () => {
  const out = sortTracks([{ id: 'b', addedAt: 2 }, { id: 'a', addedAt: 1 }], 'added', 'asc');
  assert.deepEqual(out.map((t) => t.id), ['a', 'b']);
});

test('scanFolder: addedAt tetap untuk file lama, waktu scan untuk file baru', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-added-'));
  const coverDir = path.join(dir, '_covers');
  try {
    buatWav(path.join(dir, '01 - Satu.wav'), 0.2);
    const first = await scanFolder(dir, { coverDir, now: 1000 });
    assert.equal(first.tracks[0].addedAt, 1000);

    const cached = Object.fromEntries(first.tracks.map((t) => [t.path, t]));
    /* file lama diubah isinya + file baru */
    buatWav(path.join(dir, '01 - Satu.wav'), 0.3);
    buatWav(path.join(dir, '02 - Dua.wav'), 0.2);
    const second = await scanFolder(dir, { coverDir, cached, now: 2000 });
    const by = Object.fromEntries(second.tracks.map((t) => [t.title, t.addedAt]));
    assert.deepEqual(by, { Satu: 1000, Dua: 2000 });

    /* cache versi lama tanpa addedAt: waktu modifikasi */
    const legacy = Object.fromEntries(second.tracks.map((t) => [t.path, { ...t, addedAt: undefined }]));
    const third = await scanFolder(dir, { coverDir, cached: legacy, now: 3000 });
    for (const t of third.tracks) assert.equal(t.addedAt, t.mtimeMs);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
