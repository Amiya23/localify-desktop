'use strict';
/* Fase 2.5: validasi nama, fokus dialog, kontras, dan playlist folder yang
 * dihapus tidak boleh hidup lagi (termasuk setelah restart). */
const fs = require('node:fs');
const path = require('node:path');
const { sleep, waitFor, evalUlang, reload, buatPelapor } = require('../lib/cdp.cjs');

const setInput = (nilai) => `
  (() => {
    const i = document.querySelector('.dialog-input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(i, ${JSON.stringify(nilai)});
    i.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()
`;

const bukaDialog = (teksTombol) => `
  (() => {
    const b = [...document.querySelectorAll('button')].find(x => new RegExp(${JSON.stringify(
      teksTombol
    )}, 'i').test(x.textContent));
    if (!b) return false;
    b.click();
    return true;
  })()
`;

const submitDialog = `(() => { document.querySelector('.dialog').requestSubmit(); return true; })()`;
const tutupDialog = `(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; })()`;

const infoJendela = `(() => JSON.stringify({
  dialog: !!document.querySelector('.dialog'),
  error: (document.querySelector('.dialog-error') || {}).textContent || '',
  toast: (document.querySelector('.toast') || {}).textContent || '',
  judulSisi: [...document.querySelectorAll('.side-title')].map(e => e.textContent),
  jumlahSumber: document.querySelectorAll('button.side-del[title^="Hapus playlist"]').length,
  refreshDisabled: (() => {
    const b = [...document.querySelectorAll('.tb-btn')].find(x => /Scan ulang/i.test(x.title || ''));
    return b ? b.disabled : null;
  })()
}))()`;

/* Rasio kontras WCAG dari dua warna rgb(). */
const KONTRAS = `
  (() => {
    const rgb = (s) => (String(s).match(/[\\d.]+/g) || []).slice(0, 3).map(Number);
    const lum = (c) => {
      const [r, g, b] = c.map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => {
      const [l1, l2] = [lum(rgb(a)), lum(rgb(b))].sort((x, y) => y - x);
      return (l1 + 0.05) / (l2 + 0.05);
    };
    const panel = document.querySelector('.dialog');
    const err = document.querySelector('.dialog-error');
    const lbl = document.querySelector('.dialog-label');
    const bg = getComputedStyle(panel).backgroundColor;
    return JSON.stringify({
      bg,
      error: err ? ratio(getComputedStyle(err).color, bg) : null,
      label: ratio(getComputedStyle(lbl).color, bg)
    });
  })()
`;

const bacaJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

module.exports = async function fase25(ctx) {
  const { musik } = ctx;
  const userData = ctx.userData('fase25');
  const sumber = path.basename(musik);
  const lapor = buatPelapor();
  const { cek } = lapor;
  const stateFile = path.join(userData, 'state.json');
  const libFile = path.join(userData, 'library.json');
  const playlistsFile = path.join(userData, 'playlists.json');

  await ctx.buka(
    userData,
    async ({ ev }) => {
      await waitFor(
        ev,
        `[...document.querySelectorAll('button')].some(b => /Playlist baru/i.test(b.textContent))`,
        20000
      );

      const scanRaw = await evalUlang(
        ev,
        `(async () => JSON.stringify(await window.api.scanLibrary(${JSON.stringify(musik)})))()`,
        60000
      );
      const scan = JSON.parse(scanRaw || '{"ok":false}');
      cek(
        'scan folder uji berhasil',
        scan.ok === true && Array.isArray(scan.tracks) && scan.tracks.length === 1,
        `${(scan.tracks || []).length} track`
      );

      await reload(ev);
      const namaSumber = await waitFor(
        ev,
        `(() => [...document.querySelectorAll('.side-title')].map(e => e.textContent).find(x => x === ${JSON.stringify(
          sumber
        )}) || null)()`,
        20000
      );
      cek('sumber muncul setelah reload', !!namaSumber, namaSumber);

      const klikRefresh = await ev(
        `(() => {
          const b = [...document.querySelectorAll('.tb-btn')].find(x => /Scan ulang/i.test(x.title || ''));
          if (!b || b.disabled) return false;
          b.click();
          return true;
        })()`
      );
      cek('tombol Scan ulang aktif saat ada playlist folder', klikRefresh === true);
      const folderTersimpan = await waitFor(
        ev,
        `(async () => {
          const st = await window.api.readState();
          return st && st.folder ? st.folder : null;
        })()`,
        15000
      );
      cek(
        'folder aktif tersimpan setelah scan',
        path.resolve(folderTersimpan || '') === path.resolve(musik),
        folderTersimpan
      );

      await ev(bukaDialog('Playlist baru'));
      await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
      await ev(setInput(sumber.toUpperCase()));
      await ev(submitDialog);
      const bentrok = await waitFor(ev, `!!document.querySelector('.dialog-error')`, 4000);
      const pesanBentrok = await ev(`(document.querySelector('.dialog-error') || {}).textContent || ''`);
      cek('nama manual yang sama dengan playlist folder ditolak', !!bentrok, pesanBentrok);
      cek('pesan bentrok tepat', pesanBentrok === 'Nama sudah dipakai playlist lain', pesanBentrok);
      cek('dialog tetap terbuka saat bentrok', !!(await ev(`!!document.querySelector('.dialog')`)));
      await ev(tutupDialog);
      await waitFor(ev, `!document.querySelector('.dialog')`, 3000);

      await ev(bukaDialog('Playlist baru'));
      await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
      await ev(setInput('Uji Manual'));
      await ev(submitDialog);
      const dibuat = await waitFor(
        ev,
        `[...document.querySelectorAll('.side-title')].some(x => x.textContent === 'Uji Manual')`,
        8000
      );
      cek('playlist manual dibuat', dibuat === true);

      await ev(
        `(() => {
          const wrap = [...document.querySelectorAll('.side-row-wrap')]
            .find(w => w.querySelector('.side-title') && w.querySelector('.side-title').textContent === ${JSON.stringify(
              sumber
            )});
          if (!wrap) return false;
          wrap.querySelector('.side-edit').click();
          return true;
        })()`
      );
      await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
      await ev(setInput('uji manual'));
      await ev(submitDialog);
      const bentrok2 = await waitFor(ev, `!!document.querySelector('.dialog-error')`, 4000);
      cek(
        'rename folder ke nama playlist manual ditolak',
        !!bentrok2,
        bentrok2 ? await ev(`document.querySelector('.dialog-error').textContent`) : ''
      );
      await ev(tutupDialog);
      await waitFor(ev, `!document.querySelector('.dialog')`, 3000);

      const simpanan = bacaJson(playlistsFile);
      const manual = (simpanan?.playlists || []).find((p) => p.name === 'Uji Manual');
      cek('id playlist manual terbaca dari playlists.json', !!manual, manual?.id);
      if (manual) {
        await ev(
          `(() => {
            const wrap = [...document.querySelectorAll('.side-row-wrap')].find(w => /Uji Manual/.test(w.textContent));
            if (!wrap) return false;
            wrap.querySelector('.side-edit').click();
            return true;
          })()`
        );
        await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
        /* Hapus playlist dari main selagi dialog terbuka: rename pasti gagal. */
        await ev(
          `(async () => JSON.stringify(await window.api.deletePlaylist(${JSON.stringify(manual.id)})))()`
        );
        await ev(setInput('Uji Baru'));
        await ev(submitDialog);
        const tertutup = await waitFor(ev, `!document.querySelector('.dialog')`, 5000);
        const toast = await waitFor(
          ev,
          `(() => { const t = document.querySelector('.toast'); return t ? t.textContent : null; })()`,
          5000
        );
        cek('dialog tertutup saat playlist sudah tidak ada', tertutup === true);
        cek('kegagalan pasca-dialog tampil sebagai toast', /tidak ditemukan/i.test(toast || ''), toast);
      }

      const namaPanjang = await ev(
        `(async () => JSON.stringify(await window.api.createPlaylist('a'.repeat(61))))()`
      );
      cek(
        'IPC menolak nama > 60 karakter',
        JSON.parse(namaPanjang).ok === false,
        JSON.parse(namaPanjang).error
      );

      const namaKembar = await ev(
        `(async () => JSON.stringify(await window.api.createPlaylist(${JSON.stringify(sumber)})))()`
      );
      cek(
        'IPC menolak nama yang bentrok dengan playlist folder',
        JSON.parse(namaKembar).ok === false,
        JSON.parse(namaKembar).error
      );

      await ev(bukaDialog('Playlist baru'));
      await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
      await ev(setInput(sumber.toUpperCase()));
      await ev(submitDialog);
      await waitFor(ev, `!!document.querySelector('.dialog-error')`, 4000);

      const gelap = JSON.parse(await ev(KONTRAS));
      cek('kontras pesan galat (gelap) >= 4.5', gelap.error >= 4.5, gelap.error?.toFixed(2));
      cek('kontras label (gelap) >= 4.5', gelap.label >= 4.5, gelap.label?.toFixed(2));

      await ev(`(() => { document.documentElement.setAttribute('data-theme', 'light'); return true; })()`);
      await sleep(400);
      const terang = JSON.parse(await ev(KONTRAS));
      cek('kontras pesan galat (terang) >= 4.5', terang.error >= 4.5, terang.error?.toFixed(2));
      cek('kontras label (terang) >= 4.5', terang.label >= 4.5, terang.label?.toFixed(2));
      await ev(`(() => { document.documentElement.setAttribute('data-theme', 'dark'); return true; })()`);
      await ev(tutupDialog);
      await waitFor(ev, `!document.querySelector('.dialog')`, 3000);

      await ev(bukaDialog('Playlist baru'));
      await waitFor(ev, `!!document.querySelector('.dialog')`, 5000);
      const fokus = JSON.parse(
        await ev(
          `(() => {
            const panel = document.querySelector('.dialog');
            /* Tiru klik pada padding: fokus pindah ke panel, bukan ke input. */
            panel.focus();
            const keluar = [];
            for (let i = 0; i < 6; i++) {
              const evt = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
              window.dispatchEvent(evt);
              const a = document.activeElement;
              keluar.push(panel.contains(a) ? 'dalam' : (a === document.body ? 'body' : a.className || a.tagName));
            }
            return JSON.stringify({ keluar, aktif: document.activeElement.className || document.activeElement.tagName });
          })()`
        )
      );
      cek('Tab selalu bertahan di dalam dialog', fokus.keluar.every((x) => x === 'dalam'), fokus.keluar.join(' > '));
      await ev(tutupDialog);
      await waitFor(ev, `!document.querySelector('.dialog')`, 3000);

      const hapus = await ev(
        `(() => {
          const b = [...document.querySelectorAll('button.side-del')]
            .find(x => x.title === ${JSON.stringify(`Hapus playlist "${sumber}"`)});
          if (!b) return false;
          b.click();
          return true;
        })()`
      );
      cek('tombol hapus playlist folder bisa diklik', hapus === true);
      const konfirmasi = await waitFor(
        ev,
        `(() => {
          const d = document.querySelector('.dialog[role="alertdialog"]');
          if (!d || document.activeElement.textContent !== 'Batal') return null;
          return JSON.stringify({ fokus: document.activeElement.textContent, judul: d.querySelector('.dialog-title').textContent });
        })()`,
        3000
      );
      const k = konfirmasi ? JSON.parse(konfirmasi) : {};
      cek('hapus memakai dialog konfirmasi aplikasi', k.judul === 'Hapus playlist folder?', k.judul);
      cek('fokus awal dialog hapus di "Batal"', k.fokus === 'Batal', k.fokus);
      await ev(`document.querySelector('.dialog [data-confirm]').click(), true`);
      const kosong = await waitFor(
        ev,
        `(() => [...document.querySelectorAll('.side-title')].some(x => x.textContent === ${JSON.stringify(
          sumber
        )}) ? null : true)()`,
        10000
      );
      cek('playlist folder hilang dari sidebar', kosong === true);
      cek(
        'tombol Scan ulang ikut nonaktif',
        (await ev(
          `(() => { const b = [...document.querySelectorAll('.tb-btn')].find(x => /Scan ulang/i.test(x.title || '')); return b ? b.disabled : null; })()`
        )) === true
      );

      await sleep(1500);
      const stDisk = bacaJson(stateFile) || {};
      cek('state.json tidak lagi menyimpan folder yang playlist-nya dihapus', !stDisk.folder, String(stDisk.folder));

      await reload(ev);
      const setelahReload = await waitFor(
        ev,
        `(() => {
          const judul = [...document.querySelectorAll('.side-title')].map(e => e.textContent);
          return judul.length ? JSON.stringify(judul) : null;
        })()`,
        20000
      );
      const judulReload = JSON.parse(setelahReload || '[]');
      cek(
        'reload: playlist folder tidak kembali',
        judulReload.filter((x) => x.toLowerCase() === sumber.toLowerCase()).length === 0,
        judulReload.join(' | ')
      );
    }
  );

  await ctx.buka(userData, async ({ ev }) => {
    await waitFor(ev, `document.querySelectorAll('.side-title').length > 0`, 20000);
    await sleep(2500);
    const st = JSON.parse(await ev(infoJendela));
    cek(
      'restart: tidak ada playlist folder yang hidup lagi',
      st.judulSisi.filter((x) => x.toLowerCase() === sumber.toLowerCase()).length === 0,
      st.judulSisi.join(' | ')
    );
    cek('restart: tidak ada playlist manual yang hidup lagi', !st.judulSisi.includes('Uji Manual'), st.judulSisi.join(' | '));
    cek('restart: tombol Scan ulang nonaktif', st.refreshDisabled === true, String(st.refreshDisabled));
    const lib = bacaJson(libFile);
    cek(
      'restart: library.json tetap kosong',
      !!lib && Array.isArray(lib.sources) && lib.sources.length === 0,
      lib ? `${(lib.sources || []).length} sumber` : 'tidak ada library.json'
    );
  });

  return lapor;
};
