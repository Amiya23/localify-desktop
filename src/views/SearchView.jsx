import { IconSearch, IconMic } from '../Icons.jsx';
import { TrackTable, Section } from '../TrackList.jsx';

export function SearchView({ query, onQuery, results, artists, table, scrollRoot, onPlay, onSortShortcut }) {
  return (
    <>
      <div style={{ padding: '18px 26px 0' }}>
        <div className="hero-title" style={{ fontSize: 32 }}>
          Cari
        </div>
      </div>

      {!query.trim() && (
        <>
          <div className="chip-row" style={{ marginTop: 18 }}>
            <span className="chip active">Semua Lagu</span>
            <span className="chip" onClick={() => onSortShortcut('artist', 'asc')}>
              Urut Artis
            </span>
            <span className="chip" onClick={() => onSortShortcut('year', 'desc')}>
              Urut Tahun
            </span>
          </div>
          <Section title="Jelajahi Artis">
            <div className="card-grid">
              {artists.slice(0, 12).map((a) => (
                <div className="card" key={a.name} onClick={() => onQuery(a.name)}>
                  <div className="card-art" style={{ borderRadius: '50%' }}>
                    {a.coverUrl ? (
                      <img src={a.coverUrl} alt="" draggable={false} loading="lazy" />
                    ) : (
                      <IconMic size={38} />
                    )}
                  </div>
                  <div className="card-title">{a.name}</div>
                  <div className="card-sub">{a.count} lagu</div>
                </div>
              ))}
            </div>
          </Section>
        </>
      )}

      {results && (
        <>
          <div className="count-line" style={{ paddingTop: 16 }}>
            {results.tracks.length} hasil untuk “{query}”
          </div>
          {results.tracks.length > 0 ? (
            <div style={{ padding: '0 12px 26px' }}>
              <TrackTable
                {...table}
                scrollRoot={scrollRoot}
                tracks={results.tracks}
                onPlay={(t) => onPlay(t, results.tracks)}
              />
            </div>
          ) : (
            <div className="empty">
              <IconSearch size={44} style={{ color: 'var(--text-muted)' }} />
              <h3>Tidak ada hasil</h3>
              <p>Coba kata kunci lain — judul lagu, nama artis, atau album.</p>
            </div>
          )}
        </>
      )}
    </>
  );
}
