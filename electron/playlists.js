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

function removeTrackFromPlaylist(playlist, path) {
  const key = String(path || '').toLowerCase();
  const current = Array.isArray(playlist && playlist.paths) ? playlist.paths : [];
  return { ...playlist, paths: current.filter((p) => String(p).toLowerCase() !== key) };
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

function removePlaylist(list, id) {
  return (Array.isArray(list) ? list : []).filter((p) => p.id !== id);
}

module.exports = {
  createPlaylist,
  addTracksToPlaylist,
  removeTrackFromPlaylist,
  playlistTrackIds,
  removePlaylist
};
