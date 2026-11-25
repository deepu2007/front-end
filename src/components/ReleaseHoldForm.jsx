import React, { useState } from 'react';
import { dataQualityAPI } from '../services/api';
import { buildReleaseRequest, heldValue, MIN_REASON_LENGTH } from '../utils/dataQuality';

// Clears a lab data-quality hold (audit F-15): one decision per held marker and a reason. Triage then re-runs on the server with the
// decisions applied, and the report is scored if nothing else is wrong. {options} are the report's releaseOptions; {checks} its findings,
// used to show the reading that is on hold.
export default function ReleaseHoldForm({ patientId, recordId, options, checks, onReleased }) {
  const [choices, setChoices] = useState({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const request = buildReleaseRequest(options, choices, reason);
  const set = (code, patch) => setChoices(prev => ({ ...prev, [code]: { ...(prev[code] || {}), ...patch } }));

  const submit = async (e) => {
    e.preventDefault();
    if (!request.ok || busy) return;
    setBusy(true);
    setError('');
    try {
      await dataQualityAPI.release(patientId, recordId, request.body);
      onReleased?.();
    } catch (err) {
      setError(err?.response?.data?.message || err?.response?.data?.error || 'The report could not be released. Please try again.');
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} aria-labelledby={`release-title-${recordId}`}>
      <div className="card-title" id={`release-title-${recordId}`}>Release this report</div>

      {options.map(o => {
        const c = choices[o.markerCode] || {};
        const finding = (checks || []).find(x => x.markerCode === o.markerCode && x.outcome === 'HOLD');
        if (o.units && o.units.length > 0) {
          const id = `unit-${o.markerCode}`;
          return (
            <div className="form-group" key={o.markerCode}>
              <label className="form-label" htmlFor={id}>{o.marker}: unit on the lab report</label>
              <select id={id} className="form-select" value={c.unit || ''} onChange={e => set(o.markerCode, { unit: e.target.value })}>
                <option value="">Choose the unit…</option>
                {o.units.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          );
        }
        const reading = heldValue(finding?.detail);
        return (
          <fieldset key={o.markerCode} style={{ border: 0, padding: 0, margin: '0 0 14px' }}>
            <legend style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>
              {o.marker}{reading ? ` ${reading}${o.registryUnit ? ` ${o.registryUnit}` : ''}` : ''}
              {o.range && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}> · possible range {o.range}{o.registryUnit ? ` ${o.registryUnit}` : ''}</span>}
            </legend>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '6px 0', fontSize: 13 }}>
              <input type="radio" name={`mode-${o.markerCode}`} checked={c.mode === 'confirm'} onChange={() => set(o.markerCode, { mode: 'confirm' })} />
              The value is correct
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '6px 0', fontSize: 13 }}>
              <input type="radio" name={`mode-${o.markerCode}`} checked={c.mode === 'correct'} onChange={() => set(o.markerCode, { mode: 'correct' })} />
              Correct the value to
              <input
                type="number" step="any" className="form-input" style={{ width: 110 }}
                aria-label={`Corrected value for ${o.marker}`}
                value={c.value || ''}
                onFocus={() => set(o.markerCode, { mode: 'correct' })}
                onChange={e => set(o.markerCode, { mode: 'correct', value: e.target.value })}
              />
              {o.registryUnit}
            </label>
          </fieldset>
        );
      })}

      <div className="form-group">
        <label className="form-label" htmlFor={`reason-${recordId}`}>Reason <span className="required">*</span></label>
        <textarea
          id={`reason-${recordId}`} className="form-textarea" value={reason} onChange={e => setReason(e.target.value)}
          placeholder="Why this is right, for example: lab phoned to confirm" aria-describedby={`reason-hint-${recordId}`}
        />
        <div id={`reason-hint-${recordId}`} style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          At least {MIN_REASON_LENGTH} characters. It is kept with your name and the time.
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert" style={{ marginBottom: 12 }}>{error}</div>}

      <div className="dialog-actions" style={{ marginTop: 6 }}>
        <button type="submit" className="btn btn-primary" disabled={!request.ok || busy}>
          {busy ? 'Releasing…' : 'Release and score'}
        </button>
      </div>
    </form>
  );
}
