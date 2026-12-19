/**
 * Rentang baris yang perlu dirender untuk daftar panjang (virtualisasi).
 *
 * @param {object} o
 * @param {number} o.count           jumlah baris
 * @param {number} o.rowHeight       tinggi satu baris termasuk jarak antarbaris (px)
 * @param {number} o.listTop         posisi atas daftar relatif terhadap atas viewport scroll (px, bisa negatif)
 * @param {number} o.viewportHeight  tinggi area scroll yang terlihat (px)
 * @param {number} [o.overscan]      baris ekstra di atas & bawah
 * @returns {{start:number, end:number}}  end eksklusif
 */
export function visibleRange({ count, rowHeight, listTop, viewportHeight, overscan = 10 }) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n) return { start: 0, end: 0 };
  const h = Number(rowHeight) > 0 ? Number(rowHeight) : 48;
  const top = Number.isFinite(listTop) ? listTop : 0;
  const view = Number(viewportHeight) > 0 ? Number(viewportHeight) : 800;

  const firstVisible = Math.floor(-top / h);
  const lastVisible = Math.ceil((view - top) / h);
  const start = Math.min(n, Math.max(0, firstVisible - overscan));
  const end = Math.min(n, Math.max(start, lastVisible + overscan));
  return { start, end };
}
