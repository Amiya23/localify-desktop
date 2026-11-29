/* Regresi pasca-hardening: pastikan fitur normal masih bekerja.
 * Catatan: beranda sengaja menampilkan 30 lagu + tautan "Lihat semua",
 * jadi jumlah baris di beranda BUKAN 244. Yang diuji adalah data backend.
 */
const WebSocket = require('ws');
const ws = new WebSocket(process.argv[2]);
let id = 0;
const send = (method, params) =>
  new Promise((res, rej) => {
    const myId = ++id;
    const onMsg = (raw) => {
      const m = JSON.parse(raw);
      if (m.id === myId) { ws.off('message', onMsg); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || '');
  return r.result.value;
};

let gagal = 0;
const cek = (nama, lulus, detail) => {
  if (!lulus) gagal++;
  console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${nama}${detail ? '  -> ' + detail : ''}`);
};

ws.on('open', async () => {
  /* Mulai dari keadaan bersih: view bisa tertinggal dari tes sebelumnya. */
  await send('Page.enable', {});
  await send('Page.reload', { ignoreCache: false });
  await new Promise((r) => setTimeout(r, 6000));

  /* 1. Data library dari backend */
  const lib = JSON.parse(await ev(`(async () => {
    await new Promise(r => setTimeout(r, 2000));
    const l = await window.api.loadLibrary();
    return JSON.stringify({ jumlah: (l.tracks || []).length, sumber: (l.sources || []).length });
  })()`));
  cek('backend memuat 244 lagu', lib.jumlah === 244, lib.jumlah + ' lagu, ' + lib.sumber + ' sumber');

  /* 2. Beranda menampilkan subset + tautan lihat semua.
   * View terakhir tersimpan di state, jadi harus dipindah dulu ke Beranda. */
  const beranda = JSON.parse(await ev(`(async () => {
    const b = [...document.querySelectorAll('.nav-item')].find(x => /Beranda/i.test(x.textContent));
    if (b) b.click();
    await new Promise(r => setTimeout(r, 1500));
    return JSON.stringify({
      baris: document.querySelectorAll('.track-row').length,
      adaTautan: [...document.querySelectorAll('.section-link')].some(e => /Lihat semua 244 lagu/.test(e.textContent))
    });
  })()`));
  cek('beranda render 30 lagu + tautan semua', beranda.baris === 30 && beranda.adaTautan, beranda.baris + ' baris');

  /* 3. Audio dari lm:// tetap bisa diputar */
  const putar = JSON.parse(await ev(`(async () => {
    document.querySelector('.track-main')?.click();
    await new Promise(r => setTimeout(r, 3000));
    const a = document.querySelector('audio');
    return JSON.stringify({ bunyi: !!a && !a.paused && a.currentTime > 1, waktu: a ? Math.round(a.currentTime) : 0 });
  })()`));
  cek('audio lm:// diputar', putar.bunyi === true, 'detik ' + putar.waktu);

  /* 4. Cover dari cache userData tetap tampil */
  const cover = JSON.parse(await ev(`(() => {
    const img = document.querySelector('.track-thumb img');
    return JSON.stringify({ ada: !!img, termuat: img ? img.naturalWidth > 0 : false });
  })()`));
  cek('cover dari cache tampil', cover.ada && cover.termuat, cover.ada ? 'naturalWidth>0' : 'tidak ada');

  /* 5. Seek (butuh range request) */
  const seek = JSON.parse(await ev(`(async () => {
    const a = document.querySelector('audio');
    if (!a) return JSON.stringify({ bisa: false });
    a.currentTime = 60;
    await new Promise(r => setTimeout(r, 900));
    return JSON.stringify({ bisa: true, waktu: Math.round(a.currentTime) });
  })()`));
  cek('seek via range request', seek.bisa && seek.waktu >= 55, 'detik ' + seek.waktu);

  /* 6. Lirik: tab sidebar sudah dihapus, lirik kini di panel player.
   * Uji dua hal: tab "Lirik" memang tidak ada lagi, dan panel lirik berfungsi. */
  const lirik = JSON.parse(await ev(`(async () => {
    const adaTabLirik = [...document.querySelectorAll('.nav-item')].some(b => /^\\s*Lirik\\s*$/i.test(b.textContent));
    // buka panel lewat tombol di player
    const tombol = [...document.querySelectorAll('.player-right .ctrl, .player-right button')]
      .find(b => /lirik/i.test(b.getAttribute('title') || b.getAttribute('aria-label') || ''));
    if (tombol) tombol.click();
    await new Promise(r => setTimeout(r, 1200));
    const panel = document.querySelector('.lyrics-panel');
    const baris = panel ? panel.querySelectorAll('.lyric-line').length : 0;
    return JSON.stringify({
      adaTabLirik,
      adaPanel: !!panel,
      baris,
      teks: panel ? panel.innerText.slice(0, 80).replace(/\\s+/g, ' ') : ''
    });
  })()`));
  cek('tab "Lirik" di sidebar sudah dihapus', lirik.adaTabLirik === false);
  cek('panel lirik di player berfungsi', lirik.adaPanel === true && lirik.baris > 0, lirik.baris + ' baris | ' + lirik.teks);

  console.log(gagal === 0 ? '\nSEMUA LULUS' : `\n${gagal} GAGAL`);
  process.exit(0);
});
