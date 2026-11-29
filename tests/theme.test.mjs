import test from 'node:test';
import assert from 'node:assert/strict';
import { nextTheme, resolveTheme } from '../src/theme.mjs';

test('nextTheme flips dark to light', () => {
  assert.equal(nextTheme('dark'), 'light');
});

test('nextTheme flips light to dark', () => {
  assert.equal(nextTheme('light'), 'dark');
});

test('nextTheme treats an unknown value as dark and returns light', () => {
  assert.equal(nextTheme(undefined), 'light');
  assert.equal(nextTheme('aneh'), 'light');
});

test('resolveTheme keeps a valid stored choice', () => {
  assert.equal(resolveTheme('light', false), 'light');
  assert.equal(resolveTheme('dark', true), 'dark');
});

test('resolveTheme falls back to the system preference', () => {
  assert.equal(resolveTheme(null, true), 'light');
  assert.equal(resolveTheme(null, false), 'dark');
});

test('resolveTheme ignores junk and uses the system preference', () => {
  assert.equal(resolveTheme('ungu', true), 'light');
});
