'use strict';
/* Navigasi keyboard di daftar lagu & menu, dan dialog konfirmasi aplikasi. */
const path = require('node:path');
const fs = require('node:fs');
const { waitFor, buatPelapor, sleep } = require('../lib/cdp.cjs');
const { buatWav } = require('../lib/fixtures.cjs');

const js = (v) => JSON.stringify(v);
const judulBaris = `[...document.querySelectorAll('.track-row .track-name')].map((n) => n.textContent).join(',')`;
const aktif = `(document.activeElement.closest('.track-row')?.querySelector('.track-name')?.textContent || document.activeElement.textContent || document.activeElement.tagName)`;

/** Kirim tombol ke elemen yang sedang fokus. */
const tekan = (key, mod = {}) =>
  `(document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ${js(key)}, bubbles: true, cancelable: true, ...${js(mod)} })), true)`;

module.exports = async function ui(ctx) {
  const lapor = buatPelapor();
  const { cek } = lapor;
  const musik = path.join(ctx.root, 'music-ui');
  fs.mkdirSync(musik, { recursive: true });
  ['01 - Alfa', '02 - Bravo', '03 - Charlie'].forEach((n, i) => buatWav(path.join(musik, `${n}.wav`), 1 + i));

  await ctx.buka(ctx.userData('ui'), async ({ ev, info }) => {
    const scan = JSON.parse(await ev(`(async () => JSON.stringify(await window.api.scanLibrary(${js(musik)})))()`));
    const p = Object.fromEntries(scan.tracks.map((t) => [t.title, t.path]));
    await ev(`(async () => {
      const made = await window.api.createPlaylist('Kibor');
      await window.api.addToPlaylist(made.created.id, ${js([p.Alfa, p.Bravo, p.Charlie])});
      location.reload();
      return true;
    })()`);
    await waitFor(ev, `(() => { const b = [...document.querySelectorAll('.side-row')].find((n) => n.querySelector('.side-title')?.textContent === 'Kibor'); if (b) b.click(); return b ? 'ok' : null; })()`, 20000);
    await waitFor(ev, `${judulBaris} === 'Alfa,Bravo,Charlie' ? 'ok' : null`, 10000);

    const tabStop = await ev(`[...document.querySelectorAll('.track-row')].filter((r) => r.tabIndex === 0).length`);
    cek('daftar lagu punya tepat satu titik Tab', tabStop === 1, String(tabStop));

    await ev(`document.querySelector('.track-row[tabindex="0"]').focus(), true`);
    await ev(tekan('ArrowDown'));
    cek('↓ memindah fokus ke lagu berikutnya', (await ev(aktif)) === 'Bravo', await ev(aktif));
    await ev(tekan('End'));
    cek('End ke lagu terakhir', (await ev(aktif)) === 'Charlie');
    await ev(tekan('Home'));
    cek('Home ke lagu pertama', (await ev(aktif)) === 'Alfa');

    await ev(tekan('ArrowDown', { altKey: true }));
    const geser = await waitFor(ev, `${judulBaris} === 'Bravo,Alfa,Charlie' ? 'ok' : null`, 5000);
    cek('Alt+↓ menggeser lagu di playlist', geser === 'ok', await ev(judulBaris));
    await sleep(100);
    cek('fokus tetap di lagu yang digeser', (await ev(aktif)) === 'Alfa', await ev(aktif));

    await ev(tekan('Delete'));
    const hapus = await waitFor(ev, `${judulBaris} === 'Bravo,Charlie' ? 'ok' : null`, 5000);
    cek('Delete mengeluarkan lagu dari playlist', hapus === 'ok', await ev(judulBaris));
    await sleep(100);
    cek('fokus pindah ke lagu berikutnya setelah Delete', (await ev(aktif)) === 'Charlie', await ev(aktif));

    await ev(tekan('F10', { shiftKey: true }));
    const menu = await waitFor(ev, `document.activeElement.classList.contains('ctx-item') ? document.activeElement.textContent : null`, 3000);
    cek('Shift+F10 membuka menu dan memfokuskan item pertama', menu === 'Putar sekarang', menu);
    await ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })), true)`);
    cek('↓ di menu pindah ke item berikutnya', (await ev('document.activeElement.textContent')) === 'Putar berikutnya');
    const spasi = await ev(`(() => {
      const a = document.querySelector('audio');
      const before = a.paused;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      return before === a.paused;
    })()`);
    cek('tombol di menu tidak memicu pintasan global', spasi === true);
    const kembali = await waitFor(ev, `!document.querySelector('.ctx-menu') && ${aktif} === 'Charlie' ? 'ok' : null`, 3000);
    cek('Escape menutup menu dan fokus kembali ke baris', kembali === 'ok', await ev(aktif));

    await ev(tekan('Enter'));
    const putar = await waitFor(ev, `document.querySelector('.player-title')?.textContent === 'Charlie' ? 'ok' : null`, 5000);
    cek('Enter memutar lagu', putar === 'ok');
    await ev(`document.querySelector('audio').pause(), true`);

    /* dialog konfirmasi hapus playlist manual: Escape = batal */
    await ev(`[...document.querySelectorAll('button.side-del')].find((b) => b.title === 'Hapus playlist "Kibor"').click(), true`);
    const dialog = await waitFor(ev, `document.querySelector('.dialog[role="alertdialog"] .dialog-title')?.textContent || null`, 3000);
    cek('hapus playlist memakai dialog konfirmasi aplikasi', dialog === 'Hapus playlist?', dialog);
    const fokusAwal = await waitFor(ev, `document.activeElement.textContent === 'Batal' ? 'Batal' : null`, 2000);
    cek('fokus awal di "Batal"', fokusAwal === 'Batal', await ev('document.activeElement.textContent'));
    await ev(`(window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })), true)`);
    await waitFor(ev, `!document.querySelector('.dialog') ? 'ok' : null`, 3000);
    const masih = await ev(`(async () => (await window.api.loadLibrary()).playlists.some((p) => p.name === 'Kibor'))()`);
    cek('Escape membatalkan penghapusan', masih === true);

    /* playlist manual disimpan di playlists.json; edit tidak menulis ulang library.json */
    const libFile = path.join(info.userData, 'library.json');
    const plFile = path.join(info.userData, 'playlists.json');
    cek('playlists.json dibuat', fs.existsSync(plFile));
    const libSebelum = fs.statSync(libFile).mtimeMs;
    await sleep(50);
    await ev(`(async () => {
      const pl = (await window.api.loadLibrary()).playlists.find((x) => x.name === 'Kibor');
      await window.api.renamePlaylist(pl.id, 'Kibor 2');
      return true;
    })()`);
    await sleep(300);
    cek('edit playlist tidak menulis ulang library.json', fs.statSync(libFile).mtimeMs === libSebelum);
    const isi = JSON.parse(fs.readFileSync(plFile, 'utf8'));
    cek('perubahan tersimpan di playlists.json', isi.playlists.some((x) => x.name === 'Kibor 2'));
  });

  /* migrasi: library.json versi lama berisi playlist, belum ada playlists.json */
  const lama = ctx.userData('ui-migrasi');
  fs.writeFileSync(
    path.join(lama, 'library.json'),
    JSON.stringify({ version: 2, sources: [], playlists: [{ id: 'pl_lama', name: 'Dari Versi Lama', kind: 'manual', paths: [], createdAt: 1 }] })
  );
  await ctx.buka(lama, async ({ ev }) => {
    const ada = await waitFor(
      ev,
      `[...document.querySelectorAll('.side-title')].some((n) => n.textContent === 'Dari Versi Lama') ? 'ada' : null`,
      20000
    );
    cek('migrasi: playlist dari library.json lama tetap tampil', ada === 'ada');
  });
  const pindah = path.join(lama, 'playlists.json');
  cek(
    'migrasi: playlist dipindah ke playlists.json',
    fs.existsSync(pindah) && JSON.parse(fs.readFileSync(pindah, 'utf8')).playlists[0].name === 'Dari Versi Lama'
  );

  return lapor;
};
