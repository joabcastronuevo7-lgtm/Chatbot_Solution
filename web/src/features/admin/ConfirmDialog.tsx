import { useEffect, useRef, useState } from 'react';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  busy?: boolean;
  typedConfirmation?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function ConfirmDialog({ title, description, confirmLabel, destructive = false, busy = false, typedConfirmation, onCancel, onConfirm }: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby="confirm-title" aria-describedby="confirm-description" onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}>
      <h2 id="confirm-title">{title}</h2>
      <p id="confirm-description">{description}</p>
      {typedConfirmation && <div className="admin-field"><label htmlFor="typed-confirmation">Type <strong>{typedConfirmation}</strong> to confirm</label><input id="typed-confirmation" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" disabled={busy} /></div>}
      <div className="admin-dialog__actions">
        <button onClick={onCancel} disabled={busy}>Cancel</button>
        <button className={destructive ? 'admin-delete' : 'admin-primary'} onClick={onConfirm} disabled={busy || Boolean(typedConfirmation && typed !== typedConfirmation)}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </dialog>
  );
}
