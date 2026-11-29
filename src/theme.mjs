/** Tema: 'dark' (bawaan) atau 'light'. */

export function nextTheme(current) {
  return current === 'light' ? 'dark' : 'light';
}

/**
 * Tentukan tema yang dipakai: pilihan tersimpan menang, kalau tidak ada
 * ikut preferensi sistem.
 */
export function resolveTheme(stored, systemPrefersLight) {
  if (stored === 'light' || stored === 'dark') return stored;
  return systemPrefersLight ? 'light' : 'dark';
}
