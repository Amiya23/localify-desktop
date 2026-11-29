'use strict';
/* Helper CDP untuk e2e: menyambung ke renderer, mengevaluasi ekspresi, dan
 * menunggu keadaan DOM tanpa sleep tetap. */
const WebSocket = require('ws');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitPage(port, timeoutMs = 90000) {
  const batas = Date.now() + timeoutMs;
  while (Date.now() < batas) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && /index\.html/.test(t.url));
      if (page) return page;
    } catch {
      /* CDP belum siap */
    }
    await sleep(250);
  }
  throw new Error('halaman renderer tidak muncul (CDP)');
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

function createEval(ws) {
  let id = 0;
  return (expression, timeoutMs = 20000) =>
    new Promise((resolve, reject) => {
      const myId = ++id;
      const onMsg = (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.id !== myId) return;
        clearTimeout(timer);
        ws.off('message', onMsg);
        if (m.error) return reject(new Error(JSON.stringify(m.error)));
        const r = m.result;
        if (r.exceptionDetails) {
          return reject(new Error(r.exceptionDetails.exception?.description || 'eval error'));
        }
        resolve(r.result.value);
      };
      const timer = setTimeout(() => {
        ws.off('message', onMsg);
        reject(new Error('eval timeout'));
      }, timeoutMs);
      ws.on('message', onMsg);
      ws.send(
        JSON.stringify({
          id: myId,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true }
        })
      );
    });
}

/* Target CDP bisa terlihat sebelum dokumen selesai dimuat. */
async function stabilkan(ev) {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await ev('document.readyState')) === 'complete') {
        await sleep(600);
        return true;
      }
    } catch {
      /* konteks sedang berganti */
    }
    await sleep(250);
  }
  return false;
}

/* Ulangi evaluasi yang bisa kena "Execution context was destroyed". */
async function evalUlang(ev, expression, timeoutMs = 15000) {
  const batas = Date.now() + timeoutMs;
  while (Date.now() < batas) {
    try {
      return await ev(expression);
    } catch {
      /* coba lagi */
    }
    await sleep(250);
  }
  return null;
}

async function reload(ev) {
  try {
    await ev(`(() => { location.reload(); return true; })()`);
  } catch {
    /* konteks hancur karena reload; itu normal */
  }
  await sleep(1500);
}

async function waitFor(ev, expression, timeoutMs = 15000) {
  const batas = Date.now() + timeoutMs;
  while (Date.now() < batas) {
    let v = null;
    try {
      v = await ev(expression);
    } catch {
      v = null;
    }
    if (v) return v;
    await sleep(150);
  }
  return null;
}

function buatPelapor() {
  let gagal = 0;
  let total = 0;
  return {
    cek(nama, lulus, detail) {
      total++;
      if (!lulus) gagal++;
      const ekstra = detail === undefined || detail === null || detail === '' ? '' : '  -> ' + detail;
      console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${nama}${ekstra}`);
    },
    get gagal() {
      return gagal;
    },
    get total() {
      return total;
    }
  };
}

module.exports = {
  sleep,
  waitPage,
  connect,
  createEval,
  stabilkan,
  evalUlang,
  reload,
  waitFor,
  buatPelapor
};
