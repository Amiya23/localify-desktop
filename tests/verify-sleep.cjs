/* Uji sleep timer persistensi dari kondisi UI bersih. */
const WebSocket = require('ws');
const PORT = process.argv[2] || '9251';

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
    setTimeout(() => reject(new Error('timeout')), 60000);
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));
  return ws;
}

(async () => {
  let ws = await open();
  await evaluate(ws, 'location.reload()', false).catch(() => {});
  await wait(7000);
  ws = await open();

  console.log('[1] Klik tombol Sleep timer');
  console.log('   ', await evaluate(ws, `(() => {
    const b = Array.from(document.querySelectorAll('button')).find(x => /sleep timer/i.test(x.getAttribute('title')||x.textContent||''));
    if (!b) return 'tidak ada';
    b.click();
    return 'diklik';
  })()`));
  await wait(1000);
  console.log('[2] Opsi yang tampil');
  console.log('   ', await evaluate(ws, `JSON.stringify(Array.from(document.querySelectorAll('button')).map(b=>b.textContent.trim()).filter(t=>/menit|lagu/i.test(t)))`));

  console.log('[3] Pilih "Dalam 15 menit"');
  console.log('   ', await evaluate(ws, `(() => {
    const b = Array.from(document.querySelectorAll('button')).find(x => /Dalam 15 menit/.test(x.textContent));
    if (!b) return 'tidak ada';
    b.click();
    return 'dipilih';
  })()`));
  await wait(2000);

  console.log('[4] State di disk (harus ada sleep aktif)');
  console.log('   ', await evaluate(ws, `window.api.readState().then(s=>JSON.stringify({sleep:s.sleep||null}))`));

  console.log('[5] Toast konfirmasi');
  console.log('   ', await evaluate(ws, `document.querySelector('.toast')?.textContent || '(tidak ada)'`));

  ws.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
