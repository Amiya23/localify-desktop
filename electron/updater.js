/*
 * Pembaruan otomatis lewat GitHub Releases (electron-updater).
 *
 * Hanya aktif di aplikasi terpasang (installer NSIS): build pengembangan,
 * versi portable (tidak bisa memperbarui dirinya sendiri), dan suite e2e
 * (--disable-updates) tidak pernah menghubungi server rilis.
 */

/** Murni, supaya bisa diuji. */
function updatesEnabled({ isPackaged, portable, disabled }) {
  return !!isPackaged && !portable && !disabled;
}

/**
 * @param {{ enabled: boolean, log: (msg: string) => void,
 *           onReady: (info: { version: string }) => void,
 *           loadUpdater?: () => any }} opts
 */
function createUpdater({ enabled, log, onReady, loadUpdater }) {
  if (!enabled) {
    return { enabled: false, check: async () => null, install: () => false };
  }
  const { autoUpdater } = (loadUpdater || (() => require('electron-updater')))();
  /* Unduh diam-diam; dipasang saat aplikasi ditutup kalau user tidak
   * memilih "Pasang sekarang". */
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  let ready = null;
  autoUpdater.on('update-downloaded', (info) => {
    ready = { version: String((info && info.version) || '') };
    onReady(ready);
  });
  autoUpdater.on('error', (err) => log(`pembaruan gagal: ${(err && err.message) || err}`));

  return {
    enabled: true,
    /** Versi yang sudah diunduh (kalau ada), mis. untuk renderer yang baru dimuat ulang. */
    pending: () => ready,
    async check() {
      try {
        return await autoUpdater.checkForUpdates();
      } catch (err) {
        log(`cek pembaruan gagal: ${(err && err.message) || err}`);
        return null;
      }
    },
    install() {
      if (!ready) return false;
      /* isSilent=false: tampilkan installer; isForceRunAfter=true: buka lagi. */
      autoUpdater.quitAndInstall(false, true);
      return true;
    }
  };
}

module.exports = { updatesEnabled, createUpdater };
