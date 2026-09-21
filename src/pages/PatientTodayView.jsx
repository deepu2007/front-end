// src/pages/PatientTodayView.jsx
//
// The Today screen's content — a "Health Score" hero chart, an attention
// banner, a horizontally-scrolling "Your Chapters" row, and quick actions.
// Shared by both portal themes (PatientSettingsPage's "Appearance" section):
// only the colors differ, via the var(--token) values .app-shell's
// data-theme attribute switches between (see index.css's
// .app-shell[data-theme="dark"] block) — this file has no theme branching
// of its own. Rendered by PatientTodayPage, which does the data fetching
// (summary/journey/recordsCount); this component is pure presentation over
// that same data.
//
// "Health Score" is a new framing over the existing backend field, not a
// new one: HealthJourneyDTO.Milestone.score is a RISK score (lower is
// healthier — see HealthJourneyService), while this design shows a score
// that climbs as the patient improves. healthScore = 100 - riskScore makes
// that flip without needing a backend change; every riskScore observed so
// far (22-78) already lives on a 0-100 scale, so the inversion is exact.

import React, { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { formatShortDate, AskPreviuBar } from './PatientTodayPage';

// viewBox units chosen to read like real pixels (roughly a phone-width
// card's content area) rather than a normalized 0-100 box — LABEL_W below
// needs to be small relative to CHART_W, and a 0-100 box made that easy to
// get backwards (an early version used LABEL_W=30 in a 100-wide box, i.e.
// 30% of the whole chart per label, and adjacent labels overlapped).
// CHART_W itself is measured from the rendered wrapper (see HealthScoreChart)
// rather than fixed, so the viewBox-to-CSS-pixel scale stays ~1:1 whether the
// chart sits in a phone-width card or a full-width desktop one — the earlier
// fixed-320 version rendered readable text on mobile but blew up to oversized,
// overlapping labels once the wrapper was widened for desktop. DEFAULT_CHART_W
// is only the pre-measurement fallback for the very first paint.
const DEFAULT_CHART_W = 320;
// CHART_H isn't a constant here — HealthScoreChart picks it from CHART_W
// (flatter on a phone-width card) — see its own comment there.
const PAD_X = 20; // room for the y-axis score numbers, left of the plot
const PAD_TOP = 34; // headroom for the big score number over the topmost point
const PAD_BOTTOM = 34; // room for the x-axis date/label row
const LABEL_W = 84;
// This hero chart is a compact "at a glance" widget, not the full Health
// Journey (that's "View all" → /patient/timeline, which has room to scroll).
// A patient with years of reports has as many scored milestones, and
// spacing them ALL evenly across a fixed-width chart made "latest" and
// "future" — always exactly one step apart, regardless of total count —
// sit closer together the more history existed, until their labels
// overlapped no matter how narrow LABEL_W got. Capping to the most recent
// few keeps the spacing (and therefore the labels) generous no matter how
// long the patient's history is, and still shows a real multi-point trend
// rather than collapsing to a single before/after line.
const MAX_CHART_POINTS = 3;

function toHealthScore(riskScore) {
  return riskScore == null ? null : Math.max(0, Math.min(100, 100 - riskScore));
}

// Catmull-Rom-to-Bezier smoothing (tension 1/6, the standard value) — turns
// the straight point-to-point polyline into the soft S-curve the mockup
// draws. Each segment's control points lean on the point before and after
// it; at the ends, where there's no such neighbor, the segment's own
// endpoint is reused instead, which is the usual clamp for this formula.
function smoothPathCommands(pts) {
  let d = '';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${p2.x},${p2.y}`;
  }
  return d;
}

// Past scored milestones (health score, ascending is healthier), capped to
// the most recent MAX_CHART_POINTS, plus one optional future/tentative
// point. Both this chart and the parent's trend/"Since" text call this
// same function, so "baseline" always means the same report in both places.
function buildScoreNodes(milestones, nextMilestone) {
  const allPast = (milestones || [])
    .filter(m => m.score != null)
    .map(m => ({ date: m.date, label: m.label, healthScore: toHealthScore(m.score), kind: 'past' }));
  const past = allPast.slice(-MAX_CHART_POINTS);
  if (!nextMilestone) return past;
  return [...past, { date: nextMilestone.date, label: nextMilestone.label, healthScore: null, kind: 'future', tentative: nextMilestone.tentative }];
}

function computeTrendPct(past) {
  if (past.length < 2) return null;
  const baseline = past[0].healthScore;
  const latest = past[past.length - 1].healthScore;
  if (!baseline) return null;
  return Math.round(((latest - baseline) / baseline) * 100);
}

function HealthScoreChart({ journey }) {
  // Measured synchronously (getBoundingClientRect, inside a layout effect) so
  // the very first paint already uses the real container width instead of
  // flashing DEFAULT_CHART_W first; the ResizeObserver then keeps it in sync
  // across breakpoint changes (mobile card ↔ full-width desktop hero).
  const containerRef = useRef(null);
  const [measuredWidth, setMeasuredWidth] = useState(DEFAULT_CHART_W);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setMeasuredWidth(el.getBoundingClientRect().width || DEFAULT_CHART_W);
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect?.width;
      if (width) setMeasuredWidth(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const past = buildScoreNodes(journey.milestones, null);
  const nodes = buildScoreNodes(journey.milestones, journey.nextMilestone);

  if (past.length === 0) {
    return (
      <div ref={containerRef} style={{ padding: '32px 4px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        Your health score will show up here once you have a report.
      </div>
    );
  }

  const CHART_W = Math.round(measuredWidth) || DEFAULT_CHART_W;
  // Flatter on a phone-width card so the hero fits more of the screen above
  // the fold alongside the chapter cards and the "Ask about your health
  // story" bar below it — the fixed 170 was tuned back when the chart sat
  // in a narrower, unmeasured mobile card and had no such competition for
  // vertical space.
  const CHART_H = CHART_W < 400 ? 130 : 170;

  const latest = past[past.length - 1];
  const scores = past.map(p => p.healthScore);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  // A little headroom above/below the real min/max so the line never
  // touches the plot's top or bottom edge.
  const axisMin = Math.max(0, Math.floor((minScore - 8) / 10) * 10);
  const axisMax = Math.min(100, Math.ceil((maxScore + 8) / 10) * 10);
  const axisRange = Math.max(10, axisMax - axisMin);

  const plotW = CHART_W - PAD_X * 2;
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const n = nodes.length;

  const points = nodes.map((node, i) => {
    const x = n === 1 ? PAD_X : PAD_X + (i / (n - 1)) * plotW;
    const y = node.healthScore == null
      ? PAD_TOP + plotH * (1 - (latest.healthScore - axisMin) / axisRange) // future point levels with the latest real one
      : PAD_TOP + plotH * (1 - (node.healthScore - axisMin) / axisRange);
    return { ...node, x, y };
  });

  const solidPoints = points.slice(0, past.length);
  const solidPathD = solidPoints.length > 1
    ? `M ${solidPoints[0].x},${solidPoints[0].y}` + smoothPathCommands(solidPoints)
    : null;
  const areaPathD = solidPoints.length > 1
    ? `M ${PAD_X},${CHART_H - PAD_BOTTOM} L ${solidPoints[0].x},${solidPoints[0].y}`
      + smoothPathCommands(solidPoints)
      + ` L ${solidPoints[solidPoints.length - 1].x},${CHART_H - PAD_BOTTOM} Z`
    : null;
  const dashedPath = points.length > past.length
    ? `${points[past.length - 1].x},${points[past.length - 1].y} ${points[n - 1].x},${points[n - 1].y}`
    : null;

  // Only label the baseline, the latest (current) point, and the future
  // point — matching every intermediate report would crowd a phone-width
  // chart; the full list is still one tap away via "View journey".
  const labeledIndexes = new Set([0, past.length - 1, ...(points.length > past.length ? [n - 1] : [])]);

  // With as few as 2-3 total nodes, "latest" and "future" sit right next to
  // each other — a fixed LABEL_W sized for a roomy chart let their boxes
  // overlap. Shrink the label width to fit the tightest gap between any two
  // labeled points instead of assuming there's always room for LABEL_W.
  const labeledXs = [...labeledIndexes].sort((a, b) => a - b).map(i => points[i].x);
  const minGap = labeledXs.length > 1
    ? Math.min(...labeledXs.slice(1).map((x, i) => x - labeledXs[i]))
    : LABEL_W;
  const labelW = Math.max(46, Math.min(LABEL_W, minGap - 6));

  return (
    <div ref={containerRef}>
      <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} width="100%" height={CHART_H}
        role="img" aria-label="Health score trend">
        {[axisMax, axisMin + axisRange / 2, axisMin].map((val, i) => {
          const y = PAD_TOP + (plotH * i) / 2;
          return (
            <g key={val}>
              <line x1={PAD_X} y1={y} x2={CHART_W - PAD_X} y2={y} stroke="var(--border)" strokeWidth="1" />
              <text x={2} y={y - 4} fontSize="10" fontFamily="var(--font-mono)" fill="var(--text-muted)">
                {Math.round(val)}
              </text>
            </g>
          );
        })}

        <defs>
          <linearGradient id="healthScoreFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--teal)" stopOpacity="0.5" />
            <stop offset="45%" stopColor="var(--teal)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--teal)" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="healthScoreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--teal)" stopOpacity="var(--chart-glow-inner)" />
            <stop offset="60%" stopColor="var(--teal)" stopOpacity="var(--chart-glow-mid)" />
            <stop offset="100%" stopColor="var(--teal)" stopOpacity="0" />
          </radialGradient>
        </defs>
        {areaPathD && <path d={areaPathD} fill="url(#healthScoreFill)" />}
        {solidPathD && (
          <path d={solidPathD} fill="none" stroke="var(--teal)" strokeWidth="2.5"
            strokeLinecap="round" strokeLinejoin="round" />
        )}
        {dashedPath && (
          <polyline points={dashedPath} fill="none" stroke="var(--amber)" strokeWidth="2"
            strokeDasharray="5 5" strokeLinecap="round" />
        )}

        {points.map((p, i) => {
          const isLatest = i === past.length - 1;
          const isFuture = p.kind === 'future';
          const isFirst = i === 0;
          const r = isLatest ? 7 : isFuture ? 6 : 4.5;
          // Every label but the first grows LEFTWARD from its own point
          // (right-aligned) rather than being centered — with as few as 3
          // total nodes, "latest" and "future" sit one step apart, and a
          // centered "latest" box reached far enough right to collide with
          // "future"'s box. Anchoring both the same direction means each
          // pair only has to clear a single gap, not 1.5 gaps (see labelW
          // above). The first point still left-aligns so its box can't be
          // clipped by the svg's own left edge (x=0).
          const labelX = isFirst ? p.x : p.x - labelW;
          const isHollowPast = !isLatest && !isFuture;
          return (
            <g key={`${p.date}-${i}`}>
              {isLatest && <circle cx={p.x} cy={p.y} r={r * 3.4} fill="url(#healthScoreGlow)" />}
              {!isLatest && p.healthScore != null && (
                <text x={p.x} y={p.y - r - 8} textAnchor={isFirst ? 'start' : 'middle'} fontSize="12" fontWeight="700"
                  fontFamily="var(--font-mono)" fill="var(--teal)">
                  {p.healthScore}
                </text>
              )}
              <circle
                cx={p.x} cy={p.y} r={r}
                fill={isFuture || isHollowPast ? 'var(--bg-surface)' : 'var(--teal)'}
                stroke={isFuture ? 'var(--amber)' : isHollowPast ? 'var(--teal)' : 'none'}
                strokeWidth={isFuture ? 1.5 : isHollowPast ? 2 : 0}
                strokeDasharray={isFuture ? '2 2' : undefined}
              />
              {labeledIndexes.has(i) && (
                <foreignObject x={labelX} y={CHART_H - PAD_BOTTOM + 6} width={labelW} height={PAD_BOTTOM - 6}>
                  {/* eslint-disable-next-line react/no-unknown-property */}
                  <div xmlns="http://www.w3.org/1999/xhtml" style={{
                    textAlign: isFirst ? 'left' : 'right',
                    fontFamily: 'var(--font-body)', lineHeight: 1.3, fontSize: 10,
                  }}>
                    <div style={{ color: 'var(--text-muted)' }}>{formatShortDate(p.date)}</div>
                    <div style={{
                      color: isFuture ? 'var(--amber)' : isLatest ? 'var(--teal)' : 'var(--text-muted)',
                      fontWeight: isLatest || isFuture ? 700 : 500, fontSize: 11,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {isFirst ? 'Baseline' : isFuture ? `${p.label} →` : `↑ ${p.label}`}
                    </div>
                  </div>
                </foreignObject>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ChapterCard({ accent, accentBg, accentText, eyebrow, title, date, note, noteAction, onClick, children }) {
  const interactive = !!onClick;
  return (
    <div
      className="card today-chapter-card"
      style={{
        borderTop: `3px solid ${accent}`, display: 'flex', flexDirection: 'column', gap: 8,
        cursor: interactive ? 'pointer' : undefined,
      }}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      onClick={onClick}
      onKeyDown={interactive ? (e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); }
      }) : undefined}
    >
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', color: accent, textTransform: 'uppercase' }}>
        {eyebrow}
      </div>
      {date && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatShortDate(date)}</div>}
      {title && (
        <div className="today-chapter-title" style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.25 }}>
          {title}
        </div>
      )}
      {note && (
        <div className="today-chapter-note" style={{
          fontSize: 12, color: accentText || 'var(--text-secondary)', background: accentBg || 'var(--bg-subtle)',
          borderRadius: 'var(--radius-sm)', padding: '8px 10px', lineHeight: 1.4,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
        }}>
          <span>{note}</span>
          {noteAction && <span style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{noteAction} →</span>}
        </div>
      )}
      {children}
    </div>
  );
}

function QuickActionButton({ icon, label, sublabel, onClick }) {
  return (
    <button type="button" onClick={onClick} className="card today-quick-action" style={{
      margin: 0, flex: 1, display: 'flex', alignItems: 'center', gap: 10,
      cursor: 'pointer', textAlign: 'left', border: '1px solid var(--border)',
    }}>
      <div aria-hidden="true" className="today-quick-action-icon" style={{
        width: 34, height: 34, borderRadius: '50%', background: 'var(--bg-subtle)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--teal)',
      }}>
        <Icon name={icon} size={16} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>{label}</div>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{sublabel}</div>
      </div>
    </button>
  );
}

export default function PatientTodayView({ patient, summary, journey, recordsCount }) {
  const navigate = useNavigate();

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const past = buildScoreNodes(journey.milestones, null);
  const trendPct = computeTrendPct(past);
  const latestHealthScore = past.length ? past[past.length - 1].healthScore : null;

  const checklist = [
    { done: !!summary.lastResult, label: 'Results reviewed' },
    { done: summary.totalActionItems > 0, label: 'Care plan updated' },
    { done: !!journey.nextMilestone && !journey.nextMilestone.tentative, label: 'Follow-up scheduled' },
  ];
  const pendingCount = checklist.filter(c => !c.done).length;

  return (
    <div className="page-shell page-shell--wide today-page" style={{ display: 'flex', flexDirection: 'column' }}>
      {/* ── Health Score hero ── */}
      <div className="card today-hero-card" style={{ margin: 0, position: 'relative' }}>
        {latestHealthScore != null && (
          <div style={{ textAlign: 'center', marginBottom: 4 }}>
            <div className="today-score" style={{ fontFamily: 'var(--font-display)', fontSize: 44, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1 }}>
              {latestHealthScore}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', color: 'var(--teal)', textTransform: 'uppercase' }}>
              Health Score
            </div>
          </div>
        )}
        {/* Capped and centered so the line chart stays a readable "sparkline"
           density instead of stretching paper-thin across a wide desktop
           hero card — the surrounding score/greeting/trend text is free to
           use the card's full width either way. */}
        <div className="today-chart-wrap">
          <HealthScoreChart journey={journey} />
        </div>

        <div className="today-hero-footer">
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {greeting}
            </div>
            <div className="today-greeting-name" style={{ fontFamily: 'var(--font-display)', fontStyle: 'italic', fontSize: 26, fontWeight: 700, color: 'var(--text-primary)' }}>
              {patient?.firstName || 'there'}.
            </div>
          </div>
          {trendPct != null && (
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {/* The chart above only plots the most recent MAX_CHART_POINTS
                    reports, not full history — "Since" has to name that same
                    baseline (past[0]'s own date), not registration date
                    (journey.startedAt), or this line and the chart's own
                    leftmost label would disagree. */}
                Since {formatShortDate(past[0].date)}
              </div>
              <div className="today-trend" style={{
                fontSize: 13, fontWeight: 700, color: trendPct >= 0 ? 'var(--teal)' : 'var(--amber-text)',
              }}>
                <span aria-hidden="true" style={{
                  width: 6, height: 6, borderRadius: '50%',
                  background: trendPct >= 0 ? 'var(--teal)' : 'var(--amber)',
                }} />
                {trendPct >= 0 ? `+${trendPct}% improved` : `${trendPct}% since baseline`}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Attention banner ── */}
      <div className="card" style={{
        margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 16px', background: pendingCount > 0 ? 'var(--amber-bg)' : 'var(--green-bg)',
        border: `1px solid ${pendingCount > 0 ? 'var(--amber)' : 'var(--green)'}`,
      }}>
        <div className="today-attention-label" style={{
          fontSize: 13, fontWeight: 700,
          color: pendingCount > 0 ? 'var(--amber-text)' : 'var(--green)',
        }}>
          <span aria-hidden="true" style={{
            width: 7, height: 7, borderRadius: '50%',
            background: pendingCount > 0 ? 'var(--amber)' : 'var(--green)',
          }} />
          {pendingCount > 0
            ? `${pendingCount} thing${pendingCount === 1 ? '' : 's'} need${pendingCount === 1 ? 's' : ''} your attention`
            : 'Nothing needs your attention today'}
        </div>
        <div className="today-attention-icons">
          {checklist.map(item => (
            <span key={item.label} title={item.label} aria-label={item.label} style={{
              width: 22, height: 22, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: item.done ? 'var(--green-bg)' : 'var(--amber-bg)',
              border: `1px solid ${item.done ? 'var(--green)' : 'var(--amber)'}`,
              color: item.done ? 'var(--green)' : 'var(--amber)',
            }}>
              {item.done ? <Icon name="check" size={11} /> : (
                <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: '50%', background: 'var(--amber)' }} />
              )}
            </span>
          ))}
        </div>
      </div>

      {/* ── Your Chapters ── */}
      <div>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
            Your Chapters
          </div>
          <button type="button" onClick={() => navigate('/patient/timeline')} style={{
            border: 'none', background: 'none', color: 'var(--teal)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-body)',
          }}>
            View all →
          </button>
        </div>
        <div className="today-chapters-row">
          {journey.latestMilestone && (
            <ChapterCard
              accent="var(--red, #c0392b)"
              accentBg="var(--red-bg)"
              accentText="var(--red)"
              eyebrow="Latest milestone"
              date={journey.latestMilestone.date}
              title={journey.latestMilestone.label}
              note={journey.latestMilestone.detail}
            />
          )}
          {journey.nextMilestone && (
            <ChapterCard
              accent="var(--amber)"
              accentBg="var(--amber-bg)"
              accentText="var(--amber-text)"
              eyebrow="Upcoming milestone"
              date={journey.nextMilestone.date}
              title={journey.nextMilestone.label}
              note={journey.nextMilestone.tentative ? 'Tentative — book to confirm' : journey.nextMilestone.detail}
              noteAction={journey.nextMilestone.tentative ? 'Book' : null}
              onClick={() => navigate('/patient/appointments/book')}
            />
          )}
          <ChapterCard accent="var(--teal)" eyebrow="Your archive">
            {[
              { label: 'Records', value: recordsCount ?? 0 },
              { label: 'Reviews', value: summary.triageHistoryCount ?? 0 },
              { label: 'Care plan', value: summary.totalActionItems > 0 ? 1 : 0 },
            ].map(row => (
              <div key={row.label} className="today-archive-row" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                {row.label}
                <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{row.value}</span>
              </div>
            ))}
          </ChapterCard>
        </div>
      </div>

      {/* ── Quick actions ── */}
      <div style={{ display: 'flex', gap: 12 }}>
        <QuickActionButton icon="importInto" label="Upload" sublabel="Add report" onClick={() => navigate('/patient/upload')} />
        <QuickActionButton icon="vial" label="Book" sublabel="Lab test" onClick={() => navigate('/patient/lab-tests/order')} />
      </div>

      <AskPreviuBar />
    </div>
  );
}
