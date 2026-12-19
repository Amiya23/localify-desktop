'use strict';
/**
 * Thumbnail toolbar taskbar Windows (tombol ⏮ ⏯ ⏭ saat hover ikon taskbar).
 * Prasyarat: app.setAppUserModelId() harus dipanggil sebelum window dibuat.
 *
 * Modul ini polos (tanpa require electron) supaya bisa dites pakai node --test.
 */
const path = require('node:path');
const fs = require('node:fs');

const AUMID = 'com.amiya.localify.desktop';

/** Aksi tombol → perintah renderer (menumpang jalur tray yang sudah ada). */
function makeThumbarActions(send) {
  return {
    prev: () => send('previous-track'),
    toggle: () => send('toggle-playback'),
    next: () => send('next-track')
  };
}

/**
 * Susun 3 tombol thumbar. Pola argumen sama dengan trayMenu.js:
 * (iconDir, playback, actions?, loadIcon?) — actions dan loadIcon opsional.
 * `loadIcon` dipakai produksi untuk mengubah path menjadi NativeImage;
 * default-nya mengembalikan path apa adanya supaya modul tetap bisa diuji.
 */
function buildThumbarButtons(iconDir, playback, actions, loadIcon) {
  const p = playback || {};
  const acts = actions || makeThumbarActions(() => {});
  const icon = typeof loadIcon === 'function' ? loadIcon : (file) => file;
  /* CATATAN: jangan pakai flags 'nodelay' — Electron tidak mengenalnya dan
     satu flag asing membuat setThumbarButtons mengembalikan false. */
  return [
    {
      tooltip: 'Sebelumnya',
      icon: icon(path.join(iconDir, 'prev.png')),
      click: acts.prev
    },
    {
      tooltip: p.isPlaying ? 'Jeda' : 'Putar',
      icon: icon(path.join(iconDir, p.isPlaying ? 'pause.png' : 'play.png')),
      click: acts.toggle
    },
    {
      tooltip: 'Berikutnya',
      icon: icon(path.join(iconDir, 'next.png')),
      click: acts.next
    }
  ];
}

/**
 * Terapkan tombol ke window.
 * PENTING: setThumbarButtons mengembalikan boolean; kegagalan (mis. ikon tak
 * terbaca) TIDAK melempar error, jadi nilai baliknya wajib diperiksa.
 *
 * Mengembalikan { ok, reason } supaya pemanggil bisa mencatat penyebabnya.
 */
function updateThumbar(win, iconDir, playback, logFn, loadIcon) {
  const log = typeof logFn === 'function' ? logFn : () => {};
  if (!win || typeof win.isDestroyed !== 'function' || win.isDestroyed()) {
    return { ok: false, reason: 'window sudah dimusnahkan' };
  }
  /* Windows hanya menerima toolbar untuk window yang punya tombol taskbar.
     Menambahkannya saat window masih tersembunyi membuat Electron menandai
     "sudah ditambahkan" padahal Windows mengabaikannya, dan semua pembaruan
     berikutnya jadi tidak terlihat. */
  if (typeof win.isVisible === 'function' && !win.isVisible()) {
    return { ok: false, reason: 'window belum tampil' };
  }
  if (win.isMinimized && win.isMinimized()) {
    return { ok: false, reason: 'window sedang minimized' };
  }
  if (typeof win.setThumbarButtons !== 'function') {
    return { ok: false, reason: 'setThumbarButtons tidak tersedia (bukan Windows)' };
  }

  const buttons = buildThumbarButtons(iconDir, playback, makeThumbarActions((c) => {
    if (win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send('tray:command', c);
    }
  }), loadIcon);

  /* Periksa dulu: apakah ikon benar-benar ada dan terbaca? */
  for (const b of buttons) {
    if (b.icon && typeof b.icon.isEmpty === 'function') {
      if (b.icon.isEmpty()) {
        log('ikon kosong / tidak terbaca');
        return { ok: false, reason: 'ikon tidak terbaca' };
      }
      continue;
    }
    try {
      const st = fs.statSync(b.icon);
      if (st.size < 32) log(`ikon terlalu kecil: ${b.icon} (${st.size} byte)`);
    } catch (e) {
      log(`ikon TIDAK ADA: ${b.icon} — ${e.code || e.message}`);
      return { ok: false, reason: `ikon hilang: ${path.basename(b.icon)}` };
    }
  }

  try {
    const result = win.setThumbarButtons(buttons);
    log(`setThumbarButtons -> ${result}`);
    return { ok: result === true, reason: result === true ? 'terpasang' : 'ditolak Windows' };
  } catch (e) {
    log(`setThumbarButtons melempar: ${e && e.message}`);
    return { ok: false, reason: `error: ${e && e.message}` };
  }
}

/** Alasan kegagalan yang wajar (window belum siap) dan tidak perlu dicatat. */
function isExpectedSkip(result) {
  return (
    !!result &&
    !result.ok &&
    (result.reason === 'window belum tampil' || result.reason === 'window sedang minimized')
  );
}

module.exports = { AUMID, makeThumbarActions, buildThumbarButtons, updateThumbar, isExpectedSkip };
