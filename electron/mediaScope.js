/* Batas akses file untuk protokol lm://.
 *
 * Sebelumnya handler media membaca path apa pun yang dikirim renderer, sehingga
 * satu navigasi keluar dari aplikasi cukup untuk membaca seluruh disk. Modul ini
 * memutuskan path mana yang boleh dibaca:
 *   - file audio/gambar di dalam folder library yang terdaftar, atau
 *   - cover hasil ekstraksi di <userData>/covers.
 *
 * Catatan: proyek ini CommonJS (package.json tanpa "type": "module"), jadi
 * modul ini memakai module.exports. Tes mengimpornya lewat ESM; Node mendeteksi
 * named export dari module.exports secara otomatis.
 */
const path = require('node:path');

const AUDIO_EXT = new Set([
  '.mp3', '.m4a', '.flac', '.wav', '.ogg', '.opus', '.aac', '.wma'
]);
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

/* Windows tidak membedakan huruf besar/kecil; Linux/macOS sebaliknya. */
const CASE_INSENSITIVE = process.platform === 'win32';

function normalize(p) {
  let out = path.resolve(p);
  /* Buang pemisah di akhir supaya 'X:\A\' dan 'X:\A' dianggap sama. */
  if (out.length > 3 && (out.endsWith('\\') || out.endsWith('/'))) {
    out = out.slice(0, -1);
  }
  return CASE_INSENSITIVE ? out.toLowerCase() : out;
}

/** Apakah `target` berada DI DALAM `root` (bukan root itu sendiri). */
function isInside(target, root) {
  const t = normalize(target);
  const r = normalize(root);
  if (t === r) return false; /* folder itu sendiri bukan file yang boleh disajikan */
  const withSep = r.endsWith('\\') || r.endsWith('/') ? r : r + path.sep;
  return t.startsWith(withSep);
}

/**
 * @param {string} filePath  path yang diminta renderer
 * @param {{roots: string[], userData: string}} ctx
 * @returns {boolean}
 */
function isAllowedMediaPath(filePath, ctx) {
  if (typeof filePath !== 'string' || !filePath.trim()) return false;
  if (!ctx || typeof ctx !== 'object') return false;

  const ext = path.extname(filePath).toLowerCase();
  const isAudio = AUDIO_EXT.has(ext);
  const isImage = IMAGE_EXT.has(ext);
  if (!isAudio && !isImage) return false;

  const roots = Array.isArray(ctx.roots) ? ctx.roots.filter((r) => typeof r === 'string' && r) : [];
  for (const root of roots) {
    if (isInside(filePath, root)) return true;
  }

  /* Cover hanya dari subfolder covers milik aplikasi, bukan seluruh userData:
   * state.json dan library.json ada di sana dan tidak boleh terbaca. */
  if (isImage && typeof ctx.userData === 'string' && ctx.userData) {
    const coverDir = path.join(ctx.userData, 'covers');
    if (isInside(filePath, coverDir)) return true;
  }

  return false;
}

/**
 * Apakah `target` berada di dalam salah satu folder library. Dipakai IPC yang
 * menerima path dari renderer (lirik, "Buka di Explorer", tambah ke playlist)
 * supaya kanal itu tidak bisa dipakai menyentuh file sembarang.
 */
function isInsideAnyRoot(target, roots) {
  if (typeof target !== 'string' || !target.trim()) return false;
  const list = Array.isArray(roots) ? roots.filter((r) => typeof r === 'string' && r) : [];
  return list.some((root) => isInside(target, root));
}

/** Kunci pembanding path: absolut, tanpa pemisah di akhir, huruf kecil di Windows. */
function pathKey(p) {
  return normalize(String(p || ''));
}

module.exports = { isAllowedMediaPath, isInsideAnyRoot, pathKey, AUDIO_EXT, IMAGE_EXT };
