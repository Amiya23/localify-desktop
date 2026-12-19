'use strict';
/* Regresi untuk perbaikan stabilitas:
 *  - UI dimuat lewat app:// dan tidak bisa membaca file:// sembarang
 *  - urutan playlist manual dipertahankan
 *  - playlist manual tetap tampil setelah reload dan restart
 *  - penulisan state bersamaan tidak saling menimpa
 *  - lm:// melayani Range suffix ("bytes=-N") dengan benar
 *  - IPC lirik / Explorer / tambah ke playlist dibatasi ke folder library
 *  - library.json rusak dipulihkan dari .bak saat start
 */
const fs = require('node:fs');
const path = require('node:path');
const { waitFor, buatPelapor, sleep } = require('../lib/cdp.cjs');

const js = (v) => JSON.stringify(v);

async function namaSidebar(ev) {
  return (
    (await ev(`[...document.querySelectorAll('.side-title')].map((n) => n.textContent).join(' | ')`)) || ''
  );
}

module.exports = async function stabil(ctx) {
  const { musik } = ctx;
  const lapor = buatPelapor();
  const { cek } = lapor;
  const data = ctx.userData('stabil');
  const libraryFile = path.join(data, 'library.json');

  /* Lirik untuk satu lagu, di samping file lagunya. */
  fs.writeFileSync(path.join(musik, '01 - Alfa.lrc'), '[00:00.50]baris satu\n[00:01.00]baris dua\n');

  let paths = {};

  await ctx.buka(data, async ({ ev, info }) => {
    const href = await ev('location.href');
    cek('UI dimuat lewat app://', /^app:\/\/localify\//.test(href), href);

    const fileFetch = await ev(`(async () => {
      try { await fetch('file:///C:/Windows/win.ini'); return 'terbaca'; }
      catch { return 'ditolak'; }
    })()`);
    cek('renderer tidak bisa fetch file:// sembarang', fileFetch === 'ditolak', fileFetch);

    const scan = JSON.parse(await ev(`(async () => JSON.stringify(await window.api.scanLibrary(${js(musik)})))()`));
    cek('scan folder uji berhasil', scan.ok === true, `${(scan.tracks || []).length} track`);
    cek('track membawa field coverUrl', (scan.tracks || []).every((t) => 'coverUrl' in t));
    for (const t of scan.tracks || []) paths[t.title] = t.path;

    /* ---- urutan playlist manual ---- */
    const urutan = JSON.parse(
      await ev(`(async () => {
        const made = await window.api.createPlaylist('Urutan');
        const id = made.created.id;
        for (const p of ${js([paths.Charlie, paths.Alfa, paths.Bravo])}) {
          await window.api.addToPlaylist(id, [p]);
        }
        const res = await window.api.playlistTracks(id);
        return JSON.stringify(res.tracks.map((t) => t.title));
      })()`)
    );
    cek('playlist manual mempertahankan urutan tambah', urutan.join(',') === 'Charlie,Alfa,Bravo', urutan.join(','));

    const luar = JSON.parse(
      await ev(`(async () => {
        const pl = (await window.api.loadLibrary()).playlists.find((p) => p.name === 'Urutan');
        return JSON.stringify(await window.api.addToPlaylist(pl.id, ['C:\\\\Windows\\\\win.ini']));
      })()`)
    );
    cek('lagu di luar library ditolak masuk playlist', luar.ok === false, luar.error);

    /* ---- penulisan state bersamaan ---- */
    const keys = JSON.parse(
      await ev(`(async () => {
        const jobs = [];
        for (let i = 0; i < 30; i++) jobs.push(window.api.writeState({ ['k' + i]: i }));
        jobs.push(window.api.patchState({ sleep: { deadline: null, atEnd: false } }));
        await Promise.all(jobs);
        const st = await window.api.readState();
        return JSON.stringify(Object.keys(st).filter((k) => /^k\\d+$/.test(k) || k === 'sleep'));
      })()`)
    );
    cek('30 penulisan state bersamaan tidak saling menimpa', keys.length === 31, `${keys.length}/31 kunci`);

    /* ---- Range suffix di lm:// ---- */
    const size = fs.statSync(paths.Alfa).size;
    const range = JSON.parse(
      await ev(`(async () => {
        const url = await window.api.mediaUrl(${js(paths.Alfa)});
        const r = await fetch(url, { headers: { Range: 'bytes=-10' } });
        const b = await r.arrayBuffer();
        return JSON.stringify({ status: r.status, cr: r.headers.get('content-range'), len: b.byteLength });
      })()`)
    );
    cek(
      'Range "bytes=-10" = 10 byte terakhir',
      range.status === 206 && range.len === 10 && range.cr === `bytes ${size - 10}-${size - 1}/${size}`,
      `${range.status} ${range.cr} (${range.len} byte)`
    );

    /* ---- scope IPC ---- */
    const lirik = JSON.parse(await ev(`(async () => JSON.stringify(await window.api.lyricsFor(${js(paths.Alfa)})))()`));
    cek('lirik lagu di library terbaca', lirik.ok === true && /baris satu/.test(lirik.text));
    const lirikLuar = JSON.parse(
      await ev(`(async () => JSON.stringify(await window.api.lyricsFor('C:\\\\Windows\\\\lagu.mp3')))()`)
    );
    cek('lirik di luar library ditolak', lirikLuar.ok === false, lirikLuar.error);
    const explorer = await ev(`window.api.showItem('C:\\\\Windows\\\\win.ini')`);
    cek('"Buka di Explorer" di luar library ditolak', explorer === false);

    /* ---- reload: playlist manual tetap di sidebar ---- */
    try {
      await ev(`(() => { location.reload(); return true; })()`);
    } catch {
      /* konteks hancur karena reload */
    }
    const setelahReload = await waitFor(
      ev,
      `[...document.querySelectorAll('.side-title')].some((n) => n.textContent === 'Urutan') ? 'ada' : null`,
      20000
    );
    cek('playlist manual tampil setelah reload', setelahReload === 'ada', await namaSidebar(ev));

    /* ---- debounce volume tetap tersimpan ---- */
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true })) || true`);
    await sleep(1200);
    const vol = await ev(`(async () => (await window.api.readState()).volume)()`);
    cek('perubahan volume tersimpan setelah debounce', Math.abs(vol - 0.8) < 1e-9, String(vol));

    /* Penulisan library kedua (ganti nama sumber ke namanya sendiri) supaya
     * versi sebelumnya tersimpan sebagai .bak. Edit playlist manual tidak lagi
     * menulis library.json, dan scan tanpa perubahan juga tidak. */
    const ganti = JSON.parse(await ev(`(async () => {
      const src = (await window.api.loadLibrary()).sources[0];
      return JSON.stringify(await window.api.renameSource(src.id, src.name));
    })()`));
    cek('ganti nama sumber ke nama yang sama diterima', ganti.ok === true, ganti.error);

    await sleep(300);
    cek('tidak ada library.json.tmp tersisa', !fs.existsSync(`${libraryFile}.tmp`));
    cek('library.json.bak dibuat', fs.existsSync(`${libraryFile}.bak`));
    cek('userData sesuai folder uji', path.resolve(info.userData) === path.resolve(data));
  });

  /* ---- restart: playlist manual masih ada, urutan benar di UI ---- */
  await ctx.buka(data, async ({ ev }) => {
    const ada = await waitFor(
      ev,
      `[...document.querySelectorAll('.side-title')].some((n) => n.textContent === 'Urutan') ? 'ada' : null`,
      20000
    );
    cek('restart: playlist manual tampil di sidebar', ada === 'ada', await namaSidebar(ev));

    await ev(`(() => {
      const b = [...document.querySelectorAll('.side-row')].find((n) => n.textContent.includes('Urutan'));
      if (b) b.click();
      return !!b;
    })()`);
    const judul = await waitFor(
      ev,
      `(() => {
        const t = [...document.querySelectorAll('.track-row .track-name')].map((n) => n.textContent);
        return t.length === 3 ? t.join(',') : null;
      })()`,
      10000
    );
    cek('restart: urutan playlist di UI benar', judul === 'Charlie,Alfa,Bravo', judul);
  });

  /* ---- tanpa switch e2e: folder harus dipilih lewat dialog ---- */
  await ctx.buka(
    ctx.userData('stabil-strict'),
    async ({ ev }) => {
      const res = JSON.parse(
        await ev(`(async () => JSON.stringify(await window.api.scanLibrary(${js(musik)})))()`)
      );
      cek('scan folder yang tidak dipilih lewat dialog ditolak', res.ok === false, res.error);
      const blocked = await ev(`(async () => {
        const r = await fetch(await window.api.mediaUrl(${js(paths.Alfa)}));
        return r.status;
      })()`);
      cek('lm:// menolak file dari folder yang belum terdaftar', blocked === 403, String(blocked));
    },
    { strict: true }
  );

  /* ---- library.json rusak -> dipulihkan dari .bak ---- */
  fs.writeFileSync(libraryFile, '{"version":2,"sources":[{"terpotong');
  await ctx.buka(data, async ({ ev }) => {
    const folder = await waitFor(
      ev,
      `[...document.querySelectorAll('.side-title')].some((n) => n.textContent === 'music-stabil') ? 'ada' : null`,
      20000
    );
    cek('library.json rusak: playlist folder dipulihkan dari .bak', folder === 'ada', await namaSidebar(ev));
  });
  const log = fs.existsSync(path.join(data, 'error.log'))
    ? fs.readFileSync(path.join(data, 'error.log'), 'utf8')
    : '';
  cek('pemulihan dicatat di error.log', /dipulihkan dari \.bak/.test(log));

  return lapor;
};
