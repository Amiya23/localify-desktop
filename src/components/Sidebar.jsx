import {
  IconHome,
  IconSearch,
  IconLibrary,
  IconFolder,
  IconHeart,
  IconMusic,
  IconQueue,
  IconDisc
} from '../Icons.jsx';
import { formatTotalDuration } from '../playlistStats.mjs';

function RowActions({ name, onRename, onRemove, kind }) {
  return (
    <>
      <button
        className="side-del side-edit"
        title={kind === 'source' ? `Ganti nama playlist "${name}"` : `Ganti nama "${name}"`}
        onClick={onRename}
      >
        ✎
      </button>
      <button className="side-del" title={`Hapus playlist "${name}"`} onClick={onRemove}>
        ×
      </button>
    </>
  );
}

function Stats({ count, totalSeconds }) {
  return (
    <div className="side-sub">
      {count} lagu
      {totalSeconds ? ` · ${formatTotalDuration(totalSeconds)}` : ''}
    </div>
  );
}

export function Sidebar({
  view,
  filter,
  favoriteCount,
  trackCount,
  sources,
  playlists,
  albums,
  onNavigate,
  onOpenSearch,
  onShowFavorites,
  onShowAll,
  onOpenSource,
  onRenameSource,
  onRemoveSource,
  onRelocateSource,
  onAddFolder,
  onOpenPlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onCreatePlaylist,
  onOpenAlbum
}) {
  const { albumFilter, sourceFilter, favOnly, playlistFilter } = filter;
  const inLibrary = view === 'library';
  const noFilter = albumFilter === 'all' && sourceFilter === 'all' && !playlistFilter;

  return (
    <div className="sidebar">
      <div className="panel nav-panel">
        <button className={`nav-item ${view === 'home' ? 'active' : ''}`} onClick={() => onNavigate('home')}>
          <IconHome size={21} />
          Beranda
        </button>
        <button className={`nav-item ${view === 'search' ? 'active' : ''}`} onClick={onOpenSearch}>
          <IconSearch size={21} />
          Cari
        </button>
        <button className={`nav-item ${inLibrary ? 'active' : ''}`} onClick={() => onNavigate('library')}>
          <IconLibrary size={21} />
          Koleksi
        </button>
      </div>

      <div className="panel library-panel">
        <div className="library-head">
          <h2>Playlist</h2>
          <button className="icon-btn" onClick={onAddFolder} title="Tambah folder musik sebagai playlist baru">
            <IconFolder size={18} />
          </button>
        </div>
        <div className="side-list">
          <button
            className={`side-row ${inLibrary && noFilter && favOnly ? 'active' : ''}`}
            onClick={onShowFavorites}
          >
            <div className="side-thumb" style={{ background: 'var(--red-soft)' }}>
              <IconHeart size={18} filled style={{ color: '#fff' }} />
            </div>
            <div className="side-meta">
              <div className="side-title">Disukai</div>
              <div className="side-sub">{favoriteCount} lagu</div>
            </div>
          </button>

          <button
            className={`side-row ${inLibrary && noFilter && !favOnly ? 'active' : ''}`}
            onClick={onShowAll}
          >
            <div className="side-thumb">
              <IconMusic size={17} />
            </div>
            <div className="side-meta">
              <div className="side-title">Semua Lagu</div>
              <div className="side-sub">{trackCount} lagu</div>
            </div>
          </button>

          <div className="queue-label" style={{ padding: '12px 8px 4px' }}>
            Folder
          </div>
          {sources.map((s) => (
            <div key={s.id} className="side-row-wrap">
              <button
                className={`side-row ${sourceFilter === s.id && inLibrary ? 'active' : ''}`}
                onClick={() => onOpenSource(s)}
                title={s.path}
              >
                <div className="side-thumb">
                  <IconFolder size={17} />
                </div>
                <div className="side-meta">
                  <div className="side-title">{s.name}</div>
                  {s.missing ? (
                    <div className="side-sub side-missing">Folder tidak ditemukan</div>
                  ) : (
                    <Stats count={s.count} totalSeconds={s.totalSeconds} />
                  )}
                </div>
              </button>
              <button
                className={`side-del side-relocate ${s.missing ? 'is-missing' : ''}`}
                title={s.missing ? `Cari lokasi baru folder "${s.name}"` : `Ganti lokasi folder "${s.name}"`}
                onClick={() => onRelocateSource(s)}
              >
                <IconFolder size={14} />
              </button>
              <RowActions
                kind="source"
                name={s.name}
                onRename={() => onRenameSource(s)}
                onRemove={() => onRemoveSource(s)}
              />
            </div>
          ))}

          <button className="side-add" onClick={onAddFolder}>
            + Tambah folder
          </button>

          <div className="queue-label" style={{ padding: '14px 8px 4px' }}>
            Playlist Saya
          </div>
          {playlists.map((pl) => (
            <div key={pl.id} className="side-row-wrap">
              <button
                className={`side-row ${playlistFilter === pl.id && inLibrary ? 'active' : ''}`}
                onClick={() => onOpenPlaylist(pl)}
                title={`${pl.count} lagu`}
              >
                <div className="side-thumb">
                  <IconQueue size={17} />
                </div>
                <div className="side-meta">
                  <div className="side-title">{pl.name}</div>
                  <Stats count={pl.count} totalSeconds={pl.totalSeconds} />
                </div>
              </button>
              <RowActions
                kind="playlist"
                name={pl.name}
                onRename={() => onRenamePlaylist(pl)}
                onRemove={() => onDeletePlaylist(pl)}
              />
            </div>
          ))}
          <button className="side-add" onClick={onCreatePlaylist}>
            + Playlist baru
          </button>

          <div className="queue-label" style={{ padding: '12px 8px 4px' }}>
            Album
          </div>
          {albums.slice(0, 40).map((a) => (
            <button
              key={a.key}
              className={`side-row ${albumFilter === a.key && inLibrary ? 'active' : ''}`}
              onClick={() => onOpenAlbum(a.key)}
            >
              <div className="side-thumb">
                {a.coverUrl ? (
                  <img src={a.coverUrl} alt="" draggable={false} loading="lazy" />
                ) : (
                  <IconDisc size={17} />
                )}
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
  );
}
