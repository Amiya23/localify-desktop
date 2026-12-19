import {
  IconPlay,
  IconPause,
  IconPrev,
  IconNext,
  IconShuffle,
  IconRepeat,
  IconRepeatOne,
  IconHeart,
  IconVolume,
  IconVolumeLow,
  IconVolumeMute,
  IconQueue,
  IconClock,
  IconLyrics
} from '../Icons.jsx';
import { Slider, fmtTime } from '../Player.jsx';
import { formatCountdown, SLEEP_TIMER_OPTIONS } from '../sleepTimer.mjs';
import { Art } from './Art.jsx';

const REPEAT_TITLES = { off: 'Ulangi: mati', all: 'Ulangi: semua', one: 'Ulangi: satu lagu' };

function SleepControl({ sleep, hasTrack }) {
  return (
    <div className="sleep-control">
      <button
        className={`ctrl ${sleep.open || sleep.active ? 'on' : ''}`}
        onClick={() => sleep.setOpen((open) => !open)}
        title="Sleep timer"
        aria-label="Sleep timer"
        aria-expanded={sleep.open}
      >
        <IconClock size={18} />
      </button>
      {sleep.active && (
        <span className="sleep-status">
          {sleep.atEnd ? 'Akhir lagu' : formatCountdown(sleep.remaining || 0)}
        </span>
      )}
      {sleep.open && (
        <div className="sleep-menu" role="menu" aria-label="Sleep timer">
          <div className="sleep-menu-title">Musik berhenti</div>
          <button className="sleep-option" onClick={sleep.startAtEnd} disabled={!hasTrack}>
            Setelah lagu ini
          </button>
          <div className="sleep-menu-divider" />
          {SLEEP_TIMER_OPTIONS.map((minutes) => (
            <button className="sleep-option" key={minutes} onClick={() => sleep.start(minutes)}>
              Dalam {minutes} menit
            </button>
          ))}
          {sleep.active && (
            <button className="sleep-option sleep-cancel" onClick={sleep.cancel}>
              Batalkan timer
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PlayerBar({
  current,
  isPlaying,
  isFavorite,
  onToggleFav,
  shuffle,
  onToggleShuffle,
  repeat,
  onCycleRepeat,
  onPrev,
  onNext,
  onTogglePlay,
  time,
  duration,
  onSeekPreview,
  onSeekCommit,
  volume,
  muted,
  onToggleMute,
  onVolume,
  queueOpen,
  onToggleQueue,
  lyricsOpen,
  onToggleLyrics,
  sleep
}) {
  const total = duration || current?.duration || 0;

  return (
    <div className="player">
      <div className="player-left">
        <Art src={current?.coverUrl} className="player-art" fallbackSize={22} />
        <div
          className="player-meta"
          onClick={() => current && onToggleLyrics()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (current) onToggleLyrics();
            }
          }}
          title={current ? 'Klik untuk lihat lirik' : 'Pilih lagu dari library'}
          aria-label="Buka lirik"
        >
          <div className="player-title">{current ? current.title : 'Belum ada lagu diputar'}</div>
          <div className="player-artist">{current ? current.artist : 'Pilih lagu dari library'}</div>
        </div>
        {current && (
          <button
            className={`icon-btn ${isFavorite ? 'fav-on' : ''}`}
            style={isFavorite ? { color: 'var(--red)' } : undefined}
            onClick={() => onToggleFav(current)}
            title="Sukai"
          >
            <IconHeart size={17} filled={isFavorite} />
          </button>
        )}
      </div>

      <div className="player-center">
        <div className="controls">
          <button className={`ctrl ${shuffle ? 'on' : ''}`} onClick={onToggleShuffle} title="Acak">
            <IconShuffle size={17} />
          </button>
          <button className="ctrl" onClick={onPrev} title="Sebelumnya">
            <IconPrev size={18} />
          </button>
          <button className="ctrl-play" onClick={onTogglePlay} title={isPlaying ? 'Jeda' : 'Putar'}>
            {isPlaying ? <IconPause size={19} /> : <IconPlay size={19} />}
          </button>
          <button className="ctrl" onClick={onNext} title="Berikutnya">
            <IconNext size={18} />
          </button>
          <button
            className={`ctrl ${repeat !== 'off' ? 'on' : ''}`}
            onClick={onCycleRepeat}
            title={REPEAT_TITLES[repeat] || REPEAT_TITLES.off}
          >
            {repeat === 'one' ? <IconRepeatOne size={17} /> : <IconRepeat size={17} />}
          </button>
        </div>
        <div className="progress-row">
          <span className="time">{fmtTime(time)}</span>
          <Slider value={time} max={total} onChange={onSeekPreview} onCommit={onSeekCommit} />
          <span className="time">{fmtTime(total)}</span>
        </div>
      </div>

      <div className="player-right">
        <div className="ctrl-group">
          <button className="ctrl" onClick={onToggleMute} title={muted ? 'Bunyikan' : 'Bisukan'}>
            {muted || volume === 0 ? (
              <IconVolumeMute size={18} />
            ) : volume < 0.5 ? (
              <IconVolumeLow size={18} />
            ) : (
              <IconVolume size={18} />
            )}
          </button>
          <Slider className="vol-slider" value={muted ? 0 : volume} max={1} onChange={onVolume} />
          <span className="ctrl-sep" aria-hidden="true" />
          <button
            className={`ctrl ${queueOpen ? 'on' : ''}`}
            onClick={onToggleQueue}
            title="Antrian"
            aria-expanded={queueOpen}
          >
            <IconQueue size={18} />
          </button>
          <button
            className={`ctrl ${lyricsOpen ? 'on' : ''}`}
            onClick={onToggleLyrics}
            title={lyricsOpen ? 'Sembunyikan lirik' : 'Tampilkan lirik'}
            aria-label="Lirik"
            aria-expanded={lyricsOpen}
          >
            <IconLyrics size={18} />
          </button>
          <SleepControl sleep={sleep} hasTrack={!!current} />
        </div>
      </div>
    </div>
  );
}
