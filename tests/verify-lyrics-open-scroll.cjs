/* RED: buka panel lirik DI TENGAH lagu -> baris aktif harus langsung
 * berada dekat pusat panel, bukan tertinggal di scrollTop 0.
 * Regresi: efek gulir pertama berjalan saat panel belum punya tinggi.
 */
const WebSocket = require('ws');
const ws = new WebSocket(process.argv[2]);
let id = 0;
const send = (m, p) =>
  new Promise((res, rej) => {
    const i = ++id;
    const h = (r) => {
      const j = JSON.parse(r);
      if (j.id === i) {
        ws.off('message', h);
        j.error ? rej(new Error(j.error.message)) : res(j.result);
      }
    };
    ws.on('message', h);
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
  });
const ev = (e) =>
  send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }).then(
    (r) => r.result.value
  );
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let gagal = 0;
const cek = (nama, ok, detail) => {
  console.log((ok ? 'LULUS ' : 'GAGAL ') + nama + (detail ? '  -> ' + detail : ''));
  if (!ok) gagal++;
};

ws.on('open', async () => {
  try {
    /* pastikan lagu berputar, lalu lompat ke tengah (baris aktif di tengah daftar) */
    await ev(`(async () => {
      for (let i = 0; i < 40; i++) {
        if (document.querySelectorAll('.track-row').length) break;
        await new Promise(r => setTimeout(r, 500));
      }
      const a = document.querySelector('audio');
      if (!a || a.paused) document.querySelector('.track-main').click();
      await new Promise(r => setTimeout(r, 1500));
      document.querySelector('audio').currentTime = 95;
      await new Promise(r => setTimeout(r, 600));
      /* tutup panel kalau terbuka, supaya pengujian = "baru dibuka" */
      const p = document.querySelector('.lyrics-panel');
      if (p) { const x = p.querySelector('button'); if (x) x.click(); }
      await new Promise(r => setTimeout(r, 700));
    })()`);

    /* buka panel lirik — inilah momen yang dulu gagal */
    await ev(`[...document.querySelectorAll('.player-right button')]
      .find(b => /lirik/i.test(b.getAttribute('title') || b.getAttribute('aria-label') || ''))?.click()`);
    await sleep(2500);

    const st = await ev(`(() => {
      const box = document.querySelector('.lyrics-scroll');
      const act = document.querySelector('.lyric-line.active');
      if (!box || !act) return null;
      const br = box.getBoundingClientRect(), ar = act.getBoundingClientRect();
      return {
        scrollTop: Math.round(box.scrollTop),
        selisih: Math.round((ar.top + ar.height / 2) - (br.top + br.height / 2)),
        idx: [...document.querySelectorAll('.lyric-line')].indexOf(act),
        total: document.querySelectorAll('.lyric-line').length
      };
    })()`);

    cek('panel terbuka dengan baris aktif', !!st, st ? `baris ${st.idx + 1}/${st.total}` : 'tidak ada baris aktif');
    if (st) {
      cek('daftar benar-benar tergulir', st.scrollTop > 0, 'scrollTop=' + st.scrollTop);
      cek('baris aktif dekat pusat panel', Math.abs(st.selisih) <= 40, 'selisih ' + st.selisih + 'px');
    }

    console.log(gagal === 0 ? '\nSEMUA LULUS' : '\n' + gagal + ' GAGAL');
    process.exit(gagal === 0 ? 0 : 1);
  } catch (e) {
    console.error('ERROR:', e.message);
    process.exit(1);
  }
});
