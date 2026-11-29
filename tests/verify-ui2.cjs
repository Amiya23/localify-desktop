/* Cek context menu, sort, dan sleep timer persistensi. */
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

async function open() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const ws = new WebSocket(list.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.on('open', r));
  return ws;
}

(async () => {
  const ws = await open();

  console.log('[1] Buka Library, klik kanan baris lagu pertama');
  await evaluate(ws, `(() => {
    const btn = Array.from(document.querySelectorAll('.nav-item, button')).find(b => /Library/i.test(b.textContent));
    if (btn) btn.click();
    return 'ok';
  })()`);
  await new Promise((r) => setTimeout(r, 1200));

  console.log('   ', await evaluate(ws, `(() => {
    const row = document.querySelector('.track-row');
    if (!row) return 'tidak ada baris';
    const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:r.left+40, clientY:r.top+10}));
    return 'dikirim';
  })()`));

  await new Promise((r) => setTimeout(r, 900));
  console.log('[2] Item menu yang muncul');
  console.log('   ', await evaluate(ws, `JSON.stringify(Array.from(document.querySelectorAll('.ctx-item')).map(b=>b.textContent))`));

  console.log('[3] Tutup menu dengan Escape');
  console.log('   ', await evaluate(ws, `(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
    return document.querySelectorAll('.ctx-menu').length;
  })()`));

  console.log('[4] Chip urutan tersedia');
  console.log('   ', await evaluate(ws, `JSON.stringify(Array.from(document.querySelectorAll('.chip-row .chip')).map(c=>c.textContent.trim()))`));

  console.log('[5] Set sleep timer 15 menit lalu cek state tersimpan');
  console.log('   ', await evaluate(ws, `(async () => {
    const st = await window.api.readState();
    return JSON.stringify({sleep: st.sleep || null});
  })()`));

  ws.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
