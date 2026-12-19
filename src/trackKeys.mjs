/**
 * Terjemahkan tombol keyboard di daftar lagu menjadi aksi. Murni (tanpa DOM)
 * supaya bisa diuji.
 *
 *   ↑/↓, Home/End, PageUp/PageDown  pindah fokus
 *   Enter                           putar
 *   Delete                          keluarkan dari playlist (kalau bisa)
 *   Alt+↑/↓                         geser lagu di playlist (kalau bisa)
 *   Shift+F10 / tombol Menu         buka menu lagu
 *
 * @param {{ key: string, altKey?: boolean, shiftKey?: boolean, ctrlKey?: boolean, metaKey?: boolean }} e
 * @param {{ index: number, count: number, canReorder?: boolean, canRemove?: boolean, page?: number }} ctx
 */
export function trackKeyAction(e, { index, count, canReorder = false, canRemove = false, page = 10 }) {
  if (!count || index < 0 || index >= count) return null;
  /* Ctrl+panah dipakai pintasan global (lagu berikutnya, volume). */
  if (e.ctrlKey || e.metaKey) return null;
  const focus = (i) => {
    const next = Math.max(0, Math.min(count - 1, i));
    return next === index ? null : { type: 'focus', index: next };
  };

  if (e.altKey) {
    if (!canReorder) return null;
    if (e.key === 'ArrowUp' && index > 0) return { type: 'move', targetIndex: index - 1, placement: 'before' };
    if (e.key === 'ArrowDown' && index < count - 1) return { type: 'move', targetIndex: index + 1, placement: 'after' };
    return null;
  }

  switch (e.key) {
    case 'ArrowDown':
      return focus(index + 1);
    case 'ArrowUp':
      return focus(index - 1);
    case 'PageDown':
      return focus(index + page);
    case 'PageUp':
      return focus(index - page);
    case 'Home':
      return focus(0);
    case 'End':
      return focus(count - 1);
    case 'Enter':
      return { type: 'play' };
    case 'Delete':
      return canRemove ? { type: 'remove' } : null;
    case 'ContextMenu':
      return { type: 'menu' };
    case 'F10':
      return e.shiftKey ? { type: 'menu' } : null;
    default:
      return null;
  }
}
