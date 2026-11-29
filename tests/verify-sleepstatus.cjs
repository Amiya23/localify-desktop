/* Cek .sleep-status (bukan teks tombol) setelah restart. */
const WebSocket = require('ws');
const PORT = process.argv[2] || '9252';

let msgId = 0;
function evaluate(ws, expression) {
  return new Promise((resolve, reject) => {
    const id = ++msgId;
    const onMsg = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.id !== id) return;
      ws.off('message', onMsg);
      if (msg.error) return reject(new Error(JSON.stringify(msg.error)));
      if (msg.result.exceptionDetails) return reject(new Error('eval error'));
      resolve(msg.result.result.value);
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    setTimeout(() => reject(new Error('timeout')), 60000);
  });
}

(async () => {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));

  console.log('[1] .sleep-status (hitung mundur terpulihkan?)');
  console.log('   ', await evaluate(ws, `JSON.stringify({
    status: document.querySelector('.sleep-status')?.textContent || null,
    btnOn: !!document.querySelector('.sleep-control .ctrl.on')
  })`));

  console.log('[2] Jumlah lagu per playlist (bug 0 lagu)');
  console.log('   ', await evaluate(ws, `JSON.stringify(Array.from(document.querySelectorAll('.side-row-wrap')).map(w=>w.innerText.replace(/\\s+/g,' ').trim()))`));

  ws.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
