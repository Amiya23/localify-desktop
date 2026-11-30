# Localify Desktop

Pemutar musik lokal untuk Windows (Electron + React). Satu folder musik menjadi
satu playlist; tidak ada akun, tidak ada streaming, tidak ada telemetri.

## Pengembangan

```powershell
npm install
npm run dev      # build renderer lalu jalankan Electron
npm test         # unit test (node --test)
```

## Verifikasi e2e

```powershell
npm run e2e              # build renderer + suite default pada Electron pengembangan
npm run e2e:packaged     # suite default pada release/win-unpacked
npm run e2e -- --suite phase1,playback
npm run e2e -- --suite library --music "D:\Musik"
```

Suite memakai `--user-data-dir` dan folder musik sementara di `%TEMP%`, jadi
library asli tidak disentuh. Folder uji tetap disimpan dengan `--keep`.

| Suite | Isi |
|---|---|
| `phase1` | dialog nama, rename, refresh folder, watcher, `lm://`, mediaScope |
| `fase25` | validasi nama, fokus & kontras dialog, playlist folder yang dihapus (termasuk restart) |
| `edge` | komposisi IME dan nama di atas 60 karakter |
| `playback` | pindai → putar → `<audio>` benar-benar berjalan |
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

## Catatan teknis

- Runtime Electron 45.5.0 (Windows 10 ke atas). Renderer berjalan di sandbox
  Chromium dengan `contextIsolation`, `nodeIntegration` mati, dan semua
  permintaan izin (kamera, mikrofon, lokasi, notifikasi) ditolak.
- Paket dibungkus `app.asar` (5,7 MB); `devDependencies` tidak ikut ke dalamnya.
- Metadata lagu dibaca `music-metadata` 11.16.1. Dependensi produksi bersih dari
  advisory (`npm audit --omit=dev` → 0).
- Advisory yang tersisa hanya di rantai `devDependencies` (electron-builder →
  node-gyp/tar, total 8) dan tidak ikut ke installer.
- Skema `lm://` memakai `corsEnabled` + header `Access-Control-Allow-Origin`
  karena Chromium baru menolak `fetch()` lintas skema tanpa CORS eksplisit.
- Uninstaller menghapus folder instalasi sampai bersih lewat hook
  `build/installer.nsh` (folder tidak boleh menjadi cwd proses uninstaller).
- Tombol taskbar (sebelumnya / putar-jeda / berikutnya) hanya dipasang setelah
  window benar-benar tampil; memasangnya saat window tersembunyi membuat
  Windows mengabaikannya tanpa error.

## Data pengguna

Semua data ada di `%APPDATA%\localify-desktop` (`state.json`, `library.json`,
`covers/`). Uninstaller **tidak** menghapus folder ini, jadi library tetap utuh
saat aplikasi di-uninstall atau dipasang ulang.

## Struktur

- `src/` — renderer React (UI, state, pemutar audio)
- `electron/` — main process, preload, helper yang bisa diuji terpisah
- `tests/` — unit test (`*.test.mjs`) dan `tests/e2e/` (suite CDP)
- `scripts/` — alat bantu build (sertifikat, ikon thumbar)
