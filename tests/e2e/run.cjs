'use strict';
/* Orkestrator e2e: menyiapkan userData & folder musik sementara, menjalankan
 * suite terhadap aplikasi sungguhan, lalu membersihkan semuanya.
 *
 *   node tests/e2e/run.cjs [--app dev|packaged] [--suite phase1,fase25,...]
 *                          [--music "D:\\Musik"] [--keep]
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { waitPage, connect, createEval, stabilkan, evalUlang } = require('./lib/cdp.cjs');
const { portKosong, jalankan, hentikan } = require('./lib/app.cjs');
const { buatWav } = require('./lib/fixtures.cjs');

const SUITES = {
  phase1: () => require('./suites/phase1.cjs'),
  fase25: () => require('./suites/fase25.cjs'),
  edge: () => require('./suites/edge.cjs'),
  playback: () => require('./suites/playback.cjs'),
  stabil: () => require('./suites/stabil.cjs'),
  sesi: () => require('./suites/sesi.cjs'),
  ui: () => require('./suites/ui.cjs'),
  library: () => require('./suites/library.cjs'),
  smtc: () => require('./suites/smtc.cjs')
};

function bacaArgumen(argv) {
  const opsi = { app: 'dev', suite: null, music: null, keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--app') opsi.app = argv[++i];
    else if (a === '--suite') opsi.suite = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--music') opsi.music = argv[++i];
    else if (a === '--keep') opsi.keep = true;
    else throw new Error(`argumen tidak dikenal: ${a}`);
  }
  if (!['dev', 'packaged'].includes(opsi.app)) {
    throw new Error('--app harus "dev" atau "packaged"');
  }
  if (opsi.suite) {
    for (const s of opsi.suite) {
      if (!SUITES[s]) throw new Error(`suite tidak dikenal: ${s}`);
    }
  }
  return opsi;
}

function siapkanFolderMusik(root, namaFolder, berkas) {
  const dir = path.join(root, namaFolder);
  fs.mkdirSync(dir, { recursive: true });
  for (const b of berkas) buatWav(path.join(dir, b));
  return dir;
}

async function main() {
  const opsi = bacaArgumen(process.argv.slice(2));
  const daftar = opsi.suite || ['phase1', 'fase25', 'edge', 'playback', 'stabil', 'sesi', 'ui', 'library'];

  const root = path.join(os.tmpdir(), 'opencode', `localify-smoke-e2e-${Date.now()}`);
  fs.mkdirSync(root, { recursive: true });

  const musik = {
    phase1: siapkanFolderMusik(root, 'music-phase1', ['01 - Uji.wav']),
    fase25: siapkanFolderMusik(root, 'music-fase25', ['01 - Uji.wav']),
    playback: siapkanFolderMusik(root, 'music-playback', ['01 - Uji.wav']),
    stabil: siapkanFolderMusik(root, 'music-stabil', ['01 - Alfa.wav', '02 - Bravo.wav', '03 - Charlie.wav']),
    edge: siapkanFolderMusik(root, `musik-${'panjang-'.repeat(8)}uji`, ['01 - Uji.wav'])
  };

  const userData = (nama) => {
    const dir = path.join(root, `data-${nama}`);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };

  /* opts.strict: tanpa --allow-any-scan-root (perilaku aplikasi sungguhan). */
  async function buka(dirUserData, fn, opts = {}) {
    const port = await portKosong();
    const app = jalankan(opsi.app, dirUserData, port, { allowAnyRoot: !opts.strict });
    try {
      let page;
      try {
        page = await waitPage(port);
      } catch (err) {
        const ekor = app.stderr.trim().split(/\r?\n/).slice(-6).join('\n');
        throw new Error(`${err.message}${ekor ? '\nstderr aplikasi:\n' + ekor : ''}`);
      }
      const ws = await connect(page.webSocketDebuggerUrl);
      const ev = createEval(ws);
      try {
        if (!(await stabilkan(ev))) {
          throw new Error('renderer tidak pernah mencapai readyState "complete"');
        }
        const infoRaw = await evalUlang(ev, `(async () => JSON.stringify(await window.api.appInfo()))()`);
        if (!infoRaw) throw new Error('renderer tidak merespons appInfo');
        const info = JSON.parse(infoRaw);
        /* Pagar keselamatan: e2e tidak boleh menyentuh library asli. */
        if (!/localify-smoke/i.test(info.userData)) {
          throw new Error('userData bukan folder uji: ' + info.userData);
        }
        if (path.resolve(info.userData) !== path.resolve(dirUserData)) {
          throw new Error(`userData tidak sesuai: ${info.userData} != ${dirUserData}`);
        }
        return await fn({ ev, ws, info });
      } finally {
        ws.close();
      }
    } finally {
      await hentikan(app);
    }
  }

  const dasar = { mode: opsi.app, root, userData, buka, musikNyata: opsi.music };

  console.log(`e2e ${opsi.app} | ${path.basename(root)}`);
  let totalCek = 0;
  let totalGagal = 0;
  let suiteGagal = 0;

  for (const nama of daftar) {
    console.log(`\n== ${nama} ==`);
    try {
      const lapor = await SUITES[nama]()({
        ...dasar,
        musik: musik[nama] || null,
        musikPanjang: musik.edge
      });
      totalCek += lapor.total;
      totalGagal += lapor.gagal;
      if (lapor.gagal > 0) suiteGagal++;
    } catch (err) {
      suiteGagal++;
      console.error(`GAGAL  suite ${nama} berhenti: ${err.message}`);
    }
  }

  console.log(`\nHASIL: ${daftar.length} suite, ${suiteGagal} gagal, ${totalCek} cek, ${totalCek - totalGagal} lulus`);

  if (opsi.keep) {
    console.log(`data uji disimpan: ${root}`);
  } else {
    try {
      /* Windows kadang masih menahan handle sesaat setelah proses dimatikan. */
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    } catch (err) {
      console.warn(`peringatan: gagal menghapus ${root}: ${err.message}`);
    }
  }

  process.exit(suiteGagal === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(2);
});
