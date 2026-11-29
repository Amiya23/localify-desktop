/* Skenario inti user: scan folder baru -> playlist baru, folder lama utuh. */
const WebSocket = require('ws');
const PORT = process.argv[2] || '9253';
const FOLDER_C = 'E:\\Playlist\\TestFolderC';

let msgId = 0;
function evaluate(ws, expression) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id !== id) return;
      ws.off('message', onMsg);
      if (msg.error) return reject(new Error(JSON.stringify(msg.error)));
      if (msg.result.exceptionDetails) return reject(new Error(msg.result.exceptionDetails.exception?.description || 'eval error'));
      resolve(msg.result.result.value);
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    setTimeout(() => reject(new Error('timeout')), 120000);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));

  console.log('[1] Sebelum: daftar playlist');
  console.log('   ', await evaluate(ws, `window.api.loadLibrary().then(r=>JSON.stringify(r.sources.map(s=>s.name+' ('+s.count+')')))`));

  console.log('[2] Scan folder C (folder ketiga, benar-benar baru)');
  console.log('   ', await evaluate(ws, `window.api.scanLibrary(${JSON.stringify(FOLDER_C)}).then(r=>JSON.stringify({ok:r.ok, added:r.added, total:r.sources.length, list:r.sources.map(s=>s.name+' ('+s.count+')')}))`));

  console.log('[3] Reload UI, cek sidebar');
  await evaluate(ws, 'location.reload()', false).catch(() => {});
  await wait(7000);
  const list2 = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws2 = new WebSocket(list2.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws2.on('open', r));
  console.log('   ', await evaluate(ws2, `JSON.stringify(Array.from(document.querySelectorAll('.side-row-wrap')).map(w=>w.innerText.replace(/\\s+/g,' ').trim()))`));

  console.log('[4] Klik playlist C, pastikan lagunya tampil');
  await evaluate(ws2, `(() => {
    const w = Array.from(document.querySelectorAll('.side-row-wrap')).find(x=>/TestFolderC/.test(x.textContent));
    if(!w) return 'tidak ada';
    w.querySelector('.side-row').click();
    return 'diklik';
  })()`);
  await wait(1500);
  console.log('   ', await evaluate(ws2, `JSON.stringify({
    title: document.querySelector('.hero-title')?.textContent,
    rows: document.querySelectorAll('.track-row').length,
    sub: document.querySelector('.hero-sub')?.innerText.replace(/\\s+/g,' ').trim()
  })`));

  ws2.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
