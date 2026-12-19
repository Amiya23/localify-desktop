'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { updatesEnabled, createUpdater } = require('../electron/updater.js');

test('pembaruan hanya untuk aplikasi terpasang, bukan dev/portable/e2e', () => {
  assert.equal(updatesEnabled({ isPackaged: true, portable: false, disabled: false }), true);
  assert.equal(updatesEnabled({ isPackaged: false, portable: false, disabled: false }), false);
  assert.equal(updatesEnabled({ isPackaged: true, portable: true, disabled: false }), false);
  assert.equal(updatesEnabled({ isPackaged: true, portable: false, disabled: true }), false);
});

test('nonaktif: tidak memuat electron-updater sama sekali', async () => {
  let loaded = false;
  const u = createUpdater({ enabled: false, log() {}, onReady() {}, loadUpdater: () => { loaded = true; } });
  assert.equal(loaded, false);
  assert.equal(await u.check(), null);
  assert.equal(u.install(), false);
});

function fakeUpdater() {
  const au = new EventEmitter();
  au.calls = [];
  au.checkForUpdates = async () => { au.calls.push('check'); return { ok: true }; };
  au.quitAndInstall = (...args) => au.calls.push(['install', ...args]);
  return au;
}

test('diunduh -> onReady, lalu install menjalankan installer', async () => {
  const au = fakeUpdater();
  const ready = [];
  const u = createUpdater({ enabled: true, log() {}, onReady: (i) => ready.push(i), loadUpdater: () => ({ autoUpdater: au }) });
  assert.equal(au.autoDownload, true);
  assert.equal(au.autoInstallOnAppQuit, true);
  assert.equal(u.install(), false, 'belum ada yang diunduh');
  await u.check();
  au.emit('update-downloaded', { version: '1.3.0' });
  assert.deepEqual(ready, [{ version: '1.3.0' }]);
  assert.deepEqual(u.pending(), { version: '1.3.0' });
  assert.equal(u.install(), true);
  assert.deepEqual(au.calls, ['check', ['install', false, true]]);
});

test('galat dicatat, tidak dilempar', async () => {
  const au = fakeUpdater();
  au.checkForUpdates = async () => { throw new Error('offline'); };
  const logs = [];
  const u = createUpdater({ enabled: true, log: (m) => logs.push(m), onReady() {}, loadUpdater: () => ({ autoUpdater: au }) });
  assert.equal(await u.check(), null);
  au.emit('error', new Error('404'));
  assert.deepEqual(logs, ['cek pembaruan gagal: offline', 'pembaruan gagal: 404']);
});
