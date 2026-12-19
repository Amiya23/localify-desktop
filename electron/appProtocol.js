'use strict';
/**
 * Protokol app://localify/ untuk memuat UI dari folder dist.
 *
 * Kenapa tidak file:// : dengan file://, origin 'self' di CSP mencakup seluruh
 * filesystem, jadi <img src="C:\..."> atau fetch('file:///...') bisa membaca
 * file di luar library tanpa melewati batas lm://. Dengan skema sendiri,
 * 'self' hanya berarti isi folder dist.
 */
const fsp = require('node:fs/promises');
const path = require('node:path');

const APP_SCHEME = 'app';
const APP_HOST = 'localify';
const APP_URL = `${APP_SCHEME}://${APP_HOST}/index.html`;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

/**
 * Path berkas di dalam `distDir` untuk sebuah URL app://, atau null kalau URL
 * mencoba keluar dari dist (traversal) atau host-nya salah.
 */
function resolveAppPath(distDir, requestUrl) {
  let url;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.host !== APP_HOST) return null;
  let rel;
  try {
    rel = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (!rel || rel === '/') rel = '/index.html';
  if (rel.includes('\0')) return null;
  const root = path.resolve(distDir);
  const target = path.resolve(root, `.${rel}`);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  return target;
}

function createAppHandler(distDir) {
  return async function handleApp(request) {
    const target = resolveAppPath(distDir, request.url);
    if (!target) return new Response('forbidden', { status: 403 });
    try {
      const body = await fsp.readFile(target);
      return new Response(body, {
        status: 200,
        headers: {
          'Content-Type': TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream'
        }
      });
    } catch {
      return new Response('not found', { status: 404 });
    }
  };
}

module.exports = { APP_SCHEME, APP_HOST, APP_URL, resolveAppPath, createAppHandler };
