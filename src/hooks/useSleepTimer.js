import { useCallback, useEffect, useState } from 'react';
import { createSleepTimer, restoreSleepState } from '../sleepTimer.mjs';

/**
 * Sleep timer: jeda musik setelah N menit, atau setelah lagu yang sedang
 * diputar selesai. Status disimpan ke state.json supaya bertahan setelah
 * aplikasi ditutup.
 */
export function useSleepTimer({ audioRef, showToast }) {
  const [timer] = useState(() => createSleepTimer());
  const [open, setOpen] = useState(false);
  const [deadline, setDeadline] = useState(null);
  const [atEnd, setAtEnd] = useState(false);
  const [remaining, setRemaining] = useState(null);

  const clearLocal = useCallback(() => {
    timer.cancel();
    setDeadline(null);
    setRemaining(null);
    setAtEnd(false);
  }, [timer]);

  const start = useCallback(
    (minutes, silent = false) => {
      const d = timer.start(minutes, () => {
        const audio = audioRef.current;
        if (audio) audio.pause();
        setDeadline(null);
        setRemaining(null);
        setAtEnd(false);
        window.api.patchState({ sleep: null });
        showToast('Sleep timer selesai — musik dijeda');
      });
      setAtEnd(false);
      setDeadline(d);
      setRemaining(d - Date.now());
      setOpen(false);
      window.api.patchState({ sleep: { deadline: d, atEnd: false } });
      if (!silent) showToast(`Sleep timer ${minutes} menit aktif`);
    },
    [timer, audioRef, showToast]
  );

  const startAtEnd = useCallback(() => {
    clearLocal();
    setAtEnd(true);
    setOpen(false);
    window.api.patchState({ sleep: { deadline: null, atEnd: true } });
    showToast('Musik dijeda setelah lagu ini selesai');
  }, [clearLocal, showToast]);

  const cancel = useCallback(() => {
    clearLocal();
    setOpen(false);
    window.api.patchState({ sleep: null });
    showToast('Sleep timer dibatalkan');
  }, [clearLocal, showToast]);

  /**
   * Dipanggil saat lagu selesai. Mengembalikan true kalau timer "setelah lagu
   * ini" aktif dan pemutaran harus berhenti. Status di disk ikut dibersihkan —
   * dulu tertinggal, sehingga sesi berikutnya ikut berhenti setelah lagu pertama.
   */
  const consumeAtEnd = useCallback(() => {
    if (!atEnd) return false;
    clearLocal();
    window.api.patchState({ sleep: null });
    showToast('Sleep timer selesai');
    return true;
  }, [atEnd, clearLocal, showToast]);

  /** Pulihkan timer yang masih berjalan sebelum aplikasi ditutup. */
  const restore = useCallback(
    (saved) => {
      const s = restoreSleepState(saved);
      if (s.active && s.atEnd) setAtEnd(true);
      else if (s.active) start(s.minutes, true);
    },
    [start]
  );

  useEffect(() => {
    if (!deadline) return undefined;
    const update = () => {
      const left = Math.max(0, deadline - Date.now());
      setRemaining(left);
      if (left === 0) setDeadline(null);
    };
    const id = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(id);
  }, [deadline]);

  useEffect(() => () => timer.cancel(), [timer]);

  return {
    open,
    setOpen,
    deadline,
    atEnd,
    remaining,
    active: !!deadline || atEnd,
    start,
    startAtEnd,
    cancel,
    consumeAtEnd,
    restore
  };
}
