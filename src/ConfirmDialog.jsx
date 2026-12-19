import { useEffect, useRef } from 'react';
import { useDialogKeys } from './hooks/useDialogKeys.js';

/**
 * Dialog konfirmasi bergaya sama dengan dialog nama — pengganti
 * window.confirm() bawaan yang tampil sebagai jendela sistem polos.
 * Fokus awal di "Batal": Enter tanpa sengaja tidak boleh menghapus apa pun.
 */
export function ConfirmDialog({ open, title, message, detail, confirmLabel = 'Hapus', danger = true, onConfirm, onCancel }) {
  const panelRef = useRef(null);
  const cancelRef = useRef(null);

  useDialogKeys(open, panelRef, onCancel);

  useEffect(() => {
    if (!open) return undefined;
    const id = requestAnimationFrame(() => cancelRef.current && cancelRef.current.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onCancel) onCancel();
      }}
    >
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        ref={panelRef}
        tabIndex={-1}
      >
        <h3 className="dialog-title" id="confirm-title">
          {title}
        </h3>
        <p className="dialog-message" id="confirm-message">
          {message}
        </p>
        {detail ? <p className="dialog-detail">{detail}</p> : null}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" ref={cancelRef} onClick={onCancel}>
            Batal
          </button>
          <button type="button" className={`btn ${danger ? 'danger' : ''}`} data-confirm onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
