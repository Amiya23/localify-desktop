'use strict';
/**
 * Pengawas folder: memberi tahu saat ada lagu baru/hilang di folder library.
 * Satu timer debounce per folder, supaya perubahan di dua folder berbeda tidak
 * saling membatalkan.
 */
const fs = require('node:fs');
const path = require('node:path');
const { AUDIO_EXT } = require('./mediaScope');

/**
 * @param {{ onChange: (root: string) => void, delay?: number, watch?: Function }} opts
 */
function createFolderWatcher(opts) {
  const delay = typeof opts.delay === 'number' ? opts.delay : 1500;
  const watchFn = opts.watch || fs.watch;
  const timers = new Map();
  const watchers = new Map();

  function schedule(root) {
    const pending = timers.get(root);
    if (pending) clearTimeout(pending);
    timers.set(
      root,
      setTimeout(() => {
        timers.delete(root);
        opts.onChange(root);
      }, delay)
    );
  }

  function watch(root) {
    if (!root || watchers.has(root)) return;
    try {
      const w = watchFn(root, { recursive: true, persistent: false }, (_evt, filename) => {
        if (filename) {
          const ext = path.extname(String(filename)).toLowerCase();
          /* Folder (tanpa ekstensi) tetap memicu: bisa berisi lagu. */
          if (ext && !AUDIO_EXT.has(ext)) return;
        }
        schedule(root);
      });
      w.on('error', () => {
        /* folder bisa hilang; abaikan */
      });
      watchers.set(root, w);
    } catch {
      /* watch tidak didukung; abaikan */
    }
  }

  function closeOne(root) {
    const pending = timers.get(root);
    if (pending) {
      clearTimeout(pending);
      timers.delete(root);
    }
    const w = watchers.get(root);
    if (w) {
      try {
        w.close();
      } catch {
        /* ignore */
      }
      watchers.delete(root);
    }
  }

  /** Tanpa argumen: hentikan semua pengawas. */
  function unwatch(root) {
    if (root) {
      closeOne(root);
      return;
    }
    for (const r of [...new Set([...timers.keys(), ...watchers.keys()])]) closeOne(r);
  }

  return { watch, unwatch, isWatching: (root) => watchers.has(root) };
}

module.exports = { createFolderWatcher };
