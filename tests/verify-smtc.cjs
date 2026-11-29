/* Verifikasi integrasi SMTC (overlay media Windows) pada app yang berjalan.
 *
 * Menguji tiga hal yang sebelumnya rusak:
 *   1. posisi SMTC mengikuti audio (dulu beku di 0.0 dtk)
 *   2. posisi tetap segar setelah beberapa detik (butuh update berkala,
 *      bukan sekali panggil)
 *   3. artwork diteruskan ke Windows (butuh data: URL, lm:// diabaikan)
 *
 * Pakai: node tests/verify-smtc.cjs <wsUrl>
 */
const WebSocket = require('ws');
const { execSync } = require('child_process');

const wsUrl = process.argv[2];
if (!wsUrl) {
  console.error('butuh wsUrl');
  process.exit(2);
}

let lulus = 0;
let gagal = 0;
function check(nama, ok, detail = '') {
  if (ok) {
    lulus++;
    console.log(`LULUS  ${nama}${detail ? ' — ' + detail : ''}`);
  } else {
    gagal++;
    console.log(`GAGAL  ${nama}${detail ? ' — ' + detail : ''}`);
  }
}

const ws = new WebSocket(wsUrl);
let id = 0;
const send = (m, p) =>
  new Promise((res) => {
    const i = ++id;
    const h = (raw) => {
      const x = JSON.parse(raw);
      if (x.id === i) {
        ws.off('message', h);
        res(x.result);
      }
    };
    ws.on('message', h);
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* baca SMTC lewat PowerShell */
function smtc() {
  const out = execSync('powershell -NoProfile -ExecutionPolicy Bypass -File tests/smtc-probe.ps1', {
    encoding: 'utf8',
  }).trim();
  try {
    return JSON.parse(out);
  } catch {
    return { ada: false, galat: out.slice(0, 120) };
  }
}

ws.on('open', async () => {
  const ev = async (e) => {
    const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) return 'ERR ' + JSON.stringify(r.exceptionDetails.text);
    return r.result.value;
  };

  try {
    /* pastikan ada lagu yang diputar */
    await ev(`[...document.querySelectorAll('.nav-item')].find(n => n.textContent.trim() === 'Koleksi')?.click()`);
    await sleep(1000);
    await ev(`(() => {
      const a = document.querySelector('audio');
      if (!a || !a.src) { document.querySelector('.track-row')?.click(); }
      return 1;
    })()`);
    await sleep(1500);
    await ev(`(() => { const a = document.querySelector('audio'); if (a && a.paused) a.play().catch(()=>{}); return 1; })()`);
    await sleep(4000);

    /* ---- 1. posisi SMTC mengikuti audio ---- */
    const audio1 = Number(await ev(`(() => { const a=document.querySelector('audio'); return a? Math.round(a.currentTime*10)/10 : -1; })()`));
    const s1 = smtc();
    check('1.1 sesi SMTC ada', s1.ada === true, JSON.stringify(s1));
    const selisih1 = s1.ada ? Math.abs(s1.pos - audio1) : 999;
    check(
      '1.2 posisi SMTC mendekati audio',
      selisih1 <= 2,
      `smtc ${s1.pos} dtk vs audio ${audio1} dtk (selisih ${Math.round(selisih1 * 10) / 10})`
    );

    /* ---- 2. posisi tetap segar (bukan dibekukan sekali) ---- */
    await sleep(5000);
    const audio2 = Number(await ev(`(() => { const a=document.querySelector('audio'); return a? Math.round(a.currentTime*10)/10 : -1; })()`));
    const s2 = smtc();
    const selisih2 = s2.ada ? Math.abs(s2.pos - audio2) : 999;
    check(
      '2.1 posisi SMTC masih segar setelah 5 dtk',
      selisih2 <= 2,
      `smtc ${s2.pos} vs audio ${audio2} (selisih ${Math.round(selisih2 * 10) / 10})`
    );
    check('2.2 durasi SMTC terisi', s2.ada && s2.dur > 1, `dur ${s2.dur} dtk`);

    /* ---- 3. artwork diteruskan ke Windows ---- */
    check('3.1 album art sampai ke SMTC', s2.ada && s2.art === true, `art=${s2.art}`);
  } catch (e) {
    check('0. tanpa error tak terduga', false, e.message);
  }

  console.log(`\n=== ${lulus}/${lulus + gagal} lulus ===`);
  process.exit(gagal === 0 ? 0 : 1);
});
