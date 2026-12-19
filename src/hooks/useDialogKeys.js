import { useEffect } from 'react';

/**
 * Escape menutup dialog, dan Tab dikurung di dalam panel.
 *
 * Dipasang di window, bukan di panel: fokus bisa berpindah ke luar panel
 * (mis. user mengklik area kosong dialog), dan selama itu Tab tidak boleh
 * jalan ke UI di belakang dialog.
 */
export function useDialogKeys(open, panelRef, onCancel) {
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
  }, [open, panelRef, onCancel]);
}
