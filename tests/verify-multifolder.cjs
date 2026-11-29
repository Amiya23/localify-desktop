/* E2E: verifikasi scan multi-folder lewat CDP pada exe nyata. */
const WebSocket = require('ws');

const PORT = process.argv[2] || '9251';
const FOLDER_A = 'E:\\Playlist\\Sunnify\\A - Antithesis - Dika';
const FOLDER_B = 'E:\\Playlist\\TestFolderB';

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

let msgId = 0;
function evaluate(ws, expression, awaitPromise = true) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id !== id) return;
      ws.off('message', onMsg);
      if (msg.error) return reject(new Error(JSON.stringify(msg.error)));
      const res = msg.result;
      if (res.exceptionDetails) {
        return reject(new Error(res.exceptionDetails.exception?.description || 'eval error'));
      }
      resolve(res.result.value);
    };
    ws.on('message', onMsg);
    ws.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise, returnByValue: true }
      })
    );
    setTimeout(() => reject(new Error('eval timeout')), 300000);
  });
}

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page');
  const ws = await connect(page.webSocketDebuggerUrl);

  const step = (n, label) => console.log(`\n[${n}] ${label}`);

  step(1, 'API multi-folder tersedia di preload?');
  const api = await evaluate(
    ws,
    `JSON.stringify({
       hasLoad: typeof window.api.loadLibrary === 'function',
       hasRemove: typeof window.api.removeSource === 'function',
       hasRename: typeof window.api.renameSource === 'function',
       hasScan: typeof window.api.scanLibrary === 'function',
       hasPatch: typeof window.api.patchState === 'function'
     })`
  );
  console.log('   ', api);

  step(2, 'Kondisi awal (sebelum scan folder B)');
  const before = await evaluate(ws, `window.api.loadLibrary().then(r => JSON.stringify({ok:r.ok, n:r.sources.length, tracks:r.tracks.length, names:r.sources.map(s=>s.name)}))`);
  console.log('   ', before);

  step(3, 'Scan folder A (playlist pertama)');
  const scanA = await evaluate(
    ws,
    `window.api.scanLibrary(${JSON.stringify(FOLDER_A)}).then(r => JSON.stringify({ok:r.ok, added:r.added, n:r.sources.length, tracks:r.tracks.length, names:r.sources.map(s=>s.name)}))`
  );
  console.log('   ', scanA);

  step(4, 'Scan folder B (playlist kedua) - TIDAK boleh menimpa A');
  const scanB = await evaluate(
    ws,
    `window.api.scanLibrary(${JSON.stringify(FOLDER_B)}).then(r => JSON.stringify({ok:r.ok, added:r.added, n:r.sources.length, tracks:r.tracks.length, names:r.sources.map(s=>s.name), counts:r.sources.map(s=>s.count)}))`
  );
  console.log('   ', scanB);

  step(5, 'Scan folder B lagi (harus update, bukan duplikat)');
  const scanB2 = await evaluate(
    ws,
    `window.api.scanLibrary(${JSON.stringify(FOLDER_B)}).then(r => JSON.stringify({ok:r.ok, added:r.added, n:r.sources.length, names:r.sources.map(s=>s.name)}))`
  );
  console.log('   ', scanB2);

  step(6, 'Reload halaman, cek persistensi');
  await evaluate(ws, `location.reload()`, false).catch(() => {});
  await new Promise((r) => setTimeout(r, 6000));
  const list2 = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page2 = list2.find((t) => t.type === 'page');
  const ws2 = await connect(page2.webSocketDebuggerUrl);
  const after = await evaluate(ws2, `window.api.loadLibrary().then(r => JSON.stringify({ok:r.ok, n:r.sources.length, tracks:r.tracks.length, names:r.sources.map(s=>s.name), counts:r.sources.map(s=>s.count)}))`);
  console.log('   ', after);

  step(7, 'Hapus playlist B, pastikan A tetap ada');
  const del = await evaluate(ws2, `(async () => {
    const lib = await window.api.loadLibrary();
    const b = lib.sources.find(s => s.path.toLowerCase().includes('testfolderb'));
    if (!b) return JSON.stringify({error:'B tidak ditemukan'});
    const r = await window.api.removeSource(b.id);
    return JSON.stringify({ok:r.ok, n:r.sources.length, names:r.sources.map(s=>s.name), counts:r.sources.map(s=>s.count)});
  })()`);
  console.log('   ', del);

  ws.close();
  ws2.close();
  console.log('\nSELESAI');
})().catch((e) => {
  console.error('GAGAL:', e.message);
  process.exit(1);
});
