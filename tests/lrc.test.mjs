import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, activeLineIndex } from '../src/lrc.mjs';

test('parses timestamped lines in order', () => {
  const text = '[00:12.34]Baris satu\n[00:15.00]Baris dua';
  const out = parseLrc(text);
  assert.equal(out.length, 2);
  assert.equal(out[0].time, 12.34);
  assert.equal(out[0].text, 'Baris satu');
  assert.equal(out[1].time, 15);
});

test('sorts lines even when the file is out of order', () => {
  const out = parseLrc('[00:20.00]Dua\n[00:10.00]Satu');
  assert.deepEqual(out.map((l) => l.text), ['Satu', 'Dua']);
});

test('keeps metadata tags out of the lyric lines', () => {
  const text = '[ti:Judul]\n[ar:Artis]\n[00:01.00]Halo';
  const out = parseLrc(text);
  assert.equal(out.length, 1);
  assert.equal(out[0].text, 'Halo');
});

test('supports several timestamps on one line', () => {
  const out = parseLrc('[00:05.00][00:30.00]Reff');
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((l) => l.time), [5, 30]);
});

test('applies a positive offset in milliseconds', () => {
  const out = parseLrc('[offset:500]\n[00:10.00]Geser');
  assert.equal(out[0].time, 10.5);
});

test('applies a negative offset in milliseconds', () => {
  const out = parseLrc('[offset:-500]\n[00:10.00]Geser');
  assert.equal(out[0].time, 9.5);
});

test('handles mm:ss without a fractional part', () => {
  assert.equal(parseLrc('[01:05]Tanpa pecahan')[0].time, 65);
});

test('drops blank lyric lines but keeps their timing', () => {
  const out = parseLrc('[00:01.00]\n[00:02.00]Isi');
  assert.equal(out.length, 1);
  assert.equal(out[0].text, 'Isi');
});

test('returns an empty list for junk input', () => {
  assert.deepEqual(parseLrc(''), []);
  assert.deepEqual(parseLrc(null), []);
  assert.deepEqual(parseLrc('bukan lirik sama sekali'), []);
});

test('activeLineIndex finds the line being sung', () => {
  const lines = parseLrc('[00:01.00]A\n[00:05.00]B\n[00:09.00]C');
  assert.equal(activeLineIndex(lines, 0), -1);
  assert.equal(activeLineIndex(lines, 1), 0);
  assert.equal(activeLineIndex(lines, 4.9), 0);
  assert.equal(activeLineIndex(lines, 5), 1);
  assert.equal(activeLineIndex(lines, 100), 2);
});

test('activeLineIndex tolerates an empty lyric list', () => {
  assert.equal(activeLineIndex([], 5), -1);
});
