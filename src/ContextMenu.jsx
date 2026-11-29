import React, { useEffect, useRef } from 'react';

/**
 * Menu klik-kanan sederhana. Menutup diri saat klik di luar, Escape,
 * scroll, atau saat jendela kehilangan fokus.
 */
export function ContextMenu({ open, x, y, items, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', onClose);
    window.addEventListener('resize', onClose);

    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('resize', onClose);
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
          <div className="ctx-sep" key={`sep-${i}`} />
        ) : (
          <button
            key={item.label}
            className="ctx-item"
            role="menuitem"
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
