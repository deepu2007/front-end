// src/components/doctor/LabTestSuggestionPicker.jsx
//
// "Suggest lab tests" for the doctor's prescription section. Replaces typing a
// test list as free text: the doctor ticks the markers the system recommends
// retesting (GET /patients/{id}/effective-panel), optionally names a Previu
// panel, and sets when to repeat. It creates one HIGH care-plan action item the
// patient can act on with one tap. See utils/labTestSuggestion.js for why this
// is an action item and not an order.

import React, { useEffect, useState } from 'react';
import { effectivePanelAPI } from '../../services/api';
import {
  buildLabTestSuggestion, dueDateInWeeks,
} from '../../utils/labTestSuggestion';
import { PANEL_TIER_DISPLAY_NAMES } from '../../utils/labTestReminders';

const OFFERED_PANELS = ['T1', 'T2', 'T3'];
const WEEK_OPTIONS = [2, 4, 8, 12];

const REASON_LABEL = { STALE: 'Retest', NEVER_TESTED: 'Baseline needed' };

const chipStyle = on => ({
  border: `1px solid ${on ? 'var(--rpt-gold)' : 'var(--rpt-line-strong)'}`,
  background: on ? 'var(--rpt-gold-tint)' : 'var(--rpt-bg)',
  color: 'var(--brand-dark)', borderRadius: 99, padding: '6px 12px',
  fontSize: 12, fontFamily: 'var(--rpt-fs)', cursor: 'pointer',
  fontWeight: on ? 700 : 500,
});

export default function LabTestSuggestionPicker({ patientId, onAddItem }) {
  const [options, setOptions]   = useState([]);   // [{ name, reason }]
  const [loaded, setLoaded]     = useState(false);
  const [markers, setMarkers]   = useState([]);   // selected names
  const [panel, setPanel]       = useState('');
  const [weeks, setWeeks]       = useState(4);
  const [note, setNote]         = useState('');
  const [saving, setSaving]     = useState(false);

  useEffect(() => {
    if (!patientId) return undefined;
    let cancelled = false;
    effectivePanelAPI.get(patientId)
      .then(res => {
        if (cancelled) return;
        const recs = Array.isArray(res.data?.recommendations) ? res.data.recommendations : [];
        setOptions(recs.map(r => ({ name: r.markerName, reason: r.reason })));
      })
      .catch(() => { if (!cancelled) setOptions([]); })
      .finally(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, [patientId]);

  const toggle = name =>
    setMarkers(m => (m.includes(name) ? m.filter(x => x !== name) : [...m, name]));

  const canSubmit = !saving && (markers.length > 0 || panel);

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    await onAddItem({
      description: buildLabTestSuggestion({
        markers, panelName: panel ? PANEL_TIER_DISPLAY_NAMES[panel] : undefined, weeks, note,
      }),
      priority: 'HIGH',
      dueDate: dueDateInWeeks(weeks),
    });
    setMarkers([]); setPanel(''); setNote('');
    setSaving(false);
  };

  return (
    <div style={{
      background: 'var(--rpt-surface)', border: '1px solid var(--rpt-line)',
      borderRadius: 11, padding: '14px 16px', marginBottom: 16,
    }}>
      <div style={{
        fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase',
        color: 'var(--rpt-ink-3)', fontFamily: 'var(--rpt-fs)', marginBottom: 4,
      }}>
        Suggest lab tests
      </div>
      <div style={{ fontSize: 12, color: 'var(--rpt-ink-3)', fontFamily: 'var(--rpt-fs)', marginBottom: 12 }}>
        The patient gets a High-priority care-plan item with a one-tap link to order.
      </div>

      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--rpt-ink-3)', marginBottom: 6, fontFamily: 'var(--rpt-fs)' }}>
        Recommended retests
      </div>
      <div role="group" aria-label="Recommended retests" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {!loaded && <span style={{ fontSize: 12, color: 'var(--rpt-ink-4)' }}>Loading…</span>}
        {loaded && options.length === 0 && (
          <span style={{ fontSize: 12, color: 'var(--rpt-ink-4)', fontFamily: 'var(--rpt-fs)' }}>
            Nothing is due for retest. You can still pick a panel.
          </span>
        )}
        {options.map(o => (
          <button key={o.name} type="button" aria-pressed={markers.includes(o.name)}
            onClick={() => toggle(o.name)} style={chipStyle(markers.includes(o.name))}>
            {o.name}{REASON_LABEL[o.reason] ? ` · ${REASON_LABEL[o.reason]}` : ''}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={panel} onChange={e => setPanel(e.target.value)} aria-label="Suggested panel"
          style={{ border: '1px solid var(--rpt-line-strong)', borderRadius: 7, padding: '8px 10px', fontSize: 12, fontFamily: 'var(--rpt-fs)', color: 'var(--brand-dark)', background: 'var(--rpt-bg)' }}>
          <option value="">No panel</option>
          {OFFERED_PANELS.map(c => <option key={c} value={c}>{PANEL_TIER_DISPLAY_NAMES[c]}</option>)}
        </select>
        <select value={weeks} onChange={e => setWeeks(Number(e.target.value))} aria-label="Repeat in"
          style={{ border: '1px solid var(--rpt-line-strong)', borderRadius: 7, padding: '8px 10px', fontSize: 12, fontFamily: 'var(--rpt-fs)', color: 'var(--brand-dark)', background: 'var(--rpt-bg)' }}>
          {WEEK_OPTIONS.map(w => <option key={w} value={w}>In {w} weeks</option>)}
        </select>
        <input type="text" value={note} maxLength={120} onChange={e => setNote(e.target.value)}
          placeholder="Optional note for the patient" aria-label="Note for the patient"
          style={{ flex: '1 1 200px', border: '1px solid var(--rpt-line-strong)', borderRadius: 7, padding: '8px 12px', fontSize: 13, fontFamily: 'var(--rpt-fs)', color: 'var(--brand-dark)', background: 'var(--rpt-bg)', outline: 'none' }} />
        <button type="button" onClick={submit} disabled={!canSubmit}
          style={{
            background: canSubmit ? 'var(--brand-dark)' : 'var(--rpt-ink-5)',
            color: 'var(--text-on-brand-dark)', border: 'none', borderRadius: 7,
            padding: '8px 18px', fontSize: 13, fontWeight: 600, fontFamily: 'var(--rpt-fs)',
            cursor: canSubmit ? 'pointer' : 'not-allowed',
          }}>
          {saving ? '…' : 'Suggest tests'}
        </button>
      </div>
    </div>
  );
}
