/* Fokus: baris aktif harus di TENGAH panel (tidak terhalang player),
 * dan scrollbar harus gelap senada tema, bukan putih bawaan Chromium.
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
const ev = async (e) => {
  const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
  return r.exceptionDetails ? 'ERR: ' + (r.exceptionDetails.exception?.description || '') : r.result.value;
};
let gagal = 0;
const cek = (n, l, d) => { if (!l) gagal++; console.log(`${l ? 'LULUS' : 'GAGAL'}  ${n}${d ? '  -> ' + d : ''}`); };

ws.on('open', async () => {
  await send('Page.enable', {});
  await send('Page.reload', {});
  await new Promise((r) => setTimeout(r, 6500));

  /* Putar lagu & buka panel */
  await ev(`(async () => {
    const b = [...document.querySelectorAll('.nav-item')].find(x => /Beranda/i.test(x.textContent));
    b?.click();
    await new Promise(r => setTimeout(r, 1000));
    document.querySelector('.track-main')?.click();
    await new Promise(r => setTimeout(r, 2200));
    if (!document.querySelector('.lyrics-panel')) {
      document.querySelector('.player-right button[aria-label="Lirik"]')?.click();
    }
    await new Promise(r => setTimeout(r, 2500));
  })()`);

  /* 1. Baris aktif di tengah panel.
   * Lompat dulu ke tengah lagu: di detik awal belum tentu ada baris lirik,
   * jadi mengukur tanpa seek akan salah menyimpulkan "tidak ada baris aktif". */
  const tengah = JSON.parse(await ev(`(async () => {
    const a = document.querySelector('audio');
    if (a && a.duration) { a.currentTime = a.duration * 0.45; }
    await new Promise(r => setTimeout(r, 2500));
    const p = document.querySelector('.lyrics-panel');
    const box = p?.querySelector('.lyrics-scroll');
    const aktif = p?.querySelector('.lyric-line.active');
    if (!box || !aktif) return JSON.stringify({ bisa: false, detik: a ? Math.round(a.currentTime) : -1 });
    const b = box.getBoundingClientRect();
    const ar = aktif.getBoundingClientRect();
    return JSON.stringify({
      bisa: true,
      detik: Math.round(a.currentTime),
      selisih: Math.round((ar.top + ar.height / 2) - (b.top + b.height / 2)),
      tinggiKotak: Math.round(b.height),
      aktifDiDalam: ar.top >= b.top - 1 && ar.bottom <= b.bottom + 1,
      // jarak ke player di bawah
      jarakKePlayer: Math.round(document.querySelector('.player').getBoundingClientRect().top - ar.bottom)
    });
  })()`));
  cek('ada baris aktif', tengah.bisa === true, 'detik ' + tengah.detik);
  cek('baris aktif mendekati tengah panel', Math.abs(tengah.selisih ?? 999) <= 24, `selisih ${tengah.selisih}px dari pusat`);
  cek('baris aktif tidak keluar kotak', tengah.aktifDiDalam === true);
  cek('baris aktif tidak menempel player', (tengah.jarakKePlayer ?? 0) > 10, `${tengah.jarakKePlayer}px dari player`);

  /* 2. Baris PERTAMA harus bisa berhenti di tengah kotak saat digulir ke atas.
   * Ini inti keluhan "lirik terhalang player": tanpa ruang atas, baris awal
   * selalu menempel di tepi bawah dan tertutup player. */
  const pertama = JSON.parse(await ev(`(async () => {
    const p = document.querySelector('.lyrics-panel');
    const box = p?.querySelector('.lyrics-scroll');
    const baris = p?.querySelectorAll('.lyric-line');
    if (!box || !baris?.length) return JSON.stringify({ bisa: false });
    const a = document.querySelector('audio');
    const tadinyaMain = a && !a.paused;
    if (tadinyaMain) a.pause();
    await new Promise(r => setTimeout(r, 600));
    box.scrollTop = 0;
    await new Promise(r => setTimeout(r, 600));
    const b = box.getBoundingClientRect();
    const f = baris[0].getBoundingClientRect();
    const hasil = {
      bisa: true,
      selisihPertama: Math.round((f.top + f.height / 2) - (b.top + b.height / 2)),
      padAtas: Math.round(parseFloat(getComputedStyle(p.querySelector('.lyrics-inner')).paddingTop) || 0),
      setengahKotak: Math.round(b.height / 2)
    };
    if (tadinyaMain) a.play().catch(() => {});
    return JSON.stringify(hasil);
  })()`));
  cek('baris pertama bisa ke tengah', pertama.bisa && Math.abs(pertama.selisihPertama) <= 30,
    `selisih ${pertama.selisihPertama}px (pad ${pertama.padAtas}px, setengah kotak ${pertama.setengahKotak}px)`);

  /* 3. Warna scrollbar bukan putih */
  const sb = JSON.parse(await ev(`(() => {
    const box = document.querySelector('.lyrics-panel .lyrics-scroll');
    const cs = getComputedStyle(box);
    return JSON.stringify({
      scrollbarWidth: cs.scrollbarWidth,
      // scrollbar-width: thin mematikan ::-webkit-scrollbar -> putih bawaan
      thumbWarna: (() => {
        try { return getComputedStyle(box, '::-webkit-scrollbar-thumb').backgroundColor; } catch { return 'n/a'; }
      })()
    });
  })()`));
  cek('scrollbar-width tidak mematikan gaya kustom', sb.scrollbarWidth !== 'thin', 'scrollbarWidth=' + sb.scrollbarWidth);

  /* 4. Bisa digulir & semua baris terjangkau (lirik panjang) */
  const gulir = JSON.parse(await ev(`(async () => {
    const box = document.querySelector('.lyrics-panel .lyrics-scroll');
    const baris = box.querySelectorAll('.lyric-line').length;
    box.scrollTop = 0;
    await new Promise(r => setTimeout(r, 200));
    const awal = box.scrollTop;
    box.scrollTop = box.scrollHeight;
    await new Promise(r => setTimeout(r, 400));
    return JSON.stringify({
      baris,
      bisaGulir: box.scrollHeight > box.clientHeight,
      sampaiBawah: Math.abs(box.scrollTop + box.clientHeight - box.scrollHeight) < 4,
      scrollHeight: box.scrollHeight,
      clientHeight: box.clientHeight
    });
  })()`));
  cek('lirik panjang bisa digulir sampai bawah', gulir.bisaGulir === false || gulir.sampaiBawah === true,
    `${gulir.baris} baris, ${gulir.clientHeight}/${gulir.scrollHeight}px`);

  console.log(gagal === 0 ? '\nSEMUA LULUS' : `\n${gagal} GAGAL`);
  process.exit(0);
});
