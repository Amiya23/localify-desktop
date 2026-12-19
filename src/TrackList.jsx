import { memo, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { IconPlay, IconHeart, IconMore, IconMusic } from './Icons.jsx';
import { fmtTime } from './Player.jsx';
import { visibleRange } from './virtualRange.mjs';
import { trackKeyAction } from './trackKeys.mjs';

/* Di atas jumlah ini daftar divirtualisasi: hanya baris yang terlihat yang
 * dirender. Daftar pendek tetap dirender penuh (lebih sederhana, dan Ctrl+F
 * bawaan tetap menemukan semua baris). */
const VIRTUALIZE_AFTER = 150;
const DEFAULT_ROW_HEIGHT = 52;
const NO_ALBUM_COLUMNS = { gridTemplateColumns: '34px 1fr 130px 92px' };

function TrackArt({ track, size }) {
  return (
    <div className="track-thumb" style={size ? { width: size, height: size } : undefined}>
      {track.coverUrl ? (
        <img src={track.coverUrl} alt="" draggable={false} loading="lazy" />
      ) : (
        <IconMusic size={Math.round((size || 38) * 0.45)} />
      )}
    </div>
  );
}

const TrackRow = memo(function TrackRow({
  track: t,
  index,
  playing,
  isPlaying,
  isFavorite,
  showAlbum,
  showIndex,
  onPlay,
  onToggleFav,
  onContextMenu,
  drag,
  dragging,
  dropMark,
  focusable,
  onFocusRow
}) {
  return (
    <div
      data-id={t.id}
      role="listitem"
      tabIndex={focusable ? 0 : -1}
      aria-label={`${t.title} – ${t.artist}`}
      onFocus={(e) => {
        if (e.target === e.currentTarget) onFocusRow(t.id);
      }}
      className={`track-row ${playing ? 'playing' : ''} ${dragging ? 'dragging' : ''} ${
        dropMark ? `drop-${dropMark}` : ''
      }`}
      style={showAlbum ? undefined : NO_ALBUM_COLUMNS}
      draggable={!!drag}
      onDragStart={drag ? (e) => drag.start(e, t) : undefined}
      onDragOver={drag ? (e) => drag.over(e, t) : undefined}
      onDrop={drag ? (e) => drag.drop(e, t) : undefined}
      onDragEnd={drag ? drag.end : undefined}
      title={drag ? 'Tarik untuk menggeser urutan' : undefined}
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
            <span className="num">{showIndex ? index + 1 : '•'}</span>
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
              className={`icon-btn ${isFavorite ? 'fav-on' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleFav(t);
              }}
              title={isFavorite ? 'Batal suka' : 'Sukai'}
              aria-pressed={isFavorite}
            >
              <IconHeart size={15} filled={isFavorite} />
            </button>
            <button
              className="icon-btn"
              onClick={(e) => {
                e.stopPropagation();
                if (!onContextMenu) return;
                const r = e.currentTarget.getBoundingClientRect();
                onContextMenu(t, r.left, r.bottom + 4);
              }}
              title="Lainnya"
              aria-haspopup="menu"
            >
              <IconMore size={16} />
            </button>
          </div>
          <span style={{ minWidth: 38 }}>{fmtTime(t.duration)}</span>
        </div>
      </div>
    </div>
  );
});

/**
 * Hitung rentang baris yang terlihat di dalam `scrollRoot`. Tinggi baris
 * diukur dari DOM (jarak antar dua baris), jadi tetap benar kalau CSS berubah.
 */
function useVirtualRows(count, scrollRoot, listRef, enabled) {
  const rowHeight = useRef(DEFAULT_ROW_HEIGHT);
  const [range, setRange] = useState(() => ({ start: 0, end: Math.min(count, 60) }));

  useLayoutEffect(() => {
    if (!enabled) return undefined;
    const root = scrollRoot && scrollRoot.current;
    const list = listRef.current;
    if (!root || !list) return undefined;

    let frame = 0;
    const update = () => {
      frame = 0;
      const rows = list.querySelectorAll('.track-row');
      if (rows.length >= 2) {
        const h = rows[1].offsetTop - rows[0].offsetTop;
        if (h > 0) rowHeight.current = h;
      } else if (rows.length === 1 && rows[0].offsetHeight > 0) {
        rowHeight.current = rows[0].offsetHeight;
      }
      const listTop = list.getBoundingClientRect().top - root.getBoundingClientRect().top;
      const next = visibleRange({
        count,
        rowHeight: rowHeight.current,
        listTop,
        viewportHeight: root.clientHeight,
        overscan: 12
      });
      setRange((r) => (r.start === next.start && r.end === next.end ? r : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    root.addEventListener('scroll', schedule, { passive: true });
    const ro = new ResizeObserver(schedule);
    ro.observe(root);
    return () => {
      root.removeEventListener('scroll', schedule);
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count, enabled, scrollRoot, listRef]);

  if (!enabled) return { start: 0, end: count, rowHeight: rowHeight.current };
  const end = Math.min(range.end, count);
  return { start: Math.min(range.start, end), end, rowHeight: rowHeight.current };
}

export function TrackTable({
  tracks,
  currentId,
  isPlaying,
  favorites,
  onPlay,
  onToggleFav,
  onContextMenu,
  scrollRoot,
  onReorder,
  onRemove,
  showAlbum = true,
  showIndex = true
}) {
  const listRef = useRef(null);
  /* Baris yang menerima Tab (roving tabindex): hanya satu baris yang bisa
   * di-Tab, sisanya lewat panah. Disimpan per id supaya tetap benar setelah
   * daftar diurutkan ulang. */
  const [focusId, setFocusId] = useState(null);
  const keyboardMove = useRef(false);
  const [dragId, setDragId] = useState(null);
  const [drop, setDrop] = useState(null); // { id, placement }
  const dragTrack = useRef(null);

  /* Tarik-lepas hanya aktif kalau pemanggil bisa menyimpan urutan baru
   * (playlist manual). Separuh atas baris = taruh sebelum, bawah = sesudah. */
  const drag = useMemo(() => {
    if (!onReorder) return null;
    const placementOf = (e) => {
      const r = e.currentTarget.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2 ? 'before' : 'after';
    };
    const reset = () => {
      dragTrack.current = null;
      setDragId(null);
      setDrop(null);
    };
    return {
      start(e, t) {
        dragTrack.current = t;
        setDragId(t.id);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', t.id);
      },
      over(e, t) {
        const from = dragTrack.current;
        if (!from || from.id === t.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const placement = placementOf(e);
        setDrop((d) => (d && d.id === t.id && d.placement === placement ? d : { id: t.id, placement }));
      },
      drop(e, t) {
        e.preventDefault();
        const from = dragTrack.current;
        if (from && from.id !== t.id) onReorder(from, t, placementOf(e));
        reset();
      },
      end: reset
    };
  }, [onReorder]);
  const virtual = !!scrollRoot && tracks.length > VIRTUALIZE_AFTER;
  const { start, end, rowHeight } = useVirtualRows(tracks.length, scrollRoot, listRef, virtual);
  const visible = virtual ? tracks.slice(start, end) : tracks;
  const focusIndex = Math.max(0, focusId ? tracks.findIndex((t) => t.id === focusId) : 0);
  const tabId = tracks.length ? tracks[Math.min(focusIndex, tracks.length - 1)].id : null;

  /* Fokus pindah lewat keyboard: fokuskan barisnya. Kalau baris itu belum
   * dirender (daftar virtual), gulir dulu; efek ini jalan lagi setelah
   * rentang baris berubah. */
  useLayoutEffect(() => {
    if (!keyboardMove.current || !focusId) return;
    const list = listRef.current;
    if (!list) return;
    const el = list.querySelector(`[data-id="${CSS.escape(focusId)}"]`);
    if (el) {
      keyboardMove.current = false;
      el.focus();
      return;
    }
    const root = scrollRoot && scrollRoot.current;
    const index = tracks.findIndex((t) => t.id === focusId);
    if (!root || index === -1) {
      keyboardMove.current = false;
      return;
    }
    const listTop = list.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    root.scrollTop = listTop + index * rowHeight - root.clientHeight / 2;
  }, [focusId, start, end, tracks, scrollRoot, rowHeight]);

  const onKeyDown = (e) => {
    /* Hanya saat fokus di baris itu sendiri, bukan di tombol hati / ⋯. */
    const row = e.target;
    if (!row.classList || !row.classList.contains('track-row')) return;
    const index = tracks.findIndex((t) => t.id === row.dataset.id);
    const action = trackKeyAction(e, {
      index,
      count: tracks.length,
      canReorder: !!onReorder,
      canRemove: !!onRemove
    });
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    const t = tracks[index];
    if (action.type === 'focus') {
      keyboardMove.current = true;
      setFocusId(tracks[action.index].id);
    } else if (action.type === 'play') {
      onPlay(t);
    } else if (action.type === 'remove') {
      /* Fokus pindah ke baris berikutnya (atau sebelumnya kalau terakhir). */
      const neighbor = tracks[index + 1] || tracks[index - 1];
      keyboardMove.current = !!neighbor;
      setFocusId(neighbor ? neighbor.id : null);
      onRemove(t);
    } else if (action.type === 'move') {
      keyboardMove.current = true;
      onReorder(t, tracks[action.targetIndex], action.placement);
    } else if (action.type === 'menu' && onContextMenu) {
      const r = row.getBoundingClientRect();
      onContextMenu(t, r.left + 40, r.top + r.height / 2);
    }
  };
  const listStyle = virtual
    ? { paddingTop: start * rowHeight, paddingBottom: (tracks.length - end) * rowHeight }
    : undefined;

  return (
    <div>
      <div className="track-head" style={showAlbum ? undefined : NO_ALBUM_COLUMNS}>
        <span style={{ textAlign: 'center' }}>#</span>
        <span>Judul</span>
        {showAlbum && <span>Album</span>}
        <span>Tahun</span>
        <span style={{ textAlign: 'right' }}>Durasi</span>
      </div>
      <div className="track-list" ref={listRef} style={listStyle} role="list" onKeyDown={onKeyDown}>
        {visible.map((t, i) => (
          <TrackRow
            key={t.id}
            track={t}
            index={(virtual ? start : 0) + i}
            playing={t.id === currentId}
            isPlaying={isPlaying}
            isFavorite={favorites.has(t.id)}
            showAlbum={showAlbum}
            showIndex={showIndex}
            onPlay={onPlay}
            onToggleFav={onToggleFav}
            onContextMenu={onContextMenu}
            drag={drag}
            dragging={dragId === t.id}
            dropMark={drop && drop.id === t.id ? drop.placement : null}
            focusable={t.id === tabId}
            onFocusRow={setFocusId}
          />
        ))}
      </div>
    </div>
  );
}

export function TrackCard({ track, onPlay }) {
  return (
    <div className="card" onDoubleClick={() => onPlay(track)}>
      <div className="card-art" onClick={() => onPlay(track)}>
        {track.coverUrl ? (
          <img src={track.coverUrl} alt="" draggable={false} loading="lazy" />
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
