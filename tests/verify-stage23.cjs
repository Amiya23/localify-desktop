/* Uji fitur Tahap 2 & 3 di exe nyata lewat CDP. */
const WebSocket = require('ws');

const PORT = process.argv[2] || '9260';
const wsUrl = process.argv[3];

function connect(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    ws.on('open', () => res(ws));
    ws.on('error', rej);
  });
}

let id = 0;
function send(ws, method, params) {
  return new Promise((res, rej) => {
    const myId = ++id;
    const onMsg = (raw) => {
      const msg = JSON.parse(raw);
      if (msg.id === myId) {
        ws.off('message', onMsg);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id: myId, method, params }));
    setTimeout(() => rej(new Error('timeout ' + method)), 20000);
  });
}

async function evaluate(ws, expr) {
  const r = await send(ws, 'Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true
  });
  if (r.exceptionDetails) {
    throw new Error(r.exceptionDetails.exception?.description || 'eval error');
  }
  return r.result.value;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const ws = await connect(wsUrl);
  const results = [];
  const check = (name, ok, detail) => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${name}${detail ? ' — ' + detail : ''}`);
  };

  await send(ws, 'Runtime.enable', {});

  /* ---- 1. library termuat ---- */
  await evaluate(ws, `[...document.querySelectorAll('.nav-item')].find(n => n.textContent.trim() === 'Koleksi').click()`);
  await sleep(900);
  const count = await evaluate(ws, `document.querySelectorAll('.track-row').length`);
  check('library termuat', count > 0, `${count} baris lagu terlihat`);

  /* ---- 2. tema terang ---- */
  const themeBefore = await evaluate(ws, `document.documentElement.getAttribute('data-theme')`);
  const bgBefore = await evaluate(ws, `getComputedStyle(document.body).backgroundColor`);
  await evaluate(ws, `[...document.querySelectorAll('.tb-btn')].find(b => /tema/i.test(b.title)).click()`);
  await sleep(700);
  const themeAfter = await evaluate(ws, `document.documentElement.getAttribute('data-theme')`);
  const bgAfter = await evaluate(ws, `getComputedStyle(document.body).backgroundColor`);
  check(
    '3.7 tema berganti',
    themeBefore !== themeAfter && bgBefore !== bgAfter,
    `${themeBefore}/${bgBefore} -> ${themeAfter}/${bgAfter}`
  );

  /* balikkan ke gelap */
  await evaluate(ws, `[...document.querySelectorAll('.tb-btn')].find(b => /tema/i.test(b.title)).click()`);
  await sleep(500);
  const themeBack = await evaluate(ws, `document.documentElement.getAttribute('data-theme')`);
  check('3.7 tema bisa kembali', themeBack === themeBefore, `kembali ke ${themeBack}`);

  /* ---- 3. nav utama ada (Statistik sudah dihapus) ---- */
  const navs = await evaluate(
    ws,
    `[...document.querySelectorAll('.nav-item')].map(n => n.textContent.trim())`
  );
  check('menu Beranda, Cari, Koleksi ada', navs.includes('Koleksi') && navs.includes('Beranda'), navs.join(', '));
  check('tab "Lirik" di sidebar sudah dihapus', !navs.includes('Lirik'), navs.join(', '));
  check('tab "Statistik" sudah dihapus', !navs.includes('Statistik'), navs.join(', '));

  /* ---- 4. putar lagu, lirik muncul ---- */
  await evaluate(ws, `[...document.querySelectorAll('.nav-item')].find(n => n.textContent.trim() === 'Koleksi').click()`);
  await sleep(900);
  const rows = await evaluate(ws, `document.querySelectorAll('.track-row').length`);
  check('koleksi menampilkan lagu', rows > 0, `${rows} baris`);
  /* Pastikan benar-benar memutar dari awal: klik track yang sama saat sedang
     berputar hanya menjeda, jadi reset dulu. */
  await evaluate(
    ws,
    `(() => { const a = document.querySelector('audio'); if (a) { a.pause(); a.currentTime = 0; } })()`
  );
  await sleep(400);
  await evaluate(ws, `document.querySelector('.track-main').click()`);
  await sleep(3000);
  const playing = await evaluate(
    ws,
    `(() => { const a = document.querySelector('audio'); return a ? { paused: a.paused, t: a.currentTime } : null; })()`
  );
  check('lagu berputar', !!playing && !playing.paused, playing ? `detik ${playing.t.toFixed(1)}` : 'tidak ada audio');

  /* buka panel lirik lewat tombol di player (tab sidebar sudah dihapus).
     Pastikan panel tertutup dulu supaya klik = membuka, bukan menutup
     (tes lain bisa meninggalkannya terbuka). */
  await evaluate(
    ws,
    `(() => {
       const p = document.querySelector('.lyrics-panel');
       if (p) { const x = p.querySelector('button'); if (x) x.click(); }
     })()`
  );
  await sleep(800);
  await evaluate(
    ws,
    `[...document.querySelectorAll('.player-right button')]
       .find(b => /lirik/i.test(b.getAttribute('title') || b.getAttribute('aria-label') || ''))?.click()`
  );
  await sleep(1500);
  const lyric = await evaluate(
    ws,
    `(() => {
      const lines = document.querySelectorAll('.lyrics-panel .lyric-line');
      const active = document.querySelector('.lyrics-panel .lyric-line.active');
      return { count: lines.length, active: active ? active.textContent.slice(0, 40) : null,
               note: document.querySelector('.lyrics-note')?.textContent.slice(0, 60) || null };
    })()`
  );
  check('3.1 lirik termuat', lyric.count > 0, `${lyric.count} baris`);

  /* ---- 5. lirik bergulir mengikuti waktu ---- */
  if (lyric.count > 0) {
    /* Lompat ke tengah lagu supaya baris lirik benar-benar berganti. */
    const first = await evaluate(
      ws,
      `(() => { const a = document.querySelector('audio'); a.currentTime = 90; return a.currentTime; })()`
    );
    await sleep(2200);
    const mid = await evaluate(
      ws,
      `(() => {
        const lines = [...document.querySelectorAll('.lyric-line')];
        const act = document.querySelector('.lyric-line.active');
        const box = document.querySelector('.lyrics-scroll');
        return { idx: act ? lines.indexOf(act) : -1, text: act ? act.textContent.slice(0, 30) : null,
                 scrollTop: box ? Math.round(box.scrollTop) : 0 };
      })()`
    );
    check(
      '3.1 lirik sinkron',
      mid.idx > 0 && mid.scrollTop > 0,
      `detik ${first} -> baris ${mid.idx} "${mid.text}", scrollTop=${mid.scrollTop}`
    );

    /* klik baris lirik -> waktu audio melompat */
    const jumped = await evaluate(
      ws,
      `(() => {
        const lines = [...document.querySelectorAll('.lyric-line')];
        const target = lines[lines.length - 1];
        target.click();
        return document.querySelector('audio').currentTime;
      })()`
    );
    check('3.1 klik lirik melompat', jumped > 100, `audio ke detik ${Math.round(jumped)}`);
  }

  /* ---- 6. tab Statistik sudah dihapus ---- */
  const statsNav = await evaluate(
    ws,
    `[...document.querySelectorAll('.nav-item')].filter(n => n.textContent.trim() === 'Statistik').length`
  );
  check('6.1 tab Statistik sudah dihapus', statsNav === 0, `${statsNav} item nav tersisa`);

  /* ---- 7. ganti nama playlist ---- */
  const renameBtn = await evaluate(
    ws,
    `(() => {
      const b = document.querySelector('.side-edit');
      return b ? b.title : null;
    })()`
  );
  check('2.2a tombol ganti nama ada', !!renameBtn, renameBtn || 'tidak ditemukan');

  /* ---- 8. playlist manual ---- */
  const plUi = await evaluate(
    ws,
    `(() => {
      const b = [...document.querySelectorAll('button')].find(x => /Playlist baru/i.test(x.textContent));
      return b ? b.textContent.trim() : null;
    })()`
  );
  check('2.2b tombol playlist manual ada', !!plUi, plUi || 'tidak ditemukan');

  await evaluate(ws, `document.querySelector('audio')?.pause()`);
  ws.close();

  const pass = results.filter((r) => r.ok).length;
  console.log(`\n=== ${pass}/${results.length} lulus ===`);
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => {
  console.error('ERROR:', e.message);
  process.exit(2);
});
