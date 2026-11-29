import React, { useRef, useState, useEffect, useCallback } from 'react';

export function fmtTime(sec) {
  if (!sec || !isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function Slider({ value, max, onChange, onCommit, className = '' }) {
  const ref = useRef(null);
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState(0);

  const pct = max > 0 ? Math.min(100, ((drag ? preview : value) / max) * 100) : 0;

  const posFromEvent = useCallback(
    (e) => {
      const el = ref.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      return ratio * max;
    },
    [max]
  );

  const handleDown = (e) => {
    e.preventDefault();
    const v = posFromEvent(e);
    setDrag(true);
    setPreview(v);
    onChange && onChange(v);
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e) => {
      const v = posFromEvent(e);
      setPreview(v);
      onChange && onChange(v);
    };
    const up = (e) => {
      const v = posFromEvent(e);
      setDrag(false);
      onCommit ? onCommit(v) : onChange && onChange(v);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [drag, posFromEvent, onChange, onCommit]);

  return (
    <div
      ref={ref}
      className={`slider ${className}`}
      onMouseDown={handleDown}
      role="slider"
      aria-valuenow={Math.round(value)}
      aria-valuemax={Math.round(max)}
      tabIndex={-1}
    >
      <div className="slider-track">
        <div className="slider-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="slider-thumb" style={{ left: `${pct}%` }} />
    </div>
  );
}

export function Cover({ src, size, icon, className = '' }) {
  const style = size ? { width: size, height: size } : undefined;
  return (
    <div className={`track-thumb ${className}`} style={style}>
      {src ? <img src={src} alt="" draggable={false} /> : icon || null}
    </div>
  );
}
