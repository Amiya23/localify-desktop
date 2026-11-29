/* Uji parser terhadap seluruh file .lrc asli di folder playlist user. */
import fs from 'node:fs';
import path from 'node:path';
import { parseLrc } from '../src/lrc.mjs';

const DIR = 'E:\\Playlist\\Sunnify\\A - Antithesis - Dika';
const files = fs.readdirSync(DIR).filter((f) => f.toLowerCase().endsWith('.lrc'));

let ok = 0;
let empty = 0;
const problems = [];

for (const f of files) {
  let text;
  try {
    text = fs.readFileSync(path.join(DIR, f), 'utf8');
  } catch (e) {
    problems.push(`${f}: gagal baca (${e.message})`);
    continue;
  }
  const lines = parseLrc(text);
  if (!lines.length) {
    empty += 1;
    problems.push(`${f}: 0 baris terbaca`);
    continue;
  }
  ok += 1;
  if (lines.some((l) => !Number.isFinite(l.time) || l.time < 0)) {
    problems.push(`${f}: ada waktu tidak valid`);
  }
}

console.log(`file .lrc   : ${files.length}`);
console.log(`terbaca     : ${ok}`);
console.log(`kosong      : ${empty}`);
console.log(`masalah     : ${problems.length}`);
for (const p of problems.slice(0, 8)) console.log('  - ' + p);

/* Contoh nyata satu lagu */
const sample = files.find((f) => parseLrc(fs.readFileSync(path.join(DIR, f), 'utf8')).length > 5);
if (sample) {
  const lines = parseLrc(fs.readFileSync(path.join(DIR, sample), 'utf8'));
  console.log(`\ncontoh: ${sample}`);
  for (const l of lines.slice(0, 4)) console.log(`  [${l.time}s] ${l.text}`);
}
