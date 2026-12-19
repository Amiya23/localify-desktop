/** Pindahkan `sourceId` ke posisi `targetId` dalam daftar id antrian. */
export function reorderIds(ids, sourceId, targetId) {
  const list = Array.isArray(ids) ? [...ids] : [];
  const from = list.indexOf(sourceId);
  const to = list.indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return list;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list;
}

/** Geser satu id sejauh `offset` posisi (dipakai untuk tombol naik/turun). */
export function moveId(ids, id, offset) {
  const list = Array.isArray(ids) ? [...ids] : [];
  const from = list.indexOf(id);
  if (from === -1) return list;
  const to = Math.min(list.length - 1, Math.max(0, from + (Number(offset) || 0)));
  if (to === from) return list;
  const [item] = list.splice(from, 1);
  list.splice(to, 0, item);
  return list;
}

/**
 * Acak urutan id (Fisher–Yates, tidak bias seperti sort(() => Math.random() - 0.5)).
 * Kalau `firstId` ada di daftar, id itu ditaruh paling depan (lagu yang sedang
 * diputar tetap jadi titik awal antrian).
 */
export function shuffleIds(ids, firstId = null, random = Math.random) {
  const list = Array.isArray(ids) ? [...ids] : [];
  const hasFirst = firstId !== null && firstId !== undefined && list.includes(firstId);
  const rest = hasFirst ? list.filter((id) => id !== firstId) : list;
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return hasFirst ? [firstId, ...rest] : rest;
}

/** Tambahkan id di akhir kalau belum ada. */
export function appendUnique(ids, id) {
  const list = Array.isArray(ids) ? [...ids] : [];
  if (id === null || id === undefined || list.includes(id)) return list;
  list.push(id);
  return list;
}

/**
 * Antrian saat acak dimatikan: kembali ke urutan asli (`base`), TANPA
 * memindahkan lagu yang sedang diputar ke depan — pemutaran lanjut dari
 * posisinya di urutan asli. Lagu yang ada di antrian tapi tidak di `base`
 * (mis. dari "tambah ke antrian") tetap ikut, di akhir.
 */
export function unshuffledQueue(base, queue) {
  const q = Array.isArray(queue) ? queue : [];
  const b = Array.isArray(base) ? base : [];
  if (!b.length) return [...q];
  const inQueue = new Set(q);
  const ordered = b.filter((id) => inQueue.has(id));
  const seen = new Set(ordered);
  for (const id of q) {
    if (!seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  return ordered;
}

/**
 * Antrian setelah "putar berikutnya": `trackId` disisipkan tepat setelah
 * `currentId`. Kalau tidak ada lagu yang diputar (atau id-nya tak ada di
 * antrian), lagu disisipkan di depan.
 */
export function queueAfterPlayNext(ids, currentId, trackId) {
  const list = Array.isArray(ids) ? [...ids] : [];
  if (!trackId) return list;
  const curAt = currentId ? list.indexOf(currentId) : -1;
  const rest = list.filter((id) => id !== trackId);
  let insertAt = 0;
  if (curAt >= 0) {
    /* Hitung dari antrian asli supaya tetap benar saat lagunya ikut dihapus. */
    const before = list.slice(0, curAt).filter((id) => id !== trackId).length;
    insertAt = currentId === trackId ? before : before + 1;
  }
  rest.splice(insertAt, 0, trackId);
  return rest;
}
