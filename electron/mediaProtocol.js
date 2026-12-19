'use strict';
/**
 * Protokol lm://media/?p=<path>  ->  stream file lokal dengan dukungan Range,
 * supaya seek di <audio> instan.
 *
 * Batas akses: path harus lolos `isAllowedMediaPath` dua kali — sekali secara
 * leksikal, sekali setelah `realpath`. Pemeriksaan kedua menutup celah
 * junction/symlink di dalam folder library yang menunjuk ke luar library.
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Readable } = require('node:stream');
const { isAllowedMediaPath } = require('./mediaScope');

/* Origin pemanggil hanya bisa renderer aplikasi ini (navigasi luar diblokir,
 * skema tidak dikenal browser lain). Header ini wajib ada di SEMUA respons,
 * termasuk galat, supaya fetch() di renderer melihat status aslinya. */
const MEDIA_HEADERS = { 'Access-Control-Allow-Origin': '*' };

const MIME = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/mp4',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wma': 'audio/x-ms-wma',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
};

function mimeFor(ext) {
  return MIME[String(ext || '').toLowerCase()] || 'application/octet-stream';
}

function mediaUrlFor(filePath) {
  return `lm://media/?p=${encodeURIComponent(filePath)}`;
}

/**
 * Tafsirkan header Range untuk satu rentang byte.
 * @returns {{start:number,end:number} | 'unsatisfiable' | null}  null = abaikan Range
 */
function parseRange(header, total) {
  if (typeof header !== 'string') return null;
  const m = /^\s*bytes=(\d*)-(\d*)\s*(,|$)/i.exec(header);
  if (!m) return null;
  const [, a, b] = m;
  if (!a && !b) return null;
  if (total <= 0) return 'unsatisfiable';

  let start;
  let end;
  if (!a) {
    /* "bytes=-500" = 500 byte TERAKHIR, bukan byte 0..500. */
    const suffix = parseInt(b, 10);
    if (!(suffix > 0)) return 'unsatisfiable';
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = parseInt(a, 10);
    end = b ? Math.min(parseInt(b, 10), total - 1) : total - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
    return 'unsatisfiable';
  }
  return { start, end };
}

async function realOrSelf(p, realpath) {
  try {
    return await realpath(p);
  } catch {
    return p;
  }
}

/**
 * @param {{ getRoots: () => string[], userData: string, realpath?: Function }} ctx
 */
function createMediaHandler(ctx) {
  const realpath = ctx.realpath || fsp.realpath;

  async function isAllowed(filePath) {
    const roots = ctx.getRoots();
    if (!isAllowedMediaPath(filePath, { roots, userData: ctx.userData })) return false;
    const [real, realRoots, realUserData] = await Promise.all([
      realpath(filePath),
      Promise.all(roots.map((r) => realOrSelf(r, realpath))),
      realOrSelf(ctx.userData, realpath)
    ]);
    return isAllowedMediaPath(real, { roots: realRoots, userData: realUserData });
  }

  return async function handleMedia(request) {
    try {
      const url = new URL(request.url);
      /* searchParams.get() sudah men-decode sekali. Jangan di-decode lagi:
       * nama file berisi "%41" akan berubah jadi "A" dan gagal dibuka. */
      const filePath = url.searchParams.get('p');
      if (!filePath) return new Response('missing path', { status: 400, headers: MEDIA_HEADERS });

      let allowed;
      try {
        allowed = await isAllowed(filePath);
      } catch {
        /* realpath gagal = file tidak ada */
        return new Response('not found', { status: 404, headers: MEDIA_HEADERS });
      }
      if (!allowed) return new Response('forbidden', { status: 403, headers: MEDIA_HEADERS });

      let stat;
      try {
        stat = await fsp.stat(filePath);
      } catch {
        return new Response('not found', { status: 404, headers: MEDIA_HEADERS });
      }
      if (!stat.isFile()) return new Response('not a file', { status: 404, headers: MEDIA_HEADERS });

      const total = stat.size;
      const type = mimeFor(path.extname(filePath));
      const range = parseRange(request.headers.get('range'), total);

      if (range === 'unsatisfiable') {
        return new Response(null, {
          status: 416,
          headers: { ...MEDIA_HEADERS, 'Content-Range': `bytes */${total}` }
        });
      }

      const common = {
        ...MEDIA_HEADERS,
        'Content-Type': type,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store'
      };

      if (range) {
        const { start, end } = range;
        return new Response(Readable.toWeb(fs.createReadStream(filePath, { start, end })), {
          status: 206,
          headers: {
            ...common,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${total}`
          }
        });
      }

      return new Response(Readable.toWeb(fs.createReadStream(filePath)), {
        status: 200,
        headers: { ...common, 'Content-Length': String(total) }
      });
    } catch (err) {
      return new Response(`error: ${err && err.message}`, { status: 500, headers: MEDIA_HEADERS });
    }
  };
}

module.exports = { createMediaHandler, parseRange, mimeFor, mediaUrlFor, MEDIA_HEADERS };
