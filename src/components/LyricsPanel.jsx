import { IconClose, IconLyrics } from '../Icons.jsx';
import { LyricScroller } from '../LyricScroller.jsx';

/** Panel lirik di atas player bawah (gaya Spotify). */
export function LyricsPanel({ current, lyricState, lyricLines, activeLyric, onSeek, onClose }) {
  return (
    <div className="lyrics-panel">
      <div className="lyrics-panel-head">
        <div className="lyrics-panel-title">
          <IconLyrics size={16} />
          <span>{current ? current.title : 'Belum ada lagu diputar'}</span>
          {current && <span className="lyrics-panel-artist">· {current.artist}</span>}
        </div>
        <button className="icon-btn" onClick={onClose} title="Tutup lirik">
          <IconClose size={15} />
        </button>
      </div>
      <div className="lyrics-panel-body">
        {lyricState === 'loading' && <p className="lyrics-note">Mencari file lirik…</p>}
        {lyricState === 'idle' && (
          <p className="lyrics-note">Putar lagu dulu, liriknya akan muncul di sini.</p>
        )}
        {lyricState === 'missing' && (
          <p className="lyrics-note">
            Lirik tidak ditemukan. Letakkan file <code>.lrc</code> dengan nama sama di samping file
            lagu, atau di subfolder <code>Lyrics</code>.
          </p>
        )}
        {lyricState === 'empty' && (
          <p className="lyrics-note">File lirik ada, tapi tidak ada baris bertimestamp.</p>
        )}
        {lyricState === 'ready' && (
          <LyricScroller lines={lyricLines} active={activeLyric} onSeek={onSeek} variant="panel" />
        )}
      </div>
    </div>
  );
}
