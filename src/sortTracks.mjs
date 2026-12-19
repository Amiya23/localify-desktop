/** Opsi urutan yang ditampilkan di UI. */
export const SORT_MODES = [
  { id: 'title', label: 'A–Z' },
  { id: 'artist', label: 'Artis' },
  { id: 'album', label: 'Album' },
  { id: 'duration', label: 'Durasi' },
  { id: 'year', label: 'Tahun' },
  { id: 'added', label: 'Ditambahkan' }
];

const text = (v) => String(v ?? '').toLocaleLowerCase('id');
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Urutkan salinan daftar lagu. Array asli tidak diubah.
 * Mode tak dikenal jatuh ke 'title' agar UI tidak pernah kosong.
 */
export function sortTracks(tracks, mode = 'title', direction = 'asc') {
  const list = Array.isArray(tracks) ? [...tracks] : [];
  const dir = direction === 'desc' ? -1 : 1;
  const key = SORT_MODES.some((m) => m.id === mode) ? mode : 'title';

  const compare = (a, b) => {
    switch (key) {
      case 'artist':
        return text(a.artist).localeCompare(text(b.artist), 'id');
      case 'album':
        return text(a.album).localeCompare(text(b.album), 'id');
      case 'duration':
        return num(a.duration) - num(b.duration);
      case 'year':
        return num(a.year) - num(b.year);
      case 'added':
        return num(a.addedAt || a.mtimeMs) - num(b.addedAt || b.mtimeMs);
      case 'title':
      default:
        return text(a.title).localeCompare(text(b.title), 'id');
    }
  };

  return list.sort((a, b) => compare(a, b) * dir);
}
