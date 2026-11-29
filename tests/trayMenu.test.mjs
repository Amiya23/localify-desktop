import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrayMenuTemplate, buildTrayTooltip, normalizePlayback } from '../electron/trayMenu.js';

const noop = () => {};

function item(template, id) {
  return template.find((entry) => entry.id === id);
}

test('disables playback items when no track is loaded', () => {
  const template = buildTrayMenuTemplate(
    { title: '', artist: '', isPlaying: false },
    { open: noop, toggle: noop, next: noop, quit: noop }
  );

  assert.equal(item(template, 'now-playing').label, 'Tidak ada lagu diputar');
  assert.equal(item(template, 'toggle').enabled, false);
  assert.equal(item(template, 'next').enabled, false);
});

test('enables playback items and shows pause label while playing', () => {
  const template = buildTrayMenuTemplate(
    { title: 'Swim', artist: 'Chase Atlantic', isPlaying: true },
    { open: noop, toggle: noop, next: noop, quit: noop }
  );

  assert.equal(item(template, 'now-playing').label, 'Swim — Chase Atlantic');
  assert.equal(item(template, 'toggle').enabled, true);
  assert.equal(item(template, 'toggle').label, 'Jeda');
  assert.equal(item(template, 'next').enabled, true);
});

test('shows play label when a paused track is loaded', () => {
  const template = buildTrayMenuTemplate(
    { title: 'Swim', artist: '', isPlaying: false },
    { open: noop, toggle: noop, next: noop, quit: noop }
  );

  assert.equal(item(template, 'now-playing').label, 'Swim');
  assert.equal(item(template, 'toggle').label, 'Putar');
  assert.equal(item(template, 'toggle').enabled, true);
});

test('keeps open and quit always available', () => {
  const template = buildTrayMenuTemplate(
    { title: '', artist: '', isPlaying: false },
    { open: noop, toggle: noop, next: noop, quit: noop }
  );

  assert.equal(item(template, 'open').enabled, undefined);
  assert.equal(item(template, 'quit').enabled, undefined);
  assert.equal(typeof item(template, 'quit').click, 'function');
});

test('tooltip falls back to plain app name without a track', () => {
  assert.equal(buildTrayTooltip({ title: '', artist: '' }), 'Localify');
  assert.equal(
    buildTrayTooltip({ title: 'Swim', artist: 'Chase Atlantic' }),
    'Localify — Swim — Chase Atlantic'
  );
});

test('trims whitespace and caps metadata length', () => {
  const long = 'x'.repeat(500);
  const state = normalizePlayback({ title: `  ${long}  `, artist: long, isPlaying: 'yes' });

  assert.equal(state.title.length, 120);
  assert.equal(state.artist.length, 120);
  assert.equal(state.isPlaying, false);

  const blank = buildTrayMenuTemplate(
    { title: '   ', artist: '', isPlaying: false },
    { open: noop, toggle: noop, next: noop, quit: noop }
  );
  assert.equal(item(blank, 'now-playing').label, 'Tidak ada lagu diputar');
  assert.equal(item(blank, 'toggle').enabled, false);
});
