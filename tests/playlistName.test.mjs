import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAYLIST_NAME,
  playlistNameError,
  validatePlaylistName
} from '../src/playlistName.mjs';

test('accepts a normal name and trims spaces', () => {
  assert.equal(validatePlaylistName('  Lagu Galau  ', []), 'Lagu Galau');
});

test('rejects an empty or whitespace-only name', () => {
  assert.equal(validatePlaylistName('', []), null);
  assert.equal(validatePlaylistName('   ', []), null);
  assert.equal(validatePlaylistName(null, []), null);
});

test('rejects a name already used by another playlist', () => {
  assert.equal(validatePlaylistName('Rock', ['Rock']), null);
});

test('allows keeping the same name (case-insensitive self match)', () => {
  assert.equal(validatePlaylistName('Rock', ['rock'], 'rock'), 'Rock');
});

test('rejects names longer than the limit instead of truncating them', () => {
  const long = 'a'.repeat(MAX_PLAYLIST_NAME + 1);
  assert.equal(validatePlaylistName(long, []), null);
  assert.equal(validatePlaylistName('a'.repeat(MAX_PLAYLIST_NAME), []).length, MAX_PLAYLIST_NAME);
});

test('explains each rejection reason separately', () => {
  assert.equal(playlistNameError('', []), 'Nama tidak boleh kosong');
  assert.equal(
    playlistNameError('a'.repeat(MAX_PLAYLIST_NAME + 1), []),
    `Nama maksimal ${MAX_PLAYLIST_NAME} karakter`
  );
  assert.equal(playlistNameError('Rock', ['rock']), 'Nama sudah dipakai playlist lain');
  assert.equal(playlistNameError('Rock', ['rock'], 'rock'), null);
  assert.equal(playlistNameError('Lagu', []), null);
});

test('counts characters after trimming, not raw input length', () => {
  const name = '  ' + 'a'.repeat(MAX_PLAYLIST_NAME) + '  ';
  assert.equal(validatePlaylistName(name, []).length, MAX_PLAYLIST_NAME);
});
