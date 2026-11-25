import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import useDialogFocus from '../hooks/useDialogFocus';
import DataQualityChecks from './DataQualityChecks';

// A held report has no report view yet (nothing was scored), so its quality checks open in a dialog from the records list.
export default function DataQualityDialog({ patientId, recordId, onClose, onReleased }) {
  const dialogRef = useRef(null);
  useDialogFocus(dialogRef);
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog dialog--wide" role="dialog" aria-modal="true" aria-labelledby="dq-title" ref={dialogRef}>
        <div className="dialog-title" id="dq-title">Quality checks</div>
        <DataQualityChecks patientId={patientId} recordId={recordId} onReleased={() => { onReleased?.(); onClose(); }} />
        <div className="dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
