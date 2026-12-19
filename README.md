# Localify Desktop

Pemutar musik lokal untuk Windows (Electron + React). Satu folder musik menjadi
satu playlist; tidak ada akun, tidak ada streaming, tidak ada telemetri.

## Pengembangan

```powershell
npm install
npm run dev      # Vite dev server (HMR) + Electron
npm start        # build renderer lalu jalankan Electron (seperti produksi)
npm test         # unit test (node --test)
npm run lint     # ESLint (renderer, main process, tes)
```

`npm run dev` memuat UI dari dev server, jadi perubahan di `src/` langsung
tampil. Perubahan di `electron/` tetap butuh restart. Mode dev memakai folder
data terpisah (`%APPDATA%\localify-desktop-dev`) supaya library asli tidak
tersentuh; `npm start` memakai folder data asli.

CI (`.github/workflows/ci.yml`) menjalankan lint, unit test, build renderer,
dan suite e2e di Windows untuk setiap push ke `main` dan pull request.

## Verifikasi e2e

```powershell
npm run e2e              # build renderer + suite default pada Electron pengembangan
npm run e2e:packaged     # suite default pada release/win-unpacked
npm run e2e -- --suite phase1,playback
npm run e2e -- --suite library --music "D:\Musik"
```

Suite memakai `--user-data-dir` dan folder musik sementara di `%TEMP%`, jadi
library asli tidak disentuh. Folder uji tetap disimpan dengan `--keep`.
Aplikasi dijalankan dengan `--allow-any-scan-root` supaya suite bisa memindai
folder sementara tanpa dialog; tanpa switch itu, main process hanya mau memindai
folder yang dipilih lewat dialog "Tambah folder" atau yang sudah terdaftar.

| Suite | Isi |
|---|---|
| `phase1` | dialog nama, rename, refresh folder, watcher, `lm://`, mediaScope |
| `fase25` | validasi nama, fokus & kontras dialog, playlist folder yang dihapus (termasuk restart) |
| `edge` | komposisi IME dan nama di atas 60 karakter |
| `playback` | pindai → putar → `<audio>` benar-benar berjalan |
| `stabil` | `app://`, urutan & persistensi playlist manual, penulisan state bersamaan, Range suffix, batas IPC, pemulihan `library.json` rusak, scan tanpa dialog ditolak |
| `sesi` | hapus & geser lagu di playlist manual, posisi & antrian setelah restart, favorit/playlist ikut saat file di-rename atau folder dipindah |
| `library` | opsional (`--music`): pindai folder asli, cek cover |
| `smtc` | opsional (`--suite smtc`): overlay media Windows — posisi, durasi, artwork |

`library` dan `smtc` tidak ikut suite default karena butuh folder musik asli /
Windows Runtime. `smtc` memakai PowerShell (`tests/e2e/lib/smtc-probe.ps1`).

## Build

```powershell
npm run pack            # hanya folder uji: release/win-unpacked
npm run dist            # installer + portable
npm run dist:installer  # hanya NSIS
npm run dist:portable   # hanya portable
```

Hasil di `release/`:

| Berkas | Keterangan |
|---|---|
| `Localify-Setup-<versi>.exe` | Installer NSIS (pilih folder, shortcut desktop & start menu) |
| `Localify-Portable-<versi>.exe` | Versi portable, tidak perlu instalasi |

## Signing (opsional, self-signed)

```powershell
npm run cert                                    # membuat signing/localify.pfx + mencetak password
$env:CSC_LINK = "signing\localify.pfx"
$env:CSC_KEY_PASSWORD = "<password dari output>"
npm run dist
```

Sertifikat self-signed **tidak** dipercaya publik: Windows tetap menampilkan
"Unknown publisher" sampai sertifikatnya dimasukkan ke Trusted Root. Fungsinya
integritas berkas dan penerbit yang konsisten antar-build. Folder `signing/`
diabaikan git.

## Rilis

1. Catat perubahan di `CHANGELOG.md`, lalu naikkan versi:
   `npm version 1.2.0 --no-git-tag-version`.
2. Commit, buat tag yang sama (`git tag v1.2.0`), lalu push tag-nya.
3. Workflow `release.yml` menjalankan lint, unit test, dan e2e, lalu membangun
   installer + portable dan menerbitkannya ke GitHub Releases. Tag yang tidak
   cocok dengan `package.json` ditolak.

Aplikasi yang dipasang lewat installer mengecek rilis baru 15 detik setelah
dibuka lalu tiap 6 jam, mengunduhnya di latar, dan memasangnya saat aplikasi
ditutup (atau langsung lewat "Pasang sekarang"). Versi portable, build
pengembangan, dan suite e2e (`--disable-updates`) tidak pernah mengecek.

## Catatan teknis

- Runtime Electron 45.5.0 (Windows 10 ke atas). Renderer berjalan di sandbox
  Chromium dengan `contextIsolation`, `nodeIntegration` mati, dan semua
  permintaan izin (kamera, mikrofon, lokasi, notifikasi) ditolak.
- Paket dibungkus `app.asar` (5,7 MB); `devDependencies` tidak ikut ke dalamnya.
- Metadata lagu dibaca `music-metadata` 11.16.1. Dependensi produksi bersih dari
  advisory (`npm audit --omit=dev` → 0).
- Advisory yang tersisa hanya di rantai `devDependencies` (electron-builder →
  node-gyp/tar, total 8) dan tidak ikut ke installer.
- UI dimuat lewat skema `app://localify/` (bukan `file://`), jadi `'self'` di
  CSP hanya mencakup isi `dist/`, bukan seluruh disk.
- Skema `lm://` memakai `corsEnabled` + header `Access-Control-Allow-Origin`
  karena Chromium baru menolak `fetch()` lintas skema tanpa CORS eksplisit.
  Path dicek dua kali (leksikal dan setelah `realpath`) terhadap folder library,
  jadi junction/symlink tidak bisa dipakai keluar dari library. Cover juga
  disajikan lewat `lm://` (field `coverUrl`).
- IPC yang menerima path dari renderer (scan, lirik, "Buka di Explorer", tambah
  ke playlist) dibatasi ke folder library / folder yang dipilih lewat dialog.
- Uninstaller menghapus folder instalasi sampai bersih lewat hook
  `build/installer.nsh` (folder tidak boleh menjadi cwd proses uninstaller).
- Tombol taskbar (sebelumnya / putar-jeda / berikutnya) hanya dipasang setelah
  window benar-benar tampil; memasangnya saat window tersembunyi membuat
  Windows mengabaikannya tanpa error.

## Data pengguna

Semua data ada di `%APPDATA%\localify-desktop` (`state.json`, `library.json`,
`playlists.json`, `covers/`). Uninstaller **tidak** menghapus folder ini, jadi library tetap utuh
saat aplikasi di-uninstall atau dipasang ulang.

- `state.json` dan `library.json` ditulis secara atomik (`.tmp` → `rename`) dan
  diantrekan, jadi crash di tengah penulisan tidak merusak berkas dan dua
  penulisan bersamaan tidak saling menimpa. Versi sebelumnya disimpan sebagai
  `.bak`; berkas yang rusak dipulihkan dari situ saat start, atau disalin ke
  `*.corrupt-<waktu>` kalau `.bak` tidak ada. Kejadiannya dicatat di `error.log`.
- Cover disimpan sekali per gambar (nama = hash isi), dan cover yang tidak lagi
  dipakai lagu mana pun dibersihkan otomatis.
- Preferensi (volume, tema, dll.) disimpan dengan debounce 300 ms; saat keluar,
  aplikasi menunggu perubahan tertunda selesai ditulis.

## Struktur

- `src/` — renderer React
  - `App.jsx` — state library, playlist, navigasi, dan dialog
  - `views/` — Beranda, Cari, Koleksi
  - `components/` — title bar, sidebar, player, panel antrian & lirik
  - `hooks/` — `usePlayer` (pemutar, antrian, pemulihan sesi), sleep timer, lirik, Media Session, dialog
  - `playerQueue.mjs` — reducer antrian (acak, putar berikutnya, geser), diuji tanpa React
  - `*.mjs` — logika murni yang diuji unit test (antrian, urutan, persist, virtualisasi, …)
- `electron/` — main process
  - `main.js` — window, tray, IPC
  - `mediaProtocol.js`, `appProtocol.js` — skema `lm://` dan `app://`
  - `scanner.js`, `watcher.js` — pemindai folder & pengawas perubahan
  - `jsonStore.js` — penyimpanan JSON atomik
  - `relink.js` — menyambungkan lagu yang di-rename / foldernya dipindah
  - helper murni lain (`library.js`, `playlists.js`, `mediaScope.js`, …)
- `tests/` — unit test (`*.test.mjs`) dan `tests/e2e/` (suite CDP)
- `scripts/` — alat bantu build (sertifikat, ikon thumbar)
