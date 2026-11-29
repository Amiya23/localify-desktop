import React, { useEffect, useRef, useState } from 'react';

/**
 * Dialog satu kolom untuk membuat atau mengganti nama playlist.
 *
 * Electron tidak mendukung window.prompt(), jadi alur yang dulu memakainya
 * harus lewat komponen ini. `onSubmit` mengembalikan pesan galat (string) bila
 * input ditolak — dialog tetap terbuka dan menampilkan pesan itu. Kalau
 * diterima, pemanggil yang menutup dialog lewat state-nya sendiri.
 */
export function NameDialog({
  open,
  title,
  label,
  initialValue = '',
  confirmLabel = 'Simpan',
  maxLength = 60,
  onSubmit,
  onCancel
}) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const panelRef = useRef(null);
  const composingRef = useRef(false);

  /* Setiap kali dibuka: isi ulang nilai awal, bersihkan galat, fokuskan input. */
  useEffect(() => {
    if (!open) return undefined;
    setValue(initialValue || '');
    setError('');
    setBusy(false);
    composingRef.current = false;
    const id = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.select();
    });
    return () => cancelAnimationFrame(id);
  }, [open, initialValue]);

  /* Escape + kurungan Tab dipasang di window, bukan di <form>: fokus bisa
   * berpindah ke luar form (mis. user mengklik padding dialog), dan selama itu
   * Tab tidak boleh jalan ke UI di belakang dialog. */
  useEffect(() => {
    if (!open) return undefined;
    const focusables = () => {
      const root = panelRef.current;
      if (!root) return [];
      return Array.from(
        root.querySelectorAll(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]'
        )
      ).filter((n) => n.offsetParent !== null);
    };

    const onKey = (e) => {
      /* Jangan ganggu komposisi IME: Escape/Enter di tengah komposisi milik IME. */
      if (e.isComposing) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (onCancel) onCancel();
        return;
      }
      if (e.key !== 'Tab') return;

      const list = focusables();
      if (!list.length) return;
      const index = list.indexOf(document.activeElement);

      if (index === -1) {
        /* Fokus di luar dialog (mis. <body> setelah klik area kosong). */
        e.preventDefault();
        (e.shiftKey ? list[list.length - 1] : list[0]).focus();
        return;
      }
      if (e.shiftKey && index === 0) {
        e.preventDefault();
        list[list.length - 1].focus();
      } else if (!e.shiftKey && index === list.length - 1) {
        e.preventDefault();
        list[0].focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    /* Enter yang mengonfirmasi komposisi IME tidak boleh ikut submit:
     * nama akan tersimpan dalam keadaan setengah jadi. */
    if (busy || composingRef.current) return;
    setBusy(true);
    let pesan = null;
    try {
      pesan = await onSubmit(value);
    } catch {
      pesan = 'Terjadi kesalahan';
    }
    setBusy(false);
    if (pesan) setError(String(pesan));
  };

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onCancel) onCancel();
      }}
    >
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        ref={panelRef}
        tabIndex={-1}
        onSubmit={submit}
      >
        <h3 className="dialog-title" id="dialog-title">
          {title}
        </h3>
        <label className="dialog-label" htmlFor="dialog-input">
          {label || 'Nama'}
        </label>
        <input
          id="dialog-input"
          ref={inputRef}
          className="dialog-input"
          type="text"
          value={value}
          maxLength={maxLength}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError('');
          }}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
        />
        {error ? (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>
            Batal
          </button>
          <button type="submit" className="btn" disabled={busy || !String(value).trim()}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
