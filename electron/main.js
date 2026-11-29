const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  net,
  dialog,
  shell,
  Menu,
  Tray
} = require('electron');
const {
  buildTrayMenuTemplate,
  buildTrayTooltip,
  normalizePlayback
} = require('./trayMenu.js');
const { AUMID, updateThumbar } = require('./thumbar.js');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');

let tray = null;
let appIsQuitting = false;
let trayPlayback = { title: '', artist: '', isPlaying: false };

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setToolTip(buildTrayTooltip(trayPlayback));

  const playbackActions = {
    open: restoreMainWindow,
    toggle: () => sendTrayCommand('toggle-playback'),
    next: () => sendTrayCommand('next-track'),
    quit: () => app.quit()
  };

  tray.setContextMenu(
    Menu.buildFromTemplate(buildTrayMenuTemplate(trayPlayback, playbackActions))
  );
}

function sendTrayCommand(command) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('tray:command', command);
  }
}

function createTray() {
  if (tray) return;
  tray = new Tray(path.join(__dirname, '..', 'build', 'icon.ico'));
  tray.on('click', restoreMainWindow);
  updateTrayMenu();
}

const {
  addOrUpdateSource,
  removeSourceById,
  renameSource,
  flattenTracks,
  migrateCache,
  buildCache,
  sourceIdFor,
  sourceStats,
  hydrateCache
} = require('./library');
const {
  createPlaylist,
  addTracksToPlaylist,
  removeTrackFromPlaylist,
  playlistTrackIds,
  removePlaylist
} = require('./playlists');
const { mergeState } = require('./stateMerge');
const { lrcCandidates } = require('./lrc');
const { isAllowedMediaPath } = require('./mediaScope');

const AUDIO_EXT = new Set(['.mp3', '.m4a', '.flac', '.wav', '.ogg', '.opus', '.aac', '.wma']);
const COVER_CACHE = path.join(app.getPath('userData'), 'covers');
const STATE_FILE = path.join(app.getPath('userData'), 'state.json');
const LIBRARY_FILE = path.join(app.getPath('userData'), 'library.json');

let mainWindow = null;
let scanInFlight = false;
/* Daftar folder yang sudah dipindai. Setiap folder = satu playlist. */
let sources = [];

/* Folder library yang terdaftar — dipakai sebagai batas akses lm://. */
function libraryRoots() {
  return sources.map((s) => s && s.path).filter((p) => typeof p === 'string' && p);
}
let playlists = [];

/* ------------------------------------------------------------------ *
 * Protocol: lm://media/?p=<base64url>  ->  streams a local file
 * Manual Range handling so <audio> seeking works instantly.
 * ------------------------------------------------------------------ */
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'lm',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      /* Chromium baru menegakkan CORS untuk skema kustom: tanpa ini fetch()
       * dari renderer gagal "Failed to fetch" walau <audio>/<img> tetap jalan. */
      corsEnabled: true,
      stream: true,
      bypassCSP: true
    }
  }
]);

/* Header untuk semua respons lm://. Origin pemanggil hanya bisa renderer
 * aplikasi ini (navigasi luar diblokir, skema tidak dikenal browser lain). */
const MEDIA_HEADERS = { 'Access-Control-Allow-Origin': '*' };

function encodePath(p) {
  return encodeURIComponent(p);
}

function mimeFor(ext) {
  switch (ext.toLowerCase()) {
    case '.mp3': return 'audio/mpeg';
    case '.m4a':
    case '.aac': return 'audio/mp4';
    case '.flac': return 'audio/flac';
    case '.wav': return 'audio/wav';
    case '.ogg':
    case '.opus': return 'audio/ogg';
    case '.wma': return 'audio/x-ms-wma';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.png': return 'image/png';
    case '.webp': return 'image/webp';
    default: return 'application/octet-stream';
  }
}

async function handleMedia(request) {
  try {
    const url = new URL(request.url);
    const encoded = url.searchParams.get('p');
    if (!encoded) return new Response('missing path', { status: 400, headers: MEDIA_HEADERS });
    /* searchParams.get() sudah men-decode sekali. Jangan di-decode lagi:
     * nama file berisi "%41" akan berubah jadi "A" dan gagal dibuka. */
    const filePath = encoded;

    /* Tanpa batas ini, renderer (atau halaman apa pun yang berhasil dimuat di
     * jendela) bisa membaca file sembarang di disk lewat lm://. */
    if (!isAllowedMediaPath(filePath, { roots: libraryRoots(), userData: app.getPath('userData') })) {
      return new Response('forbidden', { status: 403, headers: MEDIA_HEADERS });
    }

    let stat;
    try {
      stat = await fsp.stat(filePath);
    } catch {
      return new Response('not found', { status: 404, headers: MEDIA_HEADERS });
    }
    if (!stat.isFile()) return new Response('not a file', { status: 404, headers: MEDIA_HEADERS });

    const total = stat.size;
    const type = mimeFor(path.extname(filePath));
    const range = request.headers.get('range');

    if (range) {
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      let start = m && m[1] ? parseInt(m[1], 10) : 0;
      let end = m && m[2] ? parseInt(m[2], 10) : total - 1;
      if (Number.isNaN(start) || start < 0) start = 0;
      if (Number.isNaN(end) || end >= total) end = total - 1;
      if (start > end) {
        return new Response(null, {
          status: 416,
          headers: { ...MEDIA_HEADERS, 'Content-Range': `bytes */${total}` }
        });
      }
      const nodeStream = fs.createReadStream(filePath, { start, end });
      return new Response(Readable.toWeb(nodeStream), {
        status: 206,
        headers: {
          ...MEDIA_HEADERS,
          'Content-Type': type,
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        }
      });
    }

    const nodeStream = fs.createReadStream(filePath);
    return new Response(Readable.toWeb(nodeStream), {
      status: 200,
      headers: {
        ...MEDIA_HEADERS,
        'Content-Type': type,
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store'
      }
    });
  } catch (err) {
    return new Response('error: ' + err.message, { status: 500 });
  }
}

/* ------------------------------------------------------------------ *
 * Library scanning
 * ------------------------------------------------------------------ */
async function walk(dir, out, depth = 0) {
  if (depth > 8) return out;
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      await walk(full, out, depth + 1);
    } else if (AUDIO_EXT.has(path.extname(e.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

async function loadCache() {
  let parsed = null;
  try {
    const raw = await fsp.readFile(LIBRARY_FILE, 'utf8');
    parsed = JSON.parse(raw);
  } catch { /* belum ada cache */ }

  const legacyRoot = parsed && parsed.version !== 2 ? await readState() : null;
  const migrated = migrateCache(parsed, legacyRoot && legacyRoot.folder);
  /* Map -> array, kalau tidak semua playlist tampil 0 lagu setelah restart. */
  return hydrateCache(migrated);
}

async function saveCache(nextSources) {
  try {
    await fsp.writeFile(
      LIBRARY_FILE,
      JSON.stringify(buildCache(nextSources, playlists)),
      'utf8'
    );
  } catch { /* ignore */ }
}

function cleanTitle(name) {
  return name
    .replace(/\s*[\[(](official|lyrics?|audio|video|hd|hq|remaster(ed)?|explicit|visualizer|mv)[^\])]*[\])]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parse "Artist - Title" style filenames as a fallback. */
function parseFromFilename(filePath) {
  const base = cleanTitle(path.basename(filePath, path.extname(filePath)));
  const parts = base.split(' - ');
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Unknown Artist',
      title: parts.slice(1).join(' - ').trim() || base
    };
  }
  return { artist: 'Unknown Artist', title: base };
}

async function extractCover(picture, key) {
  if (!picture || !picture.data) return null;
  const hash = crypto.createHash('sha1').update(key).update(picture.data).digest('hex');
  const ext = (picture.format || '').includes('png') ? '.png' : '.jpg';
  const out = path.join(COVER_CACHE, hash + ext);
  try {
    await fsp.access(out);
    return out;
  } catch { /* write it */ }
  try {
    await fsp.mkdir(COVER_CACHE, { recursive: true });
    await fsp.writeFile(out, Buffer.from(picture.data));
    return out;
  } catch {
    return null;
  }
}

async function scanLibrary(root, onProgress, cachedTracks) {
  const files = await walk(root, []);
  /* Cache per-lagu milik folder ini saja; folder lain tidak disentuh. */
  const cache = { tracks: cachedTracks && typeof cachedTracks === 'object' ? cachedTracks : {} };
  const tracks = [];
  const mm = await import('music-metadata');
  let done = 0;

  const CONCURRENCY = 8;
  let cursor = 0;

  async function worker() {
    while (cursor < files.length) {
      const idx = cursor++;
      const file = files[idx];
      try {
        const st = await fsp.stat(file);
        const cacheKey = file;
        const cached = cache.tracks[cacheKey];
        let entry;

        if (cached && cached.mtimeMs === st.mtimeMs && cached.size === st.size) {
          entry = cached;
        } else {
          let meta = null;
          try {
            meta = await mm.parseFile(file, { duration: true, skipCovers: false });
          } catch { /* fall through to filename parsing */ }

          const fallback = parseFromFilename(file);
          const common = (meta && meta.common) || {};
          const fmt = (meta && meta.format) || {};

          const title = (common.title && String(common.title).trim()) || fallback.title;
          const artist =
            (common.artist && String(common.artist).trim()) ||
            (Array.isArray(common.artists) && common.artists.join(', ')) ||
            fallback.artist;
          const album = (common.album && String(common.album).trim()) || 'Unknown Album';

          let cover = null;
          if (common.picture && common.picture.length) {
            cover = await extractCover(common.picture[0], file + ':' + st.mtimeMs);
          }

          entry = {
            id: crypto.createHash('sha1').update(file).digest('hex').slice(0, 16),
            path: file,
            fileName: path.basename(file),
            title,
            artist,
            album,
            albumArtist: (common.albumartist && String(common.albumartist).trim()) || artist,
            year: common.year || null,
            trackNo: common.track && common.track.no ? common.track.no : null,
            duration: fmt.duration || 0,
            bitrate: fmt.bitrate || null,
            codec: fmt.codec || null,
            lossless: !!fmt.lossless,
            cover,
            mtimeMs: st.mtimeMs,
            size: st.size
          };
        }
        tracks.push(entry);
      } catch { /* skip unreadable file */ }

      done++;
      if (onProgress && (done % 8 === 0 || done === files.length)) {
        onProgress({ done, total: files.length });
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  tracks.sort((a, b) =>
    a.title.localeCompare(b.title, 'id', { sensitivity: 'base' })
  );
  return { tracks };
}

/* ------------------------------------------------------------------ *
 * Folder watcher — auto-refresh library saat ada lagu baru/hilang
 * ------------------------------------------------------------------ */
/* Satu timer debounce per folder: perubahan di dua folder berbeda tidak boleh
 * saling membatalkan. */
const watchTimers = new Map();
const watchers = new Map();

function watchFolder(root) {
  if (watchers.has(root)) return;
  try {
    const w = fs.watch(root, { recursive: true, persistent: false }, (_evt, filename) => {
      if (filename) {
        const ext = path.extname(String(filename)).toLowerCase();
        if (ext && !AUDIO_EXT.has(ext)) return;
      }
      // debounce: scan ulang sekali setelah perubahan mereda
      const pending = watchTimers.get(root);
      if (pending) clearTimeout(pending);
      watchTimers.set(
        root,
        setTimeout(() => {
          watchTimers.delete(root);
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('library:changed', root);
          }
        }, 1500)
      );
    });
    w.on('error', () => { /* folder bisa hilang; abaikan */ });
    watchers.set(root, w);
  } catch { /* watch tidak didukung; abaikan */ }
}

function unwatch(root) {
  if (root) {
    const pending = watchTimers.get(root);
    if (pending) { clearTimeout(pending); watchTimers.delete(root); }
    const w = watchers.get(root);
    if (w) { try { w.close(); } catch { /* ignore */ } watchers.delete(root); }
    return;
  }
  for (const [, t] of watchTimers) clearTimeout(t);
  watchTimers.clear();
  for (const [, w] of watchers) { try { w.close(); } catch { /* ignore */ } }
  watchers.clear();
}

/* ------------------------------------------------------------------ *
 * State (favorites, playlists, prefs)
 * ------------------------------------------------------------------ */
async function readState() {
  try {
    const raw = await fsp.readFile(STATE_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
async function writeState(state) {
  try {
    await fsp.writeFile(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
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
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      /* Preload hanya memakai contextBridge/ipcRenderer, jadi renderer bisa
       * dikurung penuh di sandbox Chromium. */
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('maximize', () => mainWindow.webContents.send('window:state', { maximized: true }));
  mainWindow.on('unmaximize', () => mainWindow.webContents.send('window:state', { maximized: false }));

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
    mainWindow.webContents.send('tray:command', 'sync-request');
  });

  mainWindow.once('ready-to-show', () => createTray());
}

/* ------------------------------------------------------------------ *
 * IPC
 * ------------------------------------------------------------------ */
ipcMain.on('tray:playback-state', (_event, payload) => {
  if (!payload || typeof payload !== 'object') return;
  trayPlayback = normalizePlayback(payload);
  updateTrayMenu();
  pasangThumbar();
});

ipcMain.on('tray:command-result', (_event, payload) => {
  if (payload?.command === 'toggle-playback' && typeof payload.isPlaying === 'boolean') {
    trayPlayback.isPlaying = payload.isPlaying;
    updateTrayMenu();
    pasangThumbar();
  }
});

/* Terapkan thumbar. setThumbarButtons mengembalikan false tanpa melempar
   error, jadi kegagalan dicatat sekali agar tidak senyap. */
function pasangThumbar() {
  const hasil = updateThumbar(
    mainWindow,
    path.join(__dirname, '..', 'build', 'thumbar'),
    trayPlayback
  );
  if (hasil === false && !pasangThumbar.sudahLapor) {
    pasangThumbar.sudahLapor = true;
    try {
      fs.appendFileSync(
        path.join(app.getPath('userData'), 'thumbar.log'),
        `${new Date().toISOString()} setThumbarButtons gagal (false)\n`
      );
    } catch { /* abaikan */ }
  }
  return hasil;
}

ipcMain.on('tray:command', (_event, command) => {
  if (command === 'toggle-playback' || command === 'next-track') sendTrayCommand(command);
});
ipcMain.on('window:close', () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide();
});
ipcMain.on('window:show', () => restoreMainWindow());
ipcMain.on('window:minimize', () => mainWindow && mainWindow.minimize());
ipcMain.on('window:toggleMaximize', () => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on('app:quit', () => app.quit());

app.on('before-quit', () => {
  appIsQuitting = true;
  unwatch();
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

/* ------------------------------------------------------------------ *
 * IPC
 * ------------------------------------------------------------------ */
ipcMain.handle('dialog:pickFolder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih folder musik',
    properties: ['openDirectory']
  });
  if (res.canceled || !res.filePaths.length) return null;
  return res.filePaths[0];
});

/**
 * Pindai satu folder lalu simpan sebagai satu sumber playlist.
 * Folder lain yang sudah ada TIDAK ditimpa.
 */
async function scanIntoSource(root, name) {
  const existing = sources.find((s) => s.id === sourceIdFor(root));
  const cached = existing && existing.tracks
    ? Object.fromEntries(existing.tracks.map((t) => [t.path, t]))
    : {};

  const { tracks } = await scanLibrary(
    root,
    (p) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('library:progress', p);
      }
    },
    cached
  );

  const applied = addOrUpdateSource(sources, { path: root, name });
  sources = applied.sources;
  const target = sources.find((s) => s.id === applied.source.id);
  if (target) target.tracks = tracks;

  await saveCache(sources);
  watchFolder(root);
  return applied.source;
}

function publicSources() {
  return sources.map((s) => {
    const stats = sourceStats(s);
    return {
      id: s.id,
      name: s.name,
      path: s.path,
      addedAt: s.addedAt,
      count: stats.count,
      totalSeconds: stats.totalSeconds
    };
  });
}

/** Playlist manual dengan jumlah lagu yang benar-benar masih ada di disk. */
function publicPlaylists() {
  const byPath = new Map();
  for (const track of flattenTracks(sources)) {
    byPath.set(String(track.path).toLowerCase(), track);
  }
  return playlists.map((p) => {
    const ids = playlistTrackIds(p, byPath);
    return {
      id: p.id,
      name: p.name,
      kind: p.kind || 'manual',
      createdAt: p.createdAt,
      count: ids.length,
      totalSeconds: ids.reduce((sum, id) => {
        const hit = [...byPath.values()].find((t) => t.id === id);
        return sum + (hit && Number(hit.duration) > 0 ? Number(hit.duration) : 0);
      }, 0)
    };
  });
}

/* ---------------- nama playlist ---------------- */

const MAX_PLAYLIST_NAME = 60;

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

/* ---------------- playlist manual ---------------- */

ipcMain.handle('playlist:create', async (_e, name) => {
  const checked = checkPlaylistName(name);
  if (checked.error) return { ok: false, error: checked.error };
  const created = createPlaylist(checked.name, playlists);
  playlists = [...playlists, created];
  await saveCache(sources);
  return { ok: true, playlists: publicPlaylists(), created: { id: created.id, name: created.name } };
});

ipcMain.handle('playlist:rename', async (_e, id, name) => {
  if (!playlists.some((p) => p.id === id)) {
    return { ok: false, error: 'Playlist tidak ditemukan' };
  }
  const checked = checkPlaylistName(name, { playlistId: id });
  if (checked.error) return { ok: false, error: checked.error };
  playlists = playlists.map((p) => (p.id === id ? { ...p, name: checked.name } : p));
  await saveCache(sources);
  return { ok: true, playlists: publicPlaylists(), name: checked.name };
});

ipcMain.handle('playlist:delete', async (_e, id) => {
  playlists = removePlaylist(playlists, id);
  await saveCache(sources);
  return { ok: true, playlists: publicPlaylists() };
});

ipcMain.handle('playlist:addTracks', async (_e, id, paths) => {
  const target = playlists.find((p) => p.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan' };
  const list = Array.isArray(paths) ? paths : [paths].filter(Boolean);
  playlists = playlists.map((p) => (p.id === id ? addTracksToPlaylist(p, list) : p));
  await saveCache(sources);
  return { ok: true, playlists: publicPlaylists() };
});

ipcMain.handle('playlist:removeTrack', async (_e, id, path) => {
  playlists = playlists.map((p) => (p.id === id ? removeTrackFromPlaylist(p, path) : p));
  await saveCache(sources);
  return { ok: true, playlists: publicPlaylists() };
});

/** Isi playlist manual sebagai daftar track lengkap (untuk renderer). */
ipcMain.handle('playlist:tracks', async (_e, id) => {
  const target = playlists.find((p) => p.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan', tracks: [] };
  const byPath = new Map();
  for (const track of flattenTracks(sources)) {
    byPath.set(String(track.path).toLowerCase(), track);
  }
  const ids = playlistTrackIds(target, byPath);
  const wanted = new Set(ids);
  return { ok: true, tracks: flattenTracks(sources).filter((t) => wanted.has(t.id)) };
});

ipcMain.handle('library:scan', async (_e, root, name) => {
  if (scanInFlight) return { ok: false, error: 'Scan sedang berjalan' };
  if (!root) return { ok: false, error: 'Folder kosong' };
  scanInFlight = true;
  try {
    const source = await scanIntoSource(root, name);
    return {
      ok: true,
      root,
      source: { id: source.id, name: source.name, path: source.path },
      sources: publicSources(),
      tracks: flattenTracks(sources)
    };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    scanInFlight = false;
  }
});

ipcMain.handle('library:sources', async () => ({
  ok: true,
  sources: publicSources(),
  tracks: flattenTracks(sources)
}));

/* Muat cache dari disk sekali saat renderer siap (tanpa memindai ulang).
   `hasCache` membedakan "belum pernah pakai app ini" (boleh migrasi folder
   lama) dari "library sudah ada tapi kosong" (playlist memang sudah dihapus). */
ipcMain.handle('library:load', async () => {
  const hasCache = fs.existsSync(LIBRARY_FILE);
  if (!sources.length) {
    const cache = await loadCache();
    sources = cache.sources || [];
    playlists = cache.playlists || [];
    for (const s of sources) {
      if (s.path) watchFolder(s.path);
    }
  }
  return {
    ok: true,
    hasCache,
    sources: publicSources(),
    playlists: publicPlaylists(),
    tracks: flattenTracks(sources)
  };
});

ipcMain.handle('library:removeSource', async (_e, id) => {
  const target = sources.find((s) => s.id === id);
  if (!target) return { ok: false, error: 'Playlist tidak ditemukan' };
  unwatch(target.path);
  sources = removeSourceById(sources, id);
  await saveCache(sources);
  return { ok: true, sources: publicSources(), tracks: flattenTracks(sources) };
});

ipcMain.handle('library:renameSource', async (_e, id, name) => {
  if (!sources.some((s) => s.id === id)) {
    return { ok: false, error: 'Playlist tidak ditemukan' };
  }
  const checked = checkPlaylistName(name, { sourceId: id });
  if (checked.error) return { ok: false, error: checked.error };
  sources = renameSource(sources, id, checked.name);
  await saveCache(sources);
  return { ok: true, sources: publicSources(), name: checked.name };
});

ipcMain.handle('state:read', async () => readState());
/* Penggabungan dilakukan di main supaya baca-tulis tidak bisa disela
   penulis lain (mis. patchState untuk statistik). */
ipcMain.handle('state:write', async (_e, state) => {
  const current = await readState();
  return writeState(mergeState(current, state));
});
/* Gabung sebagian state tanpa menghapus field lain (dipakai sleep timer). */
ipcMain.handle('state:patch', async (_e, patch) => {
  if (!patch || typeof patch !== 'object') return false;
  const current = await readState();
  const next = { ...current, ...patch };
  return writeState(next);
});

ipcMain.handle('media:url', async (_e, filePath) => {
  if (!filePath) return null;
  return `lm://media/?p=${encodePath(filePath)}`;
});

ipcMain.handle('shell:showItem', async (_e, filePath) => {
  if (filePath) shell.showItemInFolder(filePath);
});

/**
 * Lirik untuk satu lagu: cari .lrc di samping file, baca, kembalikan teks mentah.
 * Renderer yang mem-parsing (src/lrc.mjs) supaya logikanya bisa diuji tanpa Electron.
 */
ipcMain.handle('lyrics:for', async (_e, audioPath) => {
  if (!audioPath) return { ok: false, error: 'Path kosong', text: '', file: '' };
  for (const candidate of lrcCandidates(audioPath)) {
    try {
      const buf = await fsp.readFile(candidate);
      /* BOM UTF-8 dibuang; selain itu biarkan apa adanya (UTF-8 adalah mayoritas). */
      let text = buf.toString('utf8');
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      return { ok: true, text, file: candidate };
    } catch { /* lanjut ke kandidat berikutnya */ }
  }
  return { ok: false, error: 'Lirik tidak ditemukan', text: '', file: '' };
});

/* Versi + lokasi data; dipakai juga oleh skrip verifikasi untuk memeriksa
 * berkas state/library yang seharusnya ditulis aplikasi. */
ipcMain.handle('app:info', async () => ({
  version: app.getVersion(),
  userData: app.getPath('userData')
}));

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */
/* Jangan biarkan kegagalan tak tertangani mematikan aplikasi tanpa jejak:
 * dicatat ke userData/error.log supaya bisa didiagnosis setelah kejadian. */
function logFatal(kind, err) {
  try {
    const line = `[${new Date().toISOString()}] ${kind}: ${(err && err.stack) || err}\n`;
    fs.appendFileSync(path.join(app.getPath('userData'), 'error.log'), line, 'utf8');
  } catch { /* tidak bisa menulis log pun tidak boleh melempar */ }
}
process.on('uncaughtException', (err) => logFatal('uncaughtException', err));
process.on('unhandledRejection', (err) => logFatal('unhandledRejection', err));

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
    protocol.handle('lm', handleMedia);

    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    unwatch();
    if (process.platform !== 'darwin') app.quit();
  });
}
