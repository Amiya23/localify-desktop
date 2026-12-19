import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { IconMusic, IconFolder, IconSearch, IconClose } from './Icons.jsx';
import { sortTracks } from './sortTracks.mjs';
import { albumKeyOf, groupAlbums, recentlyAddedTracks } from './albums.mjs';
import { ContextMenu } from './ContextMenu.jsx';
import { moveIdRelative, remapIdList } from './queueOrder.mjs';
import { playlistNameError } from './playlistName.mjs';
import { nextTheme, resolveTheme } from './theme.mjs';
import { NameDialog } from './NameDialog.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import { createPersister } from './persist.mjs';
import { useSleepTimer } from './hooks/useSleepTimer.js';
import { useLyrics } from './hooks/useLyrics.js';
import { usePlayer } from './hooks/usePlayer.js';
import { TitleBar } from './components/TitleBar.jsx';
import { Sidebar } from './components/Sidebar.jsx';
import { QueuePanel } from './components/QueuePanel.jsx';
import { LyricsPanel } from './components/LyricsPanel.jsx';
import { PlayerBar } from './components/PlayerBar.jsx';
import { HomeView } from './views/HomeView.jsx';
import { SearchView } from './views/SearchView.jsx';
import { LibraryView } from './views/LibraryView.jsx';

const TOAST_MS = 2200;
const TOAST_ACTION_MS = 6000;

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

  /* ---------------- preferensi ---------------- */
  const [favorites, setFavorites] = useState([]);
  const [theme, setTheme] = useState('dark');
  const [hydrated, setHydrated] = useState(false);

  const audioRef = useRef(null);
  const scrollRef = useRef(null);
  const toastTimer = useRef(0);
  const filteredTracksRef = useRef([]);

  const [persister] = useState(() => createPersister((patch) => window.api.writeState(patch)));
  const persist = persister.persist;

  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const trackMap = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  /** `action`: { label, onClick } — tombol di toast (mis. "Batalkan"). */
  const showToast = useCallback((msg, action) => {
    setToast({ msg, action: action || null });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), action ? TOAST_ACTION_MS : TOAST_MS);
  }, []);

  const sleep = useSleepTimer({ audioRef, showToast });
  const {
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
    cycleRepeat,
    shuffle,
    upNext,
    hydrate: hydratePlayer,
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
  } = usePlayer({
    audioRef,
    tracks,
    trackMap,
    persist,
    showToast,
    consumeAtEnd: sleep.consumeAtEnd,
    hydrated,
    ready: !loading
  });
  const { lyricLines, lyricState, activeLyric } = useLyrics(current, time);

  /* ---------------- persistensi ---------------- */
  /* Simpan perubahan yang tertunda saat aplikasi keluar / halaman dimuat ulang. */
  useEffect(() => {
    const flushAll = () => {
      /* Posisi putar disimpan per 10 detik; yang terbaru ditulis saat keluar. */
      flushPosition();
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
  }, [persister, flushPosition]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (hydrated) persist({ theme });
  }, [theme, hydrated, persist]);

  useEffect(() => {
    if (!hydrated) return;
    persist({ favorites, folder, sortMode, sortDir });
  }, [hydrated, favorites, folder, sortMode, sortDir, persist]);

  useEffect(() => window.api.onWindowState((s) => setMaximized(!!s.maximized)), []);

  /* Pembaruan sudah diunduh: tawarkan pasang sekarang (kalau tidak, terpasang
   * sendiri saat aplikasi ditutup). Juga dicek sekali saat renderer dimuat. */
  useEffect(() => {
    const offer = (info) => {
      if (!info || !info.version) return;
      showToast(`Localify ${info.version} siap · terpasang saat aplikasi ditutup`, {
        label: 'Pasang sekarang',
        onClick: () => window.api.installUpdate()
      });
    };
    window.api.pendingUpdate().then(offer, () => {});
    return window.api.onUpdateReady(offer);
  }, [showToast]);

  /* ---------------- library ---------------- */
  const applyLibrary = useCallback(
    (res, notify, added) => {
      if (!res || !res.ok) return false;
      if (Array.isArray(res.tracks)) setTracks(res.tracks);
      if (Array.isArray(res.sources)) setSources(res.sources);
      if (Array.isArray(res.playlists)) setPlaylists(res.playlists);
      /* Lagu yang di-rename / foldernya dipindah mendapat id baru; main sudah
       * memperbarui state.json, di sini state di memori ikut disesuaikan. */
      const moved = res.moved && typeof res.moved === 'object' ? res.moved : null;
      if (moved && Object.keys(moved).length) setFavorites((f) => remapIdList(f, moved));
      applyLibraryUpdate(res.tracks, moved);
      if (notify) {
        if (added) showToast(`Playlist "${added.name}" ditambahkan · ${added.count} lagu`);
        else showToast(`${(res.tracks || []).length} lagu dimuat`);
      }
      return true;
    },
    [showToast, applyLibraryUpdate]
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
        hydratePlayer(st);
        if (typeof st.folder === 'string' && st.folder) setFolder(st.folder);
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
  }, [nameDialog, confirmDialog, togglePlay, rescan, goNext, goPrev, setVolume]);

  const toggleFav = useCallback((track) => {
    setFavorites((f) => (f.includes(track.id) ? f.filter((x) => x !== track.id) : [...f, track.id]));
  }, []);

  const revealTrack = useCallback((track) => {
    window.api.showItem(track.path);
  }, []);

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

  const albums = useMemo(() => groupAlbums(tracks), [tracks]);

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
    if (albumFilter !== 'all') list = list.filter((t) => albumKeyOf(t) === albumFilter);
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

  const recentlyAdded = useMemo(() => recentlyAddedTracks(tracks), [tracks]);

  const totalDuration = useMemo(() => tracks.reduce((s, t) => s + (t.duration || 0), 0), [tracks]);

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
        onCycleRepeat={cycleRepeat}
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
