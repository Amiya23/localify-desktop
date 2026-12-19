/* Pure multi-folder library helpers — no Electron/fs imports, so unit-testable. */
const crypto = require('node:crypto');
const path = require('node:path');

const CACHE_VERSION = 2;

function deriveName(folderPath) {
  const cleaned = String(folderPath || '').replace(/[\\/]+$/, '');
  const base = path.basename(cleaned);
  return base && base !== '.' && base !== '/' ? base : 'Playlist';
}

function uniqueName(existingNames, wanted) {
  const names = (existingNames || []).map((n) => String(n).toLowerCase());
  const base = String(wanted || 'Playlist').trim() || 'Playlist';
  if (!names.includes(base.toLowerCase())) return base;
  let n = 2;
  while (names.includes(`${base} (${n})`.toLowerCase())) n++;
  return `${base} (${n})`;
}

function sourceIdFor(folderPath) {
  const norm = String(folderPath || '').replace(/\//g, '\\').toLowerCase();
  return crypto.createHash('sha1').update(norm).digest('hex').slice(0, 16);
}

function addOrUpdateSource(sources, { path: folderPath, name } = {}) {
  const list = Array.isArray(sources) ? sources.slice() : [];
  if (!folderPath) return { sources: list, added: false, source: null };

  const id = sourceIdFor(folderPath);
  const idx = list.findIndex((s) => s.id === id || sourceIdFor(s.path) === id);

  if (idx >= 0) {
    const current = list[idx];
    const nextName =
      typeof name === 'string' && name.trim() ? name.trim() : current.name || deriveName(folderPath);
    const updated = { ...current, path: folderPath, name: nextName };
    list[idx] = updated;
    return { sources: list, added: false, source: updated };
  }

  const wanted = typeof name === 'string' && name.trim() ? name.trim() : deriveName(folderPath);
  const created = {
    id,
    path: folderPath,
    name: uniqueName(list.map((s) => s.name), wanted),
    addedAt: Date.now(),
    tracks: []
  };
  list.push(created);
  return { sources: list, added: true, source: created };
}

function removeSourceById(sources, id) {
  return (Array.isArray(sources) ? sources : []).filter((s) => s.id !== id);
}

function renameSource(sources, id, name) {
  const wanted = typeof name === 'string' ? name.trim() : '';
  return (Array.isArray(sources) ? sources : []).map((s) =>
    s.id === id && wanted ? { ...s, name: wanted } : s
  );
}

/** Flatten per-source track lists into one list, tagging provenance. */
function flattenTracks(sources) {
  const out = [];
  const seen = new Set();
  for (const src of Array.isArray(sources) ? sources : []) {
    for (const track of Array.isArray(src.tracks) ? src.tracks : []) {
      const key = String(track.path || '').toLowerCase();
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      out.push({ ...track, sourceId: src.id, sourceName: src.name });
    }
  }
  return out;
}

/** v1 cache = { version:1, tracks: { path: entry } } for a single root. */
function migrateCache(cache, legacyRoot) {
  if (cache && cache.version === CACHE_VERSION && Array.isArray(cache.sources)) return cache;

  const sources = [];
  if (cache && cache.tracks && typeof cache.tracks === 'object') {
    const entries = Object.values(cache.tracks).filter(Boolean);
    if (entries.length) {
      const root = legacyRoot || path.dirname(String(entries[0].path || '')) || 'Playlist';
      const base = addOrUpdateSource(sources, { path: root });
      base.sources[0].tracks = entries;
      return { version: CACHE_VERSION, sources: base.sources };
    }
  }
  return { version: CACHE_VERSION, sources: [] };
}

/** Bentuk playlist manual yang disimpan ke disk. */
function serializePlaylists(playlists) {
  return (Array.isArray(playlists) ? playlists : []).map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind || 'manual',
    paths: Array.isArray(p.paths) ? p.paths : [],
    createdAt: p.createdAt
  }));
}

function buildCache(sources, playlists) {
  return {
    version: CACHE_VERSION,
    sources: (Array.isArray(sources) ? sources : []).map((s) => {
      const tracks = {};
      for (const track of Array.isArray(s.tracks) ? s.tracks : []) {
        if (track && track.path) tracks[track.path] = track;
      }
      return { id: s.id, path: s.path, name: s.name, addedAt: s.addedAt, tracks };
    }),
    /* Salinan playlist manual untuk versi lama yang belum mengenal
     * playlists.json (supaya downgrade tidak kehilangan playlist). Sumber
     * kebenarannya playlists.json. */
    playlists: serializePlaylists(playlists)
  };
}

/** Jumlah lagu + total detik untuk satu sumber playlist. */
function sourceStats(source) {
  const tracks = source && Array.isArray(source.tracks) ? source.tracks : [];
  let totalSeconds = 0;
  for (const t of tracks) {
    const d = Number(t && t.duration);
    if (Number.isFinite(d) && d > 0) totalSeconds += d;
  }
  return { count: tracks.length, totalSeconds };
}

/** "1 jam 2 mnt" / "15 mnt" / "kurang dari 1 mnt" / "—" */
function formatTotalDuration(totalSeconds) {
  const sec = Number(totalSeconds);
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  if (sec < 60) return 'kurang dari 1 mnt';
  const minutes = Math.round(sec / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} mnt`;
  return rest ? `${hours} jam ${rest} mnt` : `${hours} jam`;
}

/**
 * Cache disimpan dengan `tracks` sebagai objek map (hemat ruang), tapi kode
 * lain memakai array. Fungsi ini mengubahnya kembali jadi array saat dimuat.
 */
function hydrateCache(cache) {
  const sources = cache && Array.isArray(cache.sources) ? cache.sources : [];
  const playlists = cache && Array.isArray(cache.playlists) ? cache.playlists : [];
  return {
    ...(cache || {}),
    sources: sources.map((s) => {
      const raw = s && s.tracks;
      let tracks = [];
      if (Array.isArray(raw)) tracks = raw;
      else if (raw && typeof raw === 'object') tracks = Object.values(raw).filter(Boolean);
      return { ...s, tracks };
    }),
    playlists: playlists
      .filter((p) => p && p.id && p.name)
      .map((p) => ({ ...p, kind: p.kind || 'manual', paths: Array.isArray(p.paths) ? p.paths : [] }))
  };
}

module.exports = {
  deriveName,
  uniqueName,
  sourceIdFor,
  addOrUpdateSource,
  removeSourceById,
  renameSource,
  flattenTracks,
  migrateCache,
  buildCache,
  serializePlaylists,
  sourceStats,
  formatTotalDuration,
  hydrateCache
};
