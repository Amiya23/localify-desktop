'use strict';
/* Gambar ikon thumbar 16x16 (prev/play/pause/next) tanpa dependensi:
 * PNG grayscale 8-bit + alpha, digambar per-piksel, zlib node.
 * Warna: putih penuh (tampak jelas di thumbnail taskbar gelap/terang).
 */
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const S = 16;
const W = 0.9; // ketebalan garis

function buatKanvas() {
  return Array.from({ length: S }, () => new Array(S).fill(0));
}

function piksel(c, x, y) {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi >= 0 && xi < S && yi >= 0 && yi < S) c[yi][xi] = 1;
}

/* garis antara dua titik (Bresenham sederhana) */
function garis(c, x0, y0, x1, y1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    piksel(c, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
  }
}

function segitigaIsi(c, x0, y0, x1, y1, x2, y2) {
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const d1 = (x1 - x0) * (py - y0) - (y1 - y0) * (px - x0);
      const d2 = (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1);
      const d3 = (x0 - x2) * (py - y2) - (y0 - y2) * (px - x2);
      const negatif = d1 < 0 || d2 < 0 || d3 < 0;
      const positif = d1 > 0 || d2 > 0 || d3 > 0;
      if (!(negatif && positif)) c[y][x] = 1;
    }
  }
}

function persegiIsi(c, x0, y0, x1, y1) {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
      if (x >= 0 && x < S && y >= 0 && y < S) c[y][x] = 1;
}

const gambar = {
  prev(c) {
    segitigaIsi(c, 10, 3, 10, 12, 3, 7.5);   // segiempat kiri
    persegiIsi(c, 12, 3, 13, 12);            // garis vertikal kanan
  },
  next(c) {
    segitigaIsi(c, 5, 3, 5, 12, 12, 7.5);
    persegiIsi(c, 2, 3, 3, 12);
  },
  play(c) {
    segitigaIsi(c, 4, 2, 4, 13, 13, 7.5);
  },
  pause(c) {
    persegiIsi(c, 4, 3, 6, 12);
    persegiIsi(c, 9, 3, 11, 12);
  }
};

/* --- PNG grayscale+alpha 8-bit --- */
function crc32(buf) {
  let c, tabel = crc32.tabel;
  if (!tabel) {
    tabel = crc32.tabel = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabel[n] = c;
    }
  }
  c = 0xffffffff;
  for (const b of buf) c = tabel[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const tipe = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tipe, data])));
  return Buffer.concat([len, tipe, data, crc]);
}

function pngDariKanvas(c) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(S, 0);
  ihdr.writeUInt32BE(S, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // RGBA penuh — paling aman untuk konversi HICON Windows
  const raw = Buffer.alloc(S * (S * 4 + 1));
  for (let y = 0; y < S; y++) {
    const off = y * (S * 4 + 1);
    raw[off] = 0; // filter none
    for (let x = 0; x < S; x++) {
      const on = c[y][x];
      raw[off + 1 + x * 4] = on ? 255 : 0;     // R
      raw[off + 2 + x * 4] = on ? 255 : 0;     // G
      raw[off + 3 + x * 4] = on ? 255 : 0;     // B
      raw[off + 4 + x * 4] = on ? 255 : 0;     // A
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

const outDir = path.join(__dirname, '..', 'build', 'thumbar');
fs.mkdirSync(outDir, { recursive: true });
for (const [nama, fn] of Object.entries(gambar)) {
  const c = buatKanvas();
  fn(c);
  fs.writeFileSync(path.join(outDir, `${nama}.png`), pngDariKanvas(c));
  console.log(`${nama}.png ditulis`);
}
