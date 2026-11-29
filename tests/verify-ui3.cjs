/* Uji ulang: Escape menutup menu (dengan jeda) + sleep timer tersimpan. */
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
  const ws = await open();

  console.log('[A] Klik kanan lalu Escape (dengan jeda 800ms)');
  await evaluate(ws, `(() => {
    const row = document.querySelector('.track-row');
    const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:r.left+40, clientY:r.top+10}));
    return 1;
  })()`);
  await wait(700);
  console.log('    menu terbuka:', await evaluate(ws, `document.querySelectorAll('.ctx-menu').length`));
  await evaluate(ws, `window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}))`);
  await wait(700);
  console.log('    setelah Escape:', await evaluate(ws, `document.querySelectorAll('.ctx-menu').length`));

  console.log('[B] Klik di luar menutup menu');
  await evaluate(ws, `(() => {
    const row = document.querySelector('.track-row');
    const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:r.left+40, clientY:r.top+10}));
    return 1;
  })()`);
  await wait(700);
  await evaluate(ws, `document.body.dispatchEvent(new MouseEvent('mousedown', {bubbles:true}))`);
  await wait(700);
  console.log('    setelah klik luar:', await evaluate(ws, `document.querySelectorAll('.ctx-menu').length`));

  console.log('[C] Nyalakan sleep timer 15 menit lewat UI');
  const clicked = await evaluate(ws, `(() => {
    const btn = Array.from(document.querySelectorAll('button')).find(b => /timer|tidur/i.test(b.getAttribute('title')||b.textContent||''));
    if (!btn) return 'tombol timer tidak ditemukan';
    btn.click();
    return 'diklik: ' + (btn.getAttribute('title')||btn.textContent).trim();
  })()`);
  console.log('    ', clicked);
  await wait(900);
  console.log('    opsi muncul:', await evaluate(ws, `JSON.stringify(Array.from(document.querySelectorAll('button, .sleep-opt, .menu-item')).map(b=>b.textContent.trim()).filter(t=>/15|30|45|60|90/.test(t)).slice(0,8))`));

  console.log('[D] Pilih 15 menit');
  const picked = await evaluate(ws, `(() => {
    const b = Array.from(document.querySelectorAll('button')).find(b => /Dalam 15 menit/.test(b.textContent));
    if (!b) return 'opsi 15 tidak ada';
    b.click();
    return 'dipilih';
  })()`);
  console.log('    ', picked);
  await wait(1500);

  console.log('[E] State tersimpan di disk');
  console.log('   ', await evaluate(ws, `window.api.readState().then(s => JSON.stringify({sleep: s.sleep || null}))`));

  ws.close();
  process.exit(0);
})().catch((e) => { console.error('GAGAL:', e.message); process.exit(1); });
