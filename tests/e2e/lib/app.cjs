'use strict';
/* Menjalankan aplikasi untuk e2e: build pengembangan (electron .) atau hasil
 * paket (release/win-unpacked), selalu dengan userData sementara. */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..', '..');

function portKosong() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function periksaBuild(mode) {
  if (mode === 'packaged') {
    const exe = path.join(REPO, 'release', 'win-unpacked', 'Localify.exe');
    if (!fs.existsSync(exe)) {
      throw new Error(`build terkemas tidak ada: ${exe}\njalankan "npm run pack" lebih dulu.`);
    }
    return { exe, args: [] };
  }
  const exe = path.join(REPO, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!fs.existsSync(exe)) {
    throw new Error('Electron belum terpasang. Jalankan "npm install".');
  }
  if (!fs.existsSync(path.join(REPO, 'dist', 'index.html'))) {
    throw new Error('dist/index.html belum ada. Jalankan "npm run build:renderer".');
  }
  return { exe, args: ['.'] };
}

function jalankan(mode, userData, port, { allowAnyRoot = true } = {}) {
  const { exe, args } = periksaBuild(mode);
  const child = spawn(
    exe,
    /* --allow-any-scan-root: suite memindai folder sementara langsung lewat
     * window.api.scanLibrary tanpa dialog "Tambah folder". */
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userData}`,
      ...(allowAnyRoot ? ['--allow-any-scan-root'] : []),
      /* Jangan pernah menghubungi server rilis dari suite (juga build terpaket). */
      '--disable-updates',
      ...args
    ],
    { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let stderr = '';
  let keluar = false;
  child.stderr.on('data', (d) => {
    stderr += d.toString();
  });
  child.on('exit', () => {
    keluar = true;
  });

  return {
    child,
    port,
    get stderr() {
      return stderr;
    },
    get keluar() {
      return keluar;
    }
  };
}

/* Electron punya proses anak (GPU, utility, renderer); matikan satu pohon. */
function hentikan(app) {
  const { child } = app;
  if (!child || !child.pid || app.keluar) return Promise.resolve();
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      child.kill('SIGKILL');
      resolve();
      return;
    }
    const kill = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
      stdio: 'ignore'
    });
    kill.on('exit', resolve);
    kill.on('error', resolve);
  });
}

module.exports = { REPO, portKosong, jalankan, hentikan };
