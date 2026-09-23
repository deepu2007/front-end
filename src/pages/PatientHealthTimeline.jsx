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
// Sections:
//   1. Health records — latest 2 consensus risk scores per draw (from triage reports)
//   2. Key marker trends — top 4 moving markers across draws
//
// The Previu Age / biological-age trajectory is intentionally not shown here —
// it is not yet cleared for the patient/subscriber-facing timeline.
//
// Data sources:
//   GET /api/previu-age/{patientId}/history       — used only to detect whether any
//                                                    history exists at all (empty-state check)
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

  // Only the two most recent records are shown here — older draws remain
  // available from each report's own history, not this summary.
  const latestTwo = [...sorted].reverse().slice(0, 2);

  return (
    <>
      {/* Report cards — most recent first */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {latestTwo.map((r, i) => {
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
              {/* Top row: date + badge + previu state.
                  confidenceLevel (LOW/MODERATE/HIGH — draw-count-based
                  trend confidence, see HealthRecordService.java) is
                  deliberately not shown here: it's a clinical judgement for
                  Doctor/Navigator, not something a patient should see
                  unexplained next to their risk score. DoctorTriageView.jsx
                  and the navigator's HealthRecordsTab.js still show it. */}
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
        + 'timeline. Each draw adds a chapter — your risk trends and marker '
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
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);

  const load = useCallback(async () => {
    if (!patient?.id) return;
    setLoading(true);
    setError(null);

    try {
      const [ageRes, rptRes] = await Promise.allSettled([
        fetchJSON(`${API_BASE}/previu-age/${patient.id}/history`),
        fetchJSON(`${API_BASE}/patients/${patient.id}/triage-history`),
      ]);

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

  const hasData = ageHistory.length > 0 || reports.length > 0;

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
          subtitle="Every blood draw adds to your longitudinal health record. Your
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
            {/* Section 1 — Current markers link-out. Deliberately no data
                fetched here — the full fresh/stale/never-tested breakdown
                lives on its own page (PatientCurrentMarkersPage), reached by
                a "link from here, not a new sidebar item" the same way. */}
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

            {/* Section 2 — Health records (latest 2 consensus risk scores) */}
            <Section
              title="Health Records"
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
