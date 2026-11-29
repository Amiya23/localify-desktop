/* Cek UI sidebar menampilkan playlist per folder. */
const WebSocket = require('ws');
const PORT = process.argv[2] || '9251';
const FOLDER_B = 'E:\\Playlist\\TestFolderB';

let msgId = 0;
function evaluate(ws, expression, awaitPromise = true) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id !== id) return;
      ws.off('message', onMsg);
      if (msg.error) return reject(new Error(JSON.stringify(msg.error)));
      if (msg.result.exceptionDetails) {
        return reject(new Error(msg.result.exceptionDetails.exception?.description || 'eval error'));
      }
      resolve(msg.result.result.value);
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise, returnByValue: true } }));
    setTimeout(() => reject(new Error('timeout')), 120000);
  });
}

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));

  console.log('[1] Scan folder B lagi');
  console.log('   ', await evaluate(ws, `window.api.scanLibrary(${JSON.stringify(FOLDER_B)}).then(r=>JSON.stringify({ok:r.ok,n:r.sources.length}))`));

  console.log('[2] Reload UI');
  await evaluate(ws, 'location.reload()', false).catch(() => {});
  await new Promise((r) => setTimeout(r, 7000));

  const list2 = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws2 = new WebSocket(list2.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws2.on('open', r));

  console.log('[3] Sidebar: baris playlist yang terlihat');
  console.log('   ', await evaluate(ws2, `JSON.stringify(
    Array.from(document.querySelectorAll('.side-row-wrap')).map(w => w.innerText.replace(/\\s+/g,' ').trim())
  )`));

  console.log('[4] Tombol "Tambah folder" ada?');
  console.log('   ', await evaluate(ws2, `JSON.stringify({
    add: !!Array.from(document.querySelectorAll('button')).find(b => /Tambah folder/i.test(b.textContent)),
    del: document.querySelectorAll('.side-del').length
  })`));

  console.log('[5] Klik playlist TestFolderB -> header berubah?');
  await evaluate(ws2, `(() => {
    const wrap = Array.from(document.querySelectorAll('.side-row-wrap'))
      .find(w => /TestFolderB/.test(w.textContent));
    if (!wrap) return 'tidak ada';
    wrap.querySelector('.side-row').click();
    return 'diklik';
  })()`);
  await new Promise((r) => setTimeout(r, 1500));
  console.log('   ', await evaluate(ws2, `JSON.stringify({
    eyebrow: document.querySelector('.eyebrow')?.textContent,
    title: document.querySelector('.hero-title')?.textContent,
    sub: document.querySelector('.hero-sub')?.innerText.replace(/\\s+/g,' ').trim()
  })`));

  ws2.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
