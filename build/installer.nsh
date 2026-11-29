; Kustomisasi installer NSIS untuk Localify.
;
; RMDir /r bawaan electron-builder menyisakan folder instalasi kosong: saat
; uninstaller berjalan, $INSTDIR masih menjadi current directory proses itu,
; dan Windows menolak menghapus direktori yang sedang dipakai sebagai cwd.
; Hook ini pindah ke $TEMP dulu, baru menghapus folder instalasi.
;
; Jangan dijalankan saat update: folder instalasi dipakai ulang oleh versi baru.

!macro customUnInstall
  ${ifNot} ${isUpdated}
    SetOutPath "$TEMP"
    RMDir "$INSTDIR"
  ${endif}
!macroend
