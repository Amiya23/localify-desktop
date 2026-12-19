import { useEffect } from 'react';

const ACTIONS = ['play', 'pause', 'previoustrack', 'nexttrack', 'seekbackward', 'seekforward', 'seekto', 'stop'];

async function toDataUrl(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`status ${r.status}`);
  const blob = await r.blob();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = reject;
    fr.readAsDataURL(blob);
  });
}

/**
 * Media Session: tombol media keyboard, overlay media Windows (SMTC) dengan
 * judul, cover, status, dan posisi pemutaran.
 */
export function useMediaSession({ audioRef, current, isPlaying, goNext, goPrev }) {
  /* ---- tombol media ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined;
    const ms = navigator.mediaSession;
    const safeSet = (action, handler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* aksi tidak didukung */
      }
    };
    const audio = () => audioRef.current;

    safeSet('play', () => audio()?.play().catch(() => {}));
    safeSet('pause', () => audio()?.pause());
    safeSet('previoustrack', () => goPrev());
    safeSet('nexttrack', () => goNext(false));
    safeSet('seekbackward', (d) => {
      const a = audio();
      if (a) a.currentTime = Math.max(0, a.currentTime - (d.seekOffset || 10));
    });
    safeSet('seekforward', (d) => {
      const a = audio();
      if (a && Number.isFinite(a.duration)) {
        a.currentTime = Math.min(a.duration, a.currentTime + (d.seekOffset || 10));
      }
    });
    safeSet('seekto', (d) => {
      const a = audio();
      if (a && typeof d.seekTime === 'number') a.currentTime = d.seekTime;
    });
    safeSet('stop', () => {
      const a = audio();
      if (a) {
        a.pause();
        a.currentTime = 0;
      }
    });

    return () => ACTIONS.forEach((act) => safeSet(act, null));
  }, [audioRef, goNext, goPrev]);

  /* ---- metadata: judul, artis, album, cover ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined;
    if (!current) {
      navigator.mediaSession.metadata = null;
      return undefined;
    }
    let cancelled = false;
    (async () => {
      let artwork = [];
      if (current.coverUrl) {
        const type = /\.png$/i.test(current.cover || '') ? 'image/png' : 'image/jpeg';
        /* Chromium hanya meneruskan artwork ke Windows SMTC kalau sumbernya
           inline. URL lm:// (walau fetch-nya sukses 200) diabaikan, jadi
           cover tidak tampil di overlay media. Konversi ke data: URL dulu. */
        try {
          artwork = [{ src: await toDataUrl(current.coverUrl), sizes: '512x512', type }];
        } catch {
          artwork = [{ src: current.coverUrl, sizes: '512x512', type }];
        }
      }
      if (cancelled) return;
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: current.title || 'Tanpa judul',
          artist: current.artist || 'Unknown Artist',
          album: current.album || '',
          artwork
        });
      } catch {
        /* metadata tidak didukung */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [current]);

  /* ---- status putar/jeda ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {
      /* ignore */
    }
  }, [isPlaying]);

  /* ---- posisi pemutaran (progress bar overlay & seek) ----
   * CATATAN: Windows TIDAK menghitung posisi maju sendiri. Kalau
   * setPositionState hanya dipanggil sekali saat ganti lagu, posisi di overlay
   * membeku. Jadi harus diperbarui berkala, dan sekali lagi setiap kali seek. */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return undefined;
    if (typeof navigator.mediaSession.setPositionState !== 'function') return undefined;
    const a = audioRef.current;
    if (!a) return undefined;

    const report = () => {
      const dur = a.duration;
      /* durasi NaN/Infinity (belum termuat) membuat setPositionState melempar */
      if (!Number.isFinite(dur) || dur <= 0) return;
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: a.playbackRate || 1,
          position: Math.min(Math.max(a.currentTime, 0), dur)
        });
      } catch {
        /* posisi tidak valid sesaat setelah ganti lagu */
      }
    };

    report();
    const id = window.setInterval(report, 1000);
    a.addEventListener('seeked', report);
    a.addEventListener('loadedmetadata', report);
    a.addEventListener('ratechange', report);
    return () => {
      window.clearInterval(id);
      a.removeEventListener('seeked', report);
      a.removeEventListener('loadedmetadata', report);
      a.removeEventListener('ratechange', report);
    };
  }, [audioRef, current]);
}
