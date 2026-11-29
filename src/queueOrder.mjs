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
