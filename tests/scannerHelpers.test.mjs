import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
  cleanTitle,
  parseFromFilename,
  coverFileName,
  unusedCoverFiles
} from '../electron/scanner.js';
import { resolveAppPath } from '../electron/appProtocol.js';
import { isInsideAnyRoot } from '../electron/mediaScope.js';

test('cleanTitle membuang label (Official Video) dll.', () => {
  assert.equal(cleanTitle('Lagu (Official Video)'), 'Lagu');
  assert.equal(cleanTitle('Lagu [Lyrics]  Baru'), 'Lagu Baru');
});

test('parseFromFilename memecah "Artis - Judul"', () => {
  assert.deepEqual(parseFromFilename('C:\\m\\Band - Judul - Remix.mp3'), {
    artist: 'Band',
    title: 'Judul - Remix'
  });
  assert.deepEqual(parseFromFilename('C:\\m\\Judul.mp3'), { artist: 'Unknown Artist', title: 'Judul' });
});

test('cover dengan isi sama menghasilkan nama berkas sama (dedup)', () => {
  const a = coverFileName({ data: Buffer.from('gambar'), format: 'image/jpeg' });
  const b = coverFileName({ data: Buffer.from('gambar'), format: 'image/jpeg' });
  const c = coverFileName({ data: Buffer.from('lain'), format: 'image/png' });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.ok(c.endsWith('.png'));
});

test('unusedCoverFiles hanya memilih gambar yang tidak direferensikan', () => {
  const dir = path.join('C:', 'data', 'covers');
  const names = ['a.jpg', 'B.png', 'c.jpg', 'catatan.txt'];
  const used = [path.join(dir, 'a.jpg'), path.join(dir, 'b.png'), null];
  assert.deepEqual(unusedCoverFiles(names, used), ['c.jpg']);
});

test('resolveAppPath menolak traversal keluar dist', () => {
  const dist = path.resolve('dist');
  assert.equal(resolveAppPath(dist, 'app://localify/index.html'), path.join(dist, 'index.html'));
  assert.equal(resolveAppPath(dist, 'app://localify/'), path.join(dist, 'index.html'));
  assert.equal(
    resolveAppPath(dist, 'app://localify/assets/x.js'),
    path.join(dist, 'assets', 'x.js')
  );
  assert.equal(resolveAppPath(dist, 'app://localify/..%2F..%2Fpackage.json'), null);
  /* Parser URL sudah melipat %2e%2e: hasilnya tetap di dalam dist. */
  const folded = resolveAppPath(dist, 'app://localify/%2e%2e/%2e%2e/secret');
  assert.ok(folded.startsWith(dist + path.sep));
  assert.equal(resolveAppPath(dist, 'app://lain/index.html'), null);
});

test('isInsideAnyRoot', () => {
  const roots = ['E:\\Musik', 'D:\\Lagu'];
  assert.equal(isInsideAnyRoot('E:\\Musik\\a.mp3', roots), true);
  assert.equal(isInsideAnyRoot('E:\\MusikLain\\a.mp3', roots), false);
  assert.equal(isInsideAnyRoot('E:\\Musik\\..\\rahasia.txt', roots), false);
  assert.equal(isInsideAnyRoot('', roots), false);
});
