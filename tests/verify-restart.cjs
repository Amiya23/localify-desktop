/* Setelah app ditutup & dibuka lagi, sleep timer harus pulih (bukan hilang). */
const WebSocket = require('ws');
const PORT = process.argv[2] || '9252';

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

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));

  console.log('[1] Playlist setelah restart');
  console.log('   ', await evaluate(ws, `JSON.stringify(Array.from(document.querySelectorAll('.side-row-wrap')).map(w=>w.innerText.replace(/\\s+/g,' ').trim()))`));

  console.log('[2] Indikator sleep timer di UI (harus terlihat aktif)');
  console.log('   ', await evaluate(ws, `(() => {
    const b = Array.from(document.querySelectorAll('button')).find(x => /sleep/i.test(x.getAttribute('title')||''));
    return JSON.stringify({title: b?.getAttribute('title'), text: b?.textContent.trim()});
  })()`));

  console.log('[3] State sleep di disk masih ada?');
  console.log('   ', await evaluate(ws, `window.api.readState().then(s=>JSON.stringify({sleep:s.sleep||null}))`));

  ws.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
