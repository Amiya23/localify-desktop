import { IconPlay, IconShuffle } from '../Icons.jsx';
import { TrackTable } from '../TrackList.jsx';
import { Art } from '../components/Art.jsx';
import { SORT_MODES } from '../sortTracks.mjs';
import { formatTotalDuration } from '../playlistStats.mjs';

/** Judul & label hero sesuai filter yang aktif. */
function heading({ albumFilter, albumName, sourceFilter, playlistFilter, favOnly, sources, playlists }) {
  if (playlistFilter) {
    const pl = playlists.find((p) => p.id === playlistFilter);
    return { eyebrow: 'Playlist', title: pl ? pl.name : 'Playlist' };
  }
  if (albumFilter !== 'all') return { eyebrow: 'Album', title: albumName || 'Album' };
  if (sourceFilter !== 'all') {
    return { eyebrow: 'Playlist', title: sources.find((s) => s.id === sourceFilter)?.name || 'Semua Lagu' };
  }
  if (favOnly) return { eyebrow: 'Playlist', title: 'Disukai' };
  return { eyebrow: 'Koleksi', title: 'Semua Lagu' };
}

export function LibraryView({
  tracks,
  filter,
  albums,
  sources,
  playlists,
  subtitle,
  sortMode,
  sortDir,
  onSort,
  onClearAlbum,
  table,
  scrollRoot,
  onPlay,
  onPlayShuffled,
  onReorder,
  onRemove
}) {
  const { albumFilter, playlistFilter } = filter;
  const album = albumFilter !== 'all' ? albums.find((a) => a.key === albumFilter) : null;
  const { eyebrow, title } = heading({ ...filter, albumName: album?.name, sources, playlists });
  const heroCover = album?.coverUrl || tracks.find((t) => t.coverUrl)?.coverUrl;
  const totalSeconds = tracks.reduce((s, t) => s + (t.duration || 0), 0);

  return (
    <>
      <div className="hero">
        <Art src={heroCover} className="hero-art" fallbackSize={54} />
        <div className="hero-info">
          <div className="eyebrow">{eyebrow}</div>
          <div className="hero-title" style={{ fontSize: albumFilter === 'all' ? 46 : 38 }}>
            {title}
          </div>
          <div className="hero-sub">
            <strong>{tracks.length} lagu</strong>
            <span className="sep">•</span>
            <span>{formatTotalDuration(totalSeconds)}</span>
            {subtitle && (
              <>
                <span className="sep">•</span>
                <span style={{ color: 'var(--text-muted)' }}>{subtitle}</span>
              </>
            )}
          </div>
          <div className="hero-actions">
            <button
              className="play-all"
              onClick={() => tracks[0] && onPlay(tracks[0], tracks)}
              title="Putar semua"
            >
              <IconPlay size={22} />
            </button>
            <button className="btn ghost" onClick={() => onPlayShuffled(tracks)}>
              <IconShuffle size={16} />
              Acak
            </button>
            {albumFilter !== 'all' && (
              <button className="btn ghost" onClick={onClearAlbum}>
                Semua Lagu
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Playlist manual punya urutan sendiri: tidak diurutkan ulang. */}
      {!playlistFilter && (
        <div className="chip-row">
          {SORT_MODES.map((m) => (
            <button
              key={m.id}
              className={`chip ${sortMode === m.id ? 'active' : ''}`}
              onClick={() => onSort(m.id)}
              title={sortMode === m.id ? `Urut ${sortDir === 'asc' ? 'naik' : 'turun'}` : m.label}
            >
              {m.label}
              {sortMode === m.id && <span style={{ marginLeft: 4 }}>{sortDir === 'asc' ? '↑' : '↓'}</span>}
            </button>
          ))}
        </div>
      )}

      <div style={{ padding: '0 12px 26px' }}>
        <TrackTable
          {...table}
          scrollRoot={scrollRoot}
          tracks={tracks}
          onReorder={onReorder}
          onRemove={onRemove}
          onPlay={(t) => onPlay(t, tracks)}
        />
      </div>
    </>
  );
}
