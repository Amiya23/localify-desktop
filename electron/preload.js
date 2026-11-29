const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  pickFolder: () => ipcRenderer.invoke('dialog:pickFolder'),
  scanLibrary: (root, name) => ipcRenderer.invoke('library:scan', root, name),
  loadLibrary: () => ipcRenderer.invoke('library:load'),
  listSources: () => ipcRenderer.invoke('library:sources'),
  removeSource: (id) => ipcRenderer.invoke('library:removeSource', id),
  renameSource: (id, name) => ipcRenderer.invoke('library:renameSource', id, name),

  /* playlist manual (pilihan lagu lintas folder) */
  createPlaylist: (name) => ipcRenderer.invoke('playlist:create', name),
  renamePlaylist: (id, name) => ipcRenderer.invoke('playlist:rename', id, name),
  deletePlaylist: (id) => ipcRenderer.invoke('playlist:delete', id),
  addToPlaylist: (id, paths) => ipcRenderer.invoke('playlist:addTracks', id, paths),
  removeFromPlaylist: (id, path) => ipcRenderer.invoke('playlist:removeTrack', id, path),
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
  readState: () => ipcRenderer.invoke('state:read'),
  writeState: (state) => ipcRenderer.invoke('state:write', state),
  patchState: (patch) => ipcRenderer.invoke('state:patch', patch),
  mediaUrl: (filePath) => ipcRenderer.invoke('media:url', filePath),
  showItem: (filePath) => ipcRenderer.invoke('shell:showItem', filePath),
  appInfo: () => ipcRenderer.invoke('app:info'),
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggleMaximize'),
  close: () => ipcRenderer.send('window:close'),
  quit: () => ipcRenderer.send('app:quit'),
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
  }
});
