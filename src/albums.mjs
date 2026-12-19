/*
 * Pengelompokan album & daftar "Baru Ditambahkan". Murni, diuji unit test.
 */
const UNKNOWN_ALBUM = 'Unknown Album';
const lower = (v) => String(v ?? '').toLocaleLowerCase('id');

/**
 * Kunci album = artis album + nama album. Dua album bernama sama dari artis
 * berbeda ("Greatest Hits") tidak lagi digabung jadi satu.
 */
export function albumKeyOf(t) {
  const artist = (t && (t.albumArtist || t.artist)) || '';
  const album = (t && t.album) || UNKNOWN_ALBUM;
  return `${lower(artist)}\u001f${lower(album)}`;
}

/** Album urut dari yang paling banyak lagunya. */
export function groupAlbums(tracks) {
  const map = new Map();
  for (const t of Array.isArray(tracks) ? tracks : []) {
    const key = albumKeyOf(t);
    let a = map.get(key);
    if (!a) {
      a = {
        key,
        name: t.album || UNKNOWN_ALBUM,
        artist: t.albumArtist || t.artist,
        coverUrl: t.coverUrl,
        tracks: [],
        year: t.year
      };
      map.set(key, a);
    }
    a.tracks.push(t);
    if (!a.coverUrl && t.coverUrl) a.coverUrl = t.coverUrl;
  }
  return [...map.values()].sort((a, b) => b.tracks.length - a.tracks.length);
}

/** Waktu lagu masuk library; cache lama tanpa addedAt memakai waktu modifikasi. */
export const addedTime = (t) => Number(t && (t.addedAt || t.mtimeMs)) || 0;

/** Lagu terbaru masuk library; seri (satu scan) diurutkan waktu modifikasi. */
export function recentlyAddedTracks(tracks, limit = 10) {
  return [...(Array.isArray(tracks) ? tracks : [])]
    .sort((a, b) => addedTime(b) - addedTime(a) || (Number(b.mtimeMs) || 0) - (Number(a.mtimeMs) || 0))
    .slice(0, limit);
}
