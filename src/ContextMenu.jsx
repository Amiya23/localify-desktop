import { useEffect, useRef } from 'react';

/**
 * Menu klik-kanan sederhana. Menutup diri saat klik di luar, Escape,
 * scroll, atau saat jendela kehilangan fokus.
 *
 * Keyboard: item pertama difokuskan saat dibuka, ↑/↓/Home/End berpindah
 * item, Enter/Spasi memilih, Escape/Tab menutup. Fokus kembali ke elemen
 * yang membuka menu (mis. baris lagu).
 */
export function ContextMenu({ open, x, y, items, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;

    const enabledItems = () =>
      ref.current ? Array.from(ref.current.querySelectorAll('.ctx-item:not(:disabled)')) : [];

    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    /* Fase capture + stopPropagation: tombol di menu tidak boleh ikut memicu
     * pintasan global (Spasi = putar/jeda). */
    const onKey = (e) => {
      const list = enabledItems();
      const i = list.indexOf(document.activeElement);
      let handled = true;
      if (e.key === 'Escape' || e.key === 'Tab') {
        onClose();
      } else if (e.key === 'ArrowDown') {
        list[(i + 1) % list.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        list[(i - 1 + list.length) % list.length]?.focus();
      } else if (e.key === 'Home') {
        list[0]?.focus();
      } else if (e.key === 'End') {
        list[list.length - 1]?.focus();
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (i !== -1) list[i].click();
      } else {
        handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);
    const id = requestAnimationFrame(() => enabledItems()[0]?.focus());

    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
      /* Kembalikan fokus kalau tidak ada yang mengambilnya (mis. dialog). */
      requestAnimationFrame(() => {
        const active = document.activeElement;
        if (opener && opener.isConnected && (!active || active === document.body)) opener.focus();
      });
    };
  }, [open, onClose]);

  /* Jaga menu tetap di dalam jendela. */
  useEffect(() => {
    if (!open || !ref.current) return;
    const el = ref.current;
    const rect = el.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - 8;
    const maxY = window.innerHeight - rect.height - 8;
    if (rect.right > window.innerWidth - 8) el.style.left = `${Math.max(8, maxX)}px`;
    if (rect.bottom > window.innerHeight - 8) el.style.top = `${Math.max(8, maxY)}px`;
  }, [open, x, y]);

  if (!open) return null;

  return (
    <div
      ref={ref}
      className="ctx-menu"
      role="menu"
      style={{ left: x, top: y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item, i) =>
        item.separator ? (
          <div className="ctx-sep" key={`sep-${i}`} role="separator" />
        ) : (
          <button
            key={item.label}
            className="ctx-item"
            role="menuitem"
            tabIndex={-1}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect && item.onSelect();
            }}
          >
            {item.label}
          </button>
        )
      )}
    </div>
  );
}
