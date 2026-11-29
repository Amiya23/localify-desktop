import React, { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Daftar lirik yang menggulir sendiri mengikuti baris aktif.
 * Klik satu baris untuk melompat ke detik itu.
 *
 * variant="panel" dipakai panel kecil di atas player (gaya Spotify);
 * variant="full" dipakai halaman Lirik.
 */
export function LyricScroller({ lines, active, onSeek, variant = 'full' }) {
  const boxRef = useRef(null);
  const innerRef = useRef(null);
  const activeRef = useRef(null);
  /* Gulir hanya kalau baris aktif berubah, supaya tidak melawan scroll user. */
  const lastActive = useRef(-1);
  /* Baris aktif terkini, dipakai efek padding/resize tanpa memicu re-run. */
  const activeNow = useRef(active);
  activeNow.current = active;

  /* Tengahkan baris aktif. Mengembalikan selisih piksel terhadap pusat
     (0 = tepat di tengah), atau null kalau elemen belum terukur. */
  const tengahkan = (halus) => {
    const box = boxRef.current;
    const el = activeRef.current;
    if (!box || !el) return null;
    /* Panel yang baru dibuka bisa belum punya tinggi — jangan hitung dulu. */
    if (!box.clientHeight) return null;
    const boxRect = box.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const target =
      box.scrollTop + (elRect.top - boxRect.top) - box.clientHeight / 2 + el.clientHeight / 2;
    box.scrollTo({ top: Math.max(0, target), behavior: halus ? 'smooth' : 'auto' });
    const baru = box.getBoundingClientRect();
    const elBaru = el.getBoundingClientRect();
    return Math.round(elBaru.top + elBaru.height / 2 - (baru.top + baru.height / 2));
  };

  /* Beri ruang atas/bawah setengah tinggi kotak supaya baris mana pun —
     termasuk baris pertama — bisa berhenti tepat di tengah dan tidak
     tertutup player di bawah. Padding persen tidak bisa dipakai di sini
     karena persen vertikal dihitung dari LEBAR, bukan tinggi. */
  useLayoutEffect(() => {
    const box = boxRef.current;
    const inner = innerRef.current;
    if (!box || !inner) return;

    const atur = () => {
      const satuBaris = inner.firstElementChild?.offsetHeight || 40;
      const isi = inner.scrollHeight;
      /* Lirik pendek: bagi rata sisa ruang. Lirik panjang: sisakan ruang
         setengah kotak agar baris pertama tetap bisa ke tengah. */
      const pad = Math.max(0, Math.round((box.clientHeight - Math.min(isi, satuBaris)) / 2));
      inner.style.paddingBlock = `${pad}px`;
      /* Padding mengubah tinggi isi, yang bisa menggeser/menganulir posisi
         gulir. Karena itu tengahkan ulang SETELAH padding terpasang. */
      if (activeNow.current >= 0) tengahkan(false);
    };

    atur();
    const ro = new ResizeObserver(atur);
    ro.observe(box);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [lines, variant]);

  useEffect(() => {
    if (active < 0 || active === lastActive.current) return;
    lastActive.current = active;
    const box = boxRef.current;
    if (!box || !activeRef.current) return;

    /* Panel baru dibuka / ukurannya belum siap: langsung lompat tanpa animasi. */
    const selisih = tengahkan(true);
    if (selisih === null) {
      requestAnimationFrame(() => tengahkan(false));
      return;
    }
    /* scroll smooth bisa dibatalkan oleh perubahan layout (padding, resize),
       jadi verifikasi sebentar kemudian dan koreksi bila melenceng. */
    const t = setTimeout(() => {
      const kotak = boxRef.current;
      const el = activeRef.current;
      if (!kotak || !el) return;
      const br = kotak.getBoundingClientRect();
      const ar = el.getBoundingClientRect();
      const beda = Math.abs(ar.top + ar.height / 2 - (br.top + br.height / 2));
      if (beda > 4) tengahkan(false);
    }, 420);
    return () => clearTimeout(t);
  }, [active]);

  return (
    <div className={`lyrics-scroll lyrics-scroll--${variant}`} ref={boxRef}>
      <div className="lyrics-inner" ref={innerRef}>
        {lines.map((line, i) => (
          <button
            key={`${line.time}-${i}`}
            ref={i === active ? activeRef : null}
            className={`lyric-line ${i === active ? 'active' : ''} ${i < active ? 'past' : ''}`}
            onClick={() => onSeek && onSeek(line.time)}
            title="Lompat ke bagian ini"
          >
            {line.text || '\u00a0'}
          </button>
        ))}
      </div>
    </div>
  );
}
