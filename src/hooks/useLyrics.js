import { useEffect, useMemo, useState } from 'react';
import { parseLrc, activeLineIndex } from '../lrc.mjs';

/**
 * Lirik untuk lagu yang sedang diputar: cari .lrc lewat main, parse, dan
 * tentukan baris aktif berdasarkan waktu pemutaran.
 * lyricState: idle | loading | ready | empty | missing
 */
export function useLyrics(current, time) {
  const [lines, setLines] = useState([]);
  const [state, setState] = useState('idle');
  const path = current ? current.path : null;

  useEffect(() => {
    let alive = true;
    if (!path) {
      setLines([]);
      setState('idle');
      return undefined;
    }
    setState('loading');
    setLines([]);
    (async () => {
      try {
        const res = await window.api.lyricsFor(path);
        if (!alive) return;
        if (res && res.ok && res.text) {
          const parsed = parseLrc(res.text);
          setLines(parsed);
          setState(parsed.length ? 'ready' : 'empty');
        } else {
          setState('missing');
        }
      } catch {
        if (alive) setState('missing');
      }
    })();
    return () => {
      alive = false;
    };
  }, [path]);

  const active = useMemo(() => (lines.length ? activeLineIndex(lines, time) : -1), [lines, time]);

  return { lyricLines: lines, lyricState: state, activeLyric: active };
}
