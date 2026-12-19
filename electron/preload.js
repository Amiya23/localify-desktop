const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  scanLibrary: (root, name) => ipcRenderer.invoke('library:scan', root, name),
  loadLibrary: () => ipcRenderer.invoke('library:load'),
  removeSource: (id) => ipcRenderer.invoke('library:removeSource', id),
  renameSource: (id, name) => ipcRenderer.invoke('library:renameSource', id, name),
  relocateSource: (id, newRoot) => ipcRenderer.invoke('library:relocateSource', id, newRoot),

  /* playlist manual (pilihan lagu lintas folder) */
  createPlaylist: (name) => ipcRenderer.invoke('playlist:create', name),
  renamePlaylist: (id, name) => ipcRenderer.invoke('playlist:rename', id, name),
  deletePlaylist: (id) => ipcRenderer.invoke('playlist:delete', id),
  addToPlaylist: (id, paths) => ipcRenderer.invoke('playlist:addTracks', id, paths),
  removeFromPlaylist: (id, paths) => ipcRenderer.invoke('playlist:removeTracks', id, paths),
  undoRemoveFromPlaylist: (id) => ipcRenderer.invoke('playlist:undoRemove', id),
  movePlaylistTrack: (id, fromPath, targetPath, placement) =>
    ipcRenderer.invoke('playlist:moveTrack', id, fromPath, targetPath, placement),
  playlistTracks: (id) => ipcRenderer.invoke('playlist:tracks', id),
  lyricsFor: (path) => ipcRenderer.invoke('lyrics:for', path),
  onScanProgress: (cb) => {
    const handler = (_e, p) => cb(p);
    ipcRenderer.on('library:progress', handler);
    return () => ipcRenderer.removeListener('library:progress', handler);
  },
  onLibraryChanged: (cb) => {
    const handler = (_e, root) => cb(root);
    ipcRenderer.on('library:changed', handler);
    return () => ipcRenderer.removeListener('library:changed', handler);
  },
  /* pembaruan otomatis */
  onUpdateReady: (cb) => {
    const handler = (_e, info) => cb(info);
    ipcRenderer.on('update:ready', handler);
    return () => ipcRenderer.removeListener('update:ready', handler);
  },
  pendingUpdate: () => ipcRenderer.invoke('update:pending'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  readState: () => ipcRenderer.invoke('state:read'),
  writeState: (state) => ipcRenderer.invoke('state:write', state),
  patchState: (patch) => ipcRenderer.invoke('state:patch', patch),
  mediaUrl: (filePath) => ipcRenderer.invoke('media:url', filePath),
  showItem: (filePath) => ipcRenderer.invoke('shell:showItem', filePath),
  /* Dipakai tests/e2e untuk memastikan userData yang dipakai memang folder uji. */
  appInfo: () => ipcRenderer.invoke('app:info'),
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggleMaximize'),
  close: () => ipcRenderer.send('window:close'),
  reportPlaybackState: (state) => ipcRenderer.send('tray:playback-state', state),
  onTrayCommand: (cb) => {
    const handler = (_e, command) => cb(command);
    ipcRenderer.on('tray:command', handler);
    return () => ipcRenderer.removeListener('tray:command', handler);
  },
  reportTrayCommandResult: (result) => ipcRenderer.send('tray:command-result', result),
  onWindowState: (cb) => {
    const handler = (_e, s) => cb(s);
    ipcRenderer.on('window:state', handler);
    return () => ipcRenderer.removeListener('window:state', handler);
  },
  /* Saat aplikasi akan keluar, main meminta renderer menyimpan perubahan
   * yang masih tertunda (persist di-debounce), lalu menunggu balasan. */
  onFlushRequest: (cb) => {
    const handler = async () => {
      try {
        await cb();
      } finally {
        ipcRenderer.send('app:flushed');
      }
    };
    ipcRenderer.on('app:flush', handler);
    return () => ipcRenderer.removeListener('app:flush', handler);
  }
});
