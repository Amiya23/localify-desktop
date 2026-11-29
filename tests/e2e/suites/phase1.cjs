'use strict';
/* Fase 1: dialog nama (buat/rename), refresh folder, watcher, decode lm://,
 * dan batas mediaScope. */
const fs = require('node:fs');
const path = require('node:path');
const { sleep, waitFor, reload, buatPelapor } = require('../lib/cdp.cjs');
const { buatWav } = require('../lib/fixtures.cjs');

const SET_INPUT = (nilai) => `
  (() => {
    const i = document.querySelector('.dialog-input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(i, ${JSON.stringify(nilai)});
    i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()
`;

const BUKA_PLAYLIST_BARU = `
  (() => {
    const b = [...document.querySelectorAll('button')].find(x => /Playlist baru/i.test(x.textContent));
    if (!b) return false;
    b.click();
    return true;
  })()
`;

module.exports = async function phase1(ctx) {
  const { musik } = ctx;
  const namaMusik = path.basename(musik);
  const lapor = buatPelapor();
  const { cek } = lapor;

  await ctx.buka(ctx.userData('phase1'), async ({ ev, info }) => {
    const tombol = await waitFor(
      ev,
      `(() => {
        const b = [...document.querySelectorAll('button')].find(x => /Playlist baru/i.test(x.textContent));
        return b ? b.textContent.trim() : null;
      })()`
    );
    cek('tombol "Playlist baru" ada', !!tombol, tombol);

    await ev(BUKA_PLAYLIST_BARU);
    const adaDialog = await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    cek('dialog terbuka (bukan window.prompt)', !!adaDialog);

    const detail = JSON.parse(
      await ev(
        `(() => {
          const d = document.querySelector('.dialog');
          const i = document.querySelector('.dialog-input');
          return JSON.stringify({
            judul: d ? d.querySelector('.dialog-title').textContent : '',
            nilai: i ? i.value : null
          });
        })()`
      )
    );
    cek('nilai awal terisi', detail.nilai === 'Playlist Baru', detail.nilai);
    cek('judul dialog benar', detail.judul === 'Playlist baru', detail.judul);

    const fokus = await waitFor(
      ev,
      `document.activeElement === document.querySelector('.dialog-input')`,
      3000
    );
    cek('input otomatis fokus', fokus === true);

    await ev(SET_INPUT(''));
    const disabled = await waitFor(
      ev,
      `(() => {
        const btn = [...document.querySelectorAll('.dialog-actions button')].find(b => b.type === 'submit');
        return btn && btn.disabled ? true : null;
      })()`,
      3000
    );
    cek('submit disabled saat nama kosong', disabled === true);

    await ev(SET_INPUT('Uji Fase 1'));
    await ev(`(() => { document.querySelector('.dialog').requestSubmit(); return true; })()`);

    const tertutup = await waitFor(ev, `!document.querySelector('.dialog')`, 5000);
    cek('dialog tertutup setelah submit', tertutup === true);

    const muncul = await waitFor(
      ev,
      `[...document.querySelectorAll('.side-title')].some(x => x.textContent === 'Uji Fase 1')`,
      5000
    );
    cek('playlist muncul di sidebar', muncul === true);

    await ev(
      `(() => {
        const wrap = [...document.querySelectorAll('.side-row-wrap')]
          .find(w => /Uji Fase 1/.test(w.textContent));
        if (!wrap) return false;
        wrap.querySelector('.side-edit').click();
        return true;
      })()`
    );
    const adaRename = await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    cek('dialog rename terbuka', !!adaRename);
    const nilaiRename = await ev(`document.querySelector('.dialog-input').value`);
    cek('nilai awal = nama sekarang', nilaiRename === 'Uji Fase 1', nilaiRename);

    await ev(SET_INPUT('uji fase 1'));
    await ev(`(() => { document.querySelector('.dialog').requestSubmit(); return true; })()`);
    const tutupRename = await waitFor(ev, `!document.querySelector('.dialog')`, 5000);
    const namaBaru = await waitFor(
      ev,
      `[...document.querySelectorAll('.side-title')].some(x => x.textContent === 'uji fase 1')`,
      5000
    );
    cek('rename beda huruf besar/kecil diterima', tutupRename === true && namaBaru === true);

    await ev(BUKA_PLAYLIST_BARU);
    await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    await ev(SET_INPUT('uji fase 1'));
    await ev(`(() => { document.querySelector('.dialog').requestSubmit(); return true; })()`);
    const galat = await waitFor(ev, `!!document.querySelector('.dialog-error')`, 3000);
    const pesan = galat ? await ev(`document.querySelector('.dialog-error').textContent`) : '';
    cek('nama duplikat ditolak dengan pesan', !!galat, pesan);
    cek('dialog tetap terbuka saat galat', !!(await ev(`!!document.querySelector('.dialog')`)));

    await ev(
      `(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return true;
      })()`
    );
    const tutup = await waitFor(ev, `!document.querySelector('.dialog')`, 3000);
    cek('Escape menutup dialog', tutup === true);

    await ev(BUKA_PLAYLIST_BARU);
    await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    const space = await ev(
      `(() => {
        const a = document.querySelector('audio');
        const sebelum = a ? a.paused : null;
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true }));
        return JSON.stringify({ sebelum, sesudah: a ? a.paused : null });
      })()`
    );
    cek(
      'Space tidak memicu play saat dialog terbuka',
      JSON.parse(space).sebelum === JSON.parse(space).sesudah,
      space
    );
    await ev(
      `(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`
    );
    await waitFor(ev, `!document.querySelector('.dialog')`, 3000);

    const scan = JSON.parse(
      await ev(`(async () => JSON.stringify(await window.api.scanLibrary(${JSON.stringify(musik)})))()`)
    );
    cek(
      'scan folder uji berhasil',
      scan.ok === true && Array.isArray(scan.tracks) && scan.tracks.length === 1,
      `${(scan.tracks || []).length} track`
    );

    /* Reload supaya renderer memuat sumber dari cache, seperti start ulang. */
    await reload(ev);
    const namaSumber = await waitFor(
      ev,
      `(() => {
        const t = [...document.querySelectorAll('.side-title')].map(e => e.textContent);
        return t.find(x => x === ${JSON.stringify(namaMusik)}) || null;
      })()`,
      20000
    );
    cek('sumber muncul setelah reload', !!namaSumber, namaSumber);

    const klikRefresh = await ev(
      `(() => {
        const b = [...document.querySelectorAll('.tb-btn')].find(x => /Scan ulang/i.test(x.title || ''));
        if (!b) return false;
        b.click();
        return true;
      })()`
    );
    cek('tombol "Scan ulang" ada dan bisa diklik', klikRefresh === true);
    await sleep(4000);

    let stateDisk = {};
    try {
      stateDisk = JSON.parse(fs.readFileSync(path.join(info.userData, 'state.json'), 'utf8'));
    } catch {
      stateDisk = {};
    }
    cek(
      'folder aktif tersimpan setelah scan ulang',
      path.resolve(stateDisk.folder || '') === path.resolve(musik),
      stateDisk.folder
    );

    buatWav(path.join(musik, '02 - Uji Lagi.wav'));
    const toast = await waitFor(
      ev,
      `(() => {
        const t = document.querySelector('.toast');
        return t && /Playlist diperbarui/i.test(t.textContent) ? t.textContent : null;
      })()`,
      20000
    );
    cek('watcher memicu refresh dan toast sukses', !!toast, toast);

    const namaPersen = path.join(musik, '100%41 Pure.wav');
    buatWav(namaPersen);
    const bacaPersen = JSON.parse(
      await ev(
        `(async () => {
          const url = await window.api.mediaUrl(${JSON.stringify(namaPersen)});
          const res = await fetch(url);
          return JSON.stringify({ status: res.status, url });
        })()`
      )
    );
    cek(
      'file dengan "%41" di nama bisa dibaca lm://',
      bacaPersen.status === 200,
      'status ' + bacaPersen.status
    );

    const luar = JSON.parse(
      await ev(
        `(async () => {
          const url = await window.api.mediaUrl('C:\\\\Windows\\\\win.ini');
          const res = await fetch(url);
          return JSON.stringify({ status: res.status });
        })()`
      )
    );
    cek('file di luar library tetap ditolak', luar.status === 403, 'status ' + luar.status);
  });

  return lapor;
};
