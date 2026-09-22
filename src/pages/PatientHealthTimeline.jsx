// src/pages/PatientHealthTimeline.jsx
// Route: /patient/timeline
//
// "My Health Timeline" — IP Strategy Layer 5, Action #12 Sprint 10 deliverable.
//
// IP Strategy: "The emotional moat — patients experience their health story,
// not a database. Strong retention driver and the primary reason the data moat
// compounds. Patients cannot take this history elsewhere without losing years
// of trajectory context."
//
// Three sections:
//   1. Previu Age trajectory — biological age over time (from /previu-age/history)
//   2. Risk score timeline — consensus risk score per draw (from triage reports)
//   3. Key marker trends — top 4 moving markers across draws
//
// Data sources:
//   GET /api/previu-age/{patientId}/history       — Previu Age scores (oldest first)
//   GET /api/patients/{patientId}/triage-history  — draw-level triage results (patient JWT)
//
// Sprint 13 changes:
//   - RiskTimeline rows now link to /patient/results/:triageId (Sprint 13 item #2)
//   - useNavigate added for programmatic navigation
//   - "View full report →" CTA on each risk row

import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import EmptyState from '../components/EmptyState';
import PageHead from '../components/PageHead';
import MyHealthTabs from '../components/MyHealthTabs';
import CardLink from '../components/CardLink';
import { appointmentAPI, labTestOrderAPI } from '../services/api';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

const token = () =>
  localStorage.getItem('previu_token') || localStorage.getItem('token');

const fetchJSON = async (url) => {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token()}` },
  });
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
};

// ── Risk level helpers ───────────────────────────────────────────────────────

function riskColor(level) {
  if (!level) return 'var(--text-muted)';
  const l = level.toLowerCase();
  if (l === 'low')      return 'var(--green)';
  if (l === 'moderate') return 'var(--amber)';
  if (l === 'high')     return 'var(--red)';
  return 'var(--text-muted)';
}

function riskBg(level) {
  if (!level) return 'var(--bg-subtle)';
  const l = level.toLowerCase();
  if (l === 'low')      return 'var(--green-bg)';
  if (l === 'moderate') return 'var(--amber-bg)';
  if (l === 'high')     return 'var(--red-bg)';
  return 'var(--bg-subtle)';
}

function riskLabel(level) {
  if (!level) return '—';
  const l = level.toLowerCase();
  if (l === 'low')      return 'Low risk';
  if (l === 'moderate') return 'Moderate';
  if (l === 'high')     return 'High risk';
  return level;
}

function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

// ── SVG sparkline helpers ────────────────────────────────────────────────────

// Same visual language as the Today screen's Health Score chart (gradient
// fill under the line, a glowing latest point, hollow dots for earlier
// draws) so a marker trend reads as the same product, not a plainer chart
// bolted on elsewhere. Gradient/glow ids are namespaced per marker (`uid`)
// since several sparklines render on this page at once — unqualified ids
// would collide and every card would pick up the first one's fill.
function Sparkline({ points, color, width = 200, height = 48, uid }) {
  if (!points || points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const pad = 4;
  const coords = points.map((v, i) => ({
    x: pad + (i / (points.length - 1)) * (width - pad * 2),
    y: pad + (1 - (v - min) / range) * (height - pad * 2),
  }));
  const coordsStr = coords.map(p => `${p.x},${p.y}`).join(' L ');
  const linePathD = `M ${coordsStr}`;
  const last = coords[coords.length - 1];
  const areaPathD = `M ${pad},${height - pad} L ${coordsStr} L ${last.x},${height - pad} Z`;
  const fillId = `sparkFill-${uid}`;
  const glowId = `sparkGlow-${uid}`;

  return (
    <svg width={width} height={height} style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.5" />
          <stop offset="45%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={color} stopOpacity="var(--chart-glow-inner)" />
          <stop offset="60%" stopColor={color} stopOpacity="var(--chart-glow-mid)" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={areaPathD} fill={`url(#${fillId})`} />
      <path d={linePathD} fill="none" stroke={color} strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
      {coords.slice(0, -1).map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r="4.5" fill="var(--bg-surface)" stroke={color} strokeWidth="2" />
      ))}
      <circle cx={last.x} cy={last.y} r={7 * 3.4} fill={`url(#${glowId})`} />
      <circle cx={last.x} cy={last.y} r="7" fill={color} />
    </svg>
  );
}

// ── Section wrapper ──────────────────────────────────────────────────────────

function Section({ title, subtitle, action, children }) {
  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg)',
      padding: '20px 24px',
      marginBottom: 20,
    }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        gap: 12, marginBottom: 16,
      }}>
        <div>
          <div style={{
            fontSize: 15, fontWeight: 600,
            color: 'var(--text-primary)',
          }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {subtitle}
            </div>
          )}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

// ── Previu Age trajectory section ────────────────────────────────────────────

function PreviuAgeTrajectory({ history, latestRiskScore }) {
  if (!history?.length) return (
    <div style={{ fontSize: 13, color: 'var(--text-muted)', fontStyle: 'italic' }}>
      Previu Age history available after your second blood draw.
    </div>
  );

  const ages   = history.map(h => parseFloat(h.previuAgeYears)).filter(Boolean);
  const latest = history[history.length - 1];
  const first  = history[0];
  const overallDelta = latest && first
    ? (parseFloat(latest.previuAgeYears) - parseFloat(first.previuAgeYears)).toFixed(1)
    : null;

  const trendColor = overallDelta != null && parseFloat(overallDelta) < 0
    ? 'var(--green)' : overallDelta != null && parseFloat(overallDelta) > 1
    ? 'var(--red)' : 'var(--amber)';

  return (
    <>
      {/* Summary strip */}
      <div style={{
        display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 20,
        padding: '14px 16px',
        background: 'var(--bg-subtle)',
        borderRadius: 'var(--radius-md)',
      }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: 2 }}>
            Latest biological age
          </div>
          <div style={{ fontSize: 28, fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1 }}>
            {latest?.previuAgeYears != null
              ? parseFloat(latest.previuAgeYears).toFixed(1)
              : '—'}
            <span style={{ fontSize: 13, fontWeight: 400, marginLeft: 4, color: 'var(--text-muted)' }}>
              yrs
            </span>
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
            Calendar age: {latest?.chronologicalAgeYears ?? '—'} yrs
          </div>
        </div>

        {latest?.ageDeltaYears != null && (
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: 2 }}>
              vs actual age
            </div>
            <div style={{
              fontSize: 22, fontWeight: 500, lineHeight: 1,
              color: parseFloat(latest.ageDeltaYears) <= -2 ? 'var(--green)'
                : parseFloat(latest.ageDeltaYears) <= 1 ? 'var(--amber)'
                : 'var(--red)',
            }}>
              {parseFloat(latest.ageDeltaYears) >= 0 ? '+' : ''}
              {parseFloat(latest.ageDeltaYears).toFixed(1)} yrs
            </div>
          </div>
        )}

        {/* Risk score — shown pending Rakesh + Dr. Ajay approval (29 Jun 2026).
             Constitution §III: patient-facing clinical scoring requires sign-off
             before this block is made visible to all patients. */}
        {latestRiskScore != null && (
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: 2 }}>
              Risk score
            </div>
            <div style={{
              fontSize: 22, fontWeight: 500, lineHeight: 1,
              color: latestRiskScore >= 60 ? 'var(--red)'
                : latestRiskScore >= 35 ? 'var(--amber)' : 'var(--green)',
            }}>
              {latestRiskScore}
              <span style={{ fontSize: 13, fontWeight: 400, marginLeft: 2,
                color: 'var(--text-muted)' }}>/100</span>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>
              {latestRiskScore >= 60 ? 'High' : latestRiskScore >= 35 ? 'Moderate' : 'Low'}
            </div>
          </div>
        )}

        {overallDelta != null && history.length > 1 && (
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: 2 }}>
              Change since first draw
            </div>
            <div style={{ fontSize: 22, fontWeight: 500, lineHeight: 1, color: trendColor }}>
              {parseFloat(overallDelta) >= 0 ? '+' : ''}{overallDelta} yrs
            </div>
            <div style={{ fontSize: 11, color: trendColor, marginTop: 3 }}>
              {parseFloat(overallDelta) < -1 ? '↓ Improving' :
               parseFloat(overallDelta) > 1  ? '↑ Worsening' : '→ Stable'}
            </div>
          </div>
        )}

        {ages.length >= 2 && (
          <div style={{ marginLeft: 'auto', alignSelf: 'center' }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: 6 }}>
              Trend
            </div>
            <Sparkline points={ages}
              color={parseFloat(overallDelta) <= 0 ? 'var(--green)' : 'var(--red)'}
              width={120} height={40} uid="previuAge" />
          </div>
        )}
      </div>

      {/* Draw-by-draw timeline */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {[...history].reverse().map((score, i) => {
          const age   = score.previuAgeYears != null ? parseFloat(score.previuAgeYears).toFixed(1) : '—';
          const delta = score.ageDeltaYears  != null ? parseFloat(score.ageDeltaYears).toFixed(1)  : null;
          const dColor = delta == null ? 'var(--text-muted)'
            : parseFloat(delta) <= -2 ? 'var(--green)'
            : parseFloat(delta) <= 1  ? 'var(--amber)'
            : 'var(--red)';
          const isLatest = i === 0;

          return (
            <div key={score.id} style={{
              display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 14,
              padding: '10px 12px',
              background: isLatest ? 'var(--bg-subtle)' : 'transparent',
              borderRadius: 'var(--radius-md)',
              border: isLatest ? '1px solid var(--border)' : '1px solid transparent',
            }}>
              {/* Timeline dot */}
              <div style={{
                width: 10, height: 10, borderRadius: '50%', flexShrink: 0,
                background: isLatest ? 'var(--brand-accent)' : 'var(--border)',
              }} />
              {/* Date */}
              <div style={{
                minWidth: 90, flexShrink: 0, whiteSpace: 'nowrap',
                fontSize: 12, color: 'var(--text-muted)',
              }}>
                {formatDate(score.latestDrawDate || score.createdAt)}
              </div>
              {/* Age */}
              <div style={{
                fontSize: 15, fontWeight: isLatest ? 600 : 400,
                color: 'var(--text-primary)', minWidth: 60,
                flexShrink: 0, whiteSpace: 'nowrap',
              }}>
                {age} yrs
              </div>
              {/* Delta */}
              {delta != null && (
                <div style={{
                  fontSize: 12, color: dColor, fontWeight: 500,
                  flexShrink: 0, whiteSpace: 'nowrap',
                }}>
                  {parseFloat(delta) >= 0 ? '+' : ''}{delta} vs actual
                </div>
              )}
              {/* Draws used */}
              <div style={{
                fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto',
                flexShrink: 0, whiteSpace: 'nowrap',
              }}>
                {score.drawsUsed} draw{score.drawsUsed !== 1 ? 's' : ''} used in this score
              </div>
            </div>
          );
        })}
      </div>

      <div style={{
        marginTop: 12, fontSize: 11, color: 'var(--text-muted)',
        fontStyle: 'italic',
      }}>
        Lifestyle dimension estimated from metabolic proxy — wearable + symptom inputs pending.
      </div>
    </>
  );
}

// ── Risk score timeline section ──────────────────────────────────────────────
// Sprint 13: each row now has a "View full report →" link to /patient/results/:triageId

function RiskTimeline({ reports, onViewReport }) {
  if (!reports?.length) return (
    <div style={{ fontSize: 13, color: 'var(--text-muted)', fontStyle: 'italic' }}>
      No triage reports found.
    </div>
  );

  const sorted = [...reports].sort((a, b) =>
    new Date(a.drawDate || a.createdAt) - new Date(b.drawDate || b.createdAt));
  const scores = sorted.map(r => r.consensusRiskScore).filter(s => s != null);

  return (
    <>
      {/* Sparkline overview */}
      {scores.length >= 2 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 16,
          padding: '12px 16px', background: 'var(--bg-subtle)',
          borderRadius: 'var(--radius-md)', marginBottom: 16,
        }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
              letterSpacing: '.08em', color: 'var(--text-muted)', marginBottom: 4 }}>
              Risk score trend
            </div>
            <Sparkline points={scores}
              color={scores[scores.length - 1] >= 60 ? 'var(--red)'
                : scores[scores.length - 1] >= 35 ? 'var(--amber)' : 'var(--green)'}
              width={160} height={40} uid="riskScore" />
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {sorted.length} total blood draw{sorted.length !== 1 ? 's' : ''} on record
          </div>
        </div>
      )}

      {/* Report cards — most recent first */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {[...sorted].reverse().map((r, i) => {
          const isLatest = i === 0;
          const drawDate = formatDate(r.drawDate || r.createdAt);
          const rLevel   = r.consensusRiskLevel;
          const rScore   = r.consensusRiskScore;
          const previuSt = (() => {
            try {
              const raw = typeof r.claudeRawResponse === 'string'
                ? JSON.parse(r.claudeRawResponse) : r.claudeRawResponse;
              return raw?.previu_state;
            } catch { return null; }
          })();

          return (
            <div key={r.id} style={{
              padding: '12px 14px',
              background: isLatest ? 'var(--bg-subtle)' : 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderLeft: `3px solid ${riskColor(rLevel)}`,
              borderRadius: 'var(--radius-md)',
            }}>
              {/* Top row: date + badge + previu state + confidence */}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                {/* Date + Latest label */}
                <div style={{ minWidth: 95 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{drawDate}</div>
                  {isLatest && (
                    <div style={{
                      fontSize: 10, fontWeight: 600, color: 'var(--brand-accent)',
                      textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2,
                    }}>
                      Latest
                    </div>
                  )}
                </div>

                {/* Risk badge */}
                <div style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '4px 10px', borderRadius: 20,
                  background: riskBg(rLevel),
                  fontSize: 12, fontWeight: 600, color: riskColor(rLevel),
                  flexShrink: 0,
                }}>
                  {riskLabel(rLevel)}
                  {rScore != null && (
                    <span style={{ fontWeight: 400, fontSize: 11 }}>{rScore}/100</span>
                  )}
                </div>

                {/* Previu state pill */}
                {previuSt && (
                  <div style={{
                    fontSize: 11, color: 'var(--text-muted)',
                    alignSelf: 'center',
                    padding: '2px 8px', borderRadius: 12,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                  }}>
                    {previuSt}
                  </div>
                )}

                {/* Confidence */}
                {r.confidenceLevel && (
                  <div style={{
                    fontSize: 10, color: 'var(--text-muted)', flexShrink: 0,
                    alignSelf: 'center', marginLeft: 'auto',
                  }}>
                    {r.confidenceLevel}
                  </div>
                )}
              </div>

              {/* Key finding */}
              {r.claudeKeyFindings && (
                <div style={{
                  fontSize: 12, color: 'var(--text-secondary)',
                  lineHeight: 1.5, marginTop: 8,
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}>
                  {r.claudeKeyFindings}
                </div>
              )}

              {/* Sprint 13: View full report CTA */}
              <div style={{ marginTop: 10 }}>
                <CardLink
                  onClick={() => onViewReport(r.id)}
                  ariaLabel={`View full report for draw on ${drawDate}`}
                >
                  View full report
                </CardLink>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── Marker trends section ────────────────────────────────────────────────────

function MarkerTrends({ reports }) {
  if (!reports?.length) return null;

  const markerMap = {};
  const sorted = [...reports].sort((a, b) =>
    new Date(a.drawDate || a.createdAt) - new Date(b.drawDate || b.createdAt));

  sorted.forEach(r => {
    const date = r.drawDate || r.createdAt;
    try {
      const raw = typeof r.claudeRawResponse === 'string'
        ? JSON.parse(r.claudeRawResponse) : r.claudeRawResponse;
      (raw?.markers || []).forEach(m => {
        const name = m.name;
        const val  = parseFloat(m.value);
        if (!name || isNaN(val)) return;
        if (!markerMap[name]) markerMap[name] = [];
        markerMap[name].push({ date, val, status: m.status, unit: m.unit });
      });
    } catch { /* skip malformed */ }
  });

  const interesting = Object.entries(markerMap)
    .filter(([, pts]) => pts.length >= 2)
    .filter(([, pts]) => pts.some(p => p.status !== 'normal'))
    .sort((a, b) => b[1].length - a[1].length)
    .slice(0, 6);

  if (!interesting.length) return null;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
      {interesting.map(([name, pts]) => {
        const vals       = pts.map(p => p.val);
        const latest     = pts[pts.length - 1];
        const latestStat = latest.status;
        const color      = latestStat === 'critical' ? 'var(--red)'
          : latestStat === 'elevated' || latestStat === 'low' ? 'var(--amber)'
          : 'var(--green)';

        return (
          <div key={name} style={{
            padding: '12px 14px',
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between',
              alignItems: 'flex-start', marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-primary)' }}>
                {name}
              </div>
              <div style={{
                fontSize: 10, fontWeight: 600, color,
                textTransform: 'uppercase', letterSpacing: '.06em',
              }}>
                {latestStat}
              </div>
            </div>
            <Sparkline points={vals} color={
              latestStat === 'critical' ? 'var(--red)'
                : latestStat === 'elevated' || latestStat === 'low' ? 'var(--amber)'
                : 'var(--green)'
            } width={160} height={36} uid={name.replace(/[^a-zA-Z0-9]/g, '')} />
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              marginTop: 6, fontSize: 11, color: 'var(--text-muted)',
            }}>
              <span>{pts[0].val} {pts[0].unit}</span>
              <span style={{ color, fontWeight: 500 }}>
                → {latest.val} {latest.unit}
              </span>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
              {pts.length} draw{pts.length !== 1 ? 's' : ''} with this marker
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Visits (doctor appointments + lab test collection) ──────────────────────
// The timeline was blood-draw data only (Previu Age, risk score, markers) —
// a doctor consultation or a home-collection visit is just as much a part
// of a patient's health story as a draw is, and wasn't shown anywhere here.

const VISIT_STATUS_COLOR = {
  SCHEDULED: 'var(--amber)', ORDERED: 'var(--amber)', CONFIRMED: 'var(--amber)',
  COMPLETED: 'var(--green)', REPORT_READY: 'var(--green)', COLLECTED: 'var(--green)',
  CANCELLED: 'var(--text-muted)', REFUNDED: 'var(--text-muted)',
};

function visitStatusColor(status) {
  return VISIT_STATUS_COLOR[status] || 'var(--text-muted)';
}

function humaniseStatus(status) {
  if (!status) return '—';
  return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ');
}

// Both appointments (doctorName, appointmentType, SCHEDULED/COMPLETED/
// CANCELLED) and lab test orders (their own appointmentDate/appointmentTime
// for the home-collection slot, testCode/plan, ORDERED/COLLECTED/
// REPORT_READY/...) already carry a scheduled date — this just normalises
// the two into one shape so they can share a single chronological list.
function buildVisitEntries(appointments, labOrders) {
  const doctorVisits = (appointments || [])
    .filter(a => a.appointmentDate)
    .map(a => ({
      id: `appt-${a.id}`,
      date: a.appointmentDate,
      time: a.appointmentTime,
      kind: 'DOCTOR',
      title: a.doctorName ? `Dr. ${a.doctorName}`
        : a.navigatorName ? `${a.navigatorName} (Navigator)` : 'Consultation',
      subtitle: a.appointmentType || 'Consultation',
      status: a.status,
    }));

  const labVisits = (labOrders || [])
    .filter(o => o.appointmentDate)
    .map(o => ({
      id: `lab-${o.id}`,
      date: o.appointmentDate,
      time: o.appointmentTime,
      kind: 'LAB_TEST',
      title: o.plan || o.testCode || 'Lab test',
      subtitle: 'Home collection',
      status: o.status,
    }));

  return [...doctorVisits, ...labVisits].sort((a, b) => new Date(b.date) - new Date(a.date));
}

function VisitsTimeline({ entries }) {
  if (!entries.length) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {entries.map(v => (
        <div key={v.id} style={{
          display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12,
          padding: '10px 14px',
          background: 'var(--bg-subtle)',
          borderLeft: `3px solid ${v.kind === 'DOCTOR' ? 'var(--blue)' : 'var(--teal)'}`,
          borderRadius: 'var(--radius-md)',
        }}>
          <div style={{ minWidth: 95, flexShrink: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{formatDate(v.date)}</div>
            {v.time && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{v.time}</div>}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
              {v.title}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {v.kind === 'DOCTOR' ? 'Doctor appointment' : 'Lab test appointment'} · {v.subtitle}
            </div>
          </div>
          <div style={{
            fontSize: 11, fontWeight: 600, color: visitStatusColor(v.status),
            flexShrink: 0, whiteSpace: 'nowrap',
          }}>
            {humaniseStatus(v.status)}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Empty state ──────────────────────────────────────────────────────────────

/**
 * The empty timeline asked the patient to upload a report and gave them no way
 * to do it — no button, no link, on the highest-intent screen in the portal.
 *
 * The card was hand-rolled rather than using the shared EmptyState, which is
 * how it came to skip the action: EmptyState has rendered a button from an
 * `action` prop all along (PatientRecordsPage uses it), so the fix is to use
 * the component rather than to add anything.
 *
 * .btn-primary (brand-dark) is what EmptyState renders. Deliberately not the
 * gold of the topbar's Upload report: on a white card the primary button is the
 * right weight, and the topbar only uses gold because primary would vanish
 * against the navy bar.
 */
function EmptyTimeline({ onUpload, onOrder }) {
  return (
    <EmptyState
      framed
      icon="trend"
      title="Your health story starts here"
      message={'Upload your first blood test report to begin building your personal health '
        + 'timeline. Each draw adds a chapter — your Previu Age, risk trends and marker '
        + 'trajectories appear here.'}
      action={{ label: 'Upload your first report', onClick: onUpload }}
      secondaryAction={{ label: 'Order a blood test', onClick: onOrder }}
      hint="Already had a test elsewhere? Any lab's PDF works."
    />
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function PatientHealthTimeline() {
  const { patient } = usePatient();
  const navigate    = useNavigate();

  const [ageHistory,   setAgeHistory]   = useState([]);
  const [reports,      setReports]      = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [labOrders,    setLabOrders]    = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);

  const load = useCallback(async () => {
    if (!patient?.id) return;
    setLoading(true);
    setError(null);

    try {
      const [ageRes, rptRes, apptRes, labRes] = await Promise.allSettled([
        fetchJSON(`${API_BASE}/previu-age/${patient.id}/history`),
        fetchJSON(`${API_BASE}/patients/${patient.id}/triage-history`),
        appointmentAPI.listByPatient(patient.id),
        labTestOrderAPI.list({ patientId: patient.id, size: 100 }),
      ]);

      if (apptRes.status === 'fulfilled') {
        setAppointments(Array.isArray(apptRes.value?.data) ? apptRes.value.data : []);
      }

      if (labRes.status === 'fulfilled') {
        const d = labRes.value?.data;
        setLabOrders(d?.items ?? d?.content ?? d?.orders ?? []);
      }

      if (ageRes.status === 'fulfilled' && ageRes.value) {
        // Deduplicate history by latestDrawDate — keep one row per distinct draw date
        // (the most recently created, i.e. last in the array which is ordered asc).
        // This prevents duplicate rows when backfill is called multiple times for the
        // same patient (each call appends a new DB row but uses the same draw data).
        const rawAge = Array.isArray(ageRes.value) ? ageRes.value : [];
        const seenDates = new Map();
        for (const row of rawAge) {
          const key = row.latestDrawDate ?? row.createdAt ?? row.id;
          seenDates.set(key, row); // last-write wins → most recently created row per date
        }
        setAgeHistory(Array.from(seenDates.values()));
      }

      if (rptRes.status === 'fulfilled' && rptRes.value) {
        const data = Array.isArray(rptRes.value) ? rptRes.value : rptRes.value?.content || [];
        // Deduplicate by healthRecordId — keep only the latest triage per health record.
        // Re-running triage on the same health record creates multiple triage_results rows.
        const latestByRecord = {};
        data.forEach(r => {
          const key = r.healthRecordId || r.drawDate || r.id;
          const existing = latestByRecord[key];
          if (!existing || new Date(r.createdAt) > new Date(existing.createdAt)) {
            latestByRecord[key] = r;
          }
        });
        setReports(Object.values(latestByRecord));
      }
    } catch {
      setError('Could not load your health timeline. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [patient?.id]);

  useEffect(() => { load(); }, [load]);

  // Sprint 13: navigate to results page for a specific triage report
  const handleViewReport = useCallback((triageId) => {
    navigate(`/patient/results/${triageId}`);
  }, [navigate]);

  const visitEntries = buildVisitEntries(appointments, labOrders);
  const hasData = ageHistory.length > 0 || reports.length > 0 || visitEntries.length > 0;

  // breadcrumbs: every other patient page passes one, so this was the only
  // page whose topbar went blank.
  return (
    <PatientAppShell breadcrumbs={[{ label: 'My Health', to: '/patient/timeline' }, { label: 'Health Story' }]}>
      <div className="page-shell">
        <MyHealthTabs />

        {/* The title was a plain <div>, so this page had no h1 at all — a
            screen reader announced no heading for the patient's own record.
            The eyebrow was grey where My Care Plan's is gold, and the title
            was 24px in the body font where My Care Plan's is the display
            face at the same size. PageHead settles all three. */}
        <PageHead
          eyebrow="My health timeline"
          title="Your health story"
          subtitle="Every blood draw adds to your longitudinal health record. Your Previu Age,
                    risk trends and marker trajectories compound in value with each visit."
        />

        {loading && (
          <div style={{
            textAlign: 'center', padding: '40px 0',
            color: 'var(--text-muted)', fontSize: 14,
          }}>
            Loading your health timeline…
          </div>
        )}

        {!loading && error && (
          <div className="alert alert-error" role="alert">{error}</div>
        )}

        {!loading && !hasData && (
          <EmptyTimeline
            onUpload={() => navigate('/patient/upload')}
            onOrder={() => navigate('/patient/lab-tests/order')}
          />
        )}

        {!loading && hasData && (
          <>
            {/* Section 0 — Current markers link-out. Deliberately no data
                fetched here — the full fresh/stale/never-tested breakdown
                lives on its own page (PatientCurrentMarkersPage), reached
                the same "link from here, not a new sidebar item" way My
                Biological Age already is. */}
            <Section
              title="Your current markers"
              subtitle="Every draw on file, not just your latest report"
              action={<CardLink to="/patient/markers">View all</CardLink>}
            >
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                A single report doesn't retest everything — this pulls together your most
                recent value for every marker you've ever had checked, so nothing looks
                "gone" just because a recent report only covered a few things.
              </div>
            </Section>

            {/* Doctor appointments and lab test collection visits — previously
                absent from this page entirely, which only ever showed
                blood-draw-derived data (Previu Age, risk score, markers).
                Placed early since a scheduled visit is often the most
                time-sensitive thing here, ahead of the two longer-run trend
                sections that follow. */}
            {visitEntries.length > 0 && (
              <Section
                title="Appointments"
                subtitle="Doctor consultations and lab test collection visits"
                action={<CardLink to="/patient/appointments">View all</CardLink>}
              >
                <VisitsTimeline entries={visitEntries} />
              </Section>
            )}

            {/* Section 1 — Previu Age trajectory */}
            <Section
              title="Biological age over time"
              subtitle="Powered by Previu Age Engine"
              action={<CardLink to="/patient/previu-age">View full breakdown</CardLink>}
            >
              <PreviuAgeTrajectory
                history={ageHistory}
                latestRiskScore={
                  // Derive from most recent triage report.
                  // ⚠ Pending Rakesh + Dr. Ajay sign-off (Constitution §III) before
                  // making this visible to all patients beyond internal testing.
                  reports.length > 0
                    ? [...reports]
                        .sort((a, b) => new Date(b.drawDate || b.createdAt) - new Date(a.drawDate || a.createdAt))[0]
                        ?.consensusRiskScore ?? null
                    : null
                }
              />
            </Section>

            {/* Section 2 — Risk score timeline */}
            <Section
              title="Risk score per draw"
              subtitle="Consensus score from Claude"
            >
              <RiskTimeline
                reports={reports}
                onViewReport={handleViewReport}
              />
            </Section>

            {/* Section 3 — Marker trends */}
            {reports.length >= 2 && (
              <Section
                title="Marker trends"
                subtitle="Markers tracked across 2+ draws — non-normal values highlighted"
              >
                <MarkerTrends reports={reports} />
              </Section>
            )}
          </>
        )}

      </div>
    </PatientAppShell>
  );
}
