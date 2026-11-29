'use strict';
/* Membuktikan jalur putar bekerja: pindai folder, klik putar semua, dan pastikan
 * <audio> benar-benar berjalan lewat protokol lm://. */
const { waitFor, buatPelapor } = require('../lib/cdp.cjs');

module.exports = async function playback(ctx) {
  const { musik } = ctx;
  const lapor = buatPelapor();
  const { cek } = lapor;

  await ctx.buka(ctx.userData('playback'), async ({ ev }) => {
    const scan = JSON.parse(
      await ev(`(async () => JSON.stringify(await window.api.scanLibrary(${JSON.stringify(musik)})))()`)
    );
    cek('scan folder uji berhasil', scan.ok === true, `${(scan.tracks || []).length} track`);

    try {
      await ev(`(() => { location.reload(); return true; })()`);
    } catch {
      /* konteks hancur karena reload */
    }

    const siap = await waitFor(
      ev,
      `(() => {
        const b = document.querySelector('.play-all');
        const baris = document.querySelectorAll('.track-row').length;
        return b && baris > 0 ? 'siap (' + baris + ' baris)' : null;
      })()`,
      40000
    );
    cek('daftar lagu tampil setelah reload', !!siap, siap);

    const klik = await ev(
      `(() => {
        const b = document.querySelector('.play-all');
        if (!b) return false;
        b.click();
        return true;
      })()`
    );
    cek('tombol putar semua bisa diklik', klik === true);

    const main = await waitFor(
      ev,
      `(() => {
        const a = document.querySelector('audio');
        return a && !a.paused && a.currentTime > 0 ? 'playing' : null;
      })()`,
      20000
    );
    cek('audio berjalan (lm:// mengalir)', main === 'playing', main);

    const judul = await ev(`document.querySelector('.player-title')?.textContent || ''`);
    cek('judul lagu tampil di pemutar', judul === 'Uji', judul);
  });

  return lapor;
};
