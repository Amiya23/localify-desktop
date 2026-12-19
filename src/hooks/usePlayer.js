import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { shuffleIds, restoreQueue, resumePosition } from '../queueOrder.mjs';
import { queueReducer, initialQueue, neighborId, upNextIds } from '../playerQueue.mjs';
import { useMediaSession } from './useMediaSession.js';

const REPEAT_NEXT = { off: 'all', all: 'one', one: 'off' };
/* Berhenti melewati file rusak setelah sekian kali berturut-turut. */
const MAX_ERROR_SKIPS = 10;
/* Posisi putar disimpan tiap sekian detik selama diputar. */
const POSITION_SAVE_EVERY = 10;

const roundPos = (s) => Math.round(s * 10) / 10;

/**
 * Pemutar: elemen <audio>, lagu sekarang, antrian, acak/ulang, volume,
 * pemulihan sesi, dan integrasi tray / Media Session.
 *
 * @param {object} opts
 * @param {React.RefObject<HTMLAudioElement>} opts.audioRef
 * @param {object[]} opts.tracks      semua lagu (antrian bawaan "semua lagu")
 * @param {Map<string, object>} opts.trackMap
 * @param {(patch: object) => void} opts.persist
 * @param {(msg: string) => void} opts.showToast
 * @param {() => boolean} opts.consumeAtEnd  sleep timer "setelah lagu ini"
 * @param {boolean} opts.hydrated     preferensi sudah dibaca dari state.json
 * @param {boolean} opts.ready        library sudah dimuat (boleh memulihkan sesi)
 */
export function usePlayer({ audioRef, tracks, trackMap, persist, showToast, consumeAtEnd, hydrated, ready }) {
  const [current, setCurrent] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [repeat, setRepeat] = useState('off'); // off | all | one
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [{ queue, shuffle, base }, dispatch] = useReducer(queueReducer, initialQueue);
  const [restored, setRestored] = useState(false);

  const urlCache = useRef(new Map());
  const playTokenRef = useRef(0);
  const currentRef = useRef(null);
  const lastTrackIdRef = useRef(null);
  /* Antrian & posisi sesi sebelumnya, dipakai sekali saat pemulihan. */
  const sessionRef = useRef({ queue: null, queueBase: null, position: 0 });
  const restoredRef = useRef(false);
  /* Detik terakhir yang disimpan, supaya posisi tidak ditulis tiap timeupdate. */
  const savedPositionRef = useRef(0);
  /* Pemutaran memang diminta (bukan sekadar lagu dimuat dalam keadaan jeda). */
  const wantPlayRef = useRef(false);
  const errorStreakRef = useRef(0);
  const skipBrokenRef = useRef(() => false);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  /* ---------------- preferensi & sesi dari state.json ---------------- */
  const hydrate = useCallback((st) => {
    if (typeof st.volume === 'number') setVolume(Math.min(1, Math.max(0, st.volume)));
    if (typeof st.shuffle === 'boolean') dispatch({ type: 'setShuffle', value: st.shuffle });
    if (REPEAT_NEXT[st.repeat]) setRepeat(st.repeat);
    if (st.lastTrackId) lastTrackIdRef.current = st.lastTrackId;
    sessionRef.current = {
      queue: Array.isArray(st.queue) ? st.queue : null,
      queueBase: Array.isArray(st.queueBase) ? st.queueBase : null,
      position: typeof st.position === 'number' ? st.position : 0
    };
  }, []);

  useEffect(() => {
    if (hydrated) persist({ volume, shuffle, repeat });
  }, [hydrated, volume, shuffle, repeat, persist]);

  /* ---------------- memuat & memutar ---------------- */
  const resolveUrl = useCallback(async (track) => {
    if (!track) return null;
    const cached = urlCache.current.get(track.id);
    if (cached) return cached;
    const url = await window.api.mediaUrl(track.path);
    if (url) urlCache.current.set(track.id, url);
    return url;
  }, []);

  /** Muat lagu ke <audio>. Klik beruntun: hanya permintaan terakhir yang menang. */
  const loadTrack = useCallback(
    async (track, autoplay, startAt = 0) => {
      const token = ++playTokenRef.current;
      setCurrent(track);
      wantPlayRef.current = !!autoplay;
      savedPositionRef.current = startAt;
      persist({ lastTrackId: track.id, position: startAt });
      const a = audioRef.current;
      if (!a) return;
      const url = await resolveUrl(track);
      if (!url || token !== playTokenRef.current) return;
      a.src = url;
      a.currentTime = 0;
      setTime(startAt);
      if (startAt > 0) {
        /* Durasi baru diketahui setelah metadata dimuat. */
        a.addEventListener(
          'loadedmetadata',
          () => {
            if (token !== playTokenRef.current) return;
            const at = resumePosition(startAt, a.duration);
            a.currentTime = at;
            setTime(at);
          },
          { once: true }
        );
      }
      if (!autoplay) return;
      try {
        await a.play();
      } catch {
        /* autoplay diblokir / src sudah diganti lagi */
      }
    },
    [audioRef, resolveUrl, persist]
  );

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || !current) return;
    if (a.paused) {
      wantPlayRef.current = true;
      a.play().catch(() => {});
    } else a.pause();
  }, [audioRef, current]);

  /** Putar `track`; antrian = `contextList` (atau semua lagu) kecuali `keepQueue`. */
  const playTrack = useCallback(
    async (track, contextList, keepQueue = false) => {
      if (!track) return;
      if (!keepQueue) {
        const list = contextList && contextList.length ? contextList : tracks;
        dispatch({ type: 'play', ids: list.map((t) => t.id), currentId: track.id });
      }
      if (current && current.id === track.id) {
        togglePlay();
        return;
      }
      await loadTrack(track, true);
    },
    [tracks, current, togglePlay, loadTrack]
  );

  /** Putar daftar dalam urutan acak (tombol "Acak"). */
  const playShuffled = useCallback(
    (list) => {
      if (!list || !list.length) return;
      const ids = list.map((t) => t.id);
      const order = shuffleIds(ids);
      dispatch({ type: 'playShuffled', ids, order });
      const first = list.find((t) => t.id === order[0]);
      if (current && current.id === first.id) {
        audioRef.current?.play().catch(() => {});
      } else {
        loadTrack(first, true);
      }
    },
    [audioRef, current, loadTrack]
  );

  /* ---------------- pulihkan sesi (lagu, posisi, antrian; dijeda) ---------------- */
  useEffect(() => {
    if (restoredRef.current || !hydrated || !ready) return;
    restoredRef.current = true;
    setRestored(true);
    const t = lastTrackIdRef.current ? trackMap.get(lastTrackIdRef.current) : null;
    if (!t) return;
    const session = sessionRef.current;
    const restoredQueue = restoreQueue({
      saved: session.queue,
      savedBase: session.queueBase,
      currentId: t.id,
      known: trackMap,
      shuffle,
      fallback: tracks.map((x) => x.id)
    });
    dispatch({ type: 'restore', queue: restoredQueue.queue, base: restoredQueue.base });
    loadTrack(t, false, resumePosition(session.position, t.duration));
  }, [hydrated, ready, tracks, trackMap, shuffle, loadTrack]);

  /* Antrian disimpan setelah pemulihan selesai (sebelum itu masih kosong dan
   * akan menimpa antrian tersimpan). */
  useEffect(() => {
    if (restored) persist({ queue, queueBase: shuffle ? base : null });
  }, [restored, queue, base, shuffle, persist]);

  /** Posisi terbaru, untuk ditulis saat aplikasi keluar. */
  const flushPosition = useCallback(() => {
    const a = audioRef.current;
    if (restoredRef.current && a && a.getAttribute('src')) persist({ position: roundPos(a.currentTime) });
  }, [audioRef, persist]);

  /* ---------------- maju / mundur ---------------- */
  const nextTrack = useCallback(
    (dir = 1) => {
      const id = neighborId(queue, current && current.id, dir, repeat);
      return id ? trackMap.get(id) || null : null;
    },
    [current, queue, repeat, trackMap]
  );

  const goNext = useCallback(
    (auto = false) => {
      if (auto && repeat === 'one') {
        const a = audioRef.current;
        if (a) {
          a.currentTime = 0;
          a.play().catch(() => {});
        }
        return;
      }
      const t = nextTrack(1);
      if (t) playTrack(t, null, true);
    },
    [audioRef, nextTrack, playTrack, repeat]
  );

  /* File rusak/hilang saat sedang memutar: lanjut ke lagu berikutnya. */
  useEffect(() => {
    skipBrokenRef.current = () => {
      const t = nextTrack(1);
      if (!t) return false;
      playTrack(t, null, true);
      return true;
    };
  }, [nextTrack, playTrack]);

  const goPrev = useCallback(() => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    const t = nextTrack(-1);
    if (t) playTrack(t, null, true);
  }, [audioRef, nextTrack, playTrack]);

  const seekTo = useCallback(
    (seconds) => {
      const a = audioRef.current;
      if (!a || !Number.isFinite(seconds)) return;
      a.currentTime = Math.max(0, seconds);
      setTime(a.currentTime);
    },
    [audioRef]
  );

  const cycleRepeat = useCallback(() => setRepeat((r) => REPEAT_NEXT[r] || 'off'), []);

  /* ---------------- antrian ---------------- */
  const playNext = useCallback(
    (track) => {
      if (!track) return;
      dispatch({ type: 'playNext', currentId: currentRef.current && currentRef.current.id, id: track.id });
      showToast(`"${track.title}" diputar berikutnya`);
    },
    [showToast]
  );

  const addToQueue = useCallback(
    (track) => {
      if (!track) return;
      dispatch({ type: 'append', id: track.id });
      showToast(`"${track.title}" ditambahkan ke antrian`);
    },
    [showToast]
  );

  const moveInQueue = useCallback((from, to) => dispatch({ type: 'move', from, to }), []);

  const toggleShuffle = useCallback(
    () => dispatch({ type: 'toggleShuffle', currentId: currentRef.current && currentRef.current.id }),
    []
  );

  const upNext = useMemo(
    () => upNextIds(queue, current && current.id, repeat).map((id) => trackMap.get(id)).filter(Boolean),
    [queue, current, repeat, trackMap]
  );

  /**
   * Library berubah (scan): lagu sekarang diganti objek barunya, dan id lagu
   * yang di-rename / foldernya dipindah dipetakan ke id baru.
   */
  const applyLibraryUpdate = useCallback((newTracks, moved) => {
    urlCache.current.clear();
    if (moved && Object.keys(moved).length) {
      dispatch({ type: 'remap', idMap: moved });
      if (lastTrackIdRef.current && moved[lastTrackIdRef.current]) {
        lastTrackIdRef.current = moved[lastTrackIdRef.current];
      }
    }
    if (Array.isArray(newTracks)) {
      setCurrent((cur) => {
        if (!cur) return cur;
        const id = (moved && moved[cur.id]) || cur.id;
        return newTracks.find((t) => t.id === id) || cur;
      });
    }
  }, []);

  /* ---------------- event <audio> ---------------- */
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return undefined;

    const savePosition = () => {
      if (!a.getAttribute('src')) return;
      savedPositionRef.current = a.currentTime;
      persist({ position: roundPos(a.currentTime) });
    };
    const onTime = () => {
      setTime(a.currentTime);
      if (Math.abs(a.currentTime - savedPositionRef.current) >= POSITION_SAVE_EVERY) savePosition();
    };
    const onMeta = () => setDuration(a.duration || 0);
    const onPlay = () => setIsPlaying(true);
    const onPlaying = () => {
      errorStreakRef.current = 0;
    };
    const onPause = () => {
      setIsPlaying(false);
      savePosition();
    };
    const onEnded = () => {
      if (consumeAtEnd()) {
        a.pause();
        a.currentTime = 0;
        return;
      }
      goNext(true);
    };
    const onErr = () => {
      /* Tanpa src (belum ada lagu) bukan galat yang perlu dilaporkan. */
      if (!a.getAttribute('src')) return;
      setIsPlaying(false);
      const title = currentRef.current ? `"${currentRef.current.title}"` : 'file ini';
      /* Hanya lewati kalau user memang sedang memutar; lagu yang dipulihkan
       * dalam keadaan jeda tidak boleh tiba-tiba memutar lagu lain. */
      if (wantPlayRef.current && errorStreakRef.current < MAX_ERROR_SKIPS) {
        errorStreakRef.current += 1;
        if (skipBrokenRef.current()) {
          showToast(`Tidak bisa memutar ${title} · lanjut ke berikutnya`);
          return;
        }
      }
      showToast(`Tidak bisa memutar ${title}`);
    };

    const events = {
      timeupdate: onTime,
      loadedmetadata: onMeta,
      durationchange: onMeta,
      play: onPlay,
      playing: onPlaying,
      pause: onPause,
      ended: onEnded,
      seeked: savePosition,
      error: onErr
    };
    for (const [name, fn] of Object.entries(events)) a.addEventListener(name, fn);
    return () => {
      for (const [name, fn] of Object.entries(events)) a.removeEventListener(name, fn);
    };
  }, [audioRef, goNext, showToast, consumeAtEnd, persist]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = muted;
    a.volume = volume;
  }, [audioRef, volume, muted]);

  /* ---------------- tray, thumbar, Media Session ---------------- */
  useEffect(() => {
    window.api.reportPlaybackState({
      title: current?.title || '',
      artist: current?.artist || '',
      isPlaying
    });
  }, [current, isPlaying]);

  useEffect(
    () =>
      window.api.onTrayCommand((command) => {
        if (command === 'sync-request') {
          window.api.reportPlaybackState({
            title: current?.title || '',
            artist: current?.artist || '',
            isPlaying: !!(audioRef.current && !audioRef.current.paused)
          });
          return;
        }
        if (command === 'toggle-playback') {
          const audio = audioRef.current;
          if (!audio || !current) return;
          const shouldPlay = audio.paused;
          if (shouldPlay) audio.play().catch(() => {});
          else audio.pause();
          window.api.reportTrayCommandResult({ command, isPlaying: shouldPlay });
        } else if (command === 'next-track') {
          goNext(false);
        } else if (command === 'previous-track') {
          goPrev();
        }
      }),
    [audioRef, current, goNext, goPrev]
  );

  useMediaSession({ audioRef, current, isPlaying, goNext, goPrev });

  return {
    current,
    isPlaying,
    time,
    setTime,
    duration,
    volume,
    setVolume,
    muted,
    setMuted,
    repeat,
    setRepeat,
    cycleRepeat,
    shuffle,
    queue,
    upNext,
    hydrate,
    flushPosition,
    applyLibraryUpdate,
    togglePlay,
    playTrack,
    playShuffled,
    goNext,
    goPrev,
    seekTo,
    playNext,
    addToQueue,
    moveInQueue,
    toggleShuffle
  };
}
