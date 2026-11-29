/* Pure tray-menu helpers — no Electron imports so they stay unit-testable. */

function normalizePlayback(playback) {
  const state = playback && typeof playback === 'object' ? playback : {};
  const title = typeof state.title === 'string' ? state.title.trim().slice(0, 120) : '';
  const artist = typeof state.artist === 'string' ? state.artist.trim().slice(0, 120) : '';
  return { title, artist, isPlaying: state.isPlaying === true };
}

function buildTrayTooltip(playback) {
  const { title, artist } = normalizePlayback(playback);
  if (!title) return 'Localify';
  return `Localify — ${title}${artist ? ` — ${artist}` : ''}`;
}

/**
 * @param {object} playback  {title, artist, isPlaying}
 * @param {object} actions   callback untuk item pemutar
 */
function buildTrayMenuTemplate(playback, actions = {}) {
  const { title, artist, isPlaying } = normalizePlayback(playback);
  const hasTrack = title.length > 0;
  const trackLabel = hasTrack
    ? `${title}${artist ? ` — ${artist}` : ''}`
    : 'Tidak ada lagu diputar';

  const items = [
    { id: 'open', label: 'Buka Localify', click: actions.open },
    { id: 'now-playing', label: trackLabel, enabled: false },
    { type: 'separator' },
    {
      id: 'toggle',
      label: isPlaying ? 'Jeda' : 'Putar',
      enabled: hasTrack,
      click: actions.toggle
    },
    { id: 'next', label: 'Lagu berikutnya', enabled: hasTrack, click: actions.next }
  ];

  items.push({ type: 'separator' }, { id: 'quit', label: 'Keluar', click: actions.quit });

  return items;
}

exports.normalizePlayback = normalizePlayback;
exports.buildTrayTooltip = buildTrayTooltip;
exports.buildTrayMenuTemplate = buildTrayMenuTemplate;
