'use strict';
/**
 * Pemindai folder musik: menelusuri folder, membaca metadata dengan
 * music-metadata, dan mengekstrak cover ke cache.
 */
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { AUDIO_EXT } = require('./mediaScope');

const MAX_DEPTH = 8;
const CONCURRENCY = 8;

async function walk(dir, out = [], depth = 0) {
  if (depth > MAX_DEPTH) return out;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    /* Symlink/junction tidak diikuti (Dirent-nya bukan directory): mencegah
     * loop dan pemindaian keluar folder library. */
    if (e.isDirectory()) {
      await walk(full, out, depth + 1);
    } else if (e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

function cleanTitle(name) {
  return name
    .replace(/\s*[[(](official|lyrics?|audio|video|hd|hq|remaster(ed)?|explicit|visualizer|mv)[^\])]*[\])]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** "Artist - Title" dari nama file sebagai cadangan kalau tag kosong. */
function parseFromFilename(filePath) {
  const base = cleanTitle(path.basename(filePath, path.extname(filePath)));
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Unknown Artist',
      title: parts.slice(1).join(' - ').trim() || base
    };
  }
  return { artist: 'Unknown Artist', title: base };
}

/**
 * Nama berkas cover = hash ISI gambar. Satu album dengan 12 lagu yang memakai
 * artwork sama cukup disimpan sekali (dulu hash memakai path lagu, jadi
 * tersimpan 12 salinan identik).
 */
function coverFileName(picture) {
  const hash = crypto.createHash('sha1').update(picture.data).digest('hex');
  const ext = String(picture.format || '').includes('png') ? '.png' : '.jpg';
  return hash + ext;
}

async function extractCover(picture, coverDir) {
  if (!picture || !picture.data) return null;
  const out = path.join(coverDir, coverFileName(picture));
  try {
    await fsp.access(out);
    return out;
  } catch {
    /* belum ada: tulis */
  }
  try {
    await fsp.mkdir(coverDir, { recursive: true });
    const tmp = `${out}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
    await fsp.writeFile(tmp, Buffer.from(picture.data));
    await fsp.rename(tmp, out).catch(async (err) => {
      /* Worker lain sudah menulis berkas yang sama. */
      await fsp.rm(tmp, { force: true });
      if (err.code !== 'EEXIST' && err.code !== 'EPERM') throw err;
    });
    return out;
  } catch {
    return null;
  }
}

function trackIdFor(filePath) {
  return crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 16);
}

/**
 * @param {string} root
 * @param {{ coverDir: string, cached?: Record<string, object>, onProgress?: Function }} opts
 * @returns {Promise<{ tracks: object[] }>}
 */
async function scanFolder(root, opts) {
  const { coverDir, onProgress } = opts;
  const cached = opts.cached && typeof opts.cached === 'object' ? opts.cached : {};
  const files = await walk(root, []);
  /* Waktu masuk library untuk file baru di scan ini (satu nilai untuk semua,
   * urutan di antaranya ditentukan waktu modifikasi). */
  const scanTime = Number.isFinite(opts.now) ? opts.now : Date.now();
  const tracks = [];
  const mm = await import('music-metadata');
  let done = 0;
  let cursor = 0;

  async function readOne(file) {
    const st = await fsp.stat(file);
    const hit = cached[file];
    /* Cache lama belum punya addedAt: pakai waktu modifikasi seperti dulu. */
    const addedAt = hit ? hit.addedAt || hit.mtimeMs || scanTime : scanTime;
    if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
      return hit.addedAt ? hit : { ...hit, addedAt };
    }

    let meta = null;
    try {
      meta = await mm.parseFile(file, { duration: true, skipCovers: false });
    } catch {
      /* jatuh ke parsing nama file */
    }

    const fallback = parseFromFilename(file);
    const common = (meta && meta.common) || {};
    const fmt = (meta && meta.format) || {};

    const title = (common.title && String(common.title).trim()) || fallback.title;
    const artist =
      (common.artist && String(common.artist).trim()) ||
      (Array.isArray(common.artists) && common.artists.length && common.artists.join(', ')) ||
      fallback.artist;
    const album = (common.album && String(common.album).trim()) || 'Unknown Album';

    let cover = null;
    if (common.picture && common.picture.length) {
      cover = await extractCover(common.picture[0], coverDir);
    }

    return {
      id: trackIdFor(file),
      path: file,
      fileName: path.basename(file),
      title,
      artist,
      album,
      albumArtist: (common.albumartist && String(common.albumartist).trim()) || artist,
      year: common.year || null,
      trackNo: common.track && common.track.no ? common.track.no : null,
      duration: fmt.duration || 0,
      bitrate: fmt.bitrate || null,
      codec: fmt.codec || null,
      lossless: !!fmt.lossless,
      cover,
      mtimeMs: st.mtimeMs,
      size: st.size,
      addedAt
    };
  }

  async function worker() {
    while (cursor < files.length) {
      const file = files[cursor++];
      try {
        tracks.push(await readOne(file));
      } catch {
        /* file tidak terbaca: lewati */
      }
      done++;
      if (onProgress && (done % 8 === 0 || done === files.length)) {
        onProgress({ done, total: files.length });
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  tracks.sort((a, b) => a.title.localeCompare(b.title, 'id', { sensitivity: 'base' }));
  return { tracks };
}

/**
 * Nama berkas di folder cover yang tidak lagi dipakai lagu mana pun.
 * Murni (tanpa fs) supaya bisa diuji.
 */
function unusedCoverFiles(fileNames, referencedCoverPaths) {
  const used = new Set(
    (referencedCoverPaths || [])
      .filter((p) => typeof p === 'string' && p)
      .map((p) => path.basename(p).toLowerCase())
  );
  return (fileNames || []).filter((name) => {
    const lower = String(name).toLowerCase();
    if (!/\.(jpe?g|png|webp)$/.test(lower)) return false;
    return !used.has(lower);
  });
}

async function pruneCovers(coverDir, referencedCoverPaths) {
  let names;
  try {
    names = await fsp.readdir(coverDir);
  } catch {
    return 0;
  }
  const unused = unusedCoverFiles(names, referencedCoverPaths);
  /* Sisa .tmp dari penulisan yang terputus juga dibuang. */
  const stale = names.filter((n) => n.endsWith('.tmp'));
  let removed = 0;
  for (const name of [...unused, ...stale]) {
    try {
      await fsp.rm(path.join(coverDir, name), { force: true });
      removed++;
    } catch {
      /* sedang dipakai: coba lagi lain kali */
    }
  }
  return removed;
}

module.exports = {
  trackIdFor,
  walk,
  cleanTitle,
  parseFromFilename,
  coverFileName,
  scanFolder,
  unusedCoverFiles,
  pruneCovers
};
