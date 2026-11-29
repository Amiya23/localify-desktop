'use strict';
/* Berkas uji yang dibuat sendiri: WAV senyap minimal, cukup untuk dipindai
 * music-metadata tanpa membawa berkas biner ke dalam repo. */
const fs = require('node:fs');

function buatWav(tujuan, detik = 0.3) {
  const rate = 8000;
  const n = Math.floor(rate * detik);
  const data = Buffer.alloc(n * 2);
  const buf = Buffer.alloc(44 + data.length);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + data.length, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(data.length, 40);
  data.copy(buf, 44);
  fs.writeFileSync(tujuan, buf);
}

module.exports = { buatWav };
