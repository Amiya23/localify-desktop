import test from 'node:test';
import assert from 'node:assert/strict';
import { lrcCandidates } from '../electron/lrc.js';

test('looks for a sidecar .lrc next to the song with the same name', () => {
  const out = lrcCandidates('E:\\Music\\A\\01 - Lagu.mp3');
  assert.equal(out[0], 'E:\\Music\\A\\01 - Lagu.lrc');
});

test('also accepts an uppercase .LRC extension', () => {
  const out = lrcCandidates('E:\\Music\\a.mp3');
  assert.ok(out.includes('E:\\Music\\a.LRC'));
});

test('tries the plain file name without the track number', () => {
  const out = lrcCandidates('E:\\Music\\A\\07 - Judul Lagu.mp3');
  assert.ok(out.some((p) => p.endsWith('Judul Lagu.lrc')));
});

test('tries a subfolder named Lyrics', () => {
  const out = lrcCandidates('E:\\Music\\A\\lagu.mp3');
  assert.ok(out.some((p) => p.endsWith('Lyrics\\lagu.lrc')));
});

test('handles non-mp3 audio extensions', () => {
  assert.equal(lrcCandidates('E:\\Music\\a.flac')[0], 'E:\\Music\\a.lrc');
});

test('returns no candidates for bad input', () => {
  assert.deepEqual(lrcCandidates(''), []);
  assert.deepEqual(lrcCandidates(null), []);
});
