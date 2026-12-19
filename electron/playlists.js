const crypto = require('crypto');

/**
 * Playlist manual: kumpulan path lagu pilihan user, tidak terikat folder.
 * Berbeda dari `sources` (yang 1 folder = 1 playlist), satu lagu boleh
 * muncul di banyak playlist manual.
 */

function newId() {
  return 'pl_' + crypto.randomBytes(6).toString('hex');
}

function uniqueName(list, wanted) {
  const names = new Set((Array.isArray(list) ? list : []).map((p) => String(p.name || '').toLowerCase()));
  if (!names.has(wanted.toLowerCase())) return wanted;
  let n = 2;
  while (names.has(`${wanted} (${n})`.toLowerCase())) n += 1;
  return `${wanted} (${n})`;
}

function createPlaylist(name, existing) {
  const wanted = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'Playlist Baru';
  return {
    id: newId(),
    name: uniqueName(existing, wanted),
    kind: 'manual',
    paths: [],
    createdAt: Date.now()
  };
}

function addTracksToPlaylist(playlist, paths) {
  const current = Array.isArray(playlist && playlist.paths) ? playlist.paths : [];
  const seen = new Set(current.map((p) => String(p).toLowerCase()));
  const next = [...current];
  for (const p of Array.isArray(paths) ? paths : []) {
    const key = String(p || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    next.push(p);
  }
  return { ...playlist, paths: next };
}

/** Ubah path tersimpan jadi id track nyata, lewati yang filenya sudah tidak ada. */
function playlistTrackIds(playlist, byPath) {
  const map = byPath instanceof Map ? byPath : new Map(Object.entries(byPath || {}));
  const out = [];
  for (const p of Array.isArray(playlist && playlist.paths) ? playlist.paths : []) {
    const hit = map.get(String(p).toLowerCase());
    if (hit && hit.id) out.push(hit.id);
  }
  return out;
}

const pathKeyOf = (p) => String(p || '').toLowerCase();

/** Keluarkan lagu dari playlist (path dibandingkan tanpa membedakan huruf). */
function removeTracksFromPlaylist(playlist, paths) {
  const drop = new Set((Array.isArray(paths) ? paths : [paths]).map(pathKeyOf).filter(Boolean));
  const current = Array.isArray(playlist && playlist.paths) ? playlist.paths : [];
  return { ...playlist, paths: current.filter((p) => !drop.has(pathKeyOf(p))) };
}

/**
 * Geser satu lagu ke sebelum/sesudah lagu lain. Posisinya relatif terhadap
 * path, bukan indeks, karena playlist bisa berisi path yang filenya sudah
 * hilang (tidak tampil di UI) — indeks yang dilihat renderer tidak sama
 * dengan indeks di `paths`.
 */
function movePlaylistTrack(playlist, fromPath, targetPath, placement = 'before') {
  const current = Array.isArray(playlist && playlist.paths) ? playlist.paths : [];
  const fromKey = pathKeyOf(fromPath);
  const targetKey = pathKeyOf(targetPath);
  const from = current.findIndex((p) => pathKeyOf(p) === fromKey);
  if (from === -1 || !targetKey || fromKey === targetKey) return playlist;
  const rest = current.filter((_, i) => i !== from);
  const t = rest.findIndex((p) => pathKeyOf(p) === targetKey);
  if (t === -1) return playlist;
  const at = placement === 'after' ? t + 1 : t;
  return { ...playlist, paths: [...rest.slice(0, at), current[from], ...rest.slice(at)] };
}

/** Ganti path lama dengan path baru (lagu dipindah/di-rename). */
function remapPlaylistPaths(playlist, pathMap) {
  const current = Array.isArray(playlist && playlist.paths) ? playlist.paths : [];
  if (!pathMap || !pathMap.size) return playlist;
  let changed = false;
  const seen = new Set();
  const next = [];
  for (const p of current) {
    const mapped = pathMap.get(pathKeyOf(p));
    if (mapped) changed = true;
    const value = mapped || p;
    const key = pathKeyOf(value);
    if (seen.has(key)) continue;
    seen.add(key);
    next.push(value);
  }
  return changed ? { ...playlist, paths: next } : playlist;
}

function removePlaylist(list, id) {
  return (Array.isArray(list) ? list : []).filter((p) => p.id !== id);
}

module.exports = {
  createPlaylist,
  addTracksToPlaylist,
  removeTracksFromPlaylist,
  movePlaylistTrack,
  remapPlaylistPaths,
  playlistTrackIds,
  removePlaylist
};
