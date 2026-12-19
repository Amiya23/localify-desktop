'use strict';
/* Kelola playlist manual, favorit yang selamat saat file/folder dipindah,
 * dan pemulihan posisi putar + antrian setelah restart.
 *
 * Folder musik dibuat sendiri (bukan dari run.cjs) karena suite ini
 * me-rename dan memindahkan isinya. Durasi tiap WAV berbeda supaya ukuran
 * filenya unik (dipakai untuk mencocokkan file yang di-rename).
 */
const fs = require('node:fs');
const path = require('node:path');
const { waitFor, buatPelapor, sleep } = require('../lib/cdp.cjs');
const { buatWav } = require('../lib/fixtures.cjs');

const js = (v) => JSON.stringify(v);
const api = (expr) => `(async () => JSON.stringify(await ${expr}))()`;

const judulBaris = `[...document.querySelectorAll('.track-row .track-name')].map((n) => n.textContent).join(',')`;

/** Klik kanan baris lagu lalu pilih item menu. */
function menuLagu(judul, item) {
  return `(async () => {
    const row = [...document.querySelectorAll('.track-row')].find((r) => r.querySelector('.track-name')?.textContent === ${js(judul)});
    if (!row) return 'baris tidak ada';
    const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 }));
    await new Promise((res) => setTimeout(res, 50));
    const btn = [...document.querySelectorAll('.ctx-item')].find((b) => b.textContent === ${js(item)});
    if (!btn) return 'item tidak ada: ' + [...document.querySelectorAll('.ctx-item')].map((b) => b.textContent).join(' | ');
    if (btn.disabled) return 'item nonaktif';
    btn.click();
    return 'ok';
  })()`;
}

/** Tarik baris `dari` ke separuh atas baris `ke` (taruh sebelum). */
function tarik(dari, ke) {
  return `(() => {
    const find = (t) => [...document.querySelectorAll('.track-row')].find((r) => r.querySelector('.track-name')?.textContent === t);
    const a = find(${js(dari)});
    const b = find(${js(ke)});
    if (!a || !b) return 'baris tidak ada';
    const dt = new DataTransfer();
    const rb = b.getBoundingClientRect();
    const opt = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: rb.left + 20, clientY: rb.top + 2 };
    a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    b.dispatchEvent(new DragEvent('dragover', opt));
    b.dispatchEvent(new DragEvent('drop', opt));
    a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    return 'ok';
  })()`;
}

function bukaSidebar(nama) {
  return `(() => {
    const b = [...document.querySelectorAll('.side-row')].find((n) => n.querySelector('.side-title')?.textContent === ${js(nama)});
    if (b) b.click();
    return !!b;
  })()`;
}

module.exports = async function sesi(ctx) {
  const lapor = buatPelapor();
  const { cek } = lapor;
  const data = ctx.userData('sesi');
  const musik = path.join(ctx.root, 'music-sesi');
  const pindahan = path.join(ctx.root, 'music-sesi-pindah');
  fs.mkdirSync(musik, { recursive: true });
  ['01 - Alfa', '02 - Bravo', '03 - Charlie', '04 - Delta'].forEach((n, i) =>
    buatWav(path.join(musik, `${n}.wav`), 20 + i)
  );

  const readState = () => JSON.parse(fs.readFileSync(path.join(data, 'state.json'), 'utf8'));
  let ids = {};
  let playlistId = null;

  /* ---------------- sesi 1: edit playlist, favorit, posisi ---------------- */
  await ctx.buka(data, async ({ ev }) => {
    const scan = JSON.parse(await ev(api(`window.api.scanLibrary(${js(musik)})`)));
    cek('scan folder sesi', scan.ok === true && scan.tracks.length === 4, `${(scan.tracks || []).length} track`);
    const byTitle = Object.fromEntries(scan.tracks.map((t) => [t.title, t]));
    ids = Object.fromEntries(scan.tracks.map((t) => [t.title, t.id]));

    const made = JSON.parse(await ev(api(`window.api.createPlaylist('Edit')`)));
    playlistId = made.created.id;
    await ev(api(`window.api.addToPlaylist(${js(playlistId)}, ${js(['Alfa', 'Bravo', 'Charlie', 'Delta'].map((t) => byTitle[t].path))})`));

    /* Muat ulang supaya renderer tahu playlist & lagu baru. */
    await ev('location.reload(), true');
    await waitFor(ev, `${bukaSidebar('Edit')} ? 'ok' : null`, 20000);
    const awal = await waitFor(ev, `(() => { const t = ${judulBaris}; return t.split(',').length === 4 ? t : null; })()`, 10000);
    cek('playlist manual tampil berurutan', awal === 'Alfa,Bravo,Charlie,Delta', awal);

    cek('menu: "Pindah ke paling atas" tersedia', (await ev(menuLagu('Delta', 'Pindah ke paling atas'))) === 'ok');
    const setelahAtas = await waitFor(ev, `(() => { const t = ${judulBaris}; return t.startsWith('Delta') ? t : null; })()`, 5000);
    cek('lagu dipindah ke paling atas', setelahAtas === 'Delta,Alfa,Bravo,Charlie', setelahAtas);

    const keluar = await ev(menuLagu('Bravo', 'Keluarkan dari "Edit"'));
    cek('menu: "Keluarkan dari playlist" tersedia', keluar === 'ok', keluar);
    const setelahKeluar = await waitFor(ev, `(() => { const t = ${judulBaris}; return t.split(',').length === 3 ? t : null; })()`, 5000);
    cek('lagu dikeluarkan dari playlist', setelahKeluar === 'Delta,Alfa,Charlie', setelahKeluar);

    /* Batalkan lewat tombol di toast: kembali ke posisi semula. */
    const batal = await ev(`(() => { const b = document.querySelector('.toast-action'); if (!b) return 'tidak ada'; b.click(); return b.textContent; })()`);
    cek('toast menawarkan "Batalkan"', batal === 'Batalkan', batal);
    const setelahBatal = await waitFor(ev, `(() => { const t = ${judulBaris}; return t.split(',').length === 4 ? t : null; })()`, 5000);
    cek('batalkan mengembalikan lagu ke posisi semula', setelahBatal === 'Delta,Alfa,Bravo,Charlie', setelahBatal);
    const lagi = await ev(menuLagu('Bravo', 'Keluarkan dari "Edit"'));
    cek('keluarkan lagi setelah batal', lagi === 'ok', lagi);
    await waitFor(ev, `(() => { const t = ${judulBaris}; return t.split(',').length === 3 ? t : null; })()`, 5000);

    /* Tombol ⋯ membuka menu yang sama dengan klik kanan. */
    const lainnya = await ev(`(async () => {
      document.querySelector('.track-row .track-actions button[title="Lainnya"]').click();
      await new Promise((r) => setTimeout(r, 50));
      const items = [...document.querySelectorAll('.ctx-item')].map((b) => b.textContent);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      return items.includes('Buka di Explorer') && items.includes('Naikkan') ? 'ok' : items.join(' | ');
    })()`);
    cek('tombol ⋯ membuka menu lagu', lainnya === 'ok', lainnya);
    cek(
      'tombol "Ganti lokasi" tersedia untuk folder yang masih ada',
      (await ev(`!!document.querySelector('.side-relocate:not(.is-missing)')`)) === true
    );

    cek('menu naik dinonaktifkan untuk lagu teratas', (await ev(menuLagu('Delta', 'Naikkan'))) === 'item nonaktif');
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) || window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) || true`);

    cek('tarik-lepas lagu', (await ev(tarik('Charlie', 'Delta'))) === 'ok');
    const setelahTarik = await waitFor(ev, `(() => { const t = ${judulBaris}; return t.startsWith('Charlie') ? t : null; })()`, 5000);
    cek('tarik-lepas mengubah urutan di layar', setelahTarik === 'Charlie,Delta,Alfa', setelahTarik);
    await sleep(300);
    const tersimpan = JSON.parse(await ev(api(`window.api.playlistTracks(${js(playlistId)})`)));
    cek(
      'urutan & isi playlist tersimpan di main',
      tersimpan.tracks.map((t) => t.title).join(',') === 'Charlie,Delta,Alfa',
      tersimpan.tracks.map((t) => t.title).join(',')
    );
    const lib = JSON.parse(await ev(api('window.api.loadLibrary()')));
    cek('jumlah lagu playlist di sidebar ikut berubah', lib.playlists.find((p) => p.id === playlistId).count === 3);

    /* favorit Alfa lewat tombol hati di baris */
    await ev(`(() => {
      const row = [...document.querySelectorAll('.track-row')].find((r) => r.querySelector('.track-name')?.textContent === 'Alfa');
      row.querySelector('.track-actions .icon-btn').click();
      return true;
    })()`);

    /* putar Charlie dari playlist, lalu geser ke 7,5 detik dan jeda */
    await ev(`(() => {
      const row = [...document.querySelectorAll('.track-row')].find((r) => r.querySelector('.track-name')?.textContent === 'Charlie');
      row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return true;
    })()`);
    await waitFor(ev, `(() => { const a = document.querySelector('audio'); return a && a.readyState >= 1 ? 'siap' : null; })()`, 10000);
    await ev(`(async () => {
      const a = document.querySelector('audio');
      a.pause();
      a.currentTime = 7.5;
      await new Promise((r) => a.addEventListener('seeked', r, { once: true }));
      return true;
    })()`);
    await sleep(800);
    const st = readState();
    cek('favorit tersimpan', Array.isArray(st.favorites) && st.favorites.includes(ids.Alfa), js(st.favorites));
    cek('posisi putar tersimpan', Math.abs((st.position || 0) - 7.5) < 0.2, String(st.position));
    cek(
      'antrian tersimpan sesuai playlist',
      js(st.queue) === js([ids.Charlie, ids.Delta, ids.Alfa]),
      js(st.queue)
    );
  });

  /* ---------------- sesi 2: pulihkan lagu, posisi, antrian ---------------- */
  await ctx.buka(data, async ({ ev }) => {
    const judul = await waitFor(ev, `document.querySelector('.player-title')?.textContent === 'Charlie' ? 'Charlie' : null`, 20000);
    cek('restart: lagu terakhir dipulihkan', judul === 'Charlie', judul);
    const pos = await waitFor(
      ev,
      `(() => { const a = document.querySelector('audio'); return a && a.readyState >= 1 && a.currentTime > 1 ? String(a.currentTime) : null; })()`,
      10000
    );
    cek('restart: posisi putar dipulihkan', pos && Math.abs(Number(pos) - 7.5) < 0.3, pos);
    cek('restart: tetap dijeda', (await ev(`document.querySelector('audio').paused`)) === true);

    await ev(`document.querySelector('button[title="Antrian"]').click(), true`);
    const berikut = await waitFor(
      ev,
      `(() => { const t = [...document.querySelectorAll('button.queue-item .side-title')].map((n) => n.textContent).join(','); return t ? t : null; })()`,
      5000
    );
    cek('restart: antrian playlist dipulihkan', berikut === 'Delta,Alfa', berikut);
  });

  /* ---------------- sesi 3: file di-rename, favorit & playlist ikut ---------------- */
  fs.renameSync(path.join(musik, '01 - Alfa.wav'), path.join(musik, 'Alfa (remaster).wav'));
  await ctx.buka(data, async ({ ev }) => {
    await waitFor(ev, `document.querySelectorAll('.side-row').length > 0 ? 'ok' : null`, 20000);
    /* Tanpa Ctrl+R: aplikasi memindai ulang sendiri di latar saat start. */
    const baru = await waitFor(
      ev,
      `(async () => {
        const lib = await window.api.loadLibrary();
        const t = lib.tracks.find((x) => /remaster/.test(x.fileName));
        return t ? t.id : null;
      })()`,
      15000
    );
    cek('rename saat aplikasi tertutup terdeteksi otomatis saat start', !!baru && baru !== ids.Alfa, baru);
    await sleep(800);
    const st = readState();
    cek('rename: favorit pindah ke id baru', st.favorites.includes(baru) && !st.favorites.includes(ids.Alfa), js(st.favorites));
    cek('rename: antrian ikut', st.queue.includes(baru) && !st.queue.includes(ids.Alfa), js(st.queue));
    const isi = JSON.parse(await ev(api(`window.api.playlistTracks(${js(playlistId)})`)));
    cek(
      'rename: lagu tetap di playlist manual di posisi yang sama',
      isi.tracks.map((t) => t.id).join(',') === [ids.Charlie, ids.Delta, baru].join(','),
      isi.tracks.map((t) => t.title).join(',')
    );
    await ev(`${bukaSidebar('Disukai')} || true`);
    ids.Alfa = baru;
  });

  /* ---------------- sesi 4: folder dipindah -> cari lokasi baru ---------------- */
  fs.renameSync(musik, pindahan);
  let sourceId = null;
  await ctx.buka(data, async ({ ev }) => {
    const hilang = await waitFor(
      ev,
      `document.querySelector('.side-missing') ? document.querySelector('.side-missing').textContent : null`,
      20000
    );
    cek('folder yang hilang ditandai di sidebar', hilang === 'Folder tidak ditemukan', hilang);
    cek('tombol "Cari lokasi baru" tampil', (await ev(`!!document.querySelector('.side-relocate')`)) === true);

    const lib = JSON.parse(await ev(api('window.api.loadLibrary()')));
    sourceId = lib.sources[0].id;
    /* Dialog pemilih folder tidak bisa diotomasi; IPC-nya dipanggil langsung. */
    const res = JSON.parse(await ev(api(`window.api.relocateSource(${js(sourceId)}, ${js(pindahan)})`)));
    cek('relocate berhasil', res.ok === true, res.error || `${res.linked} lagu tersambung`);
    cek('semua lagu tersambung ke lokasi baru', res.linked === 4, String(res.linked));
    cek('nama playlist folder dipertahankan', res.source && res.source.name === 'music-sesi', res.source && res.source.name);
    cek('tidak lagi ditandai hilang', res.sources.every((s) => !s.missing));
    const isi = JSON.parse(await ev(api(`window.api.playlistTracks(${js(playlistId)})`)));
    cek(
      'relocate: playlist manual utuh dan berurutan',
      isi.tracks.map((t) => t.title).join(',') === 'Charlie,Delta,Alfa',
      isi.tracks.map((t) => t.title).join(',')
    );
    const tolak = JSON.parse(await ev(api(`window.api.relocateSource('tidak-ada', ${js(pindahan)})`)));
    cek('relocate playlist yang tidak ada ditolak', tolak.ok === false, tolak.error);
  });

  /* ---------------- sesi 5: semuanya tetap setelah restart ---------------- */
  await ctx.buka(data, async ({ ev }) => {
    const judul = await waitFor(ev, `document.querySelector('.player-title')?.textContent === 'Charlie' ? 'Charlie' : null`, 20000);
    cek('setelah pindah folder: lagu terakhir tetap dipulihkan', judul === 'Charlie', judul);
    const st = readState();
    const lib = JSON.parse(await ev(api('window.api.loadLibrary()')));
    const alfa = lib.tracks.find((t) => t.title === 'Alfa');
    cek('setelah pindah folder: favorit menunjuk lagu di lokasi baru', !!alfa && st.favorites.includes(alfa.id), js(st.favorites));
    cek('path lagu ada di lokasi baru', !!alfa && alfa.path.startsWith(pindahan), alfa && alfa.path);
    await ev(`${bukaSidebar('Disukai')} || true`);
    const fav = await waitFor(ev, `(() => { const t = ${judulBaris}; return t ? t : null; })()`, 5000);
    cek('halaman "Disukai" menampilkan Alfa', fav === 'Alfa', fav);
  });

  /* ---------------- file rusak dilewati saat diputar ---------------- */
  const rusakDir = path.join(ctx.root, 'music-rusak');
  fs.mkdirSync(rusakDir, { recursive: true });
  fs.writeFileSync(path.join(rusakDir, '01 - Rusak.wav'), Buffer.from('ini bukan audio sama sekali'.repeat(50)));
  buatWav(path.join(rusakDir, '02 - Utuh.wav'), 3);
  await ctx.buka(ctx.userData('sesi-rusak'), async ({ ev }) => {
    await ev(api(`window.api.scanLibrary(${js(rusakDir)})`));
    await ev('location.reload(), true');
    await waitFor(ev, `document.querySelectorAll('.side-row').length > 0 ? 'ok' : null`, 20000);
    await ev(`${bukaSidebar('music-rusak')} || true`);
    await waitFor(ev, `(() => { const t = ${judulBaris}; return t === 'Rusak,Utuh' ? t : null; })()`, 10000);
    await ev(`(() => {
      const row = [...document.querySelectorAll('.track-row')].find((r) => r.querySelector('.track-name')?.textContent === 'Rusak');
      row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      return true;
    })()`);
    const lanjut = await waitFor(ev, `document.querySelector('.player-title')?.textContent === 'Utuh' ? 'Utuh' : null`, 10000);
    cek('file rusak dilewati, lanjut ke lagu berikutnya', lanjut === 'Utuh', lanjut);
    const pesan = await ev(`(document.querySelector('.toast') || {}).textContent || ''`);
    cek('toast menyebut file yang dilewati', /Rusak/.test(pesan) && /lanjut/.test(pesan), pesan);
  });

  return lapor;
};
