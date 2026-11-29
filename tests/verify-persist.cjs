/* Uji persistensi: apakah tema, statistik, dan playlist bertahan setelah restart. */
const WebSocket = require('ws');
const ws = new WebSocket(process.argv[2]);
let id = 0;
const send = (method, params) =>
  new Promise((res, rej) => {
    const myId = ++id;
    const onMsg = (raw) => {
      const m = JSON.parse(raw);
      if (m.id === myId) {
        ws.off('message', onMsg);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      }
    };
    ws.on('message', onMsg);
    ws.send(JSON.stringify({ id: myId, method, params }));
  });
const ev = async (e) => {
  const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'err');
  return r.result.value;
};

ws.on('open', async () => {
  const phase = process.argv[3];
  try {
    if (phase === 'before') {
      /* siapkan: tema terang + playlist tetap + statistik sudah ada dari uji sebelumnya */
      const made = await ev(`(async () => {
        const r = await window.api.createPlaylist('Playlist Tetap');
        const lib = await window.api.loadLibrary();
        await window.api.addToPlaylist(r.created.id, [lib.tracks[3].path, lib.tracks[7].path]);
        await window.api.patchState({ theme: 'light' });
        return JSON.stringify({ id: r.created.id });
      })()`);
      console.log('DISIAPKAN: ' + made);
    } else {
      const st = await ev(`(async () => {
        const s = await window.api.readState();
        const lib = await window.api.loadLibrary();
        const theme = document.documentElement.getAttribute('data-theme');
        const pl = (lib.playlists || [])[0];
        const n = pl ? (await window.api.playlistTracks(pl.id)).tracks.length : 0;
        return JSON.stringify({
          themeStored: s.theme, themeApplied: theme,
          playlists: (lib.playlists || []).length, plName: pl ? pl.name : null, plTracks: n,
          sources: (lib.sources || []).length, trackTotal: (lib.tracks || []).length
        });
      })()`);
      const v = JSON.parse(st);
      console.log('SETELAH RESTART: ' + st);
      const ok =
        v.themeStored === 'light' && v.themeApplied === 'light' &&
        v.playlists === 1 && v.plName === 'Playlist Tetap' &&
        v.plTracks === 2 && v.sources === 1 && v.trackTotal === 244;
      console.log(ok ? '\n=== PERSISTENSI LULUS ===' : '\n=== PERSISTENSI GAGAL ===');
    }
  } catch (e) {
    console.log('ERR ' + e.message);
  }
  process.exit(0);
});
