import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  IconHome,
  IconSearch,
  IconLibrary,
  IconPlay,
  IconPause,
  IconPrev,
  IconNext,
  IconShuffle,
  IconRepeat,
  IconRepeatOne,
  IconHeart,
  IconVolume,
  IconVolumeLow,
  IconVolumeMute,
  IconQueue,
  IconFolder,
  IconRefresh,
  IconSun,
  IconMoon,
  IconMusic,
  IconClose,
  IconClock,
  IconDisc,
  IconMic,
  IconLyrics,
  IconMinimize,
  IconMaximize,
  IconRestore,
  IconWindowClose,
  IconChevronLeft
} from './Icons.jsx';
import { Slider, fmtTime } from './Player.jsx';
import { TrackTable, TrackCard, Section } from './TrackList.jsx';
import { createSleepTimer, formatCountdown, SLEEP_TIMER_OPTIONS, restoreSleepState } from './sleepTimer.mjs';
import { sortTracks, SORT_MODES } from './sortTracks.mjs';
import { ContextMenu } from './ContextMenu.jsx';
import { formatTotalDuration } from './playlistStats.mjs';
import { reorderIds, queueAfterPlayNext } from './queueOrder.mjs';
import { playlistNameError } from './playlistName.mjs';
import { parseLrc, activeLineIndex } from './lrc.mjs';
import { LyricScroller } from './LyricScroller.jsx';
import { nextTheme, resolveTheme } from './theme.mjs';
import { NameDialog } from './NameDialog.jsx';

const sleepTimer = createSleepTimer();

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 19) return 'Selamat sore';
  return 'Selamat malam';
}

function Art({ src, className = '', fallbackSize = 40 }) {
  return (
    <div className={className}>
      {src ? (
        <img src={src} alt="" draggable={false} />
      ) : (
        <IconMusic size={fallbackSize} />
      )}
    </div>
  );
}

export default function App() {
  /* ---------------- state ---------------- */
  const [tracks, setTracks] = useState([]);
  const [sources, setSources] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [playlistFilter, setPlaylistFilter] = useState(null);
  /* id playlist -> daftar id track, urut sesuai isi playlist */
  const [playlistIds, setPlaylistIds] = useState(() => new Map());
  const [folder, setFolder] = useState('');
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(null);
  const [view, setView] = useState('home');
  const [query, setQuery] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [sleepOpen, setSleepOpen] = useState(false);
  const [sleepDeadline, setSleepDeadline] = useState(null);
  const [sleepAtEnd, setSleepAtEnd] = useState(false);
  const [sleepRemaining, setSleepRemaining] = useState(null);
  const [toast, setToast] = useState('');
  const [maximized, setMaximized] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [albumFilter, setAlbumFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [favOnly, setFavOnly] = useState(false);
  const [sortMode, setSortMode] = useState('title');
  const [sortDir, setSortDir] = useState('asc');
  const [ctxMenu, setCtxMenu] = useState({ open: false, x: 0, y: 0, track: null });
  const [dragId, setDragId] = useState(null);
  /* Dialog nama — pengganti window.prompt yang tidak ada di Electron. */
  const [nameDialog, setNameDialog] = useState(null);

  const [current, setCurrent] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off'); // off | all | one
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  /* lirik: baris terparsing + status pencarian file */
  const [lyricLines, setLyricLines] = useState([]);
  const [lyricState, setLyricState] = useState('idle');

  const [favorites, setFavorites] = useState([]);
  const [theme, setTheme] = useState('dark');
  /* Panel lirik di atas player bawah (gaya Spotify), dibuka dari tombol Lirik. */
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [playQueue, setPlayQueue] = useState([]); // ordered ids of active context

  const audioRef = useRef(null);
  const urlCache = useRef(new Map());
  const scrollRef = useRef(null);
  const [hydrated, setHydrated] = useState(false);
  const lastTrackIdRef = useRef(null);
  const baseQueueRef = useRef([]); // urutan asli sebelum diacak
  const currentIdRef = useRef(null);
  const filteredTracksRef = useRef([]);
  const shuffleReadyRef = useRef(false);

  /* ---- jaga id lagu aktif di ref agar toggle acak pakai nilai terbaru ---- */
  useEffect(() => {
    currentIdRef.current = current ? current.id : null;
  }, [current]);

  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(''), 2200);
  }, []);

  const startSleepTimer = useCallback((minutes, silent = false) => {
    const deadline = sleepTimer.start(minutes, () => {
      const audio = audioRef.current;
      if (audio) audio.pause();
      setSleepDeadline(null);
      setSleepRemaining(null);
      setSleepAtEnd(false);
      window.api.patchState({ sleep: null });
      showToast('Sleep timer selesai — musik dijeda');
    });
    setSleepAtEnd(false);
    setSleepDeadline(deadline);
    setSleepRemaining(deadline - Date.now());
    setSleepOpen(false);
    window.api.patchState({ sleep: { deadline, atEnd: false } });
    if (!silent) showToast(`Sleep timer ${minutes} menit aktif`);
  }, [showToast]);

  const startSleepAtEnd = useCallback(() => {
    sleepTimer.cancel();
    setSleepDeadline(null);
    setSleepRemaining(null);
    setSleepAtEnd(true);
    setSleepOpen(false);
    window.api.patchState({ sleep: { deadline: null, atEnd: true } });
    showToast('Musik dijeda setelah lagu ini selesai');
  }, [showToast]);

  const cancelSleepTimer = useCallback(() => {
    sleepTimer.cancel();
    setSleepDeadline(null);
    setSleepRemaining(null);
    setSleepAtEnd(false);
    setSleepOpen(false);
    window.api.patchState({ sleep: null });
    showToast('Sleep timer dibatalkan');
  }, [showToast]);

  useEffect(() => {
    if (!sleepDeadline) return undefined;
    const update = () => {
      const remaining = Math.max(0, sleepDeadline - Date.now());
      setSleepRemaining(remaining);
      if (remaining === 0) setSleepDeadline(null);
    };
    const id = window.setInterval(update, 1000);
    update();
    return () => window.clearInterval(id);
  }, [sleepDeadline]);

  useEffect(() => {
    window.api.reportPlaybackState({
      title: current?.title || '',
      artist: current?.artist || '',
      isPlaying
    });
  }, [current, isPlaying]);

  /* ---------------- persistence ---------------- */
  useEffect(() => {
    (async () => {
      try {
        const st = (await window.api.readState()) || {};
        setTheme(resolveTheme(st.theme, window.matchMedia('(prefers-color-scheme: light)').matches));
        if (Array.isArray(st.favorites)) setFavorites(st.favorites);
        if (typeof st.volume === 'number') setVolume(st.volume);
        if (typeof st.shuffle === 'boolean') setShuffle(st.shuffle);
        if (typeof st.repeat === 'string') setRepeat(st.repeat);
        if (typeof st.folder === 'string' && st.folder) setFolder(st.folder);
        if (st.lastTrackId) lastTrackIdRef.current = st.lastTrackId;
        if (typeof st.sortMode === 'string') setSortMode(st.sortMode);
        if (st.sortDir === 'asc' || st.sortDir === 'desc') setSortDir(st.sortDir);
        /* Pulihkan sleep timer yang masih berjalan sebelum app ditutup. */
        const sleep = restoreSleepState(st.sleep);
        if (sleep.active && sleep.atEnd) {
          setSleepAtEnd(true);
        } else if (sleep.active) {
          startSleepTimer(sleep.minutes, true);
        }
        /* Muat semua playlist tersimpan. Migrasi folder lama hanya boleh
         * terjadi kalau library.json memang belum pernah ada — kalau user
         * sudah pernah memakai app ini lalu menghapus semua playlist,
         * `st.folder` yang tersisa tidak boleh menghidupkannya lagi. */
        const lib = await loadLibrary();
        const hasSources = lib && lib.ok && Array.isArray(lib.sources) && lib.sources.length > 0;
        const neverMigrated = !(lib && lib.hasCache);
        if (!hasSources && st.folder && neverMigrated) {
          await runScan(st.folder, false);
        } else {
          if (!hasSources && st.folder) setFolder('');
          setLoading(false);
        }
        setHydrated(true);
      } catch {
        setHydrated(true);
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persist = useCallback((patch) => {
    window.api.readState().then((st) => {
      window.api.writeState({ ...(st || {}), ...patch });
    });
  }, []);

  /* Terapkan tema ke <html> dan simpan pilihan user. */
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (hydrated) persist({ theme });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, hydrated]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => nextTheme(t));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    persist({
      favorites,
      volume,
      shuffle,
      repeat,
      folder,
      sortMode,
      sortDir
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, favorites, volume, shuffle, repeat, folder, sortMode, sortDir]);

  useEffect(() => {
    const off = window.api.onWindowState((s) => setMaximized(!!s.maximized));
    return off;
  }, []);

  /* ---------------- library ---------------- */
  const applyLibrary = useCallback((res, notify, added) => {
    if (!res || !res.ok) return false;
    if (Array.isArray(res.tracks)) setTracks(res.tracks);
    if (Array.isArray(res.sources)) setSources(res.sources);
    if (Array.isArray(res.playlists)) setPlaylists(res.playlists);
    urlCache.current.clear();
    setCurrent((cur) => {
      if (!cur) return cur;
      const list = res.tracks || [];
      return list.find((t) => t.id === cur.id) || cur;
    });
    if (notify) {
      if (added) showToast(`Playlist "${added.name}" ditambahkan · ${added.count} lagu`);
      else showToast(`${(res.tracks || []).length} lagu dimuat`);
    }
    return true;
  }, [showToast]);

  /* Pindai folder baru -> jadi playlist baru; folder lama tetap. */
  const runScan = useCallback(
    async (root, notify = true, silent = false, name) => {
      if (!root) return false;
      if (!silent) {
        setLoading(true);
        setProgress({ done: 0, total: 0 });
      }
      const off = window.api.onScanProgress((p) => setProgress(p));
      try {
        const res = await window.api.scanLibrary(root, name);
        if (res.ok) {
          const src = res.sources && res.sources.find((s) => s.path === res.root);
          const applied = applyLibrary(res, notify, src ? { ...src } : null);
          /* Ingat folder terakhir yang dipindai user untuk tombol "Scan ulang".
           * Scan latar (watcher) tidak boleh memindahkan folder aktif. */
          if (applied && !silent) setFolder(root);
          return applied;
        }
        if (!silent) showToast(res.error || 'Gagal memuat library');
        return false;
      } catch {
        if (!silent) showToast('Gagal memuat library');
        return false;
      } finally {
        off && off();
        if (!silent) {
          setLoading(false);
          setProgress(null);
        }
      }
    },
    [applyLibrary, showToast]
  );

  /* Muat playlist yang sudah tersimpan tanpa memindai ulang. */
  const loadLibrary = useCallback(async () => {
    try {
      const res = await window.api.loadLibrary();
      if (res && res.ok) {
        if (Array.isArray(res.tracks)) setTracks(res.tracks);
        if (Array.isArray(res.sources)) setSources(res.sources);
      }
      return res;
    } catch {
      return null;
    }
  }, []);

  /* ---- auto-refresh saat folder berubah (lagu baru ditambah/dihapus) ---- */
  useEffect(() => {
    const off = window.api.onLibraryChanged((root) => {
      if (!root) return;
      runScan(root, false, true).then((ok) => {
        if (ok) showToast('Playlist diperbarui');
      });
    });
    return off;
  }, [runScan, showToast]);

  /* Tambah folder baru sebagai playlist baru. */
  const addFolder = useCallback(async () => {
    const dir = await window.api.pickFolder();
    if (!dir) return;
    await runScan(dir, true);
    setView('library');
    setAlbumFilter('all');
    setSourceFilter('all');
  }, [runScan]);

  const removeSource = useCallback(
    async (src) => {
      const ok = window.confirm(`Hapus playlist "${src.name}" dari Localify?\n\nFile lagu di disk TIDAK dihapus.`);
      if (!ok) return;
      const res = await window.api.removeSource(src.id);
      if (res && res.ok) {
        const nextSources = Array.isArray(res.sources) ? res.sources : [];
        if (Array.isArray(res.tracks)) setTracks(res.tracks);
        if (Array.isArray(res.sources)) setSources(res.sources);
        urlCache.current.clear();
        /* Folder aktif tidak boleh menunjuk playlist yang sudah tidak ada:
         * kalau dibiarkan, "Scan ulang" akan memindai ulang folder itu dan
         * menghidupkan kembali playlist yang baru dihapus. */
        if (!nextSources.some((s) => s.path === folder)) setFolder('');
        if (sourceFilter === src.id) setSourceFilter('all');
        showToast(`Playlist "${src.name}" dihapus`);
      } else {
        showToast((res && res.error) || 'Gagal menghapus playlist');
      }
    },
    [folder, sourceFilter, showToast]
  );

  /* Ganti nama playlist (folder tetap sama, hanya labelnya). */
  const renameSource = useCallback(
    (src) => {
      setNameDialog({
        kind: 'rename-source',
        title: 'Ganti nama playlist',
        label: 'Nama playlist',
        initialValue: src.name,
        confirmLabel: 'Simpan',
        sourceId: src.id,
        self: src.name,
        /* Playlist folder & manual tampil di sidebar yang sama, jadi nama
         * dicek bentrok lintas kategori — bukan hanya sesama folder. */
        existing: [
          ...sources.filter((s) => s.id !== src.id).map((s) => s.name),
          ...playlists.map((p) => p.name)
        ]
      });
    },
    [sources, playlists]
  );

  /* ---------------- playlist manual ---------------- */
  /* Navigasi view; didefinisikan lebih awal karena dipakai handler playlist. */
  const go = useCallback((v) => {
    setView(v);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrolled(false);
  }, []);

  const refreshPlaylists = useCallback((res) => {
    if (res && Array.isArray(res.playlists)) setPlaylists(res.playlists);
  }, []);

  const openPlaylist = useCallback(
    async (pl) => {
      setPlaylistFilter(pl.id);
      setSourceFilter('all');
      setAlbumFilter('all');
      setFavOnly(false);
      go('library');
      const res = await window.api.playlistTracks(pl.id);
      if (res && res.ok && Array.isArray(res.tracks)) {
        setPlaylistIds((prev) => {
          const next = new Map(prev);
          next.set(pl.id, res.tracks.map((t) => t.id));
          return next;
        });
      }
    },
    [go]
  );

  const createManualPlaylist = useCallback(() => {
    setNameDialog({
      kind: 'create-playlist',
      title: 'Playlist baru',
      label: 'Nama playlist',
      initialValue: 'Playlist Baru',
      confirmLabel: 'Buat',
      self: '',
      existing: [...playlists.map((p) => p.name), ...sources.map((s) => s.name)]
    });
  }, [playlists, sources]);

  const renameManualPlaylist = useCallback(
    (pl) => {
      setNameDialog({
        kind: 'rename-playlist',
        title: 'Ganti nama playlist',
        label: 'Nama playlist',
        initialValue: pl.name,
        confirmLabel: 'Simpan',
        playlistId: pl.id,
        self: pl.name,
        existing: [
          ...playlists.filter((p) => p.id !== pl.id).map((p) => p.name),
          ...sources.map((s) => s.name)
        ]
      });
    },
    [playlists, sources]
  );

  const deleteManualPlaylist = useCallback(
    async (pl) => {
      const ok = window.confirm(`Hapus playlist "${pl.name}"?\n\nFile lagu di disk TIDAK dihapus.`);
      if (!ok) return;
      const res = await window.api.deletePlaylist(pl.id);
      if (res && res.ok) {
        refreshPlaylists(res);
        if (playlistFilter === pl.id) setPlaylistFilter(null);
        showToast(`Playlist "${pl.name}" dihapus`);
      } else {
        showToast((res && res.error) || 'Gagal menghapus playlist');
      }
    },
    [playlistFilter, refreshPlaylists, showToast]
  );

  const addTrackToPlaylist = useCallback(
    async (pl, track) => {
      const res = await window.api.addToPlaylist(pl.id, [track.path]);
      if (res && res.ok) {
        refreshPlaylists(res);
        /* Kalau playlist itu sedang dibuka, segarkan daftar lagunya. */
        if (playlistFilter === pl.id) await openPlaylist(pl);
        showToast(`"${track.title}" masuk ke "${pl.name}"`);
      } else {
        showToast((res && res.error) || 'Gagal menambah lagu');
      }
    },
    [playlistFilter, openPlaylist, refreshPlaylists, showToast]
  );

  const newPlaylistWith = useCallback(
    (track) => {
      setNameDialog({
        kind: 'new-playlist-with-track',
        title: 'Playlist baru dari lagu ini',
        label: 'Nama playlist',
        initialValue: 'Playlist Baru',
        confirmLabel: 'Buat',
        track,
        self: '',
        existing: [...playlists.map((p) => p.name), ...sources.map((s) => s.name)]
      });
    },
    [playlists, sources]
  );

  const closeNameDialog = useCallback(() => setNameDialog(null), []);

  /**
   * Dipanggil dialog nama. Mengembalikan pesan galat (dialog tetap terbuka)
   * atau null kalau input diterima — dialog sudah ditutup di sini.
   */
  const submitNameDialog = useCallback(
    async (raw) => {
      const d = nameDialog;
      if (!d) return null;

      const rawTrim = typeof raw === 'string' ? raw.trim() : '';

      /* Nama tidak berubah: tutup tanpa memanggil IPC. Dibandingkan SEBELUM
       * validasi supaya nama lama yang sudah lebih dari 60 karakter (warisan
       * versi sebelumnya) bisa ditutup apa adanya, tidak terpotong diam-diam. */
      if (d.self && rawTrim === d.self) {
        setNameDialog(null);
        return null;
      }

      const alasan = playlistNameError(rawTrim, d.existing || [], d.self || '');
      if (alasan) return alasan;

      const name = rawTrim;
      setNameDialog(null);

      /* Semua IPC di bawah ini jalan setelah dialog tertutup, jadi kegagalannya
       * harus lewat toast — pesan inline sudah tidak terlihat siapa pun. */
      try {
        if (d.kind === 'create-playlist' || d.kind === 'new-playlist-with-track') {
          const made = await window.api.createPlaylist(name);
          if (!made || !made.ok) {
            showToast((made && made.error) || 'Gagal membuat playlist');
            return null;
          }
          refreshPlaylists(made);
          /* Pakai nama yang benar-benar tersimpan, bukan yang diketik. */
          const finalName = (made.created && made.created.name) || name;

          if (d.kind === 'new-playlist-with-track' && d.track) {
            const id = made.created && made.created.id;
            const added = id ? await window.api.addToPlaylist(id, [d.track.path]) : null;
            if (added && added.ok) {
              refreshPlaylists(added);
              showToast(`Playlist "${finalName}" dibuat dengan "${d.track.title}"`);
            } else {
              showToast(`Playlist "${finalName}" dibuat, tapi lagu gagal ditambah`);
            }
          } else {
            showToast(`Playlist "${finalName}" dibuat`);
          }
          return null;
        }

        if (d.kind === 'rename-playlist') {
          const res = await window.api.renamePlaylist(d.playlistId, name);
          if (!res || !res.ok) {
            showToast((res && res.error) || 'Gagal mengganti nama');
            return null;
          }
          refreshPlaylists(res);
          const saved = (res.playlists || []).find((p) => p.id === d.playlistId);
          showToast(`Playlist diganti nama jadi "${(saved && saved.name) || name}"`);
          return null;
        }

        if (d.kind === 'rename-source') {
          const res = await window.api.renameSource(d.sourceId, name);
          if (!res || !res.ok) {
            showToast((res && res.error) || 'Gagal mengganti nama');
            return null;
          }
          if (Array.isArray(res.sources)) setSources(res.sources);
          const saved = (res.sources || []).find((s) => s.id === d.sourceId);
          showToast(`Playlist diganti nama jadi "${(saved && saved.name) || name}"`);
          return null;
        }
      } catch {
        showToast('Gagal menyimpan perubahan');
      }

      return null;
    },
    [nameDialog, refreshPlaylists, showToast]
  );

  /* ---------------- lirik ---------------- */
  useEffect(() => {
    let alive = true;
    if (!current || !current.path) {
      setLyricLines([]);
      setLyricState('idle');
      return undefined;
    }
    setLyricState('loading');
    setLyricLines([]);
    (async () => {
      try {
        const res = await window.api.lyricsFor(current.path);
        if (!alive) return;
        if (res && res.ok && res.text) {
          const lines = parseLrc(res.text);
          setLyricLines(lines);
          setLyricState(lines.length ? 'ready' : 'empty');
        } else {
          setLyricLines([]);
          setLyricState('missing');
        }
      } catch {
        if (alive) {
          setLyricLines([]);
          setLyricState('missing');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [current]);

  const activeLyric = useMemo(
    () => (lyricLines.length ? activeLineIndex(lyricLines, time) : -1),
    [lyricLines, time]
  );

  /* Klik satu baris lirik -> lompat ke detik itu. */
  const seekTo = useCallback((seconds) => {
    const a = audioRef.current;
    if (!a || !Number.isFinite(seconds)) return;
    a.currentTime = Math.max(0, seconds);
    setTime(a.currentTime);
  }, []);

  /* ---------------- playback ---------------- */
  const resolveUrl = useCallback(async (track) => {
    if (!track) return null;
    const cached = urlCache.current.get(track.id);
    if (cached) return cached;
    const url = await window.api.mediaUrl(track.path);
    if (url) urlCache.current.set(track.id, url);
    return url;
  }, []);

  /* ---- acak urutan antrian, lagu aktif tetap di posisi terdepan ---- */
  const buildQueue = useCallback(
    (list, activeId) => {
      const ids = list.map((t) => t.id);
      if (!shuffle || ids.length < 2) return ids;
      const rest = ids.filter((id) => id !== activeId);
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [rest[i], rest[j]] = [rest[j], rest[i]];
      }
      return activeId ? [activeId, ...rest] : rest;
    },
    [shuffle]
  );

  const playTrack = useCallback(
    async (track, contextList, keepQueue = false) => {
      if (!track) return;
      if (!keepQueue) {
        const list = contextList && contextList.length ? contextList : tracks;
        baseQueueRef.current = list.map((t) => t.id);
        setPlayQueue(buildQueue(list, track.id));
      }

      if (current && current.id === track.id) {
        const a = audioRef.current;
        if (a) {
          if (a.paused) a.play().catch(() => {});
          else a.pause();
        }
        return;
      }

      setCurrent(track);
      persist({ lastTrackId: track.id });

      const a = audioRef.current;
      if (!a) return;
      const url = await resolveUrl(track);
      if (!url) return;
      a.src = url;
      a.currentTime = 0;
      setTime(0);
      try {
        await a.play();
      } catch {
        /* autoplay blocked */
      }
    },
    [tracks, current, resolveUrl, persist, buildQueue]
  );

  /* ---- pulihkan lagu terakhir yang diputar (paused, siap tekan play) ---- */
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    if (!hydrated || loading || !tracks.length) return;
    restoredRef.current = true;
    const id = lastTrackIdRef.current;
    if (!id) return;
    const t = tracks.find((x) => x.id === id);
    if (!t) return;
    (async () => {
      const a = audioRef.current;
      if (!a) return;
      const url = await resolveUrl(t);
      if (!url) return;
      a.src = url;
      setCurrent(t);
      baseQueueRef.current = tracks.map((x) => x.id);
      setPlayQueue(tracks.map((x) => x.id));
    })();
  }, [hydrated, loading, tracks, resolveUrl]);

  const nextIndex = useCallback(
    (dir = 1) => {
      if (!current) return null;
      if (!playQueue.length) return null;
      const i = playQueue.indexOf(current.id);
      if (i === -1) return playQueue[0] ? trackMap.get(playQueue[0]) : null;

      let n = i + dir;
      if (n >= playQueue.length) {
        if (repeat === 'all') n = 0;
        else return null;
      }
      if (n < 0) {
        if (repeat === 'all') n = playQueue.length - 1;
        else return null;
      }
      return trackMap.get(playQueue[n]);
    },
    [current, playQueue, repeat, trackMap]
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
      const t = nextIndex(1);
      if (!t) return;
      playTrack(t, null, true);
    },
    [nextIndex, playTrack, repeat]
  );

  const goPrev = useCallback(() => {
    const a = audioRef.current;
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    const t = nextIndex(-1);
    if (!t) return;
    playTrack(t, null, true);
  }, [nextIndex, playTrack]);

  useEffect(() => window.api.onTrayCommand((command) => {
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
  }), [current, goNext, goPrev]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;

    const onTime = () => {
      setTime(a.currentTime);
    };
    const onMeta = () => setDuration(a.duration || 0);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      if (sleepAtEnd) {
        sleepTimer.cancel();
        setSleepAtEnd(false);
        setSleepDeadline(null);
        setSleepRemaining(null);
        a.pause();
        a.currentTime = 0;
        showToast('Sleep timer selesai');
        return;
      }
      goNext(true);
    };
    const onErr = () => {
      setIsPlaying(false);
      showToast('Tidak bisa memutar file ini');
    };

    a.addEventListener('timeupdate', onTime);
    a.addEventListener('loadedmetadata', onMeta);
    a.addEventListener('durationchange', onMeta);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('ended', onEnded);
    a.addEventListener('error', onErr);

    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('loadedmetadata', onMeta);
      a.removeEventListener('durationchange', onMeta);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('ended', onEnded);
      a.removeEventListener('error', onErr);
    };
  }, [goNext, showToast, sleepAtEnd]);

  /* ---- Media Session: media keys Windows + overlay volume ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const safeSet = (action, handler) => {
      try { ms.setActionHandler(action, handler); } catch { /* unsupported */ }
    };

    safeSet('play', () => {
      const a = audioRef.current;
      if (a) a.play().catch(() => {});
    });
    safeSet('pause', () => {
      const a = audioRef.current;
      if (a) a.pause();
    });
    safeSet('previoustrack', () => goPrev());
    safeSet('nexttrack', () => goNext());
    safeSet('seekbackward', (d) => {
      const a = audioRef.current;
      if (a) a.currentTime = Math.max(0, a.currentTime - (d.seekOffset || 10));
    });
    safeSet('seekforward', (d) => {
      const a = audioRef.current;
      if (a && isFinite(a.duration)) {
        a.currentTime = Math.min(a.duration, a.currentTime + (d.seekOffset || 10));
      }
    });
    safeSet('seekto', (d) => {
      const a = audioRef.current;
      if (a && typeof d.seekTime === 'number') a.currentTime = d.seekTime;
    });
    safeSet('stop', () => {
      const a = audioRef.current;
      if (a) { a.pause(); a.currentTime = 0; }
    });

    return () => {
      ['play', 'pause', 'previoustrack', 'nexttrack', 'seekbackward',
        'seekforward', 'seekto', 'stop'].forEach((act) => {
        try { ms.setActionHandler(act, null); } catch { /* ignore */ }
      });
    };
  }, [goNext, goPrev]);

  /* ---- Metadata Media Session: judul, artis, album, cover ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!current) {
      navigator.mediaSession.metadata = null;
      return;
    }
    let cancelled = false;
    (async () => {
      let art = [];
      if (current.cover) {
        const src = await window.api.mediaUrl(current.cover);
        if (src) {
          const type = /\.png$/i.test(current.cover) ? 'image/png' : 'image/jpeg';
          /* Chromium hanya meneruskan artwork ke Windows SMTC kalau sumbernya
             inline. URL lm:// (walau fetch-nya sukses 200) diabaikan, jadi
             cover tidak tampil di overlay media. Konversi ke data: URL dulu. */
          try {
            const r = await fetch(src);
            const blob = await r.blob();
            const dataUrl = await new Promise((res, rej) => {
              const fr = new FileReader();
              fr.onload = () => res(fr.result);
              fr.onerror = rej;
              fr.readAsDataURL(blob);
            });
            art = [{ src: dataUrl, sizes: '512x512', type }];
          } catch {
            /* fallback: URL biasa (cover mungkin tidak muncul di overlay) */
            art = [{ src, sizes: '512x512', type }];
          }
        }
      }
      if (cancelled) return;
      try {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: current.title || 'Tanpa judul',
          artist: current.artist || 'Unknown Artist',
          album: current.album || '',
          artwork: art
        });
      } catch { /* metadata tidak didukung */ }
    })();
    return () => { cancelled = true; };
  }, [current]);

  /* ---- sinkronkan status playback ke Media Session ---- */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
    } catch { /* ignore */ }
  }, [isPlaying]);

  /* ---- posisi playback ke Media Session (progress bar overlay & seek) ----
   * CATATAN: Windows TIDAK menghitung posisi maju sendiri. Kalau
   * setPositionState hanya dipanggil sekali saat ganti lagu, posisi di overlay
   * membeku (terbukti: audio 32 dtk, SMTC tetap 0.1 dtk). Jadi harus
   * diperbarui berkala, dan sekali lagi setiap kali user seek. */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (typeof navigator.mediaSession.setPositionState !== 'function') return;
    const a = audioRef.current;
    if (!a) return;

    const laporkan = () => {
      const dur = a.duration;
      /* durasi NaN/Infinity (belum termuat) membuat setPositionState melempar */
      if (!Number.isFinite(dur) || dur <= 0) return;
      try {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: a.playbackRate || 1,
          position: Math.min(Math.max(a.currentTime, 0), dur)
        });
      } catch { /* posisi tidak valid sesaat setelah ganti lagu */ }
    };

    laporkan();
    const id = window.setInterval(laporkan, 1000);
    a.addEventListener('seeked', laporkan);
    a.addEventListener('loadedmetadata', laporkan);
    a.addEventListener('ratechange', laporkan);
    return () => {
      window.clearInterval(id);
      a.removeEventListener('seeked', laporkan);
      a.removeEventListener('loadedmetadata', laporkan);
      a.removeEventListener('ratechange', laporkan);
    };
  }, [current]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = muted;
    a.volume = volume;
  }, [volume, muted]);

  /* Folder tujuan tombol "Scan ulang" dan Ctrl+R: folder yang sedang dilihat,
   * kalau tidak folder terakhir yang dipindai — tapi hanya kalau folder itu
   * masih terdaftar sebagai playlist. Folder yang playlist-nya sudah dihapus
   * tidak boleh dipindai ulang. */
  const refreshFolder = useMemo(() => {
    if (sourceFilter !== 'all') {
      const src = sources.find((s) => s.id === sourceFilter);
      if (src && src.path) return src.path;
    }
    if (folder && sources.some((s) => s.path === folder)) return folder;
    return (sources[0] && sources[0].path) || '';
  }, [sourceFilter, sources, folder]);

  /* media keys + shortcuts */
  useEffect(() => {
    const onKey = (e) => {
      /* Dialog nama terbuka: jangan biarkan shortcut global ikut jalan. */
      if (nameDialog) return;
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        const a = audioRef.current;
        if (!a || !current) return;
        if (a.paused) a.play().catch(() => {});
        else a.pause();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setView('search');
        document.getElementById('global-search')?.focus();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        if (refreshFolder) runScan(refreshFolder);
      } else if (e.ctrlKey && e.key === 'ArrowRight') {
        e.preventDefault();
        goNext(false);
      } else if (e.ctrlKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.ctrlKey && e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume((v) => Math.min(1, +(v + 0.05).toFixed(2)));
      } else if (e.ctrlKey && e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume((v) => Math.max(0, +(v - 0.05).toFixed(2)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [current, nameDialog, refreshFolder, runScan, goNext, goPrev]);

  const toggleFav = useCallback((track) => {
    setFavorites((f) =>
      f.includes(track.id) ? f.filter((x) => x !== track.id) : [...f, track.id]
    );
  }, []);

  const revealTrack = useCallback((track) => {
    window.api.showItem(track.path);
  }, []);

  /* ---- antrian: mainkan berikutnya / tambahkan ke akhir ---- */
  const playNext = useCallback((track) => {
    if (!track) return;
    setPlayQueue((q) => queueAfterPlayNext(q, currentIdRef.current, track.id));
    showToast(`"${track.title}" diputar berikutnya`);
  }, [showToast]);

  const addToQueue = useCallback((track) => {
    if (!track) return;
    setPlayQueue((q) => (q.includes(track.id) ? q : [...q, track.id]));
    showToast(`"${track.title}" ditambahkan ke antrian`);
  }, [showToast]);

  const openTrackMenu = useCallback((track, x, y) => {
    setCtxMenu({ open: true, x, y, track });
  }, []);

  /* ---- geser urutan antrian (drag & drop) ---- */
  const moveInQueue = useCallback((sourceId, targetId) => {
    setPlayQueue((q) => reorderIds(q, sourceId, targetId));
  }, []);

  const closeTrackMenu = useCallback(() => {
    setCtxMenu((m) => (m.open ? { ...m, open: false } : m));
  }, []);

  const ctxItems = useMemo(() => {
    const t = ctxMenu.track;
    if (!t) return [];
    return [
      { label: 'Putar sekarang', onSelect: () => playTrack(t, filteredTracksRef.current || tracks) },
      { label: 'Putar berikutnya', onSelect: () => playNext(t) },
      { label: 'Tambahkan ke antrian', onSelect: () => addToQueue(t) },
      { separator: true },
      {
        label: favSet.has(t.id) ? 'Batal suka' : 'Sukai',
        onSelect: () => toggleFav(t)
      },
      { separator: true },
      ...playlists.map((pl) => ({
        label: `Tambah ke "${pl.name}"`,
        onSelect: () => addTrackToPlaylist(pl, t)
      })),
      { label: 'Playlist baru dari lagu ini…', onSelect: () => newPlaylistWith(t) },
      { separator: true },
      { label: 'Buka di Explorer', onSelect: () => revealTrack(t) }
    ];
  }, [
    ctxMenu.track,
    favSet,
    playTrack,
    playNext,
    addToQueue,
    toggleFav,
    revealTrack,
    tracks,
    playlists,
    addTrackToPlaylist,
    newPlaylistWith
  ]);

  /* ---------------- derived ---------------- */
  const favoriteTracks = useMemo(
    () => favorites.map((id) => trackMap.get(id)).filter(Boolean),
    [favorites, trackMap]
  );

  const albums = useMemo(() => {
    const map = new Map();
    for (const t of tracks) {
      const key = t.album || 'Unknown Album';
      if (!map.has(key)) {
        map.set(key, { name: key, artist: t.albumArtist || t.artist, cover: t.cover, tracks: [], year: t.year });
      }
      const a = map.get(key);
      a.tracks.push(t);
      if (!a.cover && t.cover) a.cover = t.cover;
    }
    return [...map.values()].sort((a, b) => b.tracks.length - a.tracks.length);
  }, [tracks]);

  const artists = useMemo(() => {
    const map = new Map();
    for (const t of tracks) {
      const key = t.artist || 'Unknown Artist';
      if (!map.has(key)) map.set(key, { name: key, cover: t.cover, count: 0 });
      const a = map.get(key);
      a.count++;
      if (!a.cover && t.cover) a.cover = t.cover;
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    let list = tracks;
    if (playlistFilter) {
      /* Playlist manual punya urutan sendiri dan boleh lintas folder. */
      const ids = playlistIds.get(playlistFilter) || [];
      const byId = new Map(tracks.map((t) => [t.id, t]));
      list = ids.map((id) => byId.get(id)).filter(Boolean);
      return list;
    }
    if (favOnly) list = list.filter((t) => favSet.has(t.id));
    if (sourceFilter !== 'all') list = list.filter((t) => t.sourceId === sourceFilter);
    if (albumFilter !== 'all') list = list.filter((t) => (t.album || 'Unknown Album') === albumFilter);
    return sortTracks(list, sortMode, sortDir);
  }, [tracks, albumFilter, sourceFilter, sortMode, sortDir, favOnly, favSet, playlistFilter, playlistIds]);

  filteredTracksRef.current = filteredTracks;

  /* Path folder dari playlist yang sedang dilihat (bukan folder global lama). */
  const activeSourcePath = useMemo(() => {
    if (playlistFilter) {
      const pl = playlists.find((p) => p.id === playlistFilter);
      return pl ? `Playlist · ${pl.name}` : '';
    }
    if (sourceFilter === 'all') return '';
    return sources.find((s) => s.id === sourceFilter)?.path || '';
  }, [sourceFilter, sources, playlistFilter, playlists]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return {
      tracks: tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q)
      ),
      artists: artists.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 8),
      albums: albums.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 8)
    };
  }, [query, tracks, artists, albums]);

  const recentlyAdded = useMemo(() => {
    return [...tracks]
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .slice(0, 10);
  }, [tracks]);

  const heroTracks = useMemo(() => tracks.slice(0, 6), [tracks]);

  /* ---------------- nav helpers ---------------- */
  const onScroll = (e) => setScrolled(e.currentTarget.scrollTop > 12);

  const openAlbum = (name) => {
    setAlbumFilter(name);
    setFavOnly(false);
    go('library');
  };

  const totalDuration = useMemo(
    () => tracks.reduce((s, t) => s + (t.duration || 0), 0),
    [tracks]
  );

  const queueTracks = useMemo(
    () => playQueue.map((id) => trackMap.get(id)).filter(Boolean),
    [playQueue, trackMap]
  );

  /* lagu yang benar-benar akan diputar berikutnya, sesuai urutan antrian */
  const upNext = useMemo(() => {
    if (!queueTracks.length) return [];
    const i = current ? queueTracks.findIndex((t) => t.id === current.id) : -1;
    if (i === -1) return queueTracks;
    const after = queueTracks.slice(i + 1);
    if (repeat === 'all' && i >= 0) return [...after, ...queueTracks.slice(0, i)];
    return after;
  }, [queueTracks, current, repeat]);

  /* ---- toggle acak: susun ulang antrian aktif, lagu sekarang tetap diputar ---- */
  const toggleShuffle = useCallback(() => {
    const next = !shuffle;
    setShuffle(next);
    if (!playQueue.length) return;
    if (!next) {
      // matikan acak -> kembali ke urutan asli
      const base = baseQueueRef.current.length ? baseQueueRef.current : playQueue;
      const cur = currentIdRef.current || (current && current.id);
      setPlayQueue(cur && base.includes(cur) ? [cur, ...base.filter((id) => id !== cur)] : base);
      return;
    }
    const cur = currentIdRef.current || (current && current.id);
    const rest = playQueue.filter((id) => id !== cur);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    setPlayQueue(cur ? [cur, ...rest] : rest);
  }, [shuffle, playQueue, current]);

  /* ---------------- render ---------------- */
  const canBack = view !== 'home';

  return (
    <div className={`app ${lyricsOpen ? 'app--lyrics' : ''}`}>
      <audio ref={audioRef} preload="metadata" />

      {/* ---------- titlebar ---------- */}
      <div className="titlebar">
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div className="titlebar-brand">
            <span className="dot" />
            Localify
          </div>
          <div className="titlebar-nav">
            <button className="tb-btn" onClick={() => go('home')} disabled={!canBack} title="Kembali">
              <IconChevronLeft size={16} />
            </button>
            <button
              className="tb-btn"
              onClick={() => refreshFolder && runScan(refreshFolder)}
              disabled={!refreshFolder}
              title="Scan ulang library (Ctrl+R)"
            >
              <IconRefresh size={15} />
            </button>
            <button
              className="tb-btn"
              onClick={toggleTheme}
              title={theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang'}
            >
              {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
            </button>
          </div>
        </div>
        <div className="win-controls">
          <button className="win-btn" onClick={() => window.api.minimize()} title="Minimize">
            <IconMinimize />
          </button>
          <button
            className="win-btn"
            onClick={() => window.api.toggleMaximize()}
            title={maximized ? 'Restore' : 'Maximize'}
          >
            {maximized ? <IconRestore /> : <IconMaximize />}
          </button>
          <button className="win-btn close" onClick={() => window.api.close()} title="Tutup">
            <IconWindowClose />
          </button>
        </div>
      </div>

      {/* ---------- body ---------- */}
      <div className="body">
        {/* sidebar */}
        <div className="sidebar">
          <div className="panel nav-panel">
            <button className={`nav-item ${view === 'home' ? 'active' : ''}`} onClick={() => go('home')}>
              <IconHome size={21} />
              Beranda
            </button>
            <button
              className={`nav-item ${view === 'search' ? 'active' : ''}`}
              onClick={() => {
                go('search');
                setTimeout(() => document.getElementById('global-search')?.focus(), 50);
              }}
            >
              <IconSearch size={21} />
              Cari
            </button>
            <button className={`nav-item ${view === 'library' ? 'active' : ''}`} onClick={() => go('library')}>
              <IconLibrary size={21} />
              Koleksi
            </button>
          </div>

          <div className="panel library-panel">
            <div className="library-head">
              <h2>Playlist</h2>
              <button className="icon-btn" onClick={addFolder} title="Tambah folder musik sebagai playlist baru">
                <IconFolder size={18} />
              </button>
            </div>
            <div className="side-list">
              <button
                className={`side-row ${view === 'library' && albumFilter === 'all' && sourceFilter === 'all' && favOnly ? 'active' : ''}`}
                onClick={() => {
                  setAlbumFilter('all');
                  setSourceFilter('all');
                  setFavOnly(true);
                  setPlaylistFilter(null);
                  go('library');
                }}
              >
                <div className="side-thumb" style={{ background: 'var(--red-soft)' }}>
                  <IconHeart size={18} filled style={{ color: '#fff' }} />
                </div>
                <div className="side-meta">
                  <div className="side-title">Disukai</div>
                  <div className="side-sub">{favoriteTracks.length} lagu</div>
                </div>
              </button>

              <button
                className={`side-row ${view === 'library' && albumFilter === 'all' && sourceFilter === 'all' && !favOnly ? 'active' : ''}`}
                onClick={() => {
                  setAlbumFilter('all');
                  setSourceFilter('all');
                  setFavOnly(false);
                  setPlaylistFilter(null);
                  go('library');
                }}
              >
                <div className="side-thumb">
                  <IconMusic size={17} />
                </div>
                <div className="side-meta">
                  <div className="side-title">Semua Lagu</div>
                  <div className="side-sub">{tracks.length} lagu</div>
                </div>
              </button>

              <div className="queue-label" style={{ padding: '12px 8px 4px' }}>
                Folder
              </div>
              {sources.map((s) => (
                <div key={s.id} className="side-row-wrap">
                  <button
                    className={`side-row ${sourceFilter === s.id && view === 'library' ? 'active' : ''}`}
                    onClick={() => {
                      setSourceFilter(s.id);
                      setAlbumFilter('all');
                      setFavOnly(false);
                      setPlaylistFilter(null);
                      go('library');
                    }}
                    title={s.path}
                  >
                    <div className="side-thumb">
                      <IconFolder size={17} />
                    </div>
                    <div className="side-meta">
                      <div className="side-title">{s.name}</div>
                      <div className="side-sub">
                        {s.count} lagu
                        {s.totalSeconds ? ` · ${formatTotalDuration(s.totalSeconds)}` : ''}
                      </div>
                    </div>
                  </button>
                  <button
                    className="side-del side-edit"
                    title={`Ganti nama playlist "${s.name}"`}
                    onClick={() => renameSource(s)}
                  >
                    ✎
                  </button>
                  <button
                    className="side-del"
                    title={`Hapus playlist "${s.name}"`}
                    onClick={() => removeSource(s)}
                  >
                    ×
                  </button>
                </div>
              ))}

              <button className="side-add" onClick={addFolder}>
                + Tambah folder
              </button>

              <div className="queue-label" style={{ padding: '14px 8px 4px' }}>
                Playlist Saya
              </div>
              {playlists.map((pl) => (
                <div key={pl.id} className="side-row-wrap">
                  <button
                    className={`side-row ${playlistFilter === pl.id ? 'active' : ''}`}
                    onClick={() => openPlaylist(pl)}
                    title={`${pl.count} lagu`}
                  >
                    <div className="side-thumb">
                      <IconQueue size={17} />
                    </div>
                    <div className="side-meta">
                      <div className="side-title">{pl.name}</div>
                      <div className="side-sub">
                        {pl.count} lagu
                        {pl.totalSeconds ? ` · ${formatTotalDuration(pl.totalSeconds)}` : ''}
                      </div>
                    </div>
                  </button>
                  <button
                    className="side-del side-edit"
                    title={`Ganti nama "${pl.name}"`}
                    onClick={() => renameManualPlaylist(pl)}
                  >
                    ✎
                  </button>
                  <button
                    className="side-del"
                    title={`Hapus playlist "${pl.name}"`}
                    onClick={() => deleteManualPlaylist(pl)}
                  >
                    ×
                  </button>
                </div>
              ))}
              <button className="side-add" onClick={createManualPlaylist}>
                + Playlist baru
              </button>

              <div className="queue-label" style={{ padding: '12px 8px 4px' }}>
                Album
              </div>
              {albums.slice(0, 40).map((a) => (
                <button
                  key={a.name}
                  className={`side-row ${albumFilter === a.name && view === 'library' ? 'active' : ''}`}
                  onClick={() => openAlbum(a.name)}
                >
                  <div className="side-thumb">
                    {a.cover ? <img src={a.cover} alt="" draggable={false} /> : <IconDisc size={17} />}
                  </div>
                  <div className="side-meta">
                    <div className="side-title">{a.name}</div>
                    <div className="side-sub">{a.tracks.length} lagu</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* main */}
        <div className="main">
          <div className="main-scroll" ref={scrollRef} onScroll={onScroll}>
            <div className={`topbar ${scrolled ? 'scrolled' : ''}`}>
              <div className="search-box">
                <IconSearch size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <input
                  id="global-search"
                  placeholder="Cari lagu, artis, atau album"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value) setView('search');
                  }}
                />
                {query && (
                  <button className="icon-btn" style={{ width: 22, height: 22 }} onClick={() => setQuery('')}>
                    <IconClose size={13} />
                  </button>
                )}
              </div>
              <div className="topbar-spacer" />
              <button className="btn ghost" onClick={addFolder}>
                <IconFolder size={16} />
                Tambah Folder
              </button>
            </div>

            {loading && (
              <div className="empty">
                <div className="spinner" />
                <p>Memuat library…</p>
              </div>
            )}

            {!loading && tracks.length === 0 && (
              <div className="empty">
                <IconMusic size={52} style={{ color: 'var(--text-muted)' }} />
                <h3>Library masih kosong</h3>
                <p>
                  Pilih folder berisi file musik kamu. Setiap folder menjadi satu playlist sendiri —
                  tambahkan folder lain kapan saja tanpa menghapus yang sudah ada.
                </p>
                <button className="btn" onClick={addFolder}>
                  <IconFolder size={16} />
                  Pilih Folder Musik
                </button>
              </div>
            )}

            {!loading && tracks.length > 0 && view === 'home' && (
              <>
                <div className="hero">
                  <div className="hero-art">
                    {tracks[0]?.cover ? (
                      <img src={tracks[0].cover} alt="" draggable={false} />
                    ) : (
                      <IconMusic size={54} />
                    )}
                  </div>
                  <div className="hero-info">
                    <div className="eyebrow">{greeting()}</div>
                    <div className="hero-title">Koleksi Musikmu</div>
                    <div className="hero-sub">
                      <strong>{tracks.length} lagu</strong>
                      <span className="sep">•</span>
                      <span>{albums.length} album</span>
                      <span className="sep">•</span>
                      <span>{artists.length} artis</span>
                      <span className="sep">•</span>
                      <span>{Math.round(totalDuration / 60)} menit</span>
                    </div>
                    <div className="hero-actions">
                      <button
                        className="play-all"
                        onClick={() => playTrack(tracks[0], tracks)}
                        title="Putar semua"
                      >
                        <IconPlay size={22} />
                      </button>
                      <button
                        className="btn ghost"
                        onClick={() => {
                          if (shuffle) {
                            toggleShuffle();
                            return;
                          }
                          setShuffle(true);
                          const pool = [...tracks].sort(() => Math.random() - 0.5);
                          baseQueueRef.current = tracks.map((t) => t.id);
                          setPlayQueue(pool.map((t) => t.id));
                          playTrack(pool[0], null, true);
                        }}
                      >
                        <IconShuffle size={16} />
                        Acak
                      </button>
                    </div>
                  </div>
                </div>

                <Section title="Baru Ditambahkan">
                  <div className="card-grid">
                    {recentlyAdded.map((t) => (
                      <TrackCard
                        key={t.id}
                        track={t}
                        onPlay={(tr) => playTrack(tr, recentlyAdded)}
                        favorites={favSet}
                        onToggleFav={toggleFav}
                        isCurrent={current?.id === t.id}
                      />
                    ))}
                  </div>
                </Section>

                {favoriteTracks.length > 0 && (
                  <Section title="Disukai" action="Lihat semua" onAction={() => go('library')}>
                    <div className="card-grid">
                      {favoriteTracks.slice(0, 10).map((t) => (
                        <TrackCard
                          key={t.id}
                          track={t}
                          onPlay={(tr) => playTrack(tr, favoriteTracks)}
                          favorites={favSet}
                          onToggleFav={toggleFav}
                          isCurrent={current?.id === t.id}
                        />
                      ))}
                    </div>
                  </Section>
                )}

                <Section title="Album" action="Koleksi" onAction={() => go('library')}>
                  <div className="card-grid">
                    {albums.slice(0, 10).map((a) => (
                      <div className="card" key={a.name} onClick={() => openAlbum(a.name)}>
                        <div className="card-art">
                          {a.cover ? (
                            <img src={a.cover} alt="" draggable={false} />
                          ) : (
                            <IconDisc size={40} />
                          )}
                          <button
                            className="card-play"
                            onClick={(e) => {
                              e.stopPropagation();
                              playTrack(a.tracks[0], a.tracks);
                            }}
                          >
                            <IconPlay size={17} />
                          </button>
                        </div>
                        <div className="card-title">{a.name}</div>
                        <div className="card-sub">{a.artist}</div>
                      </div>
                    ))}
                  </div>
                </Section>

                <Section title="Semua Lagu">
                  <TrackTable
                    tracks={tracks.slice(0, 30)}
                    currentId={current?.id}
                    isPlaying={isPlaying}
                    favorites={favSet}
                    onPlay={(t) => playTrack(t, tracks)}
                    onToggleFav={toggleFav}
                    onReveal={revealTrack}
                    onContextMenu={openTrackMenu}
                  />
                  {tracks.length > 30 && (
                    <div style={{ padding: '16px 14px' }}>
                      <button className="section-link" onClick={() => go('library')}>
                        Lihat semua {tracks.length} lagu
                      </button>
                    </div>
                  )}
                </Section>
              </>
            )}

            {!loading && tracks.length > 0 && view === 'search' && (
              <>
                <div style={{ padding: '18px 26px 0' }}>
                  <div className="hero-title" style={{ fontSize: 32 }}>
                    Cari
                  </div>
                </div>

                {!query.trim() && (
                  <>
                    <div className="chip-row" style={{ marginTop: 18 }}>
                      <span className="chip active">Semua Lagu</span>
                      <span className="chip" onClick={() => { setSortMode('artist'); setSortDir('asc'); go('library'); }}>
                        Urut Artis
                      </span>
                      <span className="chip" onClick={() => { setSortMode('year'); setSortDir('desc'); go('library'); }}>
                        Urut Tahun
                      </span>
                    </div>
                    <Section title="Jelajahi Artis">
                      <div className="card-grid">
                        {artists.slice(0, 12).map((a) => (
                          <div
                            className="card"
                            key={a.name}
                            onClick={() => {
                              setQuery(a.name);
                            }}
                          >
                            <div className="card-art" style={{ borderRadius: '50%' }}>
                              {a.cover ? (
                                <img src={a.cover} alt="" draggable={false} />
                              ) : (
                                <IconMic size={38} />
                              )}
                            </div>
                            <div className="card-title">{a.name}</div>
                            <div className="card-sub">{a.count} lagu</div>
                          </div>
                        ))}
                      </div>
                    </Section>
                  </>
                )}

                {searchResults && (
                  <>
                    <div className="count-line" style={{ paddingTop: 16 }}>
                      {searchResults.tracks.length} hasil untuk “{query}”
                    </div>
                    {searchResults.tracks.length > 0 ? (
                      <div style={{ padding: '0 12px 26px' }}>
                        <TrackTable
                          tracks={searchResults.tracks}
                          currentId={current?.id}
                          isPlaying={isPlaying}
                          favorites={favSet}
                          onPlay={(t) => playTrack(t, searchResults.tracks)}
                          onToggleFav={toggleFav}
                          onReveal={revealTrack}
                        />
                      </div>
                    ) : (
                      <div className="empty">
                        <IconSearch size={44} style={{ color: 'var(--text-muted)' }} />
                        <h3>Tidak ada hasil</h3>
                        <p>Coba kata kunci lain — judul lagu, nama artis, atau album.</p>
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {!loading && tracks.length > 0 && view === 'library' && (
              <>
                <div className="hero">
                  <div className="hero-art">
                    {albumFilter !== 'all' && albums.find((a) => a.name === albumFilter)?.cover ? (
                      <img src={albums.find((a) => a.name === albumFilter).cover} alt="" draggable={false} />
                    ) : tracks[0]?.cover ? (
                      <img src={tracks[0].cover} alt="" draggable={false} />
                    ) : (
                      <IconMusic size={54} />
                    )}
                  </div>
                  <div className="hero-info">
                    <div className="eyebrow">
                      {albumFilter === 'all'
                        ? sourceFilter !== 'all'
                          ? 'Playlist'
                          : 'Koleksi'
                        : 'Album'}
                    </div>
                    <div className="hero-title" style={{ fontSize: albumFilter === 'all' ? 46 : 38 }}>
                      {albumFilter === 'all'
                        ? sourceFilter !== 'all'
                          ? sources.find((s) => s.id === sourceFilter)?.name || 'Semua Lagu'
                          : 'Semua Lagu'
                        : albumFilter}
                    </div>
                    <div className="hero-sub">
                      <strong>{filteredTracks.length} lagu</strong>
                      <span className="sep">•</span>
                      <span>
                        {formatTotalDuration(filteredTracks.reduce((s, t) => s + (t.duration || 0), 0))}
                      </span>
                      {activeSourcePath && (
                        <>
                          <span className="sep">•</span>
                          <span style={{ color: 'var(--text-muted)' }}>{activeSourcePath}</span>
                        </>
                      )}
                    </div>
                    <div className="hero-actions">
                      <button
                        className="play-all"
                        onClick={() => filteredTracks[0] && playTrack(filteredTracks[0], filteredTracks)}
                      >
                        <IconPlay size={22} />
                      </button>
                      <button
                        className="btn ghost"
                        onClick={() => {
                          const pool = [...filteredTracks].sort(() => Math.random() - 0.5);
                          if (pool[0]) playTrack(pool[0], pool);
                        }}
                      >
                        <IconShuffle size={16} />
                        Acak
                      </button>
                      {albumFilter !== 'all' && (
                        <button className="btn ghost" onClick={() => setAlbumFilter('all')}>
                          Semua Lagu
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="chip-row">
                  {SORT_MODES.map((m) => (
                    <button
                      key={m.id}
                      className={`chip ${sortMode === m.id ? 'active' : ''}`}
                      onClick={() => {
                        if (sortMode === m.id) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        else {
                          setSortMode(m.id);
                          setSortDir('asc');
                        }
                      }}
                      title={sortMode === m.id ? `Urut ${sortDir === 'asc' ? 'naik' : 'turun'}` : m.label}
                    >
                      {m.label}
                      {sortMode === m.id && <span style={{ marginLeft: 4 }}>{sortDir === 'asc' ? '↑' : '↓'}</span>}
                    </button>
                  ))}
                </div>

                <div style={{ padding: '0 12px 26px' }}>
                  <TrackTable
                    tracks={filteredTracks}
                    currentId={current?.id}
                    isPlaying={isPlaying}
                    favorites={favSet}
                    onPlay={(t) => playTrack(t, filteredTracks)}
                    onToggleFav={toggleFav}
                    onReveal={revealTrack}
                    onContextMenu={openTrackMenu}
                  />
                </div>
              </>
            )}
          </div>

          {/* queue panel */}
          {queueOpen && (
            <div className="queue-panel">
              <div className="queue-head">
                <h3>Antrian</h3>
                <button className="icon-btn" onClick={() => setQueueOpen(false)}>
                  <IconClose size={16} />
                </button>
              </div>
              <div className="queue-body">
                {current && (
                  <>
                    <div className="queue-label">Sedang Diputar</div>
                    <div className="queue-item current">
                      <Art src={current.cover} className="track-thumb" fallbackSize={17} />
                      <div className="side-meta">
                        <div className="side-title">{current.title}</div>
                        <div className="side-sub">{current.artist}</div>
                      </div>
                    </div>
                  </>
                )}
                <div className="queue-label">Berikutnya</div>
                {upNext.slice(0, 60).map((t) => (
                  <button
                    key={t.id}
                    className={`queue-item ${dragId === t.id ? 'dragging' : ''}`}
                    draggable
                    onDragStart={(e) => {
                      setDragId(t.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', t.id);
                    }}
                    onDragEnd={() => setDragId(null)}
                    onDragOver={(e) => {
                      if (dragId && dragId !== t.id) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragId && dragId !== t.id) moveInQueue(dragId, t.id);
                      setDragId(null);
                    }}
                    onClick={() => playTrack(t, queueTracks, true)}
                    title="Tarik untuk menggeser urutan"
                  >
                    <Art src={t.cover} className="track-thumb" fallbackSize={17} />
                    <div className="side-meta">
                      <div className="side-title">{t.title}</div>
                      <div className="side-sub">{t.artist}</div>
                    </div>
                  </button>
                ))}
                {upNext.length === 0 && (
                  <p style={{ padding: '14px 10px', fontSize: 13, color: 'var(--text-muted)' }}>
                    {repeat === 'all'
                      ? 'Antrian akan mengulang dari awal.'
                      : 'Belum ada lagu berikutnya. Putar sebuah album atau semua lagu.'}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* ---------- lirik ---------- */}
          {loading && progress && progress.total > 0 && (
            <div className="progress-overlay">
              <h3>Membaca metadata…</h3>
              <div className="bar">
                <div style={{ width: `${(progress.done / progress.total) * 100}%` }} />
              </div>
              <p>
                {progress.done} / {progress.total} file
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ---------- panel lirik (gaya Spotify) ---------- */}
      {lyricsOpen && (
        <div className="lyrics-panel">
          <div className="lyrics-panel-head">
            <div className="lyrics-panel-title">
              <IconLyrics size={16} />
              <span>{current ? current.title : 'Belum ada lagu diputar'}</span>
              {current && <span className="lyrics-panel-artist">· {current.artist}</span>}
            </div>
            <button
              className="icon-btn"
              onClick={() => setLyricsOpen(false)}
              title="Tutup lirik"
            >
              <IconClose size={15} />
            </button>
          </div>
          <div className="lyrics-panel-body">
            {lyricState === 'loading' && <p className="lyrics-note">Mencari file lirik…</p>}
            {lyricState === 'idle' && (
              <p className="lyrics-note">Putar lagu dulu, liriknya akan muncul di sini.</p>
            )}
            {lyricState === 'missing' && (
              <p className="lyrics-note">
                Lirik tidak ditemukan. Letakkan file <code>.lrc</code> dengan nama sama di
                samping file lagu, atau di subfolder <code>Lyrics</code>.
              </p>
            )}
            {lyricState === 'empty' && (
              <p className="lyrics-note">File lirik ada, tapi tidak ada baris bertimestamp.</p>
            )}
            {lyricState === 'ready' && (
              <LyricScroller
                lines={lyricLines}
                active={activeLyric}
                onSeek={seekTo}
                variant="panel"
              />
            )}
          </div>
        </div>
      )}

      {/* ---------- player ---------- */}
      <div className="player">
        <div className="player-left">
          <Art src={current?.cover} className="player-art" fallbackSize={22} />
          <div
            className="player-meta"
            onClick={() => current && setLyricsOpen((v) => !v)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (current) setLyricsOpen((v) => !v);
              }
            }}
            title={current ? 'Klik untuk lihat lirik' : 'Pilih lagu dari library'}
            aria-label="Buka lirik"
          >
            <div className="player-title">{current ? current.title : 'Belum ada lagu diputar'}</div>
            <div className="player-artist">{current ? current.artist : 'Pilih lagu dari library'}</div>
          </div>
          {current && (
            <button
              className={`icon-btn ${favSet.has(current.id) ? 'fav-on' : ''}`}
              style={favSet.has(current.id) ? { color: 'var(--red)' } : undefined}
              onClick={() => toggleFav(current)}
              title="Sukai"
            >
              <IconHeart size={17} filled={favSet.has(current.id)} />
            </button>
          )}
        </div>

        <div className="player-center">
          <div className="controls">
            <button
              className={`ctrl ${shuffle ? 'on' : ''}`}
              onClick={toggleShuffle}
              title="Acak"
            >
              <IconShuffle size={17} />
            </button>
            <button className="ctrl" onClick={goPrev} title="Sebelumnya">
              <IconPrev size={18} />
            </button>
            <button
              className="ctrl-play"
              onClick={() => {
                const a = audioRef.current;
                if (!a || !current) return;
                if (a.paused) a.play().catch(() => {});
                else a.pause();
              }}
              title={isPlaying ? 'Jeda' : 'Putar'}
            >
              {isPlaying ? <IconPause size={19} /> : <IconPlay size={19} />}
            </button>
            <button className="ctrl" onClick={() => goNext(false)} title="Berikutnya">
              <IconNext size={18} />
            </button>
            <button
              className={`ctrl ${repeat !== 'off' ? 'on' : ''}`}
              onClick={() => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))}
              title={repeat === 'off' ? 'Ulangi: mati' : repeat === 'all' ? 'Ulangi: semua' : 'Ulangi: satu lagu'}
            >
              {repeat === 'one' ? <IconRepeatOne size={17} /> : <IconRepeat size={17} />}
            </button>
          </div>
          <div className="progress-row">
            <span className="time">{fmtTime(time)}</span>
            <Slider
              value={time}
              max={duration || current?.duration || 0}
              onChange={(v) => setTime(v)}
              onCommit={(v) => {
                const a = audioRef.current;
                if (a && isFinite(v)) a.currentTime = v;
              }}
            />
            <span className="time">{fmtTime(duration || current?.duration || 0)}</span>
          </div>
        </div>

        <div className="player-right">
          <div className="ctrl-group">
            {/* suara */}
            <button className="ctrl" onClick={() => setMuted((m) => !m)} title={muted ? 'Bunyikan' : 'Bisukan'}>
              {muted || volume === 0 ? (
                <IconVolumeMute size={18} />
              ) : volume < 0.5 ? (
                <IconVolumeLow size={18} />
              ) : (
                <IconVolume size={18} />
              )}
            </button>
            <Slider
              className="vol-slider"
              value={muted ? 0 : volume}
              max={1}
              onChange={(v) => {
                setMuted(false);
                setVolume(v);
              }}
            />
            <span className="ctrl-sep" aria-hidden="true" />
            {/* antrean */}
            <button
              className={`ctrl ${queueOpen ? 'on' : ''}`}
              onClick={() => setQueueOpen((q) => !q)}
              title="Antrian"
              aria-expanded={queueOpen}
            >
              <IconQueue size={18} />
            </button>
            {/* lirik */}
            <button
              className={`ctrl ${lyricsOpen ? 'on' : ''}`}
              onClick={() => setLyricsOpen((v) => !v)}
              title={lyricsOpen ? 'Sembunyikan lirik' : 'Tampilkan lirik'}
              aria-label="Lirik"
              aria-expanded={lyricsOpen}
            >
              <IconLyrics size={18} />
            </button>
            {/* sleep timer */}
            <div className="sleep-control">
              <button
                className={`ctrl ${sleepOpen || sleepDeadline || sleepAtEnd ? 'on' : ''}`}
                onClick={() => setSleepOpen((open) => !open)}
                title="Sleep timer"
                aria-label="Sleep timer"
                aria-expanded={sleepOpen}
              >
                <IconClock size={18} />
              </button>
              {(sleepDeadline || sleepAtEnd) && (
                <span className="sleep-status">
                  {sleepAtEnd ? 'Akhir lagu' : formatCountdown(sleepRemaining || 0)}
                </span>
              )}
              {sleepOpen && (
                <div className="sleep-menu" role="menu" aria-label="Sleep timer">
                  <div className="sleep-menu-title">Musik berhenti</div>
                  <button className="sleep-option" onClick={startSleepAtEnd} disabled={!current}>
                    Setelah lagu ini
                  </button>
                  <div className="sleep-menu-divider" />
                  {SLEEP_TIMER_OPTIONS.map((minutes) => (
                    <button className="sleep-option" key={minutes} onClick={() => startSleepTimer(minutes)}>
                      Dalam {minutes} menit
                    </button>
                  ))}
                  {(sleepDeadline || sleepAtEnd) && (
                    <button className="sleep-option sleep-cancel" onClick={cancelSleepTimer}>
                      Batalkan timer
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ContextMenu open={ctxMenu.open} x={ctxMenu.x} y={ctxMenu.y} items={ctxItems} onClose={closeTrackMenu} />

      <NameDialog
        open={!!nameDialog}
        title={nameDialog ? nameDialog.title : ''}
        label={nameDialog ? nameDialog.label : ''}
        initialValue={nameDialog ? nameDialog.initialValue : ''}
        confirmLabel={nameDialog ? nameDialog.confirmLabel : 'Simpan'}
        onSubmit={submitNameDialog}
        onCancel={closeNameDialog}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
