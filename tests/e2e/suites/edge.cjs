'use strict';
/* Dua jalur edge: guard komposisi IME dan nama playlist di atas 60 karakter. */
const fs = require('node:fs');
const path = require('node:path');
const { sleep, waitFor, evalUlang, buatPelapor } = require('../lib/cdp.cjs');

const setInput = (nilai) => `
  (() => {
    const i = document.querySelector('.dialog-input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(i, ${JSON.stringify(nilai)});
    i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()
`;

const bukaPlaylistBaru = `
  (() => {
    const b = [...document.querySelectorAll('button')].find(x => /Playlist baru/i.test(x.textContent));
    if (!b) return false;
    b.click();
    return true;
  })()
`;

module.exports = async function edge(ctx) {
  const { musikPanjang, userData } = ctx;
  const sumberPanjang = path.basename(musikPanjang);
  const lapor = buatPelapor();
  const { cek } = lapor;

  await ctx.buka(userData('edge'), async ({ ev }) => {
    await waitFor(ev, `[...document.querySelectorAll('button')].some(b => /Playlist baru/i.test(b.textContent))`);

    await ev(bukaPlaylistBaru);
    await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    await ev(setInput('Komposisi'));

    const komposisi = JSON.parse(
      await ev(
        `(async () => {
          const i = document.querySelector('.dialog-input');
          i.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
          document.querySelector('.dialog').requestSubmit();
          await new Promise(r => setTimeout(r, 500));
          return JSON.stringify({
            masihTerbuka: !!document.querySelector('.dialog'),
            dibuat: [...document.querySelectorAll('.side-title')].some(x => x.textContent === 'Komposisi')
          });
        })()`
      )
    );
    cek('submit di tengah komposisi IME diabaikan', komposisi.masihTerbuka === true && komposisi.dibuat === false);

    const setelahKomposisi = JSON.parse(
      await ev(
        `(async () => {
          const i = document.querySelector('.dialog-input');
          i.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
          document.querySelector('.dialog').requestSubmit();
          await new Promise(r => setTimeout(r, 900));
          return JSON.stringify({
            tertutup: !document.querySelector('.dialog'),
            dibuat: [...document.querySelectorAll('.side-title')].some(x => x.textContent === 'Komposisi')
          });
        })()`
      )
    );
    cek('setelah komposisi selesai, submit normal', setelahKomposisi.tertutup === true && setelahKomposisi.dibuat === true);

    const scan = JSON.parse(
      (await evalUlang(
        ev,
        `(async () => JSON.stringify(await window.api.scanLibrary(${JSON.stringify(musikPanjang)})))()`,
        60000
      )) || '{"ok":false}'
    );
    cek('scan folder bernama panjang berhasil', scan.ok === true, scan.error || '');
    cek(
      'nama folder panjang tidak dipotong saat scan',
      scan.source && scan.source.name.length === sumberPanjang.length,
      scan.source ? `${scan.source.name.length} karakter` : 'tidak ada source'
    );

    try {
      await ev(`(() => { location.reload(); return true; })()`);
    } catch {
      /* konteks hancur karena reload */
    }
    await sleep(1500);
    const adaSumber = await waitFor(
      ev,
      `(() => [...document.querySelectorAll('.side-title')].some(x => x.textContent === ${JSON.stringify(
        sumberPanjang
      )}))()`,
      20000
    );
    cek('playlist bernama panjang tampil utuh di sidebar', adaSumber === true);

    /* Buka rename lalu langsung submit tanpa mengubah apa pun. */
    await ev(
      `(() => {
        const wrap = [...document.querySelectorAll('.side-row-wrap')]
          .find(w => w.querySelector('.side-title') && w.querySelector('.side-title').textContent === ${JSON.stringify(
            sumberPanjang
          )});
        if (!wrap) return false;
        wrap.querySelector('.side-edit').click();
        return true;
      })()`
    );
    await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    const nilaiAwal = await ev(`document.querySelector('.dialog-input').value`);
    cek('dialog rename menampilkan nama panjang utuh', nilaiAwal === sumberPanjang, `${nilaiAwal.length} karakter`);

    await ev(`(() => { document.querySelector('.dialog').requestSubmit(); return true; })()`);
    await waitFor(ev, `!document.querySelector('.dialog')`, 5000);
    const toast = await ev(`(document.querySelector('.toast') || {}).textContent || ''`);
    cek('nama panjang yang tidak diubah tidak memicu galat', !/maksimal/i.test(toast), toast);

    const lib = JSON.parse(fs.readFileSync(path.join(userData('edge'), 'library.json'), 'utf8'));
    const tersimpan = (lib.sources || []).find((s) => s.id === scan.source?.id);
    cek(
      'nama panjang di library.json tidak terpotong',
      tersimpan && tersimpan.name.length === sumberPanjang.length,
      tersimpan ? `${tersimpan.name.length} karakter` : 'tidak ditemukan'
    );

    await ev(
      `(() => {
        const wrap = [...document.querySelectorAll('.side-row-wrap')]
          .find(w => w.querySelector('.side-title') && w.querySelector('.side-title').textContent === ${JSON.stringify(
            sumberPanjang
          )});
        if (!wrap) return false;
        wrap.querySelector('.side-edit').click();
        return true;
      })()`
    );
    await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
    await ev(setInput('b'.repeat(61)));
    await ev(`(() => { document.querySelector('.dialog').requestSubmit(); return true; })()`);
    const panjangErr = await waitFor(ev, `!!document.querySelector('.dialog-error')`, 4000);
    const pesan = await ev(`(document.querySelector('.dialog-error') || {}).textContent || ''`);
    cek('nama 61 karakter ditolak dengan pesan jelas', !!panjangErr, pesan);
    await ev(
      `(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`
    );
    await waitFor(ev, `!document.querySelector('.dialog')`, 3000);

    const lib2 = JSON.parse(fs.readFileSync(path.join(userData('edge'), 'library.json'), 'utf8'));
    const akhir = (lib2.sources || []).find((s) => s.id === scan.source?.id);
    cek(
      'nama panjang tetap utuh setelah percobaan gagal',
      akhir && akhir.name === sumberPanjang,
      akhir ? `${akhir.name.length} karakter` : ''
    );
  });

  return lapor;
};
