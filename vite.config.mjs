import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/* CSP di index.html melarang skrip inline dan koneksi ke luar. Saat dev server
 * berjalan, plugin React menyuntikkan preamble inline untuk HMR dan Vite
 * membuka websocket ke localhost, jadi CSP dilonggarkan HANYA di mode serve.
 * Build produksi tetap memakai CSP ketat dari index.html. */
const DEV_CSP =
  "default-src 'self'; img-src 'self' lm: data: blob:; media-src 'self' lm: blob:; " +
  "style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; " +
  "connect-src 'self' lm: ws://localhost:* http://localhost:*";

function devCsp() {
  return {
    name: 'localify-dev-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        /<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/,
        `<meta http-equiv="Content-Security-Policy" content="${DEV_CSP}" />`
      );
    }
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), devCsp()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200
  },
  server: { port: 5273, strictPort: true }
});
