import { IconPlay, IconShuffle, IconDisc } from '../Icons.jsx';
import { TrackTable, TrackCard, Section } from '../TrackList.jsx';
import { Art } from '../components/Art.jsx';

function greeting() {
  const h = new Date().getHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 19) return 'Selamat sore';
  return 'Selamat malam';
}

const HOME_TABLE_LIMIT = 30;

export function HomeView({
  tracks,
  albums,
  artists,
  totalDuration,
  recentlyAdded,
  favoriteTracks,
  table,
  onPlay,
  onPlayShuffled,
  onOpenAlbum,
  onNavigate
}) {
  return (
    <>
      <div className="hero">
        <Art src={tracks[0]?.coverUrl} className="hero-art" fallbackSize={54} />
        <div className="hero-info">
          <div className="eyebrow">{greeting()}</div>
          <div className="hero-title">Koleksi Musikmu</div>
          <div className="hero-sub">
            <strong>{tracks.length} lagu</strong>
            <span className="sep">•</span>
            <span>{albums.length} album</span>
            <span className="sep">•</span>
            <span>{artists.length} artis</span>
            <span className="sep">•</span>
            <span>{Math.round(totalDuration / 60)} menit</span>
          </div>
          <div className="hero-actions">
            <button className="play-all" onClick={() => onPlay(tracks[0], tracks)} title="Putar semua">
              <IconPlay size={22} />
            </button>
            <button className="btn ghost" onClick={() => onPlayShuffled(tracks)}>
              <IconShuffle size={16} />
              Acak
            </button>
          </div>
        </div>
      </div>

      <Section title="Baru Ditambahkan">
        <div className="card-grid">
          {recentlyAdded.map((t) => (
            <TrackCard key={t.id} track={t} onPlay={(tr) => onPlay(tr, recentlyAdded)} />
          ))}
        </div>
      </Section>

      {favoriteTracks.length > 0 && (
        <Section title="Disukai" action="Lihat semua" onAction={() => onNavigate('library')}>
          <div className="card-grid">
            {favoriteTracks.slice(0, 10).map((t) => (
              <TrackCard key={t.id} track={t} onPlay={(tr) => onPlay(tr, favoriteTracks)} />
            ))}
          </div>
        </Section>
      )}

      <Section title="Album" action="Koleksi" onAction={() => onNavigate('library')}>
        <div className="card-grid">
          {albums.slice(0, 10).map((a) => (
            <div className="card" key={a.key} onClick={() => onOpenAlbum(a.key)}>
              <div className="card-art">
                {a.coverUrl ? (
                  <img src={a.coverUrl} alt="" draggable={false} loading="lazy" />
                ) : (
                  <IconDisc size={40} />
                )}
                <button
                  className="card-play"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlay(a.tracks[0], a.tracks);
                  }}
                >
                  <IconPlay size={17} />
                </button>
              </div>
              <div className="card-title">{a.name}</div>
              <div className="card-sub">{a.artist}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Semua Lagu">
        <TrackTable
          {...table}
          tracks={tracks.slice(0, HOME_TABLE_LIMIT)}
          onPlay={(t) => onPlay(t, tracks)}
        />
        {tracks.length > HOME_TABLE_LIMIT && (
          <div style={{ padding: '16px 14px' }}>
            <button className="section-link" onClick={() => onNavigate('library')}>
              Lihat semua {tracks.length} lagu
            </button>
          </div>
        )}
      </Section>
    </>
  );
}
