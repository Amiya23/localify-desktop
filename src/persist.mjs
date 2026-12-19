/**
 * Penyimpan preferensi dengan debounce.
 *
 * Dulu setiap perubahan (termasuk tiap langkah slider volume) memicu satu
 * baca + tulis seluruh state.json, dan renderer mengirim balik SELURUH state
 * lama — perubahan dari penulis lain (sleep timer) bisa tertimpa. Sekarang:
 *  - hanya field yang berubah yang dikirim (main menggabungkannya),
 *  - perubahan beruntun digabung jadi satu penulisan setelah `delay` ms,
 *  - `flush()` dipanggil saat aplikasi akan keluar supaya tidak ada yang hilang.
 */
export function createPersister(write, options = {}) {
  const delay = typeof options.delay === 'number' ? options.delay : 300;
  const setTimer = options.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer || ((id) => clearTimeout(id));

  let pending = null;
  let timer = null;

  function flush() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    if (!pending) return Promise.resolve(true);
    const patch = pending;
    pending = null;
    try {
      return Promise.resolve(write(patch)).catch(() => false);
    } catch {
      return Promise.resolve(false);
    }
  }

  function persist(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;
    pending = { ...(pending || {}), ...patch };
    if (timer !== null) clearTimer(timer);
    timer = setTimer(() => {
      timer = null;
      flush();
    }, delay);
  }

  return { persist, flush, hasPending: () => pending !== null };
}
