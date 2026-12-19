import test from 'node:test';
import assert from 'node:assert/strict';
import { sortTracks, SORT_MODES } from '../src/sortTracks.mjs';

const mk = (title, artist, album, duration, year) => ({ id: title, title, artist, album, duration, year });

const data = [
  mk('Beta', 'Zaki', 'Album B', 300, 2001),
  mk('alpha', 'Budi', 'Album C', 100, 2019),
  mk('Gamma', 'Ani', 'Album A', 200, 2010)
];

test('default sorts by title ascending, case-insensitive', () => {
  const out = sortTracks(data, 'title', 'asc');
  assert.deepEqual(out.map((t) => t.title), ['alpha', 'Beta', 'Gamma']);
});

test('title descending reverses the order', () => {
  const out = sortTracks(data, 'title', 'desc');
  assert.deepEqual(out.map((t) => t.title), ['Gamma', 'Beta', 'alpha']);
});

test('artist mode groups alphabetically', () => {
  const out = sortTracks(data, 'artist', 'asc');
  assert.deepEqual(out.map((t) => t.artist), ['Ani', 'Budi', 'Zaki']);
});

test('album mode sorts by album name', () => {
  const out = sortTracks(data, 'album', 'asc');
  assert.deepEqual(out.map((t) => t.album), ['Album A', 'Album B', 'Album C']);
});

test('duration mode sorts shortest first', () => {
  const out = sortTracks(data, 'duration', 'asc');
  assert.deepEqual(out.map((t) => t.duration), [100, 200, 300]);
});

test('year mode sorts oldest first, newest first when desc', () => {
  assert.deepEqual(sortTracks(data, 'year', 'asc').map((t) => t.year), [2001, 2010, 2019]);
  assert.deepEqual(sortTracks(data, 'year', 'desc').map((t) => t.year), [2019, 2010, 2001]);
});

test('does not mutate the input array', () => {
  const copy = [...data];
  sortTracks(data, 'title', 'desc');
  assert.deepEqual(data, copy);
});

test('unknown mode falls back to title sorting instead of throwing', () => {
  const out = sortTracks(data, 'nonsense', 'asc');
  assert.deepEqual(out.map((t) => t.title), ['alpha', 'Beta', 'Gamma']);
});

test('SORT_MODES lists every supported option for the UI', () => {
  assert.deepEqual(SORT_MODES.map((m) => m.id), ['title', 'artist', 'album', 'duration', 'year', 'added']);
});

test('missing fields do not crash the comparison', () => {
  const messy = [{ id: 'x' }, { id: 'y', title: 'B' }, { id: 'z', title: 'A' }];
  const out = sortTracks(messy, 'title', 'asc');
  assert.equal(out.length, 3);
  assert.deepEqual(out.map((t) => t.id), ['x', 'z', 'y']);
});
