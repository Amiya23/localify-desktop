# Localify Desktop

Pemutar musik lokal untuk Windows (Electron + React). Satu folder musik menjadi
satu playlist; tidak ada akun, tidak ada streaming, tidak ada telemetri.

## Pengembangan

```powershell
npm install
npm run dev      # build renderer lalu jalankan Electron
npm test         # unit test (node --test)
```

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

## Data pengguna

Semua data ada di `%APPDATA%\localify-desktop` (`state.json`, `library.json`,
`covers/`). Uninstaller **tidak** menghapus folder ini, jadi library tetap utuh
saat aplikasi di-uninstall atau dipasang ulang.

## Struktur

- `src/` — renderer React (UI, state, pemutar audio)
- `electron/` — main process, preload, helper yang bisa diuji terpisah
- `tests/` — unit test (`*.test.mjs`) dan skrip verifikasi manual
- `scripts/` — alat bantu build (pembuat sertifikat)
