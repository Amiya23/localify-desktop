export const MAX_PLAYLIST_NAME = 60;

function normalize(raw) {
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Alasan sebuah nama ditolak, atau null kalau sah.
 * Dipisah dari `validatePlaylistName` supaya dialog bisa menampilkan pesan
 * yang tepat (kosong / terlalu panjang / bentrok) alih-alih satu pesan umum.
 */
export function playlistNameError(raw, existing = [], self = '') {
  const name = normalize(raw);
  if (!name) return 'Nama tidak boleh kosong';
  if (name.length > MAX_PLAYLIST_NAME) {
    return `Nama maksimal ${MAX_PLAYLIST_NAME} karakter`;
  }

  const selfKey = normalize(self).toLowerCase();
  const clash = (Array.isArray(existing) ? existing : []).some((other) => {
    const key = normalize(other).toLowerCase();
    return key === name.toLowerCase() && key !== selfKey;
  });
  if (clash) return 'Nama sudah dipakai playlist lain';

  return null;
}

/**
 * Nama playlist yang sah, atau null kalau ditolak.
 * Nama yang terlalu panjang DITOLAK, bukan dipotong diam-diam: memotong
 * membuat playlist tersimpan dengan nama yang tidak pernah diketik user.
 */
export function validatePlaylistName(raw, existing = [], self = '') {
  return playlistNameError(raw, existing, self) ? null : normalize(raw);
}
