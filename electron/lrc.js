const path = require('path');

/**
 * Cari file .lrc untuk sebuah lagu. Urutan percobaan: samping file lagu
 * (nama sama), lalu tanpa nomor trek, lalu subfolder Lyrics/.
 */
function lrcCandidates(audioPath) {
  if (typeof audioPath !== 'string' || !audioPath) return [];
  const dir = path.dirname(audioPath);
  const base = path.basename(audioPath, path.extname(audioPath));

  const names = [base];
  /* "07 - Judul Lagu" -> "Judul Lagu" */
  const stripped = base.replace(/^\s*\d{1,3}\s*[-._)]\s*/, '').trim();
  if (stripped && stripped !== base) names.push(stripped);

  const out = [];
  const push = (p) => {
    if (!out.includes(p)) out.push(p);
  };

  for (const n of names) {
    push(path.join(dir, `${n}.lrc`));
    push(path.join(dir, `${n}.LRC`));
  }
  for (const n of names) {
    push(path.join(dir, 'Lyrics', `${n}.lrc`));
    push(path.join(dir, 'lyrics', `${n}.lrc`));
  }
  return out;
}

module.exports = { lrcCandidates };
