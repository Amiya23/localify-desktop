/*
 * Antrian pemutar sebagai reducer murni (dipakai lewat useReducer di
 * usePlayer, dan diuji langsung tanpa React/Electron).
 *
 * State: { queue, base, shuffle }
 *  - queue   urutan yang benar-benar diputar
 *  - base    urutan asli sebelum diacak (untuk kembali saat acak dimatikan)
 *  - shuffle mode acak
 * Invarian: selama tidak diacak, base sama dengan queue.
 */
import {
  reorderIds,
  queueAfterPlayNext,
  shuffleIds,
  appendUnique,
  unshuffledQueue,
  remapIdList
} from './queueOrder.mjs';

export const initialQueue = Object.freeze({ queue: [], base: [], shuffle: false });

/** Ubah queue, dan base ikut kalau tidak sedang diacak (menjaga invarian). */
function withQueue(state, queue, base = state.shuffle ? state.base : queue) {
  return { ...state, queue, base };
}

export function queueReducer(state, action) {
  switch (action.type) {
    /* Preferensi dari state.json; tidak mengacak ulang apa pun. */
    case 'setShuffle':
      return { ...state, shuffle: !!action.value };

    /* Mulai memutar sebuah daftar; lagu yang diklik jadi titik awal. */
    case 'play': {
      const ids = action.ids || [];
      return {
        ...state,
        base: ids,
        queue: state.shuffle ? shuffleIds(ids, action.currentId, action.random) : ids
      };
    }

    /* Tombol "Acak": urutan dihitung pemanggil (supaya lagu pertama diketahui). */
    case 'playShuffled':
      return { shuffle: true, base: action.ids || [], queue: action.order || [] };

    case 'playNext':
      return withQueue(
        state,
        queueAfterPlayNext(state.queue, action.currentId, action.id),
        /* Ikut dicatat di urutan asli supaya tidak hilang saat acak dimatikan. */
        state.shuffle ? queueAfterPlayNext(state.base, action.currentId, action.id) : undefined
      );

    case 'append':
      return withQueue(
        state,
        appendUnique(state.queue, action.id),
        state.shuffle ? appendUnique(state.base, action.id) : undefined
      );

    case 'move':
      return withQueue(state, reorderIds(state.queue, action.from, action.to));

    /* Acak hidup: lagu sekarang tetap di depan. Acak mati: kembali ke urutan
     * asli dan lanjut dari posisi lagu sekarang di urutan itu. */
    case 'toggleShuffle': {
      const next = !state.shuffle;
      if (!state.queue.length) return { ...state, shuffle: next };
      if (next) {
        return { shuffle: true, base: state.queue, queue: shuffleIds(state.queue, action.currentId, action.random) };
      }
      const queue = unshuffledQueue(state.base, state.queue);
      return { shuffle: false, base: queue, queue };
    }

    /* Lagu di-rename / foldernya dipindah: id lama -> id baru. */
    case 'remap': {
      const queue = remapIdList(state.queue, action.idMap);
      const base = remapIdList(state.base, action.idMap);
      return queue === state.queue && base === state.base ? state : { ...state, queue, base };
    }

    case 'restore':
      return { ...state, queue: action.queue || [], base: action.base || action.queue || [] };

    default:
      return state;
  }
}

/** Lagu sebelum/sesudah lagu sekarang di antrian, menghormati mode ulang. */
export function neighborId(queue, currentId, dir, repeat) {
  if (!currentId || !queue.length) return null;
  const i = queue.indexOf(currentId);
  if (i === -1) return queue[0];
  let n = i + dir;
  if (n >= queue.length || n < 0) {
    if (repeat !== 'all') return null;
    n = (n + queue.length) % queue.length;
  }
  return queue[n];
}

/** Lagu yang akan diputar berikutnya (untuk panel antrian). */
export function upNextIds(queue, currentId, repeat) {
  const i = currentId ? queue.indexOf(currentId) : -1;
  if (i === -1) return queue;
  const after = queue.slice(i + 1);
  return repeat === 'all' ? [...after, ...queue.slice(0, i)] : after;
}
