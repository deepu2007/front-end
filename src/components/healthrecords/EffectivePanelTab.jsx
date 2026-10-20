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
// doctor portals show three tabs — Current Markers, Recommended, Stale
// and Never Tested — so a clinician still reaches every
// stale/untested marker, not just the ones with a defined retest cadence.
//
// Read-only. Does not affect, and is not affected by, any risk score shown
// elsewhere on this patient — see EffectivePanelAssembler's own Javadoc for
// why that separation is deliberate at this stage.

import React, { useEffect, useState, useCallback } from 'react';
import { effectivePanelAPI } from '../../services/api';
import { markerStatusBadgeClass, markerStatusLabel } from '../../utils/markerStatus';
import { matchMarkerHistory } from '../../utils/markerHistory';
import Icon from '../Icon';
import Sparkline from '../Sparkline';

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

// BiomarkerDefinition.domain (backend) is one of a fixed set — MET, CARD,
// LIV, REN, NUT, THYR, HAE, SLP, SARC, ONC — used here only to group the
// patient view's Current tab into readable section headers. Not the same
// thing as groupByDomain() above, which groups NEVER_TESTED's bare
// canonical-code prefixes (no domain field exists for a code with zero
// observations); this reads the real domain the backend already resolved
// for every fresh/recommended marker.
const DOMAIN_LABELS = {
  MET:  'Metabolic',
  CARD: 'Cardiovascular',
  LIV:  'Liver Function',
  REN:  'Kidney Function',
  NUT:  'Nutrition',
  THYR: 'Thyroid',
  HAE:  'Haematology',
  SLP:  'Sleep',
  SARC: 'Muscle & Strength',
  ONC:  'Oncology',
};

function domainLabel(domain) {
  return DOMAIN_LABELS[domain] || domain || 'Other';
}

// markerStatus.js's badge classes, mapped to a plain color for the small
// status dot on each patient-view marker row — same clinical-risk
// vocabulary (badge-low/confirmed/moderate/critical/unknown), just a dot
// instead of a filled pill so it reads as a quick scan cue beside the name
// rather than competing with the value's own badge.
const STATUS_DOT_COLOR = {
  'badge-low':       'var(--green)',
  'badge-confirmed': 'var(--blue)',
  'badge-moderate':  'var(--amber)',
  'badge-critical':  'var(--red)',
  'badge-unknown':   'var(--text-muted)',
};

function groupMarkersByDomain(markers) {
  const groups = {};
  for (const m of markers) {
    const domain = m.domain || 'OTHER';
    (groups[domain] = groups[domain] || []).push(m);
  }
  return Object.entries(groups).sort(([a], [b]) => domainLabel(a).localeCompare(domainLabel(b)));
}

function matchesSearch(query, ...fields) {
  if (!query.trim()) return true;
  const q = query.trim().toLowerCase();
  return fields.some(f => (f || '').toLowerCase().includes(q));
}

/** Recommended-tab row, patient view — a card instead of a table row. */
function PatientRecommendationCard({ rec }) {
  return (
    <div className="card" style={{ marginBottom: 10, padding: '14px 16px' }}>
      {/* .pm-rec-header, not an inline display:flex style — index.css has an
          old, unscoped mobile rule (.card > div[style*="flex"] {
          flex-direction: column !important; align-items: stretch !important;
          }) that matches ANY direct child of .card whose inline style
          attribute contains the literal substring "flex". A nested inline
          flex row here matched it, forcing the marker name and its badge
          onto separate stacked lines (and stretching the badge to the
          card's full width) below 768px — same class of bug fixed
          elsewhere this session (PatientAppointmentsPage.jsx's .appt-*
          classes, PatientCarePlanPage.jsx's .careplan-stats-row). */}
      <div className="pm-rec-header">
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--text-primary)' }}>
            {rec.markerName || rec.canonicalCode}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{rec.canonicalCode}</div>
        </div>
        <span className={`badge ${REASON_BADGE[rec.reason] || 'badge-unknown'}`} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
          {REASON_LABEL[rec.reason] || rec.reason}
        </span>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
        {rec.detail}
      </div>
    </div>
  );
}

// A clicked marker's trend, inline below its card — the color follows the
// LATEST draw's own status (from markerHistory, not the effective-panel
// status badge above it) so it reads the same as the old Health Story
// "Marker trends" section this replaced.
// Hover text for a trend dot: draw date + value.
const drawLabel = (p) => {
  const d = p.date ? new Date(p.date) : null;
  const when = d && !Number.isNaN(d.getTime())
    ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Draw date unknown';
  return `${when} · ${p.val} ${p.unit || ''}`.trim();
};

function MarkerTrendPanel({ points, uid }) {
  const vals   = points.map(p => p.val);
  const latest = points[points.length - 1];
  const color = latest.status === 'critical' ? 'var(--red)'
    : latest.status === 'elevated' || latest.status === 'low' ? 'var(--amber)'
    : 'var(--green)';
  return (
    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
      <Sparkline points={vals} color={color} width={260} height={40} uid={uid} labels={points.map(drawLabel)} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 11, color: 'var(--text-muted)' }}>
        <span>{points[0].val} {points[0].unit}</span>
        <span style={{ color, fontWeight: 500 }}>→ {latest.val} {latest.unit}</span>
      </div>
      <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
        {points.length} draw{points.length !== 1 ? 's' : ''} with this marker
      </div>
    </div>
  );
}

/**
 * Current-tab row, patient view — a card instead of a table row. Clickable
 * when markerHistory has a matching series (matchMarkerHistory) for this
 * marker: tapping it expands that marker's own trend below the row,
 * replacing the old Health Story "Marker trends" section's top-6 pick with
 * "click the marker you care about" instead.
 */
function PatientMarkerCard({ marker, markerHistory }) {
  const [expanded, setExpanded] = useState(false);
  const badgeClass = markerStatusBadgeClass(marker.status);
  const dotColor = STATUS_DOT_COLOR[badgeClass] || 'var(--text-muted)';
  const trendPoints = matchMarkerHistory(markerHistory, marker.markerName, marker.canonicalCode);
  const hasTrend = trendPoints && trendPoints.length >= 2;

  return (
    <div
      className="card"
      style={{ marginBottom: 8, padding: '12px 16px', cursor: hasTrend ? 'pointer' : 'default' }}
      role={hasTrend ? 'button' : undefined}
      tabIndex={hasTrend ? 0 : undefined}
      aria-expanded={hasTrend ? expanded : undefined}
      aria-label={hasTrend ? `${marker.markerName || marker.canonicalCode} trend` : undefined}
      onClick={hasTrend ? (() => setExpanded(v => !v)) : undefined}
      onKeyDown={hasTrend ? (e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setExpanded(v => !v); }
      }) : undefined}
    >
      {/* .pm-marker-row, not an inline style — this is a direct child of
          .card, and index.css's unscoped `.card > div[style*="flex"]` rule
          (see PatientRecommendationCard's own comment above) would force it
          into a column below 768px if "flex" appeared in its style attribute. */}
      <div className="pm-marker-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span aria-hidden="true" style={{
            width: 8, height: 8, borderRadius: '50%', background: dotColor, flexShrink: 0,
          }} />
          <div style={{ minWidth: 0 }}>
            <div style={{
              fontWeight: 600, fontSize: 14, color: 'var(--text-primary)',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {marker.markerName || marker.canonicalCode}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{marker.canonicalCode}</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
              {marker.valueText || '—'}
              {marker.unit && <span style={{ fontSize: 11, fontWeight: 500, color: 'var(--text-muted)' }}> {marker.unit}</span>}
            </div>
            <span className={`badge ${badgeClass}`} style={{ marginTop: 3, display: 'inline-block' }}>
              {markerStatusLabel(marker.status)}
            </span>
          </div>
          {hasTrend && (
            <Icon name="chevronRight" size={14} style={{
              color: 'var(--text-muted)', flexShrink: 0, transition: 'transform 0.15s',
              transform: expanded ? 'rotate(90deg)' : 'none',
            }} />
          )}
        </div>
      </div>
      {expanded && hasTrend && (
        <MarkerTrendPanel
          points={trendPoints}
          uid={(marker.canonicalCode || marker.markerName || 'marker').replace(/[^a-zA-Z0-9]/g, '')}
        />
      )}
    </div>
  );
}

/**
 * The patient portal's own rendering of the Current/Recommended split —
 * segmented pill tabs (teal/gold, matching the shared design system's other
 * filter pills), a search box, and card rows grouped into named sections on
 * Current — instead of the plain data table the navigator/doctor view keeps.
 * That view's own JSX (the return path below this component) is untouched.
 */
function PatientMarkersView({ panel, activeTab, setActiveTab, hasAnyData, markerHistory }) {
  const [search, setSearch] = useState('');

  const filteredRecommendations = (panel.recommendations || [])
    .filter(r => matchesSearch(search, r.markerName, r.canonicalCode));
  const filteredFresh = panel.fresh
    .filter(m => matchesSearch(search, m.markerName, m.canonicalCode));
  const freshGroups = groupMarkersByDomain(filteredFresh);

  return (
    <div>
      <style>{`
        .pm-rec-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
        .pm-marker-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      `}</style>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {PATIENT_TABS.map(t => {
          const active = activeTab === t;
          const count = t === 'Current' ? panel.fresh.length : (panel.recommendations?.length || 0);
          const accent = t === 'Current' ? 'var(--teal)' : 'var(--brand-accent)';
          return (
            <button
              key={t} type="button"
              onClick={() => setActiveTab(t)}
              style={{
                flex: 1, padding: '10px 14px', borderRadius: 999, border: 'none',
                background: active ? accent : 'var(--bg-subtle)',
                color: active ? 'var(--brand-dark)' : 'var(--text-secondary)',
                fontWeight: active ? 700 : 500, fontSize: 13.5, cursor: 'pointer',
                fontFamily: 'var(--font-body)', transition: 'background 0.15s, color 0.15s',
              }}
            >
              {t} ({count})
            </button>
          );
        })}
      </div>

      {hasAnyData && (
        <div style={{ position: 'relative', marginBottom: 16 }}>
          <Icon name="search" size={15} style={{
            position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
            color: 'var(--text-muted)', pointerEvents: 'none',
          }} />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search markers…"
            aria-label="Search markers"
            className="form-input"
            style={{ width: '100%', paddingLeft: 34 }}
          />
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

      {hasAnyData && activeTab === 'Recommended' && (
        filteredRecommendations.length > 0 ? (
          filteredRecommendations.map(r => <PatientRecommendationCard key={r.canonicalCode} rec={r} />)
        ) : panel.recommendations?.length > 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: 13 }}>
            No markers match "{search}".
          </div>
        ) : (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">Nothing to retest right now</div>
              <div className="empty-desc">You're up to date — nothing on this list is aged out or overdue.</div>
            </div>
          </div>
        )
      )}

      {hasAnyData && activeTab === 'Current' && (
        freshGroups.length > 0 ? (
          freshGroups.map(([domain, markers]) => (
            <div key={domain} style={{ marginBottom: 18 }}>
              <div style={{
                fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
                textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8,
              }}>
                {domainLabel(domain)}
              </div>
              {markers.map(m => (
                <PatientMarkerCard key={m.canonicalCode} marker={m} markerHistory={markerHistory} />
              ))}
            </div>
          ))
        ) : panel.fresh.length > 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: 13 }}>
            No markers match "{search}".
          </div>
        ) : (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">No current markers yet</div>
              <div className="empty-desc">Nothing on file is within its valid window right now.</div>
            </div>
          </div>
        )
      )}
    </div>
  );
}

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

export default function EffectivePanelTab({ patient, patientView = false, markerHistory }) {
  const [panel, setPanel]     = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');
  // Only meaningful when patientView — the navigator/doctor view still
  // shows every section at once, same as before.
  const [activeTab, setActiveTab] = useState('Current');
  // Navigator/doctor view: Current Markers / Recommended / Stale / Never Tested.
  const [navTab, setNavTab] = useState('Current');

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

  // The patient portal gets its own rendering entirely (segmented pill tabs,
  // search, grouped card rows) — see PatientMarkersView's own header
  // comment. Everything below this belongs to the navigator/doctor view,
  // unchanged.
  if (patientView) {
    return (
      <PatientMarkersView
        panel={panel}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        hasAnyData={hasAnyData}
        markerHistory={markerHistory}
      />
    );
  }

  const neverTestedGroups = groupByDomain(panel.neverTested || []);
  const recommendations = panel.recommendations || [];
  const tabs = [
    { key: 'Current',     label: 'Current Markers', count: panel.fresh.length },
    { key: 'Recommended', label: 'Recommended',     count: recommendations.length },
    { key: 'Stale',       label: 'Stale',           count: panel.stale.length },
    { key: 'NeverTested', label: 'Never Tested',    count: panel.neverTested.length },
  ];

  return (
    <div>
      <div className="tabs-bar" role="tablist" style={{ marginBottom: 18 }}>
        {tabs.map(t => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={navTab === t.key}
            className={`tab-btn${navTab === t.key ? ' active' : ''}`}
            onClick={() => setNavTab(t.key)}
          >
            {t.label} ({t.count})
          </button>
        ))}
      </div>

      {!hasAnyData && (
        <div className="card">
          <div className="empty-state">
            <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
            <div className="empty-title">No lab data yet</div>
            <div className="empty-desc">This patient hasn't had any blood markers recorded.</div>
          </div>
        </div>
      )}

      {navTab === 'Recommended' && (
        recommendations.length > 0 ? (
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="card-title">Recommended Retests ({recommendations.length})</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
              Worth ordering on the next visit — either aged out of their retest window or never
              drawn for this patient. Excludes acute markers and anything without a clinically
              reviewed retest window, so this list is deliberately narrower than Stale + Never Tested.
            </div>
            <table className="stack-table">
              <thead><tr><th>Marker</th><th>Reason</th><th>Detail</th></tr></thead>
              <tbody>
                {recommendations.map(r => <RecommendationRow key={r.canonicalCode} rec={r} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">Nothing to retest right now</div>
              <div className="empty-desc">Nothing on this list is aged out or overdue.</div>
            </div>
          </div>
        )
      )}

      {navTab === 'Current' && hasAnyData && (
        <>
          {panel.fresh.length > 0 ? (
            <div className="card" style={{ marginBottom: 18 }}>
              <div className="card-title"><Icon name="check" size={14} /> Current ({panel.fresh.length})</div>
              <table className="stack-table">
                <thead><tr><th>Marker</th><th>Value</th><th>Status</th><th>Drawn</th></tr></thead>
                <tbody>
                  {panel.fresh.map(m => <MarkerRow key={m.canonicalCode} marker={m} />)}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="card" style={{ marginBottom: 18 }}>
              <div className="empty-state">
                <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
                <div className="empty-title">No current markers yet</div>
                <div className="empty-desc">Nothing on file is within its valid window right now.</div>
              </div>
            </div>
          )}

        </>
      )}

      {navTab === 'Stale' && hasAnyData && (
        panel.stale.length > 0 ? (
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="card-title">Stale — on file, but aged out ({panel.stale.length})</div>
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
        ) : (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">No stale markers</div>
              <div className="empty-desc">Nothing on file has aged out of its valid window.</div>
            </div>
          </div>
        )
      )}

      {navTab === 'NeverTested' && (
        neverTestedGroups.length > 0 ? (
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
        ) : (
          <div className="card">
            <div className="empty-state">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="vial" size={20} /></div>
              <div className="empty-title">Every marker has been tested</div>
              <div className="empty-desc">No marker is missing a baseline for this patient.</div>
            </div>
          </div>
        )
      )}
    </div>
  );
}
