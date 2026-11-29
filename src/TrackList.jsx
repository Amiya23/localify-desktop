import React, { useMemo, useState } from 'react';
import {
  IconPlay,
  IconPause,
  IconHeart,
  IconMore,
  IconMusic,
  IconShuffle
} from './Icons.jsx';
import { fmtTime } from './Player.jsx';

function TrackArt({ track, size }) {
  return (
    <div className="track-thumb" style={size ? { width: size, height: size } : undefined}>
      {track.cover ? (
        <img src={track.cover} alt="" draggable={false} />
      ) : (
        <IconMusic size={Math.round((size || 38) * 0.45)} />
      )}
    </div>
  );
}

export function TrackTable({
  tracks,
  currentId,
  isPlaying,
  favorites,
  onPlay,
  onToggleFav,
  onReveal,
  onContextMenu,
  showAlbum = true,
  showIndex = true
}) {
  return (
    <div>
      <div className="track-head" style={!showAlbum ? { gridTemplateColumns: '34px 1fr 130px 92px' } : undefined}>
        <span style={{ textAlign: 'center' }}>#</span>
        <span>Judul</span>
        {showAlbum && <span>Album</span>}
        <span>Ditambahkan</span>
        <span style={{ textAlign: 'right' }}>Durasi</span>
      </div>
      <div className="track-list">
        {tracks.map((t, i) => {
          const playing = t.id === currentId;
          return (
            <div
              key={t.id}
              className={`track-row ${playing ? 'playing' : ''}`}
              style={!showAlbum ? { gridTemplateColumns: '34px 1fr 130px 92px' } : undefined}
              onDoubleClick={() => onPlay(t)}
              onContextMenu={(e) => {
                if (!onContextMenu) return;
                e.preventDefault();
                onContextMenu(t, e.clientX, e.clientY);
              }}
            >
              <div className="track-idx" onClick={() => onPlay(t)}>
                {playing ? (
                  <div className={`eq ${isPlaying ? '' : 'paused'}`}>
                    <span />
                    <span />
                    <span />
                  </div>
                ) : (
                  <>
                    <span className="num">{showIndex ? i + 1 : '•'}</span>
                    <span className="play-ico">
                      <IconPlay size={13} />
                    </span>
                  </>
                )}
              </div>

              <div className="track-main" onClick={() => onPlay(t)}>
                <TrackArt track={t} />
                <div className="track-text">
                  <div className="track-name">{t.title}</div>
                  <div className="track-artist">{t.artist}</div>
                </div>
              </div>

              {showAlbum && <div className="track-album">{t.album}</div>}
              <div className="track-album">{t.year || '—'}</div>

              <div className="track-dur">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 2 }}>
                  <div className="track-actions">
                    <button
                      className={`icon-btn ${favorites.has(t.id) ? 'fav-on' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFav(t);
                      }}
                      title={favorites.has(t.id) ? 'Batal suka' : 'Sukai'}
                      aria-pressed={favorites.has(t.id)}
                    >
                      <IconHeart size={15} filled={favorites.has(t.id)} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReveal(t);
                      }}
                      title="Buka di Explorer"
                    >
                      <IconMore size={16} />
                    </button>
                  </div>
                  <span style={{ minWidth: 38 }}>{fmtTime(t.duration)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TrackCard({ track, onPlay, favorites, onToggleFav, isCurrent }) {
  return (
    <div className="card" onDoubleClick={() => onPlay(track)}>
      <div className="card-art" onClick={() => onPlay(track)}>
        {track.cover ? (
          <img src={track.cover} alt="" draggable={false} />
        ) : (
          <IconMusic size={40} />
        )}
        <button
          className="card-play"
          onClick={(e) => {
            e.stopPropagation();
            onPlay(track);
          }}
        >
          <IconPlay size={17} />
        </button>
      </div>
      <div className="card-title" onClick={() => onPlay(track)}>
        {track.title}
      </div>
      <div className="card-sub">{track.artist}</div>
    </div>
  );
}

export function Section({ title, action, onAction, children }) {
  return (
    <div className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {action && (
          <button className="section-link" onClick={onAction}>
            {action}
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
