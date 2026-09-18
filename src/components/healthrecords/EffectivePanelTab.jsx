// src/components/healthrecords/EffectivePanelTab.jsx
//
// A patient's CURRENT marker picture, assembled from every draw on file —
// not just whichever triage ran most recently. Backed by
// GET /api/patients/{patientId}/effective-panel (V76 Phase 2,
// EffectivePanelAssembler), which classifies each canonical marker as:
//
//   fresh        — within its validity window, usable as current
//   stale        — a real value exists, it has just aged out (shown, not hidden)
//   never tested — zero observations exist, ever, for that registry code
//
// The three-way split is the point: a two-marker follow-up used to make a
// patient's other 30+ markers look silently "fine" simply because they
// weren't in that document. This view makes the gap visible instead.
//
// `recommendations` (added alongside the fresh/stale/neverTested split) is a
// narrower, actionable subset of stale + never-tested: only markers
// EffectivePanelAssembler has a clinically reviewed retest window for.
// Acute markers, gender-split ALT/GGT, and anything without a reviewed
// window never appear there even if they're stale or never-tested — see
// EffectivePanelAssembler.buildRecommendations's Javadoc.
//
// `patientView` (patient portal only — see PatientCurrentMarkersPage.jsx)
// drops the standalone Stale and Never Tested cards entirely and renders
// the remaining two — Current and Recommended Retests — as tabs (defaulting
// to Current) instead of stacked cards. A patient reading "Stale (4)" and
// "Never Tested (9)" right next to "Recommended Retests (6)" read those as
// three different problems rather than one — Recommended IS the actionable
// subset of exactly those two buckets, just narrower (it excludes acute
// markers and anything without a reviewed retest window). The navigator and
// doctor portals keep the full stacked breakdown; a clinician reviewing a
// chart wants to see every stale/untested marker at once, not just the ones
// with a defined retest cadence, the way a patient being told what to book
// does.
//
// Read-only. Does not affect, and is not affected by, any risk score shown
// elsewhere on this patient — see EffectivePanelAssembler's own Javadoc for
// why that separation is deliberate at this stage.

import React, { useEffect, useState, useCallback } from 'react';
import { effectivePanelAPI } from '../../services/api';
import { markerStatusBadgeClass, markerStatusLabel } from '../../utils/markerStatus';
import Icon from '../Icon';

function fmtDate(dateStr) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
  });
}

function overdueLabel(marker) {
  if (marker.windowDays == null) return 'Not carried forward';
  const overdueBy = marker.ageDays - marker.windowDays;
  return overdueBy > 0 ? `${overdueBy}d past its ${marker.windowDays}d window` : `Within ${marker.windowDays}d window`;
}

// neverTested from the API is a flat list of canonical codes (e.g.
// "CARD.APOB", "HAE.FERR") — no display name, since a marker with zero
// observations has no observation to carry a name on. Grouped by the domain
// prefix (text before the first dot) so the list reads as "by body system"
// rather than an alphabetic wall of codes.
function groupByDomain(codes) {
  const groups = {};
  for (const code of codes) {
    const domain = code.split('.')[0] || code;
    (groups[domain] = groups[domain] || []).push(code);
  }
  return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
}

const REASON_LABEL = { STALE: 'Retest', NEVER_TESTED: 'Baseline needed' };
const REASON_BADGE = { STALE: 'badge-moderate', NEVER_TESTED: 'badge-unknown' };

function RecommendationRow({ rec }) {
  return (
    <tr>
      <td data-label="Marker">
        <strong>{rec.markerName || rec.canonicalCode}</strong>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{rec.canonicalCode}</div>
      </td>
      <td data-label="Reason">
        <span className={`badge ${REASON_BADGE[rec.reason] || 'badge-unknown'}`}>
          {REASON_LABEL[rec.reason] || rec.reason}
        </span>
      </td>
      <td data-label="Detail">
        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{rec.detail}</span>
      </td>
    </tr>
  );
}

function MarkerRow({ marker, showOverdue }) {
  return (
    <tr>
      <td data-label="Marker">
        <strong>{marker.markerName || marker.canonicalCode}</strong>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{marker.canonicalCode}</div>
      </td>
      <td data-label="Value">{marker.valueText || '—'}{marker.unit ? ` ${marker.unit}` : ''}</td>
      <td data-label="Status">
        <span className={`badge ${markerStatusBadgeClass(marker.status)}`}>
          {markerStatusLabel(marker.status)}
        </span>
      </td>
      <td data-label="Drawn">
        {fmtDate(marker.drawDate)}
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {marker.ageDays != null ? `${marker.ageDays}d ago` : ''}
        </div>
      </td>
      {showOverdue && (
        <td data-label="Window">
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{overdueLabel(marker)}</span>
        </td>
      )}
    </tr>
  );
}

const PATIENT_TABS = ['Current', 'Recommended'];

export default function EffectivePanelTab({ patient, patientView = false }) {
  const [panel, setPanel]     = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  // Only meaningful when patientView — the navigator/doctor view still
  // shows every section at once, same as before.
  const [activeTab, setActiveTab] = useState('Current');

  const load = useCallback(async () => {
    if (!patient?.id) return;
    setLoading(true);
    setError('');
    try {
      const res = await effectivePanelAPI.get(patient.id);
      setPanel(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not load current markers.');
    } finally {
      setLoading(false);
    }
  }, [patient?.id]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return <div className="loading-state"><div className="spinner" />Loading current markers…</div>;
  }

  if (error) {
    return (
      <div className="card">
        <div className="empty-state">
          <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="alert" size={20} /></div>
          <div className="empty-title">Couldn't load current markers</div>
          <div className="empty-desc">{error}</div>
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }} onClick={load}>Retry</button>
        </div>
      </div>
    );
  }

  const hasAnyData = panel.fresh.length > 0 || panel.stale.length > 0;
  const neverTestedGroups = groupByDomain(panel.neverTested || []);

  return (
    <div>
      {patientView ? (
        <div className="tabs-bar" style={{ marginBottom: 18 }}>
          {PATIENT_TABS.map(t => {
            const count = t === 'Current' ? panel.fresh.length : (panel.recommendations?.length || 0);
            return (
              <button key={t} className={`tab-btn ${activeTab === t ? 'active' : ''}`}
                onClick={() => setActiveTab(t)}>
                {t} ({count})
              </button>
            );
          })}
        </div>
      ) : (
        <div className="stats-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="stat-card">
            <div className="stat-label">Fresh</div>
            <div className="stat-value" style={{ fontSize: 24, color: 'var(--green)' }}>{panel.fresh.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Stale</div>
            <div className="stat-value" style={{ fontSize: 24, color: 'var(--amber-text)' }}>{panel.stale.length}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Never Tested</div>
            <div className="stat-value" style={{ fontSize: 24, color: 'var(--text-muted)' }}>{panel.neverTested.length}</div>
          </div>
        </div>
      )}

      {!hasAnyData && (
        <div className="card">
          <div className="empty-state">
            <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
            <div className="empty-title">No lab data yet</div>
            <div className="empty-desc">This patient hasn't had any blood markers recorded.</div>
          </div>
        </div>
      )}

      {(!patientView || activeTab === 'Recommended') && (
        panel.recommendations?.length > 0 ? (
          <div className="card" style={{ marginBottom: 18 }}>
            {!patientView && <div className="card-title">🔁 Recommended Retests ({panel.recommendations.length})</div>}
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
              {patientView
                ? 'Worth ordering on your next visit — either aged out of their retest window, or never drawn for you before.'
                : 'Worth ordering on the next visit — either aged out of their retest window or never ' +
                  'drawn for this patient. Excludes acute markers and anything without a clinically ' +
                  'reviewed retest window, so this list is deliberately narrower than Stale + Never Tested.'}
            </div>
            <table className="stack-table">
              <thead><tr><th>Marker</th><th>Reason</th><th>Detail</th></tr></thead>
              <tbody>
                {panel.recommendations.map(r => <RecommendationRow key={r.canonicalCode} rec={r} />)}
              </tbody>
            </table>
          </div>
        ) : patientView && hasAnyData && (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">Nothing to retest right now</div>
              <div className="empty-desc">You're up to date — nothing on this list is aged out or overdue.</div>
            </div>
          </div>
        )
      )}

      {(!patientView || activeTab === 'Current') && (
        panel.fresh.length > 0 ? (
          <div className="card" style={{ marginBottom: 18 }}>
            {!patientView && <div className="card-title">✅ Current ({panel.fresh.length})</div>}
            <table className="stack-table">
              <thead><tr><th>Marker</th><th>Value</th><th>Status</th><th>Drawn</th></tr></thead>
              <tbody>
                {panel.fresh.map(m => <MarkerRow key={m.canonicalCode} marker={m} />)}
              </tbody>
            </table>
          </div>
        ) : patientView && hasAnyData && (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">No current markers yet</div>
              <div className="empty-desc">Nothing on file is within its valid window right now.</div>
            </div>
          </div>
        )
      )}

      {!patientView && panel.stale.length > 0 && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="card-title">⏳ Stale — on file, but aged out ({panel.stale.length})</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
            A real value exists for these — it's just old enough that it may no longer reflect
            the patient's current state. Shown here rather than hidden, so "no current data" and
            "no data at all" don't look the same.
          </div>
          <table className="stack-table">
            <thead><tr><th>Marker</th><th>Value</th><th>Status</th><th>Drawn</th><th>Window</th></tr></thead>
            <tbody>
              {panel.stale.map(m => <MarkerRow key={m.canonicalCode} marker={m} showOverdue />)}
            </tbody>
          </table>
        </div>
      )}

      {!patientView && neverTestedGroups.length > 0 && (
        <div className="card">
          <div className="card-title">◌ Never Tested ({panel.neverTested.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {neverTestedGroups.map(([domain, codes]) => (
              <div key={domain}>
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
                  textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 6 }}>
                  {domain}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {codes.map(code => (
                    <span key={code} className="badge badge-unknown">{code}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
