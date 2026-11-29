/* Tata letak panel lirik: player tetap terlihat, klik judul lagu membuka panel. */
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
const ev = async (e) => {
  const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
  return r.exceptionDetails ? 'ERR: ' + (r.exceptionDetails.exception?.description || '') : r.result.value;
};
let gagal = 0;
const cek = (n, l, d) => { if (!l) gagal++; console.log(`${l ? 'LULUS' : 'GAGAL'}  ${n}${d ? '  -> ' + d : ''}`); };

ws.on('open', async () => {
  await send('Page.enable', {});
  await send('Page.reload', {});
  await new Promise((r) => setTimeout(r, 6000));

  await ev(`(async () => {
    const b = [...document.querySelectorAll('.nav-item')].find(x => /Beranda/i.test(x.textContent));
    b?.click();
    await new Promise(r => setTimeout(r, 1000));
    document.querySelector('.track-main')?.click();
    await new Promise(r => setTimeout(r, 2000));
  })()`);

  /* Klik judul lagu di player → panel terbuka.
   * Pastikan panel tertutup dulu: tes sebelumnya bisa meninggalkannya terbuka,
   * dan klik judul adalah toggle — kalau sudah terbuka, klik akan menutupnya. */
  const lewatJudul = JSON.parse(await ev(`(async () => {
    if (document.querySelector('.lyrics-panel')) {
      document.querySelector('.lyrics-panel .icon-btn')?.click();
      await new Promise(r => setTimeout(r, 800));
    }
    const meta = document.querySelector('.player-meta');
    const adaPanelAwal = !!document.querySelector('.lyrics-panel');
    meta?.click();
    await new Promise(r => setTimeout(r, 900));
    return JSON.stringify({ adaPanelAwal, adaPanelAkhir: !!document.querySelector('.lyrics-panel') });
  })()`));
  cek('klik judul lagu membuka panel', lewatJudul.adaPanelAwal === false && lewatJudul.adaPanelAkhir === true);

  /* Tata letak: semua bagian utama masih di dalam viewport */
  const tata = JSON.parse(await ev(`(() => {
    const vh = window.innerHeight;
    const r = (sel) => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }; };
    return JSON.stringify({
      vh,
      titlebar: r('.titlebar'),
      main: r('.main'),
      panel: r('.lyrics-panel'),
      player: r('.player'),
      scrollBocor: document.documentElement.scrollHeight > vh + 2,
      docH: document.documentElement.scrollHeight
    });
  })()`));
  const playerUtuh = tata.player && tata.player.bottom <= tata.vh + 1 && tata.player.h > 70;
  cek('player tetap utuh di bawah', playerUtuh, tata.player ? `bottom ${tata.player.bottom}/${tata.vh}, tinggi ${tata.player.h}` : 'tidak ada');
  cek('panel tepat di atas player', tata.panel && tata.player && Math.abs(tata.panel.bottom - tata.player.top) <= 1, tata.panel ? `panel.bottom ${tata.panel.bottom} vs player.top ${tata.player.top}` : 'tidak ada');
  cek('isi utama masih punya ruang', tata.main && tata.main.h > 150, tata.main ? tata.main.h + 'px' : 'tidak ada');
  cek('tidak ada scroll halaman bocor', tata.scrollBocor === false, `docH ${tata.docH} vs vh ${tata.vh}`);

  console.log(gagal === 0 ? '\nSEMUA LULUS' : `\n${gagal} GAGAL`);
  process.exit(0);
});
