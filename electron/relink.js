/*
 * Menyambungkan lagu lama ke lagu baru setelah file atau folder dipindah /
 * di-rename. Id lagu diturunkan dari path, jadi tanpa ini favorit, playlist
 * manual, dan antrian kehilangan lagunya begitu path berubah.
 *
 * Murni (tanpa fs/Electron) supaya bisa diuji.
 */

function normPath(p) {
  return String(p || '')
    .replace(/\//g, '\\')
    .replace(/\\+$/, '')
    .toLowerCase();
}

/** Path relatif terhadap root (huruf kecil), atau null kalau di luar root. */
function relativeKey(root, file) {
  const r = normPath(root);
  const f = normPath(file);
  if (!r || !f.startsWith(r + '\\')) return null;
  return f.slice(r.length + 1);
}

/* Rename dan copy lewat Explorer mempertahankan ukuran dan waktu modifikasi. */
function exactPrint(t) {
  if (!Number.isFinite(t.size) || !Number.isFinite(t.mtimeMs)) return null;
  return `${t.size}:${Math.round(t.mtimeMs)}`;
}

/* Cadangan kalau waktu modifikasi berubah (mis. disalin lewat alat lain). */
function contentPrint(t) {
  if (!Number.isFinite(t.size) || !t.title) return null;
  return `${t.size}:${Math.round(t.duration || 0)}:${String(t.title).toLowerCase()}`;
}

/** Kelompokkan per sidik jari; sidik jari yang dipakai lebih dari satu lagu ditandai null (ambigu). */
function uniqueBy(list, print) {
  const out = new Map();
  for (const t of list) {
    const key = print(t);
    if (!key) continue;
    out.set(key, out.has(key) ? null : t);
  }
  return out;
}

/**
 * Cocokkan lagu yang hilang dengan lagu yang baru muncul.
 *
 * Urutan: path relatif yang sama (kalau root lama & baru diketahui), lalu
 * ukuran + waktu modifikasi, lalu ukuran + durasi + judul. Hanya kecocokan
 * yang unik di kedua sisi yang dipakai, jadi dua file identik tidak pernah
 * ditebak.
 *
 * @returns {Map<string, object>} id lagu lama -> objek lagu baru
 */
function matchMovedTracks(oldTracks, newTracks, { oldRoot, newRoot } = {}) {
  const olds = (Array.isArray(oldTracks) ? oldTracks : []).filter((t) => t && t.id);
  const news = (Array.isArray(newTracks) ? newTracks : []).filter((t) => t && t.id);
  const oldIds = new Set(olds.map((t) => t.id));
  const newIds = new Set(news.map((t) => t.id));
  const gone = olds.filter((t) => !newIds.has(t.id));
  const fresh = news.filter((t) => !oldIds.has(t.id));

  const result = new Map();
  const claimed = new Set();
  const link = (o, n) => {
    result.set(o.id, n);
    claimed.add(n.id);
  };

  if (oldRoot && newRoot) {
    const byRel = new Map();
    for (const n of fresh) {
      const key = relativeKey(newRoot, n.path);
      if (key) byRel.set(key, n);
    }
    for (const o of gone) {
      const key = relativeKey(oldRoot, o.path);
      const n = key && byRel.get(key);
      if (n && !claimed.has(n.id)) link(o, n);
    }
  }

  for (const print of [exactPrint, contentPrint]) {
    const olderLeft = uniqueBy(gone.filter((o) => !result.has(o.id)), print);
    const newerLeft = uniqueBy(fresh.filter((n) => !claimed.has(n.id)), print);
    for (const [key, o] of olderLeft) {
      const n = newerLeft.get(key);
      if (o && n) link(o, n);
    }
  }

  return result;
}

/** Bentuk yang dikirim ke renderer / disimpan: { idLama: idBaru }. */
function idMapOf(matches) {
  const out = {};
  for (const [oldId, n] of matches) out[oldId] = n.id;
  return out;
}

/** Map path lama (huruf kecil) -> path baru, untuk playlist manual. */
function pathMapOf(oldTracks, matches) {
  const out = new Map();
  for (const o of Array.isArray(oldTracks) ? oldTracks : []) {
    const n = o && matches.get(o.id);
    if (n) out.set(String(o.path).toLowerCase(), n.path);
  }
  return out;
}

/** Ganti id di daftar, buang duplikat yang muncul karena penggantian. */
function remapIds(ids, idMap) {
  if (!Array.isArray(ids)) return ids;
  const seen = new Set();
  const out = [];
  for (const id of ids) {
    const next = Object.prototype.hasOwnProperty.call(idMap, id) ? idMap[id] : id;
    if (seen.has(next)) continue;
    seen.add(next);
    out.push(next);
  }
  return out;
}

/**
 * Terapkan peta id ke state.json: favorit, lagu terakhir, dan antrian.
 * Mengembalikan objek yang sama kalau tidak ada yang berubah.
 */
function remapStateIds(state, idMap) {
  if (!state || typeof state !== 'object' || !idMap || !Object.keys(idMap).length) return state;
  const next = { ...state };
  for (const key of ['favorites', 'queue', 'queueBase']) {
    if (Array.isArray(state[key])) next[key] = remapIds(state[key], idMap);
  }
  if (typeof state.lastTrackId === 'string' && idMap[state.lastTrackId]) {
    next.lastTrackId = idMap[state.lastTrackId];
  }
  return next;
}

module.exports = {
  relativeKey,
  matchMovedTracks,
  idMapOf,
  pathMapOf,
  remapIds,
  remapStateIds
};
