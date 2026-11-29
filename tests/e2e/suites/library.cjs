'use strict';
/* Opsional: pindai folder musik asli (argumen --music) untuk memastikan judul,
 * artis, dan cover diekstrak dengan benar. */
const fs = require('node:fs');
const { buatPelapor } = require('../lib/cdp.cjs');

module.exports = async function library(ctx) {
  const lapor = buatPelapor();
  const { cek } = lapor;

  if (!ctx.musikNyata) {
    console.log('LEWAT  suite library butuh --music <folder>');
    return lapor;
  }

  await ctx.buka(ctx.userData('library'), async ({ ev }) => {
    const scan = JSON.parse(
      await ev(
        `(async () => JSON.stringify(await window.api.scanLibrary(${JSON.stringify(ctx.musikNyata)})))()`,
        120000
      )
    );
    const tracks = scan.tracks || [];
    cek('scan folder asli berhasil', scan.ok === true, `${tracks.length} track`);

    const bercover = tracks.filter((t) => t.cover);
    cek('ada lagu dengan cover', bercover.length > 0, `${bercover.length}/${tracks.length}`);

    const hilang = bercover.filter((t) => !fs.existsSync(t.cover));
    cek('semua berkas cover ada di disk', bercover.length > 0 && hilang.length === 0, `${hilang.length} hilang`);

    for (const t of tracks.slice(0, 3)) {
      console.log(`        ${t.title} — ${t.artist} | ${t.album} | ${Math.round(t.duration)}s | ${t.codec}`);
    }
  });

  return lapor;
};
