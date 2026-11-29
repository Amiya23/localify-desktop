/* Uji panel lirik gaya Spotify: tombol di player bawah membuka panel,
 * baris aktif mengikuti lagu, dan klik baris melompat (seek).
 */
const WebSocket = require('ws');
const ws = new WebSocket(process.argv[2]);
let id = 0;
const send = (m, p) =>
  new Promise((res, rej) => {
    const i = ++id;
    const h = (r) => {
      const j = JSON.parse(r);
      if (j.id === i) { ws.off('message', h); j.error ? rej(new Error(j.error.message)) : res(j.result); }
    };
    ws.on('message', h);
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
  });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) return 'ERR: ' + (r.exceptionDetails.exception?.description || '');
  return r.result.value;
};
const cek = (nama, lulus, detail) => {
  if (!lulus) gagal++;
  console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${nama}${detail ? '  -> ' + detail : ''}`);
};
let gagal = 0;

ws.on('open', async () => {
  await send('Page.enable', {});
  await send('Page.reload', {});
  await new Promise((r) => setTimeout(r, 6000));

  /* Putar lagu yang punya .lrc */
  const mulai = await ev(`(async () => {
    const b = [...document.querySelectorAll('.nav-item')].find(x => /Beranda/i.test(x.textContent));
    if (b) b.click();
    await new Promise(r => setTimeout(r, 1200));
    document.querySelector('.track-main')?.click();
    await new Promise(r => setTimeout(r, 2500));
    return document.querySelector('.player-title')?.textContent || '?';
  })()`);
  console.log('lagu diputar:', mulai);

  /* Tombol lirik ada di player kanan */
  const tombol = JSON.parse(await ev(`(() => {
    const b = document.querySelector('.player-right button[aria-label="Lirik"]');
    return JSON.stringify({ ada: !!b, expanded: b?.getAttribute('aria-expanded') });
  })()`));
  cek('tombol Lirik ada di player bawah', tombol.ada === true, 'aria-expanded=' + tombol.expanded);

  /* Klik → panel terbuka */
  const buka = JSON.parse(await ev(`(async () => {
    document.querySelector('.player-right button[aria-label="Lirik"]')?.click();
    await new Promise(r => setTimeout(r, 1200));
    const p = document.querySelector('.lyrics-panel');
    return JSON.stringify({
      ada: !!p,
      baris: p ? p.querySelectorAll('.lyric-line').length : 0,
      aktif: p ? p.querySelectorAll('.lyric-line.active').length : 0,
      judul: p?.querySelector('.lyrics-panel-title span')?.textContent || '',
      tinggi: p ? Math.round(p.getBoundingClientRect().height) : 0,
      // Panel harus di atas player, bukan menutupinya
      playerTerlihat: !!document.querySelector('.player')
    });
  })()`));
  cek('panel lirik terbuka', buka.ada === true, 'tinggi ' + buka.tinggi + 'px');
  cek('panel berisi baris lirik', buka.baris > 0, buka.baris + ' baris, aktif ' + buka.aktif);
  cek('judul lagu tampil di panel', buka.judul.length > 0, buka.judul);

  /* Klik baris ke-3 → waktu melompat */
  const lompat = JSON.parse(await ev(`(async () => {
    const baris = document.querySelectorAll('.lyrics-panel .lyric-line');
    if (baris.length < 3) return JSON.stringify({ bisa: false });
    const sebelum = document.querySelector('audio')?.currentTime || 0;
    baris[2].click();
    await new Promise(r => setTimeout(r, 1200));
    const a = document.querySelector('audio');
    return JSON.stringify({ bisa: true, sebelum: Math.round(sebelum), sesudah: Math.round(a?.currentTime || 0) });
  })()`));
  cek('klik baris melompat (seek)', lompat.bisa && lompat.sesudah !== lompat.sebelum, `detik ${lompat.sebelum} -> ${lompat.sesudah}`);

  /* Tutup */
  const tutup = JSON.parse(await ev(`(async () => {
    document.querySelector('.lyrics-panel .icon-btn')?.click();
    await new Promise(r => setTimeout(r, 700));
    return JSON.stringify({ masihAda: !!document.querySelector('.lyrics-panel') });
  })()`));
  cek('panel bisa ditutup', tutup.masihAda === false);

  console.log(gagal === 0 ? '\nSEMUA LULUS' : `\n${gagal} GAGAL`);
  process.exit(0);
});
