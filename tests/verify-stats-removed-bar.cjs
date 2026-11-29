/* Verifikasi: tab Statistik hilang, dan kontrol kanan player bar jadi satu grup ringkas.
 * Dijalankan lewat CDP ke app yang benar-benar berjalan.
 */
const WebSocket = require('ws');
const wsUrl = process.argv[2];
const ws = new WebSocket(wsUrl);
let id = 0;
const send = (method, params) =>
  new Promise((res, rej) => {
    const myId = ++id;
    const onMsg = (raw) => {
      const m = JSON.parse(raw);
      if (m.id === myId) {
        ws.off('message', onMsg);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      }
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'err');
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (n, ok, d) => {
  results.push(ok);
  console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${n}${d ? ' — ' + d : ''}`);
};

ws.on('open', async () => {
  try {
    await sleep(600);

    /* ---------- 1. tab Statistik benar-benar hilang ---------- */
    const nav = JSON.parse(
      await ev(`JSON.stringify([...document.querySelectorAll('.nav-item')].map(n => n.textContent.trim()))`)
    );
    check('4.1 nav tanpa "Statistik"', !nav.includes('Statistik'), `nav: ${nav.join(' | ')}`);
    check('4.2 nav Koleksi masih ada', nav.includes('Koleksi'), `nav: ${nav.join(' | ')}`);

    /* view stats tidak bisa lagi dijangkau: state tak punya cabang stats */
    const statsDom = await ev(`document.querySelectorAll('.stats-row, .stats-list').length`);
    check('4.3 tidak ada DOM statistik', statsDom === 0, `${statsDom} elemen`);

    /* ---------- 2. kontrol kanan jadi satu grup ---------- */
    const grup = JSON.parse(
      await ev(`(() => {
        const g = document.querySelector('.player-right .ctrl-group');
        if (!g) return JSON.stringify({ ada: false });
        const kids = [...g.querySelectorAll('button')];
        return JSON.stringify({
          ada: true,
          jumlahTombol: kids.length,
          judul: kids.map(b => b.getAttribute('title') || b.getAttribute('aria-label') || '')
        });
      })()`)
    );
    check('4.4 ada grup kontrol kanan', grup.ada === true, grup.ada ? `${grup.jumlahTombol} tombol` : 'tidak ada .ctrl-group');

    /* empat kontrol yang diminta: suara, antrean, lirik, sleep timer */
    const judul = (grup.judul || []).join(' ').toLowerCase();
    const punya = {
      lirik: judul.includes('lirik'),
      antrean: judul.includes('antrian') || judul.includes('antrean'),
      sleep: judul.includes('sleep'),
      suara: judul.includes('bisukan') || judul.includes('bunyikan') || judul.includes('volume')
    };
    check('4.5 kontrol lirik di grup', punya.lirik, judul);
    check('4.6 kontrol antrean di grup', punya.antrean, judul);
    check('4.7 kontrol sleep timer di grup', punya.sleep, judul);
    check('4.8 kontrol suara di grup', punya.suara, judul);

    /* ---------- 3. bar lebih ringkas ---------- */
    const ukur = JSON.parse(
      await ev(`(() => {
        const p = document.querySelector('.player');
        const c = document.querySelector('.player-center');
        const g = document.querySelector('.player-right .ctrl-group');
        const vol = document.querySelector('.vol-slider');
        const gr = g.getBoundingClientRect();
        return JSON.stringify({
          tinggi: Math.round(p.getBoundingClientRect().height),
          tengah: Math.round(c.getBoundingClientRect().width),
          grup: Math.round(gr.width),
          jarakKanan: Math.round(window.innerWidth - gr.right),
          vol: vol ? Math.round(vol.getBoundingClientRect().width) : null
        });
      })()`)
    );
    check('4.9 bar tidak lebih tinggi dari 80px', ukur.tinggi <= 80, `tinggi ${ukur.tinggi}px`);
    check('4.10 grup kontrol ringkas (<=240px)', ukur.grup <= 240, `grup ${ukur.grup}px (vol ${ukur.vol}px)`);
    check('4.11 grup menempel ke kanan', ukur.jarakKanan <= 24, `${ukur.jarakKanan}px dari tepi kanan`);

    /* ---------- 4. fungsi kontrol tetap hidup ---------- */
    const lirikKerja = await ev(`(() => {
      const g = document.querySelector('.player-right .ctrl-group');
      const b = [...g.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').toLowerCase().includes('lirik'));
      b.click();
      return 1;
    })()`);
    await sleep(500);
    const panelTerbuka = await ev(`!!document.querySelector('.lyrics-panel') || document.querySelector('.app').className.includes('app--lyrics')`);
    check('4.12 tombol lirik masih berfungsi', panelTerbuka === true, `panel=${panelTerbuka}`);

    /* tutup lagi supaya bersih */
    await ev(`(() => {
      const g = document.querySelector('.player-right .ctrl-group');
      const b = [...g.querySelectorAll('button')].find(x => (x.getAttribute('title')||'').toLowerCase().includes('lirik'));
      if (b) b.click();
      return 1;
    })()`);

    console.log(`\n=== ${results.filter(Boolean).length}/${results.length} lulus ===`);
  } catch (e) {
    console.log('ERROR: ' + e.message);
  }
  process.exit(0);
});
