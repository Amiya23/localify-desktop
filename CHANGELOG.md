# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/);
versi mengikuti [Semantic Versioning](https://semver.org/lang/id/).

## [1.2.0] - 2026-12-19

### Ditambahkan
- **Pembaruan otomatis** lewat GitHub Releases: versi baru diunduh di latar
  dan terpasang saat aplikasi ditutup, atau langsung lewat "Pasang sekarang".
  Hanya untuk versi installer (portable tidak bisa memperbarui dirinya).
- **Kelola playlist manual**: geser lagu (tarik-lepas, menu, atau Alt+↑/↓),
  keluarkan lagu (menu atau Delete) dengan tombol "Batalkan".
- **Sesi dipulihkan** setelah restart: lagu terakhir di detik terakhir, dan
  antriannya (termasuk urutan asli saat acak).
- **Favorit selamat saat file dipindah**: file yang di-rename / dipindah antar
  subfolder disambungkan otomatis; folder yang dipindah bisa diarahkan ke
  lokasi barunya ("Cari lokasi baru" / "Ganti lokasi folder"). Favorit,
  playlist manual, dan antrian ikut.
- Folder dipindai ulang di latar saat aplikasi dibuka, jadi perubahan selama
  aplikasi tertutup langsung terlihat.
- **Navigasi keyboard** di daftar lagu (↑/↓, Home/End, Enter, Shift+F10) dan
  di menu lagu.
- Urutan "Ditambahkan" (waktu lagu pertama masuk library).

### Diubah
- Tombol ⋯ di baris lagu membuka menu lagu (dulu langsung membuka Explorer).
- Dialog hapus memakai dialog aplikasi, bukan jendela sistem; fokus awal di
  "Batal".
- Album dikelompokkan per artis album: dua "Greatest Hits" dari artis berbeda
  tidak lagi digabung.
- "Baru Ditambahkan" memakai waktu masuk library, bukan waktu modifikasi file.
- File yang gagal diputar dilewati ke lagu berikutnya.
- Playlist manual disimpan di `playlists.json` (dipindahkan otomatis dari
  `library.json`); edit playlist tidak lagi menulis ulang seluruh library.

### Diperbaiki
- Penyimpanan `state.json` / `library.json` atomik dengan cadangan `.bak`;
  berkas rusak dipulihkan otomatis.
- Perubahan preferensi tidak lagi saling menimpa; urutan playlist manual
  tersimpan; playlist manual tidak hilang setelah restart.
- Celah keamanan: UI lewat `app://`, akses berkas dibatasi ke folder library,
  `bypassCSP` dihapus.

## [1.1.1]

### Diperbaiki
- Tombol taskbar (sebelumnya / putar-jeda / berikutnya) muncul lagi.

## [1.1.0]

### Ditambahkan
- Electron 45.5.0, renderer dalam sandbox, CORS untuk `lm://`.
- Installer NSIS dengan signing self-signed, paket asar.
