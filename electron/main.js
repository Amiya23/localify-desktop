'use strict';
const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  nativeImage,
  dialog,
  shell,
  Menu,
  Tray
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');

const { buildTrayMenuTemplate, buildTrayTooltip, normalizePlayback } = require('./trayMenu.js');
const { AUMID, updateThumbar, isExpectedSkip } = require('./thumbar.js');
const {
  addOrUpdateSource,
  removeSourceById,
  renameSource,
  flattenTracks,
  migrateCache,
  buildCache,
  serializePlaylists,
  sourceIdFor,
  sourceStats,
  hydrateCache
} = require('./library');
const {
  createPlaylist,
  addTracksToPlaylist,
  removeTracksFromPlaylist,
  movePlaylistTrack,
  remapPlaylistPaths,
  playlistTrackIds,
  removePlaylist
} = require('./playlists');
const { matchMovedTracks, idMapOf, pathMapOf, remapStateIds } = require('./relink');
const { mergeState } = require('./stateMerge');
const { lrcCandidates } = require('./lrc');
const { isInsideAnyRoot, pathKey } = require('./mediaScope');
const { createMediaHandler, mediaUrlFor } = require('./mediaProtocol');
const { scanFolder, pruneCovers, trackIdFor } = require('./scanner');
const { createFolderWatcher } = require('./watcher');
const { createJsonStore } = require('./jsonStore');
const { APP_SCHEME, APP_URL, createAppHandler } = require('./appProtocol');
const { updatesEnabled, createUpdater } = require('./updater');

/* ------------------------------------------------------------------ *
 * Lokasi & konfigurasi
 * ------------------------------------------------------------------ */
/* `npm run dev` menjalankan Vite dev server dan memberi URL-nya lewat env.
 * Hanya dihormati di build pengembangan, tidak pernah di aplikasi terpaket. */
const DEV_URL = !app.isPackaged && process.env.LOCALIFY_DEV_URL ? process.env.LOCALIFY_DEV_URL : null;

/* Mode dev memakai folder data sendiri supaya kode yang sedang dikerjakan
 * tidak menyentuh library asli di %APPDATA%\localify-desktop. Harus diset
 * sebelum getPath('userData') pertama. --user-data-dir tetap menang. */
if (DEV_URL && !app.commandLine.hasSwitch('user-data-dir')) {
  app.setPath('userData', path.join(app.getPath('appData'), 'localify-desktop-dev'));
}

const USER_DATA = app.getPath('userData');
const COVER_CACHE = path.join(USER_DATA, 'covers');
const STATE_FILE = path.join(USER_DATA, 'state.json');
const LIBRARY_FILE = path.join(USER_DATA, 'library.json');
/* Playlist manual disimpan terpisah: tiap edit playlist cukup menulis berkas
 * kecil ini, bukan seluruh cache metadata library. */
const PLAYLISTS_FILE = path.join(USER_DATA, 'playlists.json');
const DIST_DIR = path.join(__dirname, '..', 'dist');
const ICON_PATH = path.join(__dirname, '..', 'build', 'icon.ico');
const THUMBAR_DIR = path.join(__dirname, '..', 'build', 'thumbar');

/* Suite e2e memindai folder sementara langsung lewat window.api tanpa dialog.
 * Switch ini hanya bisa diberikan oleh yang menjalankan proses (bukan
 * renderer), jadi tidak membuka jalur baru bagi halaman yang disusupi. */
const ALLOW_ANY_SCAN_ROOT = app.commandLine.hasSwitch('allow-any-scan-root');
/* Cek pembaruan dimatikan untuk suite e2e (juga yang memakai build terpaket). */
const UPDATE_CHECK_DELAY = 15 * 1000;
const UPDATE_CHECK_EVERY = 6 * 60 * 60 * 1000;

const MAX_PLAYLIST_NAME = 60;

function appendLog(fileName, message) {
  try {
    fs.appendFileSync(
      path.join(USER_DATA, fileName),
      `[${new Date().toISOString()}] ${message}\n`,
      'utf8'
    );
  } catch {
    /* tidak bisa menulis log pun tidak boleh melempar */
  }
}

const logError = (message) => appendLog('error.log', message);

const stateStore = createJsonStore(STATE_FILE, { pretty: true, onEvent: logError });
const libraryStore = createJsonStore(LIBRARY_FILE, { onEvent: logError });
const playlistsStore = createJsonStore(PLAYLISTS_FILE, { pretty: true, onEvent: logError });

/* ------------------------------------------------------------------ *
 * State proses utama
 * ------------------------------------------------------------------ */
let mainWindow = null;
let tray = null;
let appIsQuitting = false;
let quitPrepared = false;
let trayPlayback = { title: '', artist: '', isPlaying: false };

/** Daftar folder yang sudah dipindai. Setiap folder = satu playlist. */
let sources = [];
/** Playlist manual: pilihan lagu lintas folder. */
let playlists = [];
let libraryLoaded = false;

/** Folder yang dipilih user lewat dialog (pathKey) — syarat sebelum dipindai. */
const approvedRoots = new Set();
/** Snapshot pengeluaran lagu terakhir dari playlist manual (untuk "Batalkan"). */
let lastRemoval = null;

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

/** Folder library yang terdaftar — dipakai sebagai batas akses lm:// dan IPC. */
function libraryRoots() {
  return sources.map((s) => s && s.path).filter((p) => typeof p === 'string' && p);
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/* ------------------------------------------------------------------ *
 * Protokol
 * ------------------------------------------------------------------ */
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  },
  {
    scheme: 'lm',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      /* Chromium baru menegakkan CORS untuk skema kustom: tanpa ini fetch()
       * dari renderer gagal "Failed to fetch" walau <audio>/<img> tetap jalan. */
      corsEnabled: true,
      stream: true
      /* bypassCSP sengaja TIDAK dipakai: CSP di index.html sudah mengizinkan lm:. */
    }
  }
]);

const handleMedia = createMediaHandler({ getRoots: libraryRoots, userData: USER_DATA });
const handleApp = createAppHandler(DIST_DIR);

/* ------------------------------------------------------------------ *
 * Persistensi
 * ------------------------------------------------------------------ */
async function readState() {
  try {
    const { data } = await stateStore.read();
    return isPlainObject(data) ? data : {};
  } catch {
    return {};
  }
}

/**
 * Gabungkan sebagian state ke disk. Atomik terhadap penulis lain karena
 * baca-gabung-tulis berjalan di antrean store yang sama.
 */
async function updateState(patch) {
  if (!isPlainObject(patch)) return false;
  try {
    await stateStore.update((current) => mergeState(current, patch));
    return true;
  } catch (err) {
    logError(`gagal menyimpan state: ${err && err.message}`);
    return false;
  }
}

/** Simpan library. Snapshot diambil SEKARANG, penulisan diantrekan. */
function saveCache() {
  const snapshot = buildCache(sources, playlists);
  return libraryStore.write(snapshot).then(
    () => true,
    (err) => {
      logError(`gagal menyimpan library: ${err && err.message}`);
      return false;
    }
  );
}

/** Simpan playlist manual saja (berkas kecil). */
function savePlaylists() {
  return playlistsStore.write({ version: 1, playlists: serializePlaylists(playlists) }).then(
    () => true,
    (err) => {
      logError(`gagal menyimpan playlist: ${err && err.message}`);
      return false;
    }
  );
}

/**
 * Playlist dari playlists.json; kalau belum ada (versi lama), ambil dari
 * library.json lalu pindahkan ke berkas sendiri.
 */
async function loadPlaylists(fromCache) {
  let res = null;
  try {
    res = await playlistsStore.read();
  } catch {
    res = null;
  }
  if (res && res.data && Array.isArray(res.data.playlists)) {
    return hydrateCache({ playlists: res.data.playlists }).playlists;
  }
  const list = Array.isArray(fromCache) ? fromCache : [];
  if (!res || res.status === 'missing') {
    playlists = list;
    await savePlaylists();
  }
  return list;
}

async function loadCache() {
  let parsed = null;
  try {
    parsed = (await libraryStore.read()).data;
  } catch {
    /* belum ada cache */
  }
  const legacyRoot = parsed && parsed.version !== 2 ? await readState() : null;
  const migrated = migrateCache(parsed, legacyRoot && legacyRoot.folder);
  /* Map -> array, kalau tidak semua playlist tampil 0 lagu setelah restart. */
  return hydrateCache(migrated);
}

/* ------------------------------------------------------------------ *
 * Data untuk renderer
 * ------------------------------------------------------------------ */
/** Semua lagu, plus URL cover lewat lm:// (bukan path mentah / file://). */
function publicTracks(list = flattenTracks(sources)) {
  for (const t of list) t.coverUrl = t.cover ? mediaUrlFor(t.cover) : null;
  return list;
}

function trackIndex() {
  const list = flattenTracks(sources);
  const byPath = new Map();
  const byId = new Map();
  for (const t of list) {
    byPath.set(String(t.path).toLowerCase(), t);
    byId.set(t.id, t);
  }
  return { list, byPath, byId };
}

function publicSources() {
  return sources.map((s) => {
    const stats = sourceStats(s);
    return {
      id: s.id,
      name: s.name,
      path: s.path,
      addedAt: s.addedAt,
      /* Folder dipindah/dihapus di luar aplikasi: tawarkan "Cari lokasi baru". */
      missing: !fs.existsSync(s.path),
      count: stats.count,
      totalSeconds: stats.totalSeconds
    };
  });
}

/** Playlist manual dengan jumlah lagu yang benar-benar masih ada di disk. */
function publicPlaylists() {
  const { byPath, byId } = trackIndex();
  return playlists.map((p) => {
    const ids = playlistTrackIds(p, byPath);
    let totalSeconds = 0;
    for (const id of ids) {
      const d = Number(byId.get(id)?.duration);
      if (d > 0) totalSeconds += d;
    }
    return {
      id: p.id,
      name: p.name,
      kind: p.kind || 'manual',
      createdAt: p.createdAt,
      count: ids.length,
      totalSeconds
    };
  });
}

/* ------------------------------------------------------------------ *
 * Nama playlist
 * ------------------------------------------------------------------ */
/**
 * Validasi nama di main process. Renderer sudah memvalidasi, tapi kanal IPC
 * juga harus menolak nama kosong/terlalu panjang/bentrok supaya tidak ada
 * jalur yang menyimpan nama diam-diam terpotong. Nama dipakai bersama oleh
 * playlist folder dan manual (satu sidebar), jadi bentrok dicek lintas jenis.
 */
function checkPlaylistName(raw, ignore = {}) {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) return { error: 'Nama tidak boleh kosong' };
  if (name.length > MAX_PLAYLIST_NAME) {
    return { error: `Nama maksimal ${MAX_PLAYLIST_NAME} karakter` };
  }
  const key = name.toLowerCase();
  const clash =
    sources.some((s) => s.id !== ignore.sourceId && String(s.name).toLowerCase() === key) ||
    playlists.some((p) => p.id !== ignore.playlistId && String(p.name).toLowerCase() === key);
  if (clash) return { error: 'Nama sudah dipakai playlist lain' };
  return { name };
}

/* ------------------------------------------------------------------ *
 * Pemindaian (diantrekan) + pengawas folder + pembersihan cover
 * ------------------------------------------------------------------ */
const watcher = createFolderWatcher({
  onChange: (root) => sendToRenderer('library:changed', root)
});

let scanChain = Promise.resolve();
/** Scan yang sudah antre tapi belum mulai, per folder (pathKey). */
const pendingScans = new Map();
let scansRunning = 0;
/* Urutan operasi: scan yang diantrekan SEBELUM folder-nya dihapus tidak boleh
 * menghidupkan kembali playlist itu setelah selesai. */
let opSeq = 0;
const removedAtSeq = new Map();

function isApprovedRoot(root) {
  if (ALLOW_ANY_SCAN_ROOT) return true;
  const key = pathKey(root);
  return approvedRoots.has(key) || sources.some((s) => pathKey(s.path) === key);
}

async function scanIntoSource(root, name, seq) {
  const id = sourceIdFor(root);
  const existing = sources.find((s) => s.id === id);
  const cached = existing && Array.isArray(existing.tracks)
    ? Object.fromEntries(existing.tracks.map((t) => [t.path, t]))
    : {};

  const { tracks } = await scanFolder(root, {
    coverDir: COVER_CACHE,
    cached,
    onProgress: (p) => sendToRenderer('library:progress', p)
  });

  if ((removedAtSeq.get(id) || 0) > seq) {
    throw new Error('Playlist dihapus saat sedang dipindai');
  }

  /* Scanner mengembalikan objek cache yang sama untuk file yang tidak
   * berubah. Semua sama => tidak ada yang perlu ditulis (scan latar saat
   * start tidak menulis ulang library.json tiap kali aplikasi dibuka). */
  const oldTracks = existing && Array.isArray(existing.tracks) ? existing.tracks : null;
  const unchanged =
    !!oldTracks &&
    name === undefined &&
    oldTracks.length === tracks.length &&
    tracks.every((t) => cached[t.path] === t);

  const applied = addOrUpdateSource(sources, { path: root, name });
  sources = applied.sources;
  const target = sources.find((s) => s.id === applied.source.id);
  if (target) target.tracks = tracks;

  /* File yang di-rename / dipindah antar subfolder mendapat id baru. */
  const moved = unchanged ? {} : await relinkMoved(oldTracks || [], tracks);

  if (!unchanged) await saveCache();
  watcher.watch(root);
  schedulePrune();
  return { source: applied.source, moved };
}

/**
 * Sambungkan lagu lama ke lagu baru: playlist manual (di sini) dan
 * favorit/antrian di state.json. Renderer juga menerima peta yang sama untuk
 * memperbarui state di memorinya.
 * @returns {Promise<Record<string,string>>} id lama -> id baru
 */
async function relinkMoved(oldTracks, newTracks, roots) {
  const matches = matchMovedTracks(oldTracks, newTracks, roots);
  if (!matches.size) return {};
  const pathMap = pathMapOf(oldTracks, matches);
  /* Lagu yang sama: waktu masuk library tetap yang lama. */
  for (const o of oldTracks) {
    const n = matches.get(o.id);
    if (n && o.addedAt) n.addedAt = o.addedAt;
  }
  const before = playlists;
  playlists = playlists.map((p) => remapPlaylistPaths(p, pathMap));
  if (playlists.some((p, i) => p !== before[i])) await savePlaylists();
  const idMap = idMapOf(matches);
  try {
    await stateStore.update((current) => remapStateIds(current, idMap));
  } catch (err) {
    logError(`gagal memperbarui favorit setelah lagu dipindah: ${err && err.message}`);
  }
  return idMap;
}

/**
 * Folder playlist dipindah ke lokasi lain: pindai lokasi baru, pertahankan
 * nama dan urutan playlist-nya, lalu sambungkan lagu lama ke lagu baru
 * lewat path relatif. Metadata yang tidak berubah diambil dari cache.
 */
async function relocateIntoSource(sourceId, newRoot) {
  const old = sources.find((s) => s.id === sourceId);
  if (!old) throw new Error('Playlist tidak ditemukan');
  const newId = sourceIdFor(newRoot);
  if (newId !== old.id && sources.some((s) => s.id === newId)) {
    throw new Error('Folder itu sudah ada di library');
  }

  const oldTracks = Array.isArray(old.tracks) ? old.tracks : [];
  const cached = {};
  for (const t of oldTracks) {
    const rel = path.relative(old.path, t.path);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) continue;
    const moved = path.join(newRoot, rel);
    cached[moved] = { ...t, id: trackIdFor(moved), path: moved, fileName: path.basename(moved) };
  }

  const { tracks } = await scanFolder(newRoot, {
    coverDir: COVER_CACHE,
    cached,
    onProgress: (p) => sendToRenderer('library:progress', p)
  });

  if (!sources.some((s) => s.id === sourceId)) throw new Error('Playlist dihapus saat sedang dipindai');

  const moved = await relinkMoved(oldTracks, tracks, { oldRoot: old.path, newRoot });
  const replacement = { ...old, id: newId, path: newRoot, tracks };
  sources = sources.map((s) => (s.id === sourceId ? replacement : s));

  watcher.unwatch(old.path);
  approvedRoots.delete(pathKey(old.path));
  await saveCache();
  watcher.watch(newRoot);
  schedulePrune();
  return { source: replacement, moved };
}

/**
 * Antrekan scan. Scan kedua untuk folder yang sama selagi yang pertama belum
 * mulai memakai hasil yang sama; selagi sudah berjalan, diantrekan lagi
 * (file bisa berubah di tengah scan). Dulu permintaan kedua langsung ditolak
 * "Scan sedang berjalan", sehingga refresh dari watcher bisa hilang.
 */
function enqueueScan(root, name) {
  const key = pathKey(root);
  if (name === undefined && pendingScans.has(key)) return pendingScans.get(key);
  const seq = ++opSeq;
  const job = scanChain.then(async () => {
    if (pendingScans.get(key) === job) pendingScans.delete(key);
    scansRunning++;
    try {
      return await scanIntoSource(root, name, seq);
    } finally {
      scansRunning--;
    }
  });
  pendingScans.set(key, job);
  scanChain = job.catch(() => {});
  return job;
}

let pruneTimer = null;
function schedulePrune(delay = 10000) {
  if (pruneTimer) clearTimeout(pruneTimer);
  pruneTimer = setTimeout(runPrune, delay);
}

async function runPrune() {
  pruneTimer = null;
  /* Jangan hapus cover selagi ada scan: cover barunya belum tercatat di sources. */
  if (scansRunning || pendingScans.size) {
    schedulePrune();
    return;
  }
  const refs = [];
  for (const s of sources) {
    for (const t of Array.isArray(s.tracks) ? s.tracks : []) if (t && t.cover) refs.push(t.cover);
  }
  try {
    await pruneCovers(COVER_CACHE, refs);
  } catch (err) {
    logError(`gagal membersihkan cover: ${err && err.message}`);
  }
}

/* ------------------------------------------------------------------ *
 * Tray & thumbar
 * ------------------------------------------------------------------ */
function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function sendTrayCommand(command) {
  sendToRenderer('tray:command', command);
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setToolTip(buildTrayTooltip(trayPlayback));
  const actions = {
    open: restoreMainWindow,
    toggle: () => sendTrayCommand('toggle-playback'),
    next: () => sendTrayCommand('next-track'),
    quit: () => app.quit()
  };
  tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenuTemplate(trayPlayback, actions)));
}

function createTray() {
  if (tray) return;
  tray = new Tray(ICON_PATH);
  tray.on('click', restoreMainWindow);
  updateTrayMenu();
}

/* Terapkan thumbar. setThumbarButtons mengembalikan false tanpa melempar
   error, jadi kegagalan dicatat sekali agar tidak senyap. */
let thumbarFailureLogged = false;
function applyThumbar() {
  const result = updateThumbar(
    mainWindow,
    THUMBAR_DIR,
    trayPlayback,
    null,
    (file) => nativeImage.createFromPath(file)
  );
  if (result.ok) thumbarFailureLogged = false;
  if (!result.ok && !isExpectedSkip(result) && !thumbarFailureLogged) {
    thumbarFailureLogged = true;
    appendLog('thumbar.log', `thumbar gagal: ${result.reason}`);
  }
  return result;
}

/* ------------------------------------------------------------------ *
 * Window
 * ------------------------------------------------------------------ */
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 940,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: '#0B0B0B',
    title: 'Localify',
    icon: ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      /* Preload hanya memakai contextBridge/ipcRenderer, jadi renderer bisa
       * dikurung penuh di sandbox Chromium. */
      sandbox: true,
      webviewTag: false,
      spellcheck: false
    }
  });

  mainWindow.loadURL(DEV_URL || APP_URL);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    /* Toolbar baru bisa dipasang setelah window punya tombol taskbar. */
    applyThumbar();
    createTray();
    startUpdateChecks();
  });

  /* Setelah hide (tutup ke tray) Electron membuang status toolbar; pasang lagi
     setiap kali window tampil kembali. */
  mainWindow.on('show', () => applyThumbar());

  mainWindow.on('maximize', () => sendToRenderer('window:state', { maximized: true }));
  mainWindow.on('unmaximize', () => sendToRenderer('window:state', { maximized: false }));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    /* Hanya http/https yang dibuka di browser luar; skema lain diabaikan. */
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  /* Jendela ini hanya boleh menampilkan aplikasi sendiri. Tanpa ini, satu
   * navigasi (mis. location.href = 'https://...') membuat halaman asing dimuat
   * lengkap dengan preload yang masih aktif. */
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const current = mainWindow.webContents.getURL();
    if (url !== current) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.webContents.on('will-attach-webview', (event) => event.preventDefault());

  /* Tolak semua permintaan izin (kamera, mikrofon, lokasi, notifikasi, ...).
   * Dua handler: "check" dipakai untuk API yang bertanya lebih dulu tanpa
   * memunculkan prompt. */
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
  mainWindow.webContents.session.setPermissionCheckHandler(() => false);

  mainWindow.on('close', (event) => {
    if (!appIsQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.on('did-finish-load', () => {
    sendToRenderer('tray:command', 'sync-request');
  });
}

/* ------------------------------------------------------------------ *
 * IPC: window, tray
 * ------------------------------------------------------------------ */
ipcMain.on('tray:playback-state', (_event, payload) => {
  if (!isPlainObject(payload)) return;
  trayPlayback = normalizePlayback(payload);
  updateTrayMenu();
  applyThumbar();
});

ipcMain.on('tray:command-result', (_event, payload) => {
  if (payload?.command === 'toggle-playback' && typeof payload.isPlaying === 'boolean') {
    trayPlayback.isPlaying = payload.isPlaying;
    updateTrayMenu();
    applyThumbar();
  }
});

ipcMain.on('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
});
ipcMain.on('window:minimize', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});
ipcMain.on('window:toggleMaximize', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

/* ------------------------------------------------------------------ *
 * IPC: library
 * ------------------------------------------------------------------ */
ipcMain.handle('dialog:pickFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih folder musik',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return null;
  const picked = res.filePaths[0];
  approvedRoots.add(pathKey(picked));
  return picked;
});

ipcMain.handle('library:scan', async (_e, root, name) => {
  if (typeof root !== 'string' || !root.trim()) return { ok: false, error: 'Folder kosong' };
  if (!isApprovedRoot(root)) {
    return { ok: false, error: 'Folder belum dipilih lewat dialog "Tambah folder"' };
  }
  let stat;
  try {
    stat = await fsp.stat(root);
  } catch {
    return { ok: false, error: 'Folder tidak ditemukan' };
  }
  if (!stat.isDirectory()) return { ok: false, error: 'Path itu bukan folder' };

  /* Nama eksplisit divalidasi sama seperti create/rename. Tanpa nama, nama
   * diturunkan dari folder (boleh > 60 karakter, tidak dipotong). */
  let wanted;
  if (typeof name === 'string' && name.trim()) {
    const checked = checkPlaylistName(name, { sourceId: sourceIdFor(root) });
    if (checked.error) return { ok: false, error: checked.error };
    wanted = checked.name;
  }

  try {
    const { source, moved } = await enqueueScan(root, wanted);
    return {
      ok: true,
      root,
      source: { id: source.id, name: source.name, path: source.path },
      moved,
      sources: publicSources(),
      /* Jumlah lagu playlist manual ikut berubah saat isi folder berubah. */
      playlists: publicPlaylists(),
      tracks: publicTracks()
    };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Gagal memindai folder' };
  }
});

/* Muat cache dari disk sekali saat renderer siap (tanpa memindai ulang).
   `hasCache` membedakan "belum pernah pakai app ini" (boleh migrasi folder
   lama) dari "library sudah ada tapi kosong" (playlist memang sudah dihapus). */
ipcMain.handle('library:load', async () => {
  const hasCache = fs.existsSync(LIBRARY_FILE);
  if (!libraryLoaded) {
    libraryLoaded = true;
    const cache = await loadCache();
    sources = cache.sources || [];
    playlists = await loadPlaylists(cache.playlists);
    for (const s of sources) {
      if (s.path) watcher.watch(s.path);
    }
    if (!hasCache) {
      /* Migrasi dari versi lama yang hanya mengenal satu folder di state.json:
       * folder itu dulu dipilih user sendiri, jadi boleh dipindai. */
      const st = await readState();
      if (typeof st.folder === 'string' && st.folder) approvedRoots.add(pathKey(st.folder));
    }
    schedulePrune(30000);
  }
  return {
    ok: true,
    hasCache,
    sources: publicSources(),
    playlists: publicPlaylists(),
    tracks: publicTracks()
  };
});

ipcMain.handle('library:removeSource', async (_e, id) => {
  const target = sources.find((s) => s.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan' };
  watcher.unwatch(target.path);
  removedAtSeq.set(id, ++opSeq);
  approvedRoots.delete(pathKey(target.path));
  sources = removeSourceById(sources, id);
  await saveCache();
  schedulePrune();
  return { ok: true, sources: publicSources(), playlists: publicPlaylists(), tracks: publicTracks() };
});

ipcMain.handle('library:relocateSource', async (_e, id, newRoot) => {
  if (!sources.some((s) => s.id === id)) return { ok: false, error: 'Playlist tidak ditemukan' };
  if (typeof newRoot !== 'string' || !newRoot.trim()) return { ok: false, error: 'Folder kosong' };
  if (!isApprovedRoot(newRoot)) {
    return { ok: false, error: 'Folder belum dipilih lewat dialog' };
  }
  try {
    const stat = await fsp.stat(newRoot);
    if (!stat.isDirectory()) return { ok: false, error: 'Path itu bukan folder' };
  } catch {
    return { ok: false, error: 'Folder tidak ditemukan' };
  }
  try {
    /* Lewat antrean scan yang sama supaya tidak bertabrakan dengan scan lain. */
    const seq = ++opSeq;
    const job = scanChain.then(async () => {
      scansRunning++;
      try {
        if ((removedAtSeq.get(id) || 0) > seq) throw new Error('Playlist dihapus');
        return await relocateIntoSource(id, newRoot);
      } finally {
        scansRunning--;
      }
    });
    scanChain = job.catch(() => {});
    const { source, moved } = await job;
    return {
      ok: true,
      source: { id: source.id, name: source.name, path: source.path },
      previousId: id,
      moved,
      linked: Object.keys(moved).length,
      sources: publicSources(),
      playlists: publicPlaylists(),
      tracks: publicTracks()
    };
  } catch (err) {
    return { ok: false, error: (err && err.message) || 'Gagal memindahkan folder' };
  }
});

ipcMain.handle('library:renameSource', async (_e, id, name) => {
  if (!sources.some((s) => s.id === id)) {
    return { ok: false, error: 'Playlist tidak ditemukan' };
  }
  const checked = checkPlaylistName(name, { sourceId: id });
  if (checked.error) return { ok: false, error: checked.error };
  sources = renameSource(sources, id, checked.name);
  await saveCache();
  return { ok: true, sources: publicSources(), name: checked.name };
});

/* ------------------------------------------------------------------ *
 * IPC: playlist manual
 * ------------------------------------------------------------------ */
ipcMain.handle('playlist:create', async (_e, name) => {
  const checked = checkPlaylistName(name);
  if (checked.error) return { ok: false, error: checked.error };
  const created = createPlaylist(checked.name, playlists);
  playlists = [...playlists, created];
  await savePlaylists();
  return { ok: true, playlists: publicPlaylists(), created: { id: created.id, name: created.name } };
});

ipcMain.handle('playlist:rename', async (_e, id, name) => {
  if (!playlists.some((p) => p.id === id)) {
    return { ok: false, error: 'Playlist tidak ditemukan' };
  }
  const checked = checkPlaylistName(name, { playlistId: id });
  if (checked.error) return { ok: false, error: checked.error };
  playlists = playlists.map((p) => (p.id === id ? { ...p, name: checked.name } : p));
  await savePlaylists();
  return { ok: true, playlists: publicPlaylists(), name: checked.name };
});

ipcMain.handle('playlist:delete', async (_e, id) => {
  playlists = removePlaylist(playlists, id);
  await savePlaylists();
  return { ok: true, playlists: publicPlaylists() };
});

ipcMain.handle('playlist:addTracks', async (_e, id, paths) => {
  const target = playlists.find((p) => p.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan' };
  const roots = libraryRoots();
  const list = (Array.isArray(paths) ? paths : [paths]).filter(
    (p) => typeof p === 'string' && isInsideAnyRoot(p, roots)
  );
  if (!list.length) return { ok: false, error: 'Lagu tidak ada di library' };
  playlists = playlists.map((p) => (p.id === id ? addTracksToPlaylist(p, list) : p));
  await savePlaylists();
  return { ok: true, playlists: publicPlaylists() };
});

ipcMain.handle('playlist:removeTracks', async (_e, id, paths) => {
  const target = playlists.find((p) => p.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan' };
  const list = (Array.isArray(paths) ? paths : [paths]).filter((p) => typeof p === 'string' && p);
  if (!list.length) return { ok: false, error: 'Tidak ada lagu yang dipilih' };
  const next = removeTracksFromPlaylist(target, list);
  const removed = target.paths.length - next.paths.length;
  playlists = playlists.map((p) => (p.id === id ? next : p));
  if (removed) {
    /* Simpan isi sebelumnya untuk tombol "Batalkan" di toast. */
    lastRemoval = { playlistId: id, before: target.paths.slice(), after: next.paths.slice() };
    await savePlaylists();
  }
  return { ok: true, removed, playlists: publicPlaylists() };
});

/* Batalkan pengeluaran terakhir — hanya kalau playlist belum berubah lagi
   sejak itu, supaya tidak menimpa edit yang lebih baru. Renderer tidak bisa
   mengirim path sembarang lewat sini: isinya diambil dari snapshot main. */
ipcMain.handle('playlist:undoRemove', async (_e, id) => {
  const target = playlists.find((p) => p.id === id);
  if (!target || !lastRemoval || lastRemoval.playlistId !== id) {
    return { ok: false, error: 'Tidak ada yang bisa dibatalkan' };
  }
  const same =
    target.paths.length === lastRemoval.after.length &&
    target.paths.every((p, i) => p === lastRemoval.after[i]);
  if (!same) return { ok: false, error: 'Playlist sudah berubah sejak itu' };
  const restored = lastRemoval.before;
  lastRemoval = null;
  playlists = playlists.map((p) => (p.id === id ? { ...p, paths: restored } : p));
  await savePlaylists();
  return { ok: true, playlists: publicPlaylists() };
});

ipcMain.handle('playlist:moveTrack', async (_e, id, fromPath, targetPath, placement) => {
  const target = playlists.find((p) => p.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan' };
  if (typeof fromPath !== 'string' || typeof targetPath !== 'string') {
    return { ok: false, error: 'Lagu tidak valid' };
  }
  const next = movePlaylistTrack(target, fromPath, targetPath, placement === 'after' ? 'after' : 'before');
  if (next !== target) {
    playlists = playlists.map((p) => (p.id === id ? next : p));
    await savePlaylists();
  }
  return { ok: true, moved: next !== target, playlists: publicPlaylists() };
});

/** Isi playlist manual sebagai daftar track lengkap, URUT sesuai playlist. */
ipcMain.handle('playlist:tracks', async (_e, id) => {
  const target = playlists.find((p) => p.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan', tracks: [] };
  const { byPath, byId } = trackIndex();
  const ordered = playlistTrackIds(target, byPath)
    .map((trackId) => byId.get(trackId))
    .filter(Boolean);
  return { ok: true, tracks: publicTracks(ordered) };
});

/* ------------------------------------------------------------------ *
 * IPC: state, media, lain-lain
 * ------------------------------------------------------------------ */
ipcMain.handle('state:read', async () => readState());
/* Keduanya menambal (bukan menimpa) dan diantrekan di store yang sama, jadi
   penulis lain (mis. sleep timer) tidak bisa kehilangan perubahannya. */
ipcMain.handle('state:write', async (_e, patch) => updateState(patch));
ipcMain.handle('state:patch', async (_e, patch) => updateState(patch));

ipcMain.handle('media:url', async (_e, filePath) => {
  if (typeof filePath !== 'string' || !filePath) return null;
  return mediaUrlFor(filePath);
});

ipcMain.handle('shell:showItem', async (_e, filePath) => {
  if (typeof filePath === 'string' && isInsideAnyRoot(filePath, libraryRoots())) {
    shell.showItemInFolder(filePath);
    return true;
  }
  return false;
});

/**
 * Lirik untuk satu lagu: cari .lrc di samping file, baca, kembalikan teks mentah.
 * Renderer yang mem-parsing (src/lrc.mjs) supaya logikanya bisa diuji tanpa Electron.
 * Hanya untuk lagu di dalam folder library.
 */
ipcMain.handle('lyrics:for', async (_e, audioPath) => {
  if (typeof audioPath !== 'string' || !audioPath) {
    return { ok: false, error: 'Path kosong', text: '', file: '' };
  }
  const roots = libraryRoots();
  if (!isInsideAnyRoot(audioPath, roots)) {
    return { ok: false, error: 'Lagu tidak ada di library', text: '', file: '' };
  }
  for (const candidate of lrcCandidates(audioPath)) {
    if (!isInsideAnyRoot(candidate, roots)) continue;
    try {
      const buf = await fsp.readFile(candidate);
      /* BOM UTF-8 dibuang; selain itu biarkan apa adanya (UTF-8 adalah mayoritas). */
      let text = buf.toString('utf8');
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      return { ok: true, text, file: candidate };
    } catch {
      /* lanjut ke kandidat berikutnya */
    }
  }
  return { ok: false, error: 'Lirik tidak ditemukan', text: '', file: '' };
});

/* Versi + lokasi data; dipakai juga oleh skrip verifikasi untuk memeriksa
 * berkas state/library yang seharusnya ditulis aplikasi. */
ipcMain.handle('app:info', async () => ({
  version: app.getVersion(),
  userData: USER_DATA
}));

/* ------------------------------------------------------------------ *
 * Keluar dengan aman: tunggu renderer menyimpan perubahan yang tertunda
 * (persist di-debounce) dan semua penulisan berkas selesai.
 * ------------------------------------------------------------------ */
function requestRendererFlush(timeoutMs = 800) {
  if (!mainWindow || mainWindow.isDestroyed()) return Promise.resolve();
  return new Promise((resolve) => {
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      ipcMain.removeListener('app:flushed', done);
      resolve();
    };
    timer = setTimeout(done, timeoutMs);
    ipcMain.on('app:flushed', done);
    mainWindow.webContents.send('app:flush');
  });
}

async function prepareQuit() {
  await requestRendererFlush();
  await Promise.race([
    Promise.all([stateStore.idle(), libraryStore.idle(), playlistsStore.idle()]),
    new Promise((resolve) => setTimeout(resolve, 3000))
  ]);
}

app.on('before-quit', (event) => {
  appIsQuitting = true;
  if (!quitPrepared) {
    event.preventDefault();
    prepareQuit().finally(() => {
      quitPrepared = true;
      app.quit();
    });
    return;
  }
  watcher.unwatch();
  if (pruneTimer) clearTimeout(pruneTimer);
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

/* ------------------------------------------------------------------ *
 * Pembaruan otomatis
 * ------------------------------------------------------------------ */
let updater = null;
let updateTimer = null;

function startUpdateChecks() {
  if (updater) return;
  updater = createUpdater({
    enabled: updatesEnabled({
      isPackaged: app.isPackaged,
      /* electron-builder portable mengisi variabel ini. */
      portable: !!process.env.PORTABLE_EXECUTABLE_DIR,
      disabled: app.commandLine.hasSwitch('disable-updates')
    }),
    log: logError,
    onReady: (info) => sendToRenderer('update:ready', info)
  });
  if (!updater.enabled) return;
  setTimeout(() => updater.check(), UPDATE_CHECK_DELAY);
  updateTimer = setInterval(() => updater.check(), UPDATE_CHECK_EVERY);
}

ipcMain.handle('update:pending', async () => (updater && updater.enabled && updater.pending()) || null);

/* "Pasang sekarang": simpan state dulu (seperti keluar biasa), baru jalankan installer. */
ipcMain.handle('update:install', async () => {
  if (!updater || !updater.enabled || !updater.pending()) return false;
  appIsQuitting = true;
  await prepareQuit();
  quitPrepared = true;
  if (updateTimer) clearInterval(updateTimer);
  return updater.install();
});

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */
/* Jangan biarkan kegagalan tak tertangani mematikan aplikasi tanpa jejak:
 * dicatat ke userData/error.log supaya bisa didiagnosis setelah kejadian. */
process.on('uncaughtException', (err) => logError(`uncaughtException: ${(err && err.stack) || err}`));
process.on('unhandledRejection', (err) => logError(`unhandledRejection: ${(err && err.stack) || err}`));

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    restoreMainWindow();
  });

  app.whenReady().then(() => {
    /* Wajib sebelum window dibuat: identitas taskbar Windows + syarat
       thumbnail toolbar (setThumbarButtons) bekerja. */
    if (process.platform === 'win32') app.setAppUserModelId(AUMID);
    Menu.setApplicationMenu(null);
    protocol.handle(APP_SCHEME, handleApp);
    protocol.handle('lm', handleMedia);

    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
