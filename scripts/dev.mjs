/**
 * `npm run dev`: Vite dev server (HMR) + Electron yang memuat URL dev server.
 *
 * Perubahan di src/ langsung tampil tanpa build ulang. Perubahan di electron/
 * (main process) tetap butuh restart: tutup jendela lalu jalankan lagi.
 * Argumen tambahan diteruskan ke Electron, mis.:
 *   npm run dev -- --remote-debugging-port=9333
 */
import { spawn } from 'node:child_process';
import { createServer } from 'vite';
import electronPath from 'electron';

const server = await createServer({ configFile: 'vite.config.mjs' });
await server.listen();
const url = server.resolvedUrls.local[0];
console.log(`[dev] Vite siap di ${url}`);

const child = spawn(electronPath, ['.', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, LOCALIFY_DEV_URL: url }
});

let closing = false;
async function shutdown(code) {
  if (closing) return;
  closing = true;
  await server.close();
  process.exit(code ?? 0);
}

child.on('exit', (code) => shutdown(code));
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    child.kill();
    shutdown(0);
  });
}
