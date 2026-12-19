'use strict';
/**
 * Penyimpanan satu berkas JSON yang tahan crash dan aman dipakai bersamaan.
 *
 * Masalah yang diselesaikan:
 *  - `fs.writeFile` langsung ke berkas tujuan memotong isinya dulu baru menulis.
 *    Crash / listrik mati di tengahnya meninggalkan JSON rusak, lalu library
 *    terbaca kosong dan penulisan berikutnya menimpanya secara permanen.
 *  - Dua penulisan (atau baca-ubah-tulis) yang berjalan bersamaan bisa saling
 *    menimpa karena handler IPC async saling menyela di setiap `await`.
 *
 * Caranya:
 *  - Tulis ke `<file>.tmp`, fsync, salin versi lama ke `<file>.bak`, lalu
 *    `rename` tmp -> file (atomik di NTFS maupun POSIX).
 *  - Semua operasi (baca, tulis, update) diantrekan di satu rantai promise,
 *    jadi `update(fn)` benar-benar atomik terhadap operasi lain di proses ini.
 *  - Saat dibaca: berkas rusak -> coba `.bak`; kalau `.bak` juga tidak ada,
 *    berkas rusak disalin ke `<file>.corrupt-<waktu>` supaya tidak hilang
 *    tertimpa penulisan berikutnya.
 */
const fsp = require('node:fs/promises');
const path = require('node:path');

const RETRY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* Di Windows, rename bisa gagal sesaat kalau berkas tujuan sedang dibuka
 * proses lain (antivirus, indexer). Coba lagi beberapa kali. */
async function renameWithRetry(fs, from, to, tries = 6) {
  for (let i = 0; ; i++) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      if (i >= tries - 1 || !RETRY_CODES.has(err && err.code)) throw err;
      await sleep(25 * (i + 1));
    }
  }
}

function parseJson(raw) {
  const text = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return JSON.parse(text);
}

/**
 * @param {string} file  path absolut berkas JSON
 * @param {{ fs?: object, pretty?: boolean, onEvent?: (msg: string) => void }} [opts]
 */
function createJsonStore(file, opts = {}) {
  const fs = opts.fs || fsp;
  const pretty = !!opts.pretty;
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : () => {};
  const tmp = `${file}.tmp`;
  const bak = `${file}.bak`;

  let chain = Promise.resolve();

  function enqueue(task) {
    const run = chain.then(task, task);
    chain = run.catch(() => {});
    return run;
  }

  async function readJson(p) {
    return parseJson(await fs.readFile(p, 'utf8'));
  }

  /** @returns {Promise<{ data: any, status: 'ok'|'missing'|'recovered'|'corrupt' }>} */
  async function readNow() {
    try {
      return { data: await readJson(file), status: 'ok' };
    } catch (err) {
      /* Berkas memang belum ada: jangan hidupkan .bak (bisa jadi user sengaja
       * menghapus berkasnya untuk reset). */
      if (err && err.code === 'ENOENT') return { data: null, status: 'missing' };
    }
    try {
      const data = await readJson(bak);
      onEvent(`${path.basename(file)} rusak, dipulihkan dari .bak`);
      return { data, status: 'recovered' };
    } catch {
      /* .bak tidak ada / ikut rusak */
    }
    try {
      const keep = `${file}.corrupt-${Date.now()}`;
      await fs.copyFile(file, keep);
      onEvent(`${path.basename(file)} rusak, salinannya disimpan di ${path.basename(keep)}`);
    } catch {
      /* tidak bisa menyalin pun jangan sampai melempar */
    }
    return { data: null, status: 'corrupt' };
  }

  async function writeNow(data) {
    const json = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const handle = await fs.open(tmp, 'w');
    try {
      await handle.writeFile(json, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await fs.copyFile(file, bak);
    } catch {
      /* belum ada versi lama */
    }
    await renameWithRetry(fs, tmp, file);
  }

  return {
    file,
    /** Baca isi berkas (menunggu penulisan yang sedang antre). */
    read: () => enqueue(readNow),
    /** Tulis seluruh isi berkas. */
    write: (data) => enqueue(() => writeNow(data)),
    /**
     * Baca-ubah-tulis yang atomik terhadap operasi lain di store ini.
     * `fn` menerima isi saat ini (null kalau belum ada) dan mengembalikan isi baru.
     */
    update: (fn) =>
      enqueue(async () => {
        const { data } = await readNow();
        const next = await fn(data);
        await writeNow(next);
        return next;
      }),
    /** Selesai saat semua operasi yang sudah antre selesai. */
    idle: () => chain
  };
}

module.exports = { createJsonStore };
