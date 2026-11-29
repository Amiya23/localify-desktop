/**
 * Gabungkan state di disk dengan perubahan yang diinginkan.
 *
 * Kenapa ada: `persist()` dulu membaca state lama lalu menulis ulang seluruh
 * objek. Kalau di antara baca dan tulis ada penulis lain (mis. `patchState`
 * untuk statistik), perubahannya hilang. Penggabungan di sini membuat
 * penulisan bersifat "tambal" bukan "timpa".
 */
function mergeState(onDisk, patch) {
  const base = onDisk && typeof onDisk === 'object' && !Array.isArray(onDisk) ? onDisk : {};
  const delta = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  const out = { ...base };
  for (const [key, value] of Object.entries(delta)) {
    /* undefined berarti "jangan sentuh", bukan "hapus". */
    if (value === undefined) continue;
    out[key] = value;
  }
  return out;
}

module.exports = { mergeState };
