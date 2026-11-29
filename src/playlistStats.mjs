/**
 * Versi renderer dari helper statistik playlist.
 * Logikanya harus sama dengan electron/library.js (ada tes terpisah).
 */

/** "1 jam 2 mnt" / "15 mnt" / "kurang dari 1 mnt" / "—" */
export function formatTotalDuration(totalSeconds) {
  const sec = Number(totalSeconds);
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  if (sec < 60) return 'kurang dari 1 mnt';
  const minutes = Math.round(sec / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} mnt`;
  return rest ? `${hours} jam ${rest} mnt` : `${hours} jam`;
}

export function sourceStats(source) {
  const tracks = source && Array.isArray(source.tracks) ? source.tracks : [];
  let totalSeconds = 0;
  for (const t of tracks) {
    const d = Number(t && t.duration);
    if (Number.isFinite(d) && d > 0) totalSeconds += d;
  }
  return { count: tracks.length, totalSeconds };
}
