'use strict';
/* Tes thumbar: thumbnail toolbar taskbar Windows (tombol ⏮ ⏯ ⏭).
 * Fokus pada hal yang benar-benar bisa salah:
 *  - AUMID diset sebelum window dibuat (prasyarat Windows)
 *  - 3 tombol dengan ikon yang benar-benar ada & tipe PNG yang aman
 *  - ikon play/pause berganti sesuai status
 *  - klik tombol mengirim perintah yang tepat ke renderer
 *  - nilai balik setThumbarButtons DIPERIKSA (gagal senyap = bug nyata)
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MAIN = path.join(ROOT, 'electron', 'main.js');
const IKON = path.join(ROOT, 'build', 'thumbar');

const { AUMID, buildThumbarButtons, updateThumbar, makeThumbarActions } = require(
  path.join(ROOT, 'electron', 'thumbar.js')
);

/* Baca header PNG: lebar, tinggi, color type (6 = RGBA). */
function bacaPng(file) {
  const b = fs.readFileSync(file);
  const signatureOk = b.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  );
  return {
    signatureOk,
    lebar: b.readUInt32BE(16),
    tinggi: b.readUInt32BE(20),
    bitDepth: b[24],
    colorType: b[25]
  };
}

test('AUMID sesuai appId di package.json', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.strictEqual(AUMID, pkg.build.appId);
});

test('setAppUserModelId dipanggil sebelum createWindow() dijalankan', () => {
  const main = fs.readFileSync(MAIN, 'utf8');
  /* Yang penting adalah urutan EKSEKUSI di dalam app.whenReady(), bukan
     posisi definisi fungsi createWindow (yang bisa ada di atas). */
  const blok = main.slice(main.indexOf('app.whenReady()'));
  const iAumid = blok.indexOf('setAppUserModelId');
  const iPanggil = blok.indexOf('createWindow();');
  assert.ok(iAumid > -1, 'setAppUserModelId tidak dipanggil di app.whenReady()');
  assert.ok(iPanggil > -1, 'createWindow() tidak dipanggil di app.whenReady()');
  assert.ok(
    iAumid < iPanggil,
    'setAppUserModelId harus dijalankan SEBELUM createWindow()'
  );
  assert.match(blok.slice(iAumid, iAumid + 80), /AUMID|['"]com\./);
});

test('keempat ikon ada, 16x16, dan RGBA (aman untuk HICON Windows)', () => {
  for (const nama of ['prev.png', 'play.png', 'pause.png', 'next.png']) {
    const f = path.join(IKON, nama);
    assert.ok(fs.existsSync(f), `${nama} tidak ada`);
    const p = bacaPng(f);
    assert.ok(p.signatureOk, `${nama} bukan PNG valid`);
    assert.strictEqual(p.lebar, 16, `${nama} lebar salah`);
    assert.strictEqual(p.tinggi, 16, `${nama} tinggi salah`);
    assert.strictEqual(p.bitDepth, 8, `${nama} bit depth salah`);
    assert.strictEqual(p.colorType, 6, `${nama} harus RGBA (color type 6)`);
  }
});

test('tiga tombol dengan urutan prev / toggle / next dan ikon sesuai status', () => {
  const saatJeda = buildThumbarButtons(IKON, { isPlaying: false });
  const saatPutar = buildThumbarButtons(IKON, { isPlaying: true });

  assert.strictEqual(saatJeda.length, 3);
  assert.deepStrictEqual(
    saatJeda.map((t) => path.basename(t.icon)),
    ['prev.png', 'play.png', 'next.png']
  );
  assert.deepStrictEqual(
    saatPutar.map((t) => path.basename(t.icon)),
    ['prev.png', 'pause.png', 'next.png']
  );
  assert.strictEqual(saatPutar[1].tooltip, 'Jeda');
  assert.strictEqual(saatJeda[1].tooltip, 'Putar');
});

test('tidak memakai flag yang tidak dikenal Electron (bikin ditolak Windows)', () => {
  /* Regresi: flags 'nodelay' TIDAK dikenal Electron dan membuat
     setThumbarButtons mengembalikan false tanpa error. */
  const tombol = buildThumbarButtons(IKON, { isPlaying: true });
  const DIIZINKAN = ['enabled', 'dismissonclick', 'nobackground', 'noninteractive'];
  for (const t of tombol) {
    if (!t.flags) continue;
    for (const f of t.flags) {
      assert.ok(DIIZINKAN.includes(f), `flag "${f}" tidak dikenal Electron`);
    }
  }
});

test('klik tombol mengirim perintah yang tepat', () => {
  const terkirim = [];
  const acts = makeThumbarActions((c) => terkirim.push(c));
  acts.prev();
  acts.toggle();
  acts.next();
  assert.deepStrictEqual(terkirim, ['previous-track', 'toggle-playback', 'next-track']);
});

test('updateThumbar melaporkan GAGAL kalau setThumbarButtons mengembalikan false', () => {
  const catatan = [];
  const palsu = {
    isDestroyed: () => false,
    isMinimized: () => false,
    webContents: { isDestroyed: () => false, send() {} },
    setThumbarButtons: () => false // Windows menolak (mis. ikon tak terbaca)
  };
  const r = updateThumbar(palsu, IKON, { isPlaying: false }, (m) => catatan.push(m));
  assert.strictEqual(r.ok, false, 'harus melaporkan gagal, bukan sukses');
  assert.match(r.reason, /ditolak/i);
  assert.ok(catatan.some((m) => /false/.test(m)), 'hasil sebenarnya harus dicatat');
});

test('updateThumbar melaporkan SUKSES saat Windows menerima', () => {
  const palsu = {
    isDestroyed: () => false,
    isMinimized: () => false,
    webContents: { isDestroyed: () => false, send() {} },
    setThumbarButtons: () => true
  };
  const r = updateThumbar(palsu, IKON, { isPlaying: true });
  assert.strictEqual(r.ok, true);
});

test('updateThumbar menolak dengan jelas kalau berkas ikon hilang', () => {
  const catatan = [];
  const palsu = {
    isDestroyed: () => false,
    isMinimized: () => false,
    webContents: { isDestroyed: () => false, send() {} },
    setThumbarButtons: () => true
  };
  const r = updateThumbar(palsu, path.join(ROOT, 'tests', 'tidak-ada'), {}, (m) =>
    catatan.push(m)
  );
  assert.strictEqual(r.ok, false);
  assert.match(r.reason, /ikon hilang/i);
});

test('updateThumbar TIDAK memasang tombol saat window belum tampil', () => {
  /* Regresi: memasang toolbar saat window masih tersembunyi membuat Windows
     mengabaikannya, tetapi Electron menandai "sudah dipasang" sehingga semua
     pembaruan berikutnya tidak pernah muncul di preview taskbar. */
  let dipanggil = 0;
  const palsu = {
    isDestroyed: () => false,
    isVisible: () => false,
    isMinimized: () => false,
    webContents: { isDestroyed: () => false, send() {} },
    setThumbarButtons: () => {
      dipanggil++;
      return true;
    }
  };
  const r = updateThumbar(palsu, IKON, { isPlaying: false });
  assert.strictEqual(r.ok, false);
  assert.match(r.reason, /belum tampil/i);
  assert.strictEqual(dipanggil, 0, 'setThumbarButtons tidak boleh dipanggil');
});

test('updateThumbar menolak ikon yang gagal dimuat (NativeImage kosong)', () => {
  let dipanggil = 0;
  const palsu = {
    isDestroyed: () => false,
    isVisible: () => true,
    isMinimized: () => false,
    webContents: { isDestroyed: () => false, send() {} },
    setThumbarButtons: () => {
      dipanggil++;
      return true;
    }
  };
  const r = updateThumbar(palsu, IKON, { isPlaying: false }, null, () => ({
    isEmpty: () => true
  }));
  assert.strictEqual(r.ok, false);
  assert.match(r.reason, /tidak terbaca/i);
  assert.strictEqual(dipanggil, 0);
});

test('buildThumbarButtons memakai pemuat ikon (NativeImage di produksi)', () => {
  const dimuat = [];
  const tombol = buildThumbarButtons(IKON, { isPlaying: true }, null, (file) => {
    dimuat.push(file);
    return { file };
  });
  assert.strictEqual(dimuat.length, 3);
  assert.deepStrictEqual(
    tombol.map((t) => path.basename(t.icon.file)),
    ['prev.png', 'pause.png', 'next.png']
  );
});

test('main.js memasang ulang thumbar setelah window tampil', () => {
  const main = fs.readFileSync(MAIN, 'utf8');
  assert.match(main, /mainWindow\.once\('ready-to-show',\s*\(\)\s*=>\s*\{[\s\S]{0,160}applyThumbar\(\)/);
  assert.match(main, /mainWindow\.on\('show',\s*\(\)\s*=>\s*applyThumbar\(\)\)/);
  assert.match(main, /nativeImage\.createFromPath/);
  /* Bug lama: updateThumbar mengembalikan objek {ok}, bukan boolean. */
  assert.match(main, /if \(!result\.ok &&/);
  assert.doesNotMatch(main, /result === false/);
});

test('isExpectedSkip hanya untuk window yang belum siap', () => {
  const { isExpectedSkip } = require('../electron/thumbar.js');
  assert.strictEqual(isExpectedSkip({ ok: false, reason: 'window belum tampil' }), true);
  assert.strictEqual(isExpectedSkip({ ok: false, reason: 'window sedang minimized' }), true);
  assert.strictEqual(isExpectedSkip({ ok: false, reason: 'ditolak Windows' }), false);
  assert.strictEqual(isExpectedSkip({ ok: true, reason: 'terpasang' }), false);
});
