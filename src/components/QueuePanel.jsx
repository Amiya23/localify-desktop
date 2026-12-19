import { useState } from 'react';
import { IconClose } from '../Icons.jsx';
import { Art } from './Art.jsx';

export function QueuePanel({ current, upNext, repeat, onMove, onPlay, onClose }) {
  const [dragId, setDragId] = useState(null);

  return (
    <div className="queue-panel">
      <div className="queue-head">
        <h3>Antrian</h3>
        <button className="icon-btn" onClick={onClose} title="Tutup antrian">
          <IconClose size={16} />
        </button>
      </div>
      <div className="queue-body">
        {current && (
          <>
            <div className="queue-label">Sedang Diputar</div>
            <div className="queue-item current">
              <Art src={current.coverUrl} className="track-thumb" fallbackSize={17} />
              <div className="side-meta">
                <div className="side-title">{current.title}</div>
                <div className="side-sub">{current.artist}</div>
              </div>
            </div>
          </>
        )}
        <div className="queue-label">Berikutnya</div>
        {upNext.slice(0, 60).map((t) => (
          <button
            key={t.id}
            className={`queue-item ${dragId === t.id ? 'dragging' : ''}`}
            draggable
            onDragStart={(e) => {
              setDragId(t.id);
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', t.id);
            }}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => {
              if (dragId && dragId !== t.id) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId && dragId !== t.id) onMove(dragId, t.id);
              setDragId(null);
            }}
            onClick={() => onPlay(t)}
            title="Tarik untuk menggeser urutan"
          >
            <Art src={t.coverUrl} className="track-thumb" fallbackSize={17} />
            <div className="side-meta">
              <div className="side-title">{t.title}</div>
              <div className="side-sub">{t.artist}</div>
            </div>
          </button>
        ))}
        {upNext.length === 0 && (
          <p style={{ padding: '14px 10px', fontSize: 13, color: 'var(--text-muted)' }}>
            {repeat === 'all'
              ? 'Antrian akan mengulang dari awal.'
              : 'Belum ada lagu berikutnya. Putar sebuah album atau semua lagu.'}
          </p>
        )}
      </div>
    </div>
  );
}
