import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRange, mimeFor, mediaUrlFor } from '../electron/mediaProtocol.js';

test('range biasa', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
});

test('range terbuka sampai akhir', () => {
  assert.deepEqual(parseRange('bytes=500-', 1000), { start: 500, end: 999 });
});

test('range suffix = N byte terakhir', () => {
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
});

test('suffix lebih besar dari berkas = seluruh berkas', () => {
  assert.deepEqual(parseRange('bytes=-5000', 1000), { start: 0, end: 999 });
});

test('akhir melebihi ukuran dipotong ke byte terakhir', () => {
  assert.deepEqual(parseRange('bytes=10-99999', 1000), { start: 10, end: 999 });
});

test('awal di luar berkas = 416', () => {
  assert.equal(parseRange('bytes=1000-', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=50-10', 1000), 'unsatisfiable');
  assert.equal(parseRange('bytes=-0', 1000), 'unsatisfiable');
});

test('header tidak valid diabaikan (respons 200 penuh)', () => {
  assert.equal(parseRange(null, 1000), null);
  assert.equal(parseRange('items=0-5', 1000), null);
  assert.equal(parseRange('bytes=-', 1000), null);
});

test('multi-range: hanya rentang pertama yang dilayani', () => {
  assert.deepEqual(parseRange('bytes=0-9, 20-29', 1000), { start: 0, end: 9 });
});

test('mime berdasarkan ekstensi', () => {
  assert.equal(mimeFor('.MP3'), 'audio/mpeg');
  assert.equal(mimeFor('.flac'), 'audio/flac');
  assert.equal(mimeFor('.exe'), 'application/octet-stream');
});

test('url media meng-encode path sekali', () => {
  assert.equal(mediaUrlFor('C:\\A B\\%41.mp3'), 'lm://media/?p=C%3A%5CA%20B%5C%2541.mp3');
});
