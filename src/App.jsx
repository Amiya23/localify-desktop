import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { IconMusic, IconFolder, IconSearch, IconClose } from './Icons.jsx';
import { sortTracks } from './sortTracks.mjs';
import { ContextMenu } from './ContextMenu.jsx';
import {
  reorderIds,
  queueAfterPlayNext,
  shuffleIds,
  appendUnique,
  unshuffledQueue,
  moveIdRelative,
  remapIdList,
  restoreQueue,
  resumePosition
} from './queueOrder.mjs';
import { playlistNameError } from './playlistName.mjs';
import { nextTheme, resolveTheme } from './theme.mjs';
import { NameDialog } from './NameDialog.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { createPersister } from './persist.mjs';
import { useSleepTimer } from './hooks/useSleepTimer.js';
import { useLyrics } from './hooks/useLyrics.js';
import { useMediaSession } from './hooks/useMediaSession.js';
import { TitleBar } from './components/TitleBar.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { QueuePanel } from './components/QueuePanel.jsx';
import { LyricsPanel } from './components/LyricsPanel.jsx';
import { PlayerBar } from './components/PlayerBar.jsx';
import { HomeView } from './views/HomeView.jsx';
import { SearchView } from './views/SearchView.jsx';
import { LibraryView } from './views/LibraryView.jsx';

const REPEAT_NEXT = { off: 'all', all: 'one', one: 'off' };
const TOAST_MS = 2200;
const TOAST_ACTION_MS = 6000;
/* Berhenti melewati file rusak setelah sekian kali berturut-turut. */
const MAX_ERROR_SKIPS = 10;

const lower = (v) => String(v ?? '').toLowerCase();

export default function App() {
  /* ---------------- library ---------------- */
  const [tracks, setTracks] = useState([]);
  const [sources, setSources] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  /* id playlist manual -> daftar id track, urut sesuai isi playlist */
  const [playlistIds, setPlaylistIds] = useState(() => new Map());
  const [folder, setFolder] = useState('');
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(null);

  /* ---------------- tampilan ---------------- */
  const [view, setView] = useState('home');
  const [query, setQuery] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [toast, setToast] = useState(null); // { msg, action? }
  const [maximized, setMaximized] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [albumFilter, setAlbumFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [playlistFilter, setPlaylistFilter] = useState(null);
  const [favOnly, setFavOnly] = useState(false);
  const [sortMode, setSortMode] = useState('title');
  const [sortDir, setSortDir] = useState('asc');
  const [ctxMenu, setCtxMenu] = useState({ open: false, x: 0, y: 0, track: null });
  /* Dialog nama — pengganti window.prompt yang tidak ada di Electron. */
  const [nameDialog, setNameDialog] = useState(null);
  /* Dialog konfirmasi — pengganti window.confirm(). */
  const [confirmDialog, setConfirmDialog] = useState(null);
  const askConfirm = useCallback(
    (opts) => new Promise((resolve) => setConfirmDialog({ ...opts, resolve })),
    []
  );
  const answerConfirm = useCallback((yes) => {
    setConfirmDialog((d) => {
      if (d) d.resolve(yes);
      return null;
    });
  }, []);

  /* ---------------- pemutar ---------------- */
  const [current, setCurrent] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off'); // off | all | one
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playQueue, setPlayQueue] = useState([]); // urutan id yang akan diputar

  /* ---------------- preferensi ---------------- */
  const [favorites, setFavorites] = useState([]);
  const [theme, setTheme] = useState('dark');
  const [hydrated, setHydrated] = useState(false);
  const [restored, setRestored] = useState(false);
  const restoredRef = useRef(false);

  const audioRef = useRef(null);
  const urlCache = useRef(new Map());
  const scrollRef = useRef(null);
  const toastTimer = useRef(0);
  const lastTrackIdRef = useRef(null);
  /* Antrian & posisi sesi sebelumnya, dipakai sekali saat pemulihan. */
  const sessionRef = useRef({ queue: null, queueBase: null, position: 0 });
  /* Detik terakhir yang disimpan, supaya posisi tidak ditulis tiap timeupdate. */
  const savedPositionRef = useRef(0);
  /* Pemutaran memang diminta (bukan sekadar lagu dimuat dalam keadaan jeda). */
  const wantPlayRef = useRef(false);
  const errorStreakRef = useRef(0);
  const skipBrokenRef = useRef(() => false);
  const baseQueueRef = useRef([]); // urutan asli sebelum diacak
  const currentIdRef = useRef(null);
  const filteredTracksRef = useRef([]);
  const playTokenRef = useRef(0);

  const [persister] = useState(() => createPersister((patch) => window.api.writeState(patch)));
  const persist = persister.persist;

  const currentRef = useRef(null);
  useEffect(() => {
    currentIdRef.current = current ? current.id : null;
    currentRef.current = current;
  }, [current]);

  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  /** `action`: { label, onClick } — tombol di toast (mis. "Batalkan"). */
  const showToast = useCallback((msg, action) => {
    setToast({ msg, action: action || null });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), action ? TOAST_ACTION_MS : TOAST_MS);
  }, []);

  const sleep = useSleepTimer({ audioRef, showToast });
  const { lyricLines, lyricState, activeLyric } = useLyrics(current, time);

  /* ---------------- persistensi ---------------- */
  /* Simpan perubahan yang tertunda saat aplikasi keluar / halaman dimuat ulang. */
  useEffect(() => {
    const flushAll = () => {
      /* Posisi putar disimpan per 10 detik; yang terbaru ditulis saat keluar. */
      const a = audioRef.current;
      if (restoredRef.current && a && a.getAttribute('src')) {
        persist({ position: Math.round(a.currentTime * 10) / 10 });
      }
      return persister.flush();
    };
    const off = window.api.onFlushRequest(flushAll);
    const onUnload = () => {
      flushAll();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      off();
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [persister, persist]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (hydrated) persist({ theme });
  }, [theme, hydrated, persist]);

  useEffect(() => {
    if (!hydrated) return;
    persist({ favorites, volume, shuffle, repeat, folder, sortMode, sortDir });
  }, [hydrated, favorites, volume, shuffle, repeat, folder, sortMode, sortDir, persist]);

  useEffect(() => window.api.onWindowState((s) => setMaximized(!!s.maximized)), []);

  useEffect(() => {
    window.api.reportPlaybackState({
      title: current?.title || '',
      artist: current?.artist || '',
      isPlaying
    });
  }, [current, isPlaying]);

  /* ---------------- library ---------------- */
  const applyLibrary = useCallback(
    (res, notify, added) => {
      if (!res || !res.ok) return false;
      if (Array.isArray(res.tracks)) setTracks(res.tracks);
      if (Array.isArray(res.sources)) setSources(res.sources);
      if (Array.isArray(res.playlists)) setPlaylists(res.playlists);
      urlCache.current.clear();
      /* Lagu yang di-rename / foldernya dipindah mendapat id baru; main sudah
       * memperbarui state.json, di sini state di memori ikut disesuaikan. */
      const moved = res.moved && typeof res.moved === 'object' ? res.moved : null;
      if (moved && Object.keys(moved).length) {
        setFavorites((f) => remapIdList(f, moved));
        setPlayQueue((q) => remapIdList(q, moved));
        baseQueueRef.current = remapIdList(baseQueueRef.current, moved);
        if (lastTrackIdRef.current && moved[lastTrackIdRef.current]) {
          lastTrackIdRef.current = moved[lastTrackIdRef.current];
        }
      }
      if (Array.isArray(res.tracks)) {
        setCurrent((cur) => {
          if (!cur) return cur;
          const id = (moved && moved[cur.id]) || cur.id;
          return res.tracks.find((t) => t.id === id) || cur;
        });
      }
      if (notify) {
        if (added) showToast(`Playlist "${added.name}" ditambahkan · ${added.count} lagu`);
        else showToast(`${(res.tracks || []).length} lagu dimuat`);
      }
      return true;
    },
    [showToast]
  );

  /* Pindai folder -> jadi playlist; folder lain tetap. */
  const runScan = useCallback(
    async (root, notify = true, silent = false, name) => {
      if (!root) return false;
      if (!silent) {
        setLoading(true);
        setProgress({ done: 0, total: 0 });
      }
      const off = silent ? null : window.api.onScanProgress((p) => setProgress(p));
      try {
        const res = await window.api.scanLibrary(root, name);
        if (res && res.ok) {
          const src = res.sources && res.sources.find((s) => s.path === res.root);
          const applied = applyLibrary(res, notify, src ? { ...src } : null);
          /* Ingat folder terakhir yang dipindai user untuk tombol "Scan ulang".
           * Scan latar (watcher) tidak boleh memindahkan folder aktif. */
          if (applied && !silent) setFolder(root);
          return applied;
        }
        if (res && res.error === 'Folder tidak ditemukan') {
          /* Dipindah/dihapus di luar aplikasi: tampilkan "Cari lokasi baru". */
          setSources((list) => list.map((s) => (s.path === root ? { ...s, missing: true } : s)));
        }
        if (!silent) showToast((res && res.error) || 'Gagal memuat library');
        return false;
      } catch {
        if (!silent) showToast('Gagal memuat library');
        return false;
      } finally {
        if (off) off();
        if (!silent) {
          setLoading(false);
          setProgress(null);
        }
      }
    },
    [applyLibrary, showToast]
  );

  /* Muat library tersimpan tanpa memindai ulang. */
  const loadLibrary = useCallback(async () => {
    try {
      const res = await window.api.loadLibrary();
      if (res && res.ok) {
        if (Array.isArray(res.tracks)) setTracks(res.tracks);
        if (Array.isArray(res.sources)) setSources(res.sources);
        /* Dulu tidak diisi: playlist manual hilang dari sidebar setelah restart. */
        if (Array.isArray(res.playlists)) setPlaylists(res.playlists);
      }
      return res;
    } catch {
      return null;
    }
  }, []);

  /* ---- pemuatan awal ---- */
  useEffect(() => {
    (async () => {
      try {
        const st = (await window.api.readState()) || {};
        setTheme(resolveTheme(st.theme, window.matchMedia('(prefers-color-scheme: light)').matches));
        if (Array.isArray(st.favorites)) setFavorites(st.favorites);
        if (typeof st.volume === 'number') setVolume(Math.min(1, Math.max(0, st.volume)));
        if (typeof st.shuffle === 'boolean') setShuffle(st.shuffle);
        if (REPEAT_NEXT[st.repeat]) setRepeat(st.repeat);
        if (typeof st.folder === 'string' && st.folder) setFolder(st.folder);
        if (st.lastTrackId) lastTrackIdRef.current = st.lastTrackId;
        sessionRef.current = {
          queue: Array.isArray(st.queue) ? st.queue : null,
          queueBase: Array.isArray(st.queueBase) ? st.queueBase : null,
          position: typeof st.position === 'number' ? st.position : 0
        };
        if (typeof st.sortMode === 'string') setSortMode(st.sortMode);
        if (st.sortDir === 'asc' || st.sortDir === 'desc') setSortDir(st.sortDir);
        sleep.restore(st.sleep);
        /* Migrasi folder lama hanya boleh terjadi kalau library.json memang
         * belum pernah ada — kalau user sudah pernah memakai app ini lalu
         * menghapus semua playlist, `st.folder` tidak boleh menghidupkannya. */
        const lib = await loadLibrary();
        const hasSources = !!(lib && lib.ok && Array.isArray(lib.sources) && lib.sources.length);
        const neverMigrated = !(lib && lib.hasCache);
        if (!hasSources && st.folder && neverMigrated) {
          await runScan(st.folder, false);
        } else {
          if (!hasSources && st.folder) setFolder('');
          setLoading(false);
          if (hasSources) {
            /* Watcher hanya jalan selagi aplikasi terbuka: lagu yang ditambah,
             * dihapus, atau di-rename saat aplikasi tertutup baru terlihat
             * setelah dipindai ulang. Pindai diam-diam di latar (cache membuat
             * file yang tidak berubah tidak dibaca ulang). */
            window.setTimeout(async () => {
              for (const src of lib.sources) {
                if (!src.missing) await runScan(src.path, false, true);
              }
            }, 1500);
          }
        }
      } catch {
        setLoading(false);
      } finally {
        setHydrated(true);
      }
    })();
    // Hanya sekali saat aplikasi dimuat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- auto-refresh saat folder berubah (lagu baru ditambah/dihapus) ---- */
  useEffect(
    () =>
      window.api.onLibraryChanged((root) => {
        if (!root) return;
        runScan(root, false, true).then((ok) => {
          if (ok) showToast('Playlist diperbarui');
        });
      }),
    [runScan, showToast]
  );

  /* ---------------- navigasi ---------------- */
  const go = useCallback((v) => {
    setView(v);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrolled(false);
  }, []);

  const showLibrary = useCallback(
    ({ source = 'all', album = 'all', fav = false, playlist = null } = {}) => {
      setSourceFilter(source);
      setAlbumFilter(album);
      setFavOnly(fav);
      setPlaylistFilter(playlist);
      go('library');
    },
    [go]
  );

  const openSearch = useCallback(() => {
    go('search');
    setTimeout(() => document.getElementById('global-search')?.focus(), 50);
  }, [go]);

  const addFolder = useCallback(async () => {
    const dir = await window.api.pickFolder();
    if (!dir) return;
    await runScan(dir, true);
    showLibrary();
  }, [runScan, showLibrary]);

  const removeSource = useCallback(
    async (src) => {
      const ok = await askConfirm({
        title: 'Hapus playlist folder?',
        message: `"${src.name}" akan dihapus dari Localify.`,
        detail: 'File lagu di disk tidak dihapus. Folder bisa ditambahkan lagi kapan saja.'
      });
      if (!ok) return;
      const res = await window.api.removeSource(src.id);
      if (res && res.ok) {
        const nextSources = Array.isArray(res.sources) ? res.sources : [];
        applyLibrary(res, false);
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
    [applyLibrary, folder, sourceFilter, showToast, askConfirm]
  );

  /* Folder playlist dipindah di luar aplikasi: pilih lokasi barunya. Lagu,
   * favorit, playlist manual, dan antrian ikut tersambung ke path baru. */
  const relocateSource = useCallback(
    async (src) => {
      const dir = await window.api.pickFolder();
      if (!dir) return;
      setLoading(true);
      setProgress({ done: 0, total: 0 });
      const off = window.api.onScanProgress((p) => setProgress(p));
      try {
        const res = await window.api.relocateSource(src.id, dir);
        if (!res || !res.ok) {
          showToast((res && res.error) || 'Gagal memindahkan folder');
          return;
        }
        applyLibrary(res, false);
        const newId = res.source && res.source.id;
        if (newId && sourceFilter === res.previousId) setSourceFilter(newId);
        if (folder === src.path) setFolder(dir);
        showToast(
          res.linked
            ? `"${src.name}" dipindah · ${res.linked} lagu tersambung`
            : `"${src.name}" sekarang memakai folder baru`
        );
      } finally {
        off();
        setLoading(false);
        setProgress(null);
      }
    },
    [applyLibrary, folder, sourceFilter, showToast]
  );

  const allNames = useCallback(
    ({ exceptSource, exceptPlaylist } = {}) => [
      ...sources.filter((s) => s.id !== exceptSource).map((s) => s.name),
      ...playlists.filter((p) => p.id !== exceptPlaylist).map((p) => p.name)
    ],
    [sources, playlists]
  );

  /* Ganti nama playlist folder (folder tetap sama, hanya labelnya). Nama dicek
   * bentrok lintas kategori karena folder & manual tampil di sidebar yang sama. */
  const renameSource = useCallback(
    (src) =>
      setNameDialog({
        kind: 'rename-source',
        title: 'Ganti nama playlist',
        label: 'Nama playlist',
        initialValue: src.name,
        confirmLabel: 'Simpan',
        sourceId: src.id,
        self: src.name,
        existing: allNames({ exceptSource: src.id })
      }),
    [allNames]
  );

  /* ---------------- playlist manual ---------------- */
  const refreshPlaylists = useCallback((res) => {
    if (res && Array.isArray(res.playlists)) setPlaylists(res.playlists);
  }, []);

  const loadPlaylistTracks = useCallback(async (id) => {
    const res = await window.api.playlistTracks(id);
    if (res && res.ok && Array.isArray(res.tracks)) {
      setPlaylistIds((prev) => new Map(prev).set(id, res.tracks.map((t) => t.id)));
    }
  }, []);

  const openPlaylist = useCallback((pl) => showLibrary({ playlist: pl.id }), [showLibrary]);

  /* Isi playlist dimuat saat dibuka, dan dihitung ulang saat library berubah
   * (lagu hilang/baru). */
  useEffect(() => {
    if (playlistFilter) loadPlaylistTracks(playlistFilter);
  }, [tracks, playlistFilter, loadPlaylistTracks]);

  const createManualPlaylist = useCallback(
    () =>
      setNameDialog({
        kind: 'create-playlist',
        title: 'Playlist baru',
        label: 'Nama playlist',
        initialValue: 'Playlist Baru',
        confirmLabel: 'Buat',
        self: '',
        existing: allNames()
      }),
    [allNames]
  );

  const renameManualPlaylist = useCallback(
    (pl) =>
      setNameDialog({
        kind: 'rename-playlist',
        title: 'Ganti nama playlist',
        label: 'Nama playlist',
        initialValue: pl.name,
        confirmLabel: 'Simpan',
        playlistId: pl.id,
        self: pl.name,
        existing: allNames({ exceptPlaylist: pl.id })
      }),
    [allNames]
  );

  const deleteManualPlaylist = useCallback(
    async (pl) => {
      const ok = await askConfirm({
        title: 'Hapus playlist?',
        message: `Playlist "${pl.name}" akan dihapus.`,
        detail: 'File lagu di disk tidak dihapus.'
      });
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
    [playlistFilter, refreshPlaylists, showToast, askConfirm]
  );

  const addTrackToPlaylist = useCallback(
    async (pl, track) => {
      const res = await window.api.addToPlaylist(pl.id, [track.path]);
      if (res && res.ok) {
        refreshPlaylists(res);
        /* Kalau playlist itu sedang dibuka, segarkan daftar lagunya. */
        if (playlistFilter === pl.id) await loadPlaylistTracks(pl.id);
        showToast(`"${track.title}" masuk ke "${pl.name}"`);
      } else {
        showToast((res && res.error) || 'Gagal menambah lagu');
      }
    },
    [playlistFilter, loadPlaylistTracks, refreshPlaylists, showToast]
  );

  const removeFromPlaylist = useCallback(
    async (pl, track) => {
      const res = await window.api.removeFromPlaylist(pl.id, [track.path]);
      if (res && res.ok) {
        refreshPlaylists(res);
        setPlaylistIds((prev) => {
          const next = new Map(prev);
          next.set(pl.id, (prev.get(pl.id) || []).filter((id) => id !== track.id));
          return next;
        });
        showToast(`"${track.title}" dikeluarkan dari "${pl.name}"`, {
          label: 'Batalkan',
          onClick: async () => {
            const undo = await window.api.undoRemoveFromPlaylist(pl.id);
            if (undo && undo.ok) {
              refreshPlaylists(undo);
              await loadPlaylistTracks(pl.id);
              showToast(`"${track.title}" dikembalikan`);
            } else {
              showToast((undo && undo.error) || 'Gagal membatalkan');
            }
          }
        });
      } else {
        showToast((res && res.error) || 'Gagal mengeluarkan lagu');
      }
    },
    [refreshPlaylists, loadPlaylistTracks, showToast]
  );

  /* Geser lagu di playlist manual. Urutan di layar diubah langsung, lalu
   * disimpan; kalau gagal, isi playlist dimuat ulang dari main. */
  const moveInPlaylist = useCallback(
    async (playlistId, from, target, placement) => {
      if (!from || !target || from.id === target.id) return;
      setPlaylistIds((prev) => {
        const next = new Map(prev);
        next.set(playlistId, moveIdRelative(prev.get(playlistId) || [], from.id, target.id, placement));
        return next;
      });
      const res = await window.api.movePlaylistTrack(playlistId, from.path, target.path, placement);
      if (!res || !res.ok) {
        showToast((res && res.error) || 'Gagal menggeser lagu');
        loadPlaylistTracks(playlistId);
      }
    },
    [loadPlaylistTracks, showToast]
  );

  const newPlaylistWith = useCallback(
    (track) =>
      setNameDialog({
        kind: 'new-playlist-with-track',
        title: 'Playlist baru dari lagu ini',
        label: 'Nama playlist',
        initialValue: 'Playlist Baru',
        confirmLabel: 'Buat',
        track,
        self: '',
        existing: allNames()
      }),
    [allNames]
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

      const reason = playlistNameError(rawTrim, d.existing || [], d.self || '');
      if (reason) return reason;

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

  /* ---------------- pemutaran ---------------- */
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
    [resolveUrl, persist]
  );

  const togglePlay = useCallback(() => {
    const a = audioRef.current;
    if (!a || !current) return;
    if (a.paused) {
      wantPlayRef.current = true;
      a.play().catch(() => {});
    } else a.pause();
  }, [current]);

  const playTrack = useCallback(
    async (track, contextList, keepQueue = false) => {
      if (!track) return;
      if (!keepQueue) {
        const list = contextList && contextList.length ? contextList : tracks;
        const ids = list.map((t) => t.id);
        baseQueueRef.current = ids;
        setPlayQueue(shuffle ? shuffleIds(ids, track.id) : ids);
      }
      if (current && current.id === track.id) {
        togglePlay();
        return;
      }
      await loadTrack(track, true);
    },
    [tracks, shuffle, current, togglePlay, loadTrack]
  );

  /** Putar daftar dalam urutan acak (tombol "Acak"). */
  const playShuffled = useCallback(
    (list) => {
      if (!list || !list.length) return;
      const ids = list.map((t) => t.id);
      const order = shuffleIds(ids);
      baseQueueRef.current = ids;
      setShuffle(true);
      setPlayQueue(order);
      const first = list.find((t) => t.id === order[0]);
      if (current && current.id === first.id) {
        audioRef.current?.play().catch(() => {});
      } else {
        loadTrack(first, true);
      }
    },
    [current, loadTrack]
  );

  /* Selama tidak diacak, urutan asli = antrian (termasuk geser & tambah). */
  useEffect(() => {
    if (!shuffle) baseQueueRef.current = playQueue;
  }, [shuffle, playQueue]);

  /* ---- pulihkan sesi terakhir: lagu, posisi, dan antrian (dijeda) ---- */
  useEffect(() => {
    if (restoredRef.current) return;
    if (!hydrated || loading) return;
    restoredRef.current = true;
    setRestored(true);
    const t = lastTrackIdRef.current ? trackMap.get(lastTrackIdRef.current) : null;
    if (!t) return;
    const session = sessionRef.current;
    const { queue, base } = restoreQueue({
      saved: session.queue,
      savedBase: session.queueBase,
      currentId: t.id,
      known: trackMap,
      shuffle,
      fallback: tracks.map((x) => x.id)
    });
    baseQueueRef.current = base;
    setPlayQueue(queue);
    loadTrack(t, false, resumePosition(session.position, t.duration));
  }, [hydrated, loading, tracks, trackMap, shuffle, loadTrack]);

  /* Antrian disimpan setelah pemulihan selesai (sebelum itu masih kosong dan
   * akan menimpa antrian tersimpan). */
  useEffect(() => {
    if (!restored) return;
    persist({ queue: playQueue, queueBase: shuffle ? baseQueueRef.current : null });
  }, [restored, playQueue, shuffle, persist]);

  const nextTrack = useCallback(
    (dir = 1) => {
      if (!current || !playQueue.length) return null;
      const i = playQueue.indexOf(current.id);
      if (i === -1) return trackMap.get(playQueue[0]) || null;
      let n = i + dir;
      if (n >= playQueue.length || n < 0) {
        if (repeat !== 'all') return null;
        n = (n + playQueue.length) % playQueue.length;
      }
      return trackMap.get(playQueue[n]) || null;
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
      const t = nextTrack(1);
      if (t) playTrack(t, null, true);
    },
    [nextTrack, playTrack, repeat]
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
  }, [nextTrack, playTrack]);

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
    [current, goNext, goPrev]
  );

  /* ---- event <audio> ---- */
  const { consumeAtEnd } = sleep;
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return undefined;

    const savePosition = () => {
      if (!a.getAttribute('src')) return;
      savedPositionRef.current = a.currentTime;
      persist({ position: Math.round(a.currentTime * 10) / 10 });
    };
    const onTime = () => {
      setTime(a.currentTime);
      if (Math.abs(a.currentTime - savedPositionRef.current) >= 10) savePosition();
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
  }, [goNext, showToast, consumeAtEnd, persist]);

  useMediaSession({ audioRef, current, isPlaying, goNext, goPrev });

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    a.muted = muted;
    a.volume = volume;
  }, [volume, muted]);

  const seekTo = useCallback((seconds) => {
    const a = audioRef.current;
    if (!a || !Number.isFinite(seconds)) return;
    a.currentTime = Math.max(0, seconds);
    setTime(a.currentTime);
  }, []);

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

  const rescan = useCallback(() => {
    if (refreshFolder) runScan(refreshFolder);
  }, [refreshFolder, runScan]);

  /* ---- pintasan keyboard ---- */
  useEffect(() => {
    const onKey = (e) => {
      /* Dialog nama terbuka: jangan biarkan shortcut global ikut jalan. */
      if (nameDialog || confirmDialog) return;
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setView('search');
        document.getElementById('global-search')?.focus();
      } else if (e.ctrlKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        rescan();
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
  }, [nameDialog, confirmDialog, togglePlay, rescan, goNext, goPrev]);

  const toggleFav = useCallback((track) => {
    setFavorites((f) => (f.includes(track.id) ? f.filter((x) => x !== track.id) : [...f, track.id]));
  }, []);

  const revealTrack = useCallback((track) => {
    window.api.showItem(track.path);
  }, []);

  /* ---------------- antrian ---------------- */
  const playNext = useCallback(
    (track) => {
      if (!track) return;
      const cur = currentIdRef.current;
      setPlayQueue((q) => queueAfterPlayNext(q, cur, track.id));
      /* Ikut dicatat di urutan asli supaya tidak hilang saat acak dimatikan. */
      baseQueueRef.current = queueAfterPlayNext(baseQueueRef.current, cur, track.id);
      showToast(`"${track.title}" diputar berikutnya`);
    },
    [showToast]
  );

  const addToQueue = useCallback(
    (track) => {
      if (!track) return;
      setPlayQueue((q) => appendUnique(q, track.id));
      baseQueueRef.current = appendUnique(baseQueueRef.current, track.id);
      showToast(`"${track.title}" ditambahkan ke antrian`);
    },
    [showToast]
  );

  const moveInQueue = useCallback((sourceId, targetId) => {
    setPlayQueue((q) => reorderIds(q, sourceId, targetId));
  }, []);

  /* Acak hidup: lagu sekarang tetap di depan. Acak mati: kembali ke urutan asli
   * dan lanjut dari posisi lagu sekarang di urutan itu. */
  const toggleShuffle = useCallback(() => {
    const next = !shuffle;
    setShuffle(next);
    if (!playQueue.length) return;
    setPlayQueue(
      next
        ? shuffleIds(playQueue, currentIdRef.current)
        : unshuffledQueue(baseQueueRef.current, playQueue)
    );
  }, [shuffle, playQueue]);

  const openTrackMenu = useCallback((track, x, y) => {
    setCtxMenu({ open: true, x, y, track });
  }, []);

  const closeTrackMenu = useCallback(() => {
    setCtxMenu((m) => (m.open ? { ...m, open: false } : m));
  }, []);

  const ctxItems = useMemo(() => {
    const t = ctxMenu.track;
    if (!t) return [];
    /* Dibuka dari halaman playlist manual: tawarkan geser & keluarkan. */
    const openPl = view === 'library' && playlistFilter ? playlists.find((p) => p.id === playlistFilter) : null;
    const list = openPl ? filteredTracksRef.current : [];
    const i = openPl ? list.findIndex((x) => x.id === t.id) : -1;
    const playlistItems =
      openPl && i !== -1
        ? [
            { separator: true },
            {
              label: 'Pindah ke paling atas',
              disabled: i === 0,
              onSelect: () => moveInPlaylist(openPl.id, t, list[0], 'before')
            },
            { label: 'Naikkan', disabled: i === 0, onSelect: () => moveInPlaylist(openPl.id, t, list[i - 1], 'before') },
            {
              label: 'Turunkan',
              disabled: i === list.length - 1,
              onSelect: () => moveInPlaylist(openPl.id, t, list[i + 1], 'after')
            },
            {
              label: 'Pindah ke paling bawah',
              disabled: i === list.length - 1,
              onSelect: () => moveInPlaylist(openPl.id, t, list[list.length - 1], 'after')
            },
            { label: `Keluarkan dari "${openPl.name}"`, onSelect: () => removeFromPlaylist(openPl, t) }
          ]
        : [];
    return [
      { label: 'Putar sekarang', onSelect: () => playTrack(t, filteredTracksRef.current) },
      { label: 'Putar berikutnya', onSelect: () => playNext(t) },
      { label: 'Tambahkan ke antrian', onSelect: () => addToQueue(t) },
      { separator: true },
      { label: favSet.has(t.id) ? 'Batal suka' : 'Sukai', onSelect: () => toggleFav(t) },
      { separator: true },
      ...playlists.map((pl) => ({
        label: `Tambah ke "${pl.name}"`,
        onSelect: () => addTrackToPlaylist(pl, t)
      })),
      { label: 'Playlist baru dari lagu ini…', onSelect: () => newPlaylistWith(t) },
      ...playlistItems,
      { separator: true },
      { label: 'Buka di Explorer', onSelect: () => revealTrack(t) }
    ];
    /* Bergantung pada `ctxMenu` (objek baru tiap kali dibuka), bukan hanya
     * lagunya: posisi lagu di playlist dibaca dari ref saat menu dibuka, dan
     * bisa berubah walau lagunya sama (mis. setelah "Batalkan"). */
  }, [ctxMenu, view, playlistFilter, favSet, playTrack, playNext, addToQueue, toggleFav, revealTrack, playlists, addTrackToPlaylist, newPlaylistWith, moveInPlaylist, removeFromPlaylist]);

  /* Tombol Delete di halaman playlist manual. */
  const removeFromOpenPlaylist = useCallback(
    (track) => {
      const pl = playlists.find((p) => p.id === playlistFilter);
      if (pl) removeFromPlaylist(pl, track);
    },
    [playlists, playlistFilter, removeFromPlaylist]
  );

  /* Tarik-lepas di halaman playlist manual. */
  const reorderOpenPlaylist = useCallback(
    (from, target, placement) => {
      if (playlistFilter) moveInPlaylist(playlistFilter, from, target, placement);
    },
    [playlistFilter, moveInPlaylist]
  );

  /* ---------------- data turunan ---------------- */
  const favoriteTracks = useMemo(
    () => favorites.map((id) => trackMap.get(id)).filter(Boolean),
    [favorites, trackMap]
  );

  const albums = useMemo(() => {
    const map = new Map();
    for (const t of tracks) {
      const key = t.album || 'Unknown Album';
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: key,
          artist: t.albumArtist || t.artist,
          coverUrl: t.coverUrl,
          tracks: [],
          year: t.year
        });
      }
      const a = map.get(key);
      a.tracks.push(t);
      if (!a.coverUrl && t.coverUrl) a.coverUrl = t.coverUrl;
    }
    return [...map.values()].sort((a, b) => b.tracks.length - a.tracks.length);
  }, [tracks]);

  const artists = useMemo(() => {
    const map = new Map();
    for (const t of tracks) {
      const key = t.artist || 'Unknown Artist';
      if (!map.has(key)) map.set(key, { name: key, coverUrl: t.coverUrl, count: 0 });
      const a = map.get(key);
      a.count++;
      if (!a.coverUrl && t.coverUrl) a.coverUrl = t.coverUrl;
    }
    return [...map.values()].sort((a, b) => b.count - a.count);
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    if (playlistFilter) {
      /* Playlist manual punya urutan sendiri dan boleh lintas folder. */
      return (playlistIds.get(playlistFilter) || []).map((id) => trackMap.get(id)).filter(Boolean);
    }
    let list = tracks;
    if (favOnly) list = list.filter((t) => favSet.has(t.id));
    if (sourceFilter !== 'all') list = list.filter((t) => t.sourceId === sourceFilter);
    if (albumFilter !== 'all') list = list.filter((t) => (t.album || 'Unknown Album') === albumFilter);
    return sortTracks(list, sortMode, sortDir);
  }, [tracks, trackMap, albumFilter, sourceFilter, sortMode, sortDir, favOnly, favSet, playlistFilter, playlistIds]);

  filteredTracksRef.current = filteredTracks;

  /* Path folder dari playlist folder yang sedang dilihat. */
  const librarySubtitle = useMemo(() => {
    if (playlistFilter || sourceFilter === 'all') return '';
    return sources.find((s) => s.id === sourceFilter)?.path || '';
  }, [sourceFilter, sources, playlistFilter]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return {
      tracks: tracks.filter(
        (t) => lower(t.title).includes(q) || lower(t.artist).includes(q) || lower(t.album).includes(q)
      )
    };
  }, [query, tracks]);

  const recentlyAdded = useMemo(
    () => [...tracks].sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0)).slice(0, 10),
    [tracks]
  );

  const totalDuration = useMemo(() => tracks.reduce((s, t) => s + (t.duration || 0), 0), [tracks]);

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
    return repeat === 'all' ? [...after, ...queueTracks.slice(0, i)] : after;
  }, [queueTracks, current, repeat]);

  /* Props bersama semua tabel lagu. */
  const table = useMemo(
    () => ({
      currentId: current?.id,
      isPlaying,
      favorites: favSet,
      onToggleFav: toggleFav,
      onContextMenu: openTrackMenu
    }),
    [current, isPlaying, favSet, toggleFav, openTrackMenu]
  );

  const filter = { albumFilter, sourceFilter, favOnly, playlistFilter };

  const onSort = useCallback(
    (modeId) => {
      if (sortMode === modeId) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSortMode(modeId);
        setSortDir('asc');
      }
    },
    [sortMode]
  );

  /* ---------------- render ---------------- */
  const hasTracks = !loading && tracks.length > 0;

  return (
    <div className={`app ${lyricsOpen ? 'app--lyrics' : ''}`}>
      <audio ref={audioRef} preload="metadata" />

      <TitleBar
        canBack={view !== 'home'}
        onBack={() => go('home')}
        canRefresh={!!refreshFolder}
        onRefresh={rescan}
        theme={theme}
        onToggleTheme={() => setTheme((t) => nextTheme(t))}
        maximized={maximized}
      />

      <div className="body">
        <Sidebar
          view={view}
          filter={filter}
          favoriteCount={favoriteTracks.length}
          trackCount={tracks.length}
          sources={sources}
          playlists={playlists}
          albums={albums}
          onNavigate={go}
          onOpenSearch={openSearch}
          onShowFavorites={() => showLibrary({ fav: true })}
          onShowAll={() => showLibrary()}
          onOpenSource={(s) => showLibrary({ source: s.id })}
          onRenameSource={renameSource}
          onRemoveSource={removeSource}
          onRelocateSource={relocateSource}
          onAddFolder={addFolder}
          onOpenPlaylist={openPlaylist}
          onRenamePlaylist={renameManualPlaylist}
          onDeletePlaylist={deleteManualPlaylist}
          onCreatePlaylist={createManualPlaylist}
          onOpenAlbum={(key) => showLibrary({ album: key })}
        />

        <div className="main">
          <div
            className="main-scroll"
            ref={scrollRef}
            onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 12)}
          >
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

            {hasTracks && view === 'home' && (
              <HomeView
                tracks={tracks}
                albums={albums}
                artists={artists}
                totalDuration={totalDuration}
                recentlyAdded={recentlyAdded}
                favoriteTracks={favoriteTracks}
                table={table}
                onPlay={playTrack}
                onPlayShuffled={playShuffled}
                onOpenAlbum={(key) => showLibrary({ album: key })}
                onNavigate={go}
              />
            )}

            {hasTracks && view === 'search' && (
              <SearchView
                query={query}
                onQuery={setQuery}
                results={searchResults}
                artists={artists}
                table={table}
                scrollRoot={scrollRef}
                onPlay={playTrack}
                onSortShortcut={(mode, dir) => {
                  setSortMode(mode);
                  setSortDir(dir);
                  showLibrary();
                }}
              />
            )}

            {hasTracks && view === 'library' && (
              <LibraryView
                tracks={filteredTracks}
                filter={filter}
                albums={albums}
                sources={sources}
                playlists={playlists}
                subtitle={librarySubtitle}
                sortMode={sortMode}
                sortDir={sortDir}
                onSort={onSort}
                onClearAlbum={() => setAlbumFilter('all')}
                table={table}
                scrollRoot={scrollRef}
                onPlay={playTrack}
                onPlayShuffled={playShuffled}
                onReorder={playlistFilter ? reorderOpenPlaylist : undefined}
                onRemove={playlistFilter ? removeFromOpenPlaylist : undefined}
              />
            )}
          </div>

          {queueOpen && (
            <QueuePanel
              current={current}
              upNext={upNext}
              repeat={repeat}
              onMove={moveInQueue}
              onPlay={(t) => playTrack(t, null, true)}
              onClose={() => setQueueOpen(false)}
            />
          )}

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

      {lyricsOpen && (
        <LyricsPanel
          current={current}
          lyricState={lyricState}
          lyricLines={lyricLines}
          activeLyric={activeLyric}
          onSeek={seekTo}
          onClose={() => setLyricsOpen(false)}
        />
      )}

      <PlayerBar
        current={current}
        isPlaying={isPlaying}
        isFavorite={!!current && favSet.has(current.id)}
        onToggleFav={toggleFav}
        shuffle={shuffle}
        onToggleShuffle={toggleShuffle}
        repeat={repeat}
        onCycleRepeat={() => setRepeat((r) => REPEAT_NEXT[r] || 'off')}
        onPrev={goPrev}
        onNext={() => goNext(false)}
        onTogglePlay={togglePlay}
        time={time}
        duration={duration}
        onSeekPreview={setTime}
        onSeekCommit={(v) => {
          const a = audioRef.current;
          if (a && Number.isFinite(v)) a.currentTime = v;
        }}
        volume={volume}
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        onVolume={(v) => {
          setMuted(false);
          setVolume(v);
        }}
        queueOpen={queueOpen}
        onToggleQueue={() => setQueueOpen((q) => !q)}
        lyricsOpen={lyricsOpen}
        onToggleLyrics={() => setLyricsOpen((v) => !v)}
        sleep={sleep}
      />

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

      <ConfirmDialog
        open={!!confirmDialog}
        title={confirmDialog ? confirmDialog.title : ''}
        message={confirmDialog ? confirmDialog.message : ''}
        detail={confirmDialog ? confirmDialog.detail : ''}
        confirmLabel={confirmDialog?.confirmLabel || 'Hapus'}
        onConfirm={() => answerConfirm(true)}
        onCancel={() => answerConfirm(false)}
      />

      {toast && (
        <div className="toast" role="status">
          <span>{toast.msg}</span>
          {toast.action && (
            <button
              className="toast-action"
              onClick={() => {
                const { onClick } = toast.action;
                setToast(null);
                onClick();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
