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
 * (dirIkon, playback, aksi?) — aksi opsional, default kirim 'tray:command'.
 */
function buildThumbarButtons(dirIkon, playback, aksi) {
  const p = playback || {};
  const acts = aksi || makeThumbarActions(() => {});
  /* CATATAN: jangan pakai flags 'nodelay' — Electron tidak mengenalnya dan
     satu flag asing membuat setThumbarButtons mengembalikan false. */
  return [
    {
      tooltip: 'Sebelumnya',
      icon: path.join(dirIkon, 'prev.png'),
      click: acts.prev
    },
    {
      tooltip: p.isPlaying ? 'Jeda' : 'Putar',
      icon: path.join(dirIkon, p.isPlaying ? 'pause.png' : 'play.png'),
      click: acts.toggle
    },
    {
      tooltip: 'Berikutnya',
      icon: path.join(dirIkon, 'next.png'),
      click: acts.next
    }
  ];
}

/**
 * Terapkan tombol ke window.
 * PENTING: setThumbarButtons mengembalikan boolean; kegagalan (mis. ikon tak
 * terbaca) TIDAK melempar error, jadi nilai baliknya wajib diperiksa.
 *
 * Mengembalikan { ok, alasan } supaya pemanggil bisa mencatat penyebabnya.
 */
function updateThumbar(win, dirIkon, playback, catat) {
  const log = typeof catat === 'function' ? catat : () => {};
  if (!win || typeof win.isDestroyed !== 'function' || win.isDestroyed()) {
    return { ok: false, alasan: 'window sudah dimusnahkan' };
  }
  if (win.isMinimized && win.isMinimized()) {
    return { ok: false, alasan: 'window sedang minimized' };
  }
  if (typeof win.setThumbarButtons !== 'function') {
    return { ok: false, alasan: 'setThumbarButtons tidak tersedia (bukan Windows)' };
  }

  const tombol = buildThumbarButtons(dirIkon, playback, makeThumbarActions((c) => {
    if (win.webContents && !win.webContents.isDestroyed()) {
      win.webContents.send('tray:command', c);
    }
  }));

  /* Periksa dulu: apakah berkas ikon benar-benar ada dan terbaca? */
  for (const t of tombol) {
    try {
      const st = fs.statSync(t.icon);
      if (st.size < 32) log(`ikon terlalu kecil: ${t.icon} (${st.size} byte)`);
    } catch (e) {
      log(`ikon TIDAK ADA: ${t.icon} — ${e.code || e.message}`);
      return { ok: false, alasan: `ikon hilang: ${path.basename(t.icon)}` };
    }
  }

  try {
    const hasil = win.setThumbarButtons(tombol);
    log(`setThumbarButtons -> ${hasil}`);
    return { ok: hasil === true, alasan: hasil === true ? 'terpasang' : 'ditolak Windows' };
  } catch (e) {
    log(`setThumbarButtons melempar: ${e && e.message}`);
    return { ok: false, alasan: `error: ${e && e.message}` };
  }
}

module.exports = { AUMID, makeThumbarActions, buildThumbarButtons, updateThumbar };
