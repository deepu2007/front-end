// src/components/doctor/PatientSnapshot.jsx
//
// The at-a-glance strip on the doctor's patient page, above the tabs:
// risk trend, what's still open, and when the patient was last / is next seen.
// Everything here is derived from data DoctorPatientDetailPage already loads
// (plus the doctor's appointment list), so it adds no new endpoints.

import React from 'react';
import { Link } from 'react-router-dom';

const LEVEL_BADGE = {
  CRITICAL: 'badge-critical', HIGH: 'badge-critical',
  MODERATE: 'badge-moderate', LOW: 'badge-low',
};

function fmtDay(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// Oldest → newest scores, so the line reads left to right through time.
function Sparkline({ scores }) {
  if (scores.length < 2) return null;
  const w = 120, h = 36, pad = 3;
  const lo = Math.min(...scores), hi = Math.max(...scores);
  const span = hi - lo || 1;
  const pts = scores.map((v, i) => {
    const x = pad + (i * (w - pad * 2)) / (scores.length - 1);
    const y = h - pad - ((v - lo) * (h - pad * 2)) / span;
    return [x, y];
  });
  const last = pts[pts.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img"
      aria-label={`Risk score trend over ${scores.length} reports`}>
      <polyline points={pts.map(p => p.join(',')).join(' ')} fill="none"
        stroke="var(--brand-accent)" strokeWidth="2"
        strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r="3" fill="var(--brand-accent)" />
    </svg>
  );
}

function Tile({ label, children, sub, onClick, ariaLabel }) {
  const body = (
    <>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{children}</div>
      {sub && <div className="stat-change">{sub}</div>}
    </>
  );
  if (!onClick) return <div className="stat-card">{body}</div>;
  // Clickable tile: a real button, so it is keyboard-reachable.
  return (
    <button type="button" className="stat-card" onClick={onClick} aria-label={ariaLabel}
      style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
      {body}
    </button>
  );
}

export default function PatientSnapshot({
  reports = [], doctorItems = [], lifestyleItems = [], appointments = [],
  onOpenItems,
}) {
  // reports arrive newest-first
  const latest = reports[0];
  const previous = reports[1];
  const scores = reports
    .slice(0, 8)
    .map(r => r.consensusRiskScore)
    .filter(v => v != null)
    .reverse();

  const delta = latest?.consensusRiskScore != null && previous?.consensusRiskScore != null
    ? latest.consensusRiskScore - previous.consensusRiskScore
    : null;
  const level = (latest?.consensusRiskLevel || '').toUpperCase();

  const openItems = doctorItems.filter(i => !i.completed);
  const overdue = openItems.filter(i => i.dueDate && new Date(i.dueDate) < new Date(new Date().toDateString()));
  const pendingReview = lifestyleItems.filter(i => i.status === 'PENDING_REVIEW');

  const todayIso = new Date().toISOString().slice(0, 10);
  const live = appointments.filter(a => a.status !== 'CANCELLED');
  const last = live
    .filter(a => a.appointmentDate && a.appointmentDate < todayIso && a.status !== 'NO_SHOW')
    .sort((a, b) => b.appointmentDate.localeCompare(a.appointmentDate))[0];
  const next = live
    .filter(a => a.appointmentDate && a.appointmentDate >= todayIso
      && a.status !== 'COMPLETED' && a.status !== 'NO_SHOW')
    .sort((a, b) => a.appointmentDate.localeCompare(b.appointmentDate))[0];

  return (
    <div className="stats-row fade-in-up delay-1">
      <Tile label="Risk"
        sub={delta == null ? (latest ? 'First report' : 'No reports yet')
          : delta === 0 ? 'No change since previous report'
          : `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)} since previous report`}>
        {latest ? (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {latest.consensusRiskScore ?? '—'}
            {level && <span className={`badge ${LEVEL_BADGE[level] || 'badge-unknown'}`}>{level}</span>}
            <Sparkline scores={scores} />
          </span>
        ) : '—'}
      </Tile>

      <Tile label="Open items"
        onClick={onOpenItems}
        ariaLabel={`Open items: ${openItems.length}. Show the list`}
        sub={overdue.length > 0 ? `${overdue.length} overdue`
          : openItems.length > 0 ? 'Tap to review'
          : pendingReview.length > 0 ? `${pendingReview.length} lifestyle suggestion${pendingReview.length === 1 ? '' : 's'} to review`
          : 'All caught up'}>
        {openItems.length}
      </Tile>

      <Tile label="Last visit"
        sub={last ? (last.appointmentType || 'Consultation') : 'No completed visit on record'}>
        {fmtDay(last?.appointmentDate) || '—'}
      </Tile>

      <Tile label="Next visit"
        sub={next ? `${next.appointmentTime ? String(next.appointmentTime).slice(0, 5) + ' · ' : ''}${next.appointmentType || 'Consultation'}` : 'Nothing scheduled'}>
        {next ? (
          <Link to={`/doctor/appointments/${next.id}`} style={{ color: 'inherit' }}>
            {fmtDay(next.appointmentDate)}
          </Link>
        ) : '—'}
      </Tile>
    </div>
  );
}
