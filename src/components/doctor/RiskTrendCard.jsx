// src/components/doctor/RiskTrendCard.jsx
//
// The Risk tile on the doctor's patient page. Answers, at a glance: how risky
// is this patient now, is that better or worse than last time (and by enough
// to matter), what has moved, and how does it sit against the risk bands.
//
// Colour follows *harm*, not arithmetic: a higher score is worse, so a rise is
// amber/red and a fall is green — a green ▲ on a rising risk score read as
// "improving". A rise inside the same band stays quiet (amber chip); crossing
// into a higher band is the loud state (red chip + accent bar).

import React, { useMemo, useState } from 'react';
import { parseReportMarkers, NORMAL_STATUSES } from '../PatientResultSections';

// Same cut-offs the report screens use (>=70 high, >=40 moderate).
const BAND_MODERATE = 40;
const BAND_HIGH = 70;
const RANK = { LOW: 0, MODERATE: 1, HIGH: 2, CRITICAL: 3 };
const BADGE = {
  LOW: 'badge-low', MODERATE: 'badge-moderate', HIGH: 'badge-critical', CRITICAL: 'badge-critical',
};
const LINE = {
  LOW: 'var(--green)', MODERATE: 'var(--amber)', HIGH: 'var(--red)', CRITICAL: 'var(--red)',
};
const MAX_POINTS = 8;
const MAX_NAMES = 2;

// Marker severity, so "got worse" can be told apart from "still flagged".
const STATUS_RANK = { normal: 0, optimal: 0, low: 1, elevated: 1, high: 2, critical: 3 };

const reportDate = r => r.drawDate || r.createdAt;
const fmtShort = v => new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtFull = v => new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const levelOf = r => (r?.consensusRiskLevel || '').toUpperCase();

function markerStatus(m) {
  return (m.status || m.severity || 'normal').toLowerCase();
}
const markerName = m => (m.name || m.marker || '').trim();
const arrow = status => (status === 'low' ? '↓' : '↑');

// "Worse since last report" (newly flagged or more severe), else "Still flagged".
export function riskDrivers(latest, previous) {
  const now = parseReportMarkers(latest).filter(m => markerName(m));
  const flagged = now.filter(m => !NORMAL_STATUSES.has(markerStatus(m)));
  if (previous) {
    const before = new Map(parseReportMarkers(previous).map(m => [markerName(m), markerStatus(m)]));
    // A marker the previous report didn't test is unknown, not "newly flagged".
    const worse = flagged.filter(m => before.has(markerName(m))
      && (STATUS_RANK[markerStatus(m)] ?? 1) > (STATUS_RANK[before.get(markerName(m))] ?? 0));
    if (worse.length) return { kind: 'worse', list: worse };
  }
  return { kind: flagged.length ? 'still' : 'none', list: flagged };
}

function DriverText({ drivers }) {
  if (drivers.kind === 'none') return <span>No flagged markers</span>;
  const shown = drivers.list.slice(0, MAX_NAMES);
  const more = drivers.list.length - shown.length;
  return (
    <span>
      {drivers.kind === 'worse' ? 'Worse since last report: ' : 'Still flagged: '}
      {shown.map((m, i) => (
        <b key={markerName(m)} style={{ color: 'var(--text-primary)' }}>
          {i > 0 && ', '}{markerName(m)}{drivers.kind === 'worse' ? ` ${arrow(markerStatus(m))}` : ''}
        </b>
      ))}
      {more > 0 && ` +${more}`}
    </span>
  );
}

// Fixed 0–100 scale: a 27→38 wobble inside LOW must look like a wobble.
const W = 300, H = 92, PAD_X = 14, TOP = 8, BOTTOM = 72;
const BANDS = [
  [BAND_HIGH, 'HIGH', 'var(--red)', 'var(--red)'],
  [BAND_MODERATE, 'MODERATE', 'var(--amber)', 'var(--amber-text)'],
];
const yOf = score => BOTTOM - (Math.max(0, Math.min(100, score)) / 100) * (BOTTOM - TOP);

function TrendChart({ points, color }) {
  const [active, setActive] = useState(null);
  const n = points.length;
  const xOf = i => (n === 1 ? W / 2 : PAD_X + (i * (W - PAD_X * 2)) / (n - 1));
  const xy = points.map((p, i) => [xOf(i), yOf(p.score)]);
  const label = `Risk score over ${n} report${n === 1 ? '' : 's'}: `
    + points.map(p => `${fmtFull(p.date)} ${p.score}`).join(', ');
  const a = active != null ? points[active] : null;
  const ax = active != null ? xy[active][0] : 0;
  const ay = active != null ? xy[active][1] : 0;
  const tipW = 92;
  const tipX = Math.min(Math.max(ax - tipW / 2, 2), W - tipW - 2);
  const tipY = ay > 40 ? ay - 30 : ay + 10;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label}
      style={{ display: 'block', overflow: 'visible' }}>
      {BANDS.map(([v, name, stroke]) => (
        <line key={name} x1="0" x2={W} y1={yOf(v)} y2={yOf(v)} stroke={stroke} strokeOpacity=".45" strokeDasharray="3 4" />
      ))}
      {n > 1 && (
        <polyline points={xy.map(p => p.join(',')).join(' ')} fill="none" stroke={color}
          strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
      )}
      {xy.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === n - 1 ? 4.5 : (i === active ? 4 : 2.5)}
          fill={color} />
      ))}
      {/* Drawn after the line, with a halo in the card colour, so the label stays
          legible where the line crosses it. */}
      {BANDS.map(([v, name, , fill]) => (
        <text key={name} x="2" y={yOf(v) - 4} fontSize="9" fill={fill} stroke="var(--bg-surface)"
          strokeWidth="3" paintOrder="stroke">{name} {v}</text>
      ))}
      {/* Generous invisible hit targets: hover or keyboard focus shows the value. */}
      {xy.map(([x, y], i) => (
        <circle key={`h${i}`} cx={x} cy={y} r="11" fill="transparent" tabIndex={0}
          aria-label={`${fmtFull(points[i].date)}: ${points[i].score}`}
          style={{ outline: 'none', cursor: 'default' }}
          onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
          onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          onClick={e => e.stopPropagation()} />
      ))}
      {a && (
        <g pointerEvents="none">
          <rect x={tipX} y={tipY} width={tipW} height="20" rx="5"
            fill="var(--bg-hover)" stroke="var(--border-strong)" />
          <text x={tipX + tipW / 2} y={tipY + 13.5} textAnchor="middle" fontSize="10.5"
            fill="var(--text-primary)">{fmtShort(a.date)} · {a.score}</text>
        </g>
      )}
      <text x={n === 1 ? W / 2 : PAD_X} y="90" fontSize="9" fill="var(--text-muted)"
        textAnchor={n === 1 ? 'middle' : 'start'}>{fmtShort(points[0].date)}</text>
      {n > 1 && (
        <text x={W - PAD_X} y="90" fontSize="9" fill="var(--text-muted)" textAnchor="end">
          {fmtShort(points[n - 1].date)}
        </text>
      )}
    </svg>
  );
}

export default function RiskTrendCard({ reports = [], onOpen }) {
  const latest = reports[0];
  const previous = reports[1];

  const points = useMemo(() => reports
    .filter(r => r.consensusRiskScore != null && reportDate(r))
    .slice(0, MAX_POINTS)
    .map(r => ({ score: r.consensusRiskScore, date: reportDate(r) }))
    .reverse(), [reports]);

  const drivers = useMemo(() => (latest ? riskDrivers(latest, previous) : null), [latest, previous]);

  if (!latest) {
    return (
      <div className="stat-card">
        <div className="stat-label">Risk</div>
        <div className="stat-value">—</div>
        <div className="stat-change">No reports yet</div>
      </div>
    );
  }

  const level = levelOf(latest);
  const score = latest.consensusRiskScore;
  const prevScore = previous?.consensusRiskScore;
  const delta = score != null && prevScore != null ? score - prevScore : null;
  const prevLevel = levelOf(previous);
  const crossedUp = level in RANK && prevLevel in RANK && RANK[level] > RANK[prevLevel];
  const crossedDown = level in RANK && prevLevel in RANK && RANK[level] < RANK[prevLevel];
  const vs = previous ? `vs ${fmtShort(reportDate(previous))}` : '';

  let chip = null;
  if (!previous) chip = { cls: 'chip-muted', text: 'First report' };
  else if (delta == null) chip = null;
  else if (crossedUp) chip = { cls: 'bad', text: `▲ ${delta} ${vs} · was ${prevLevel}` };
  else if (crossedDown) chip = { cls: 'good', text: `▼ ${Math.abs(delta)} ${vs} · was ${prevLevel}` };
  else if (delta > 0) chip = { cls: 'warn', text: `▲ ${delta} ${vs} · still ${level}` };
  else if (delta < 0) chip = { cls: 'good', text: `▼ ${Math.abs(delta)} ${vs} · still ${level}` };
  else chip = { cls: 'chip-muted', text: `No change ${vs}` };

  const chipStyle = chip && chip.cls === 'chip-muted'
    ? { background: 'var(--bg-subtle)', color: 'var(--text-muted)' } : undefined;

  return (
    <div className="stat-card"
      onClick={onOpen}
      style={{
        display: 'flex', flexDirection: 'column', gap: 10, cursor: onOpen ? 'pointer' : 'default',
        ...(crossedUp ? { borderLeft: '3px solid var(--amber)' } : {}),
      }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div className="stat-label" style={{ margin: 0 }}>Risk</div>
        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          Latest report · {fmtFull(reportDate(latest))}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <span className="stat-value" style={{ margin: 0 }}>{score ?? '—'}</span>
        {score != null && <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>/100</span>}
        {level && <span className={`badge ${BADGE[level] || 'badge-unknown'}`}>{level}</span>}
        {chip && (
          <span className={`chip ${chip.cls}`} style={chipStyle}>{chip.text}</span>
        )}
      </div>

      {points.length > 0 && <TrendChart points={points} color={LINE[level] || 'var(--brand-accent)'} />}

      <div style={{
        display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '4px 8px', fontSize: 12,
        color: 'var(--text-secondary)', borderTop: '1px solid var(--border)', paddingTop: 10,
      }}>
        <DriverText drivers={drivers} />
        {onOpen && (
          <button type="button" className="card-link" onClick={e => { e.stopPropagation(); onOpen(); }}
            style={{ whiteSpace: 'nowrap', background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }}>
            View reports →
          </button>
        )}
      </div>
    </div>
  );
}
