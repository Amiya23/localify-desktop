'use strict';
/* Overlay media Windows (SMTC): posisi, durasi, dan artwork harus benar-benar
 * sampai ke sistem, bukan hanya ke <audio>. Tidak ikut suite default karena
 * bergantung pada Windows Runtime; jalankan dengan --suite smtc. */
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { sleep, waitFor, buatPelapor } = require('../lib/cdp.cjs');

const PROBE = path.join(__dirname, '..', 'lib', 'smtc-probe.ps1');

function bacaSmtc() {
  try {
    const out = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PROBE],
      { encoding: 'utf8', timeout: 30000 }
    ).trim();
    return JSON.parse(out);
  } catch (err) {
    return { ada: false, galat: err.message.split(/\r?\n/)[0] };
  }
}

const waktuAudio = `(() => {
  const a = document.querySelector('audio');
  return a ? Math.round(a.currentTime * 10) / 10 : -1;
})()`;

module.exports = async function smtc(ctx) {
  const lapor = buatPelapor();
  const { cek } = lapor;

  if (process.platform !== 'win32') {
    console.log('LEWAT  suite smtc hanya untuk Windows');
    return lapor;
  }

  const folder = ctx.musikNyata || ctx.musik;

  await ctx.buka(ctx.userData('smtc'), async ({ ev }) => {
    const scan = JSON.parse(
      await ev(
        `(async () => JSON.stringify(await window.api.scanLibrary(${JSON.stringify(folder)})))()`,
        120000
      )
    );
    const bercover = (scan.tracks || []).filter((t) => t.cover);
    cek('scan folder uji berhasil', scan.ok === true, `${(scan.tracks || []).length} track`);

    try {
      await ev(`(() => { location.reload(); return true; })()`);
    } catch {
      /* konteks hancur karena reload */
    }

    const siap = await waitFor(ev, `!!document.querySelector('.play-all')`, 40000);
    cek('tombol putar semua tampil', siap === true);
    await ev(`(() => { document.querySelector('.play-all').click(); return true; })()`);

    const main = await waitFor(
      ev,
      `(() => {
        const a = document.querySelector('audio');
        return a && !a.paused && a.currentTime > 0 ? true : null;
      })()`,
      20000
    );
    cek('audio berjalan sebelum cek SMTC', main === true);
    if (!main) return;

    await sleep(2500);
    const audio1 = Number(await ev(waktuAudio));
    const s1 = bacaSmtc();
    cek('sesi SMTC untuk Localify ada', s1.ada === true, s1.galat || '');

    if (s1.ada) {
      const selisih = Math.abs(s1.pos - audio1);
      cek(
        'posisi SMTC mendekati audio',
        selisih <= 2,
        `smtc ${s1.pos} dtk vs audio ${audio1} dtk`
      );

      await sleep(5000);
      const audio2 = Number(await ev(waktuAudio));
      const s2 = bacaSmtc();
      const selisih2 = s2.ada ? Math.abs(s2.pos - audio2) : 999;
      cek(
        'posisi SMTC masih segar setelah 5 dtk',
        selisih2 <= 2,
        `smtc ${s2.pos} vs audio ${audio2}`
      );
      cek('durasi SMTC terisi', s2.ada && s2.dur > 1, `dur ${s2.dur} dtk`);
      if (bercover.length > 0) {
        cek('artwork sampai ke SMTC', s2.ada && s2.art === true, `art=${s2.art}`);
      } else {
        console.log('LEWAT  artwork: folder uji tidak punya cover (pakai --music untuk folder asli)');
      }
    }
  });

  return lapor;
};
