// src/components/healthrecords/ReversibilityField.jsx
// The doctor's per-draw reversibility judgement. Doctors edit it; navigators and patients see it read-only.
// Changing it re-runs the draw's triage on the server (the record comes back as running).
import React from 'react';

export const REVERSIBILITY_OPTIONS = [
  { value: 'FULLY_REVERSIBLE',    label: 'Fully reversible' },
  { value: 'LIKELY_REVERSIBLE',   label: 'Likely reversible' },
  { value: 'UNCERTAIN',           label: 'Uncertain' },
  { value: 'LIKELY_IRREVERSIBLE', label: 'Likely irreversible' },
];

export default function ReversibilityField({ record, onChange, disabled }) {
  const current = record.reversibilityAssessment || '';
  const label = REVERSIBILITY_OPTIONS.find(o => o.value === current)?.label;

  if (!onChange) {
    if (!label) return null;
    return (
      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
        Reversibility <strong style={{ color: 'var(--text-primary)' }}>{label}</strong>
      </span>
    );
  }
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
      Reversibility
      <select
        className="form-input"
        aria-label="Reversibility"
        style={{ width: 'auto', minWidth: 170, padding: '6px 10px', fontSize: 12.5 }}
        value={current}
        disabled={disabled}
        onChange={e => onChange(record, e.target.value)}
      >
        <option value="">Not set</option>
        {REVERSIBILITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}
