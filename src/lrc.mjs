/**
 * Parser LRC sederhana tapi toleran.
 *
 * Format yang didukung:
 *   [mm:ss.xx] teks        -> satu baris
 *   [mm:ss.xx][mm:ss.xx]   -> beberapa waktu untuk teks yang sama (reff)
 *   [offset:+/-ms]         -> geser semua waktu
 *   [ti:] [ar:] [al:] dst. -> metadata, tidak ditampilkan sebagai lirik
 */

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG = /\[offset:\s*([+-]?\d+)\s*\]/i;
const META_TAG = /^\[(ti|ar|al|by|re|ve|length|offset):/i;

function toSeconds(min, sec, frac) {
  let value = Number(min) * 60 + Number(sec);
  if (frac !== undefined && frac !== '') {
    /* "5" = 500ms, "50" = 500ms, "500" = 500ms -> selalu bagian pecahan detik */
    value += Number(frac.padEnd(3, '0').slice(0, 3)) / 1000;
  }
  return value;
}

export function parseLrc(text) {
  if (typeof text !== 'string' || !text) return [];

  /* Offset bisa muncul di mana saja; ambil dulu. */
  const offsetMatch = text.match(OFFSET_TAG);
  const offsetSec = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0;

  const out = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || META_TAG.test(line)) continue;

    /* Kumpulkan semua tag waktu di awal baris. */
    const times = [];
    TIME_TAG.lastIndex = 0;
    let m;
    let lastEnd = 0;
    while ((m = TIME_TAG.exec(line)) !== null) {
      /* Tag harus berurutan dari awal baris; berhenti kalau ada teks di antaranya. */
      if (m.index !== lastEnd) break;
      times.push(toSeconds(m[1], m[2], m[3]));
      lastEnd = m.index + m[0].length;
    }
    if (!times.length) continue;

    const body = line.slice(lastEnd).trim();
    if (!body) continue;

    for (const t of times) {
      out.push({ time: Math.max(0, Number((t + offsetSec).toFixed(3))), text: body });
    }
  }

  out.sort((a, b) => a.time - b.time);
  return out;
}

/** Indeks baris yang sedang dinyanyikan pada detik tertentu (-1 kalau belum mulai). */
export function activeLineIndex(lines, seconds) {
  if (!Array.isArray(lines) || !lines.length) return -1;
  if (!Number.isFinite(seconds)) return -1;
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= seconds) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}
