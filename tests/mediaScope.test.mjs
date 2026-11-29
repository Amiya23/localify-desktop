/* Tes batas akses file untuk protokol lm://.
 *
 * RED dulu: modul mediaScope belum ada. Yang diuji adalah KEPUTUSAN
 * "boleh dibaca atau tidak", bukan filesystem — supaya tes cepat & deterministik.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { isAllowedMediaPath } from '../electron/mediaScope.js';

const LIB = 'E:\\Playlist\\Sunnify\\A - Antithesis - Dika';
const USERDATA = 'C:\\Users\\D\\AppData\\Roaming\\localify-desktop';

test('mengizinkan file audio di dalam folder library', () => {
  const p = path.join(LIB, '1 - Lagu.mp3');
  assert.equal(isAllowedMediaPath(p, { roots: [LIB], userData: USERDATA }), true);
});

test('mengizinkan cover yang sudah diekstrak ke cache userData', () => {
  const p = path.join(USERDATA, 'covers', 'abc123.jpg');
  assert.equal(isAllowedMediaPath(p, { roots: [LIB], userData: USERDATA }), true);
});

test('menolak file sistem di luar library', () => {
  assert.equal(isAllowedMediaPath('C:\\Windows\\win.ini', { roots: [LIB], userData: USERDATA }), false);
});

test('menolak file hosts', () => {
  assert.equal(
    isAllowedMediaPath('C:/Windows/System32/drivers/etc/hosts', { roots: [LIB], userData: USERDATA }),
    false
  );
});

test('menolak state.json milik aplikasi sendiri di userData', () => {
  const p = path.join(USERDATA, 'state.json');
  assert.equal(isAllowedMediaPath(p, { roots: [LIB], userData: USERDATA }), false);
});

test('menolak traversal keluar dari library', () => {
  const p = path.join(LIB, '..', '..', '..', 'Windows', 'win.ini');
  assert.equal(isAllowedMediaPath(p, { roots: [LIB], userData: USERDATA }), false);
});

test('menolak folder library itu sendiri (bukan file)', () => {
  assert.equal(isAllowedMediaPath(LIB, { roots: [LIB], userData: USERDATA }), false);
});

test('menolak prefix palsu yang mirip library', () => {
  const p = LIB + '-Lain\\lagu.mp3';
  assert.equal(isAllowedMediaPath(p, { roots: [LIB], userData: USERDATA }), false);
});

test('mengizinkan file di library kedua', () => {
  const lib2 = 'D:\\Musik\\Album';
  const p = path.join(lib2, 'lagu.flac');
  assert.equal(isAllowedMediaPath(p, { roots: [LIB, lib2], userData: USERDATA }), true);
});

test('menolak kalau tidak ada root sama sekali', () => {
  const p = path.join(LIB, 'lagu.mp3');
  assert.equal(isAllowedMediaPath(p, { roots: [], userData: USERDATA }), false);
});

test('menolak path kosong / bukan string', () => {
  assert.equal(isAllowedMediaPath('', { roots: [LIB], userData: USERDATA }), false);
  assert.equal(isAllowedMediaPath(null, { roots: [LIB], userData: USERDATA }), false);
});

test('ekstensi cover diizinkan hanya di folder covers', () => {
  assert.equal(
    isAllowedMediaPath(path.join(USERDATA, 'covers', 'x.png'), { roots: [LIB], userData: USERDATA }),
    true
  );
  assert.equal(
    isAllowedMediaPath(path.join(USERDATA, 'lain', 'x.png'), { roots: [LIB], userData: USERDATA }),
    false
  );
});
