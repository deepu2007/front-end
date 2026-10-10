// src/pages/PatientTodayView.jsx
//
// The Today screen's content — a "Health Score" hero chart, an attention
// banner, a horizontally-scrolling "Your Chapters" row, and quick actions.
// Shared by both portal themes (PatientSettingsPage's "Appearance" section):
// only the colors differ, via the var(--token) values .app-shell's
// data-theme attribute switches between (see index.css's
// .app-shell[data-theme="dark"] block) — this file has no theme branching
// of its own. Rendered by PatientTodayPage, which does the data fetching
// (summary/journey); this component is pure presentation over
// that same data.
//
// "Health Score" is a new framing over the existing backend field, not a
// new one: HealthJourneyDTO.Milestone.score is a RISK score (lower is
// healthier — see HealthJourneyService), while this design shows a score
// that climbs as the patient improves. healthScore = 100 - riskScore makes
// that flip without needing a backend change; every riskScore observed so
// far (22-78) already lives on a 0-100 scale, so the inversion is exact.

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { formatShortDate, AskPreviuBar } from './PatientTodayPage';
import { formatMarkerText } from '../utils/markerNames';
import { isLabTestSuggestion, LAB_TEST_ORDER_PATH } from '../utils/labTestSuggestion';

// viewBox units chosen to read like real pixels rather than a normalized
// 0-100 box. CHART_W is measured from the rendered wrapper (see
// HealthScoreChart) rather than fixed, so the viewBox-to-CSS-pixel scale
// stays ~1:1 whether the visible plot area is a phone-width card or a
// full-width desktop one. DEFAULT_CHART_W is only the pre-measurement
// fallback for the very first paint.
const DEFAULT_CHART_W = 320;
// CHART_H isn't a constant here — HealthScoreChart picks it from the
// container's width (flatter on a phone-width card) — see its own comment.
const PAD_X = 12; // breathing room so the first/last dot isn't clipped
// A label's own two-line content height (10px date line + 11px description
// line at 1.3 line-height) — an earlier pass measured this wrong (20px) and
// its label row overlapped the row next to it; every offset below is sized
// against this same, now-correct number.
const LABEL_H = 27;
// Gap between the plot's own top/bottom edge and the label row nearest it.
// Also what clears an "above" label from a non-latest point's own
// score-number annotation just above its dot (see PAD_TOP below) — the
// score number needs ~8.5px of that gap for itself, so this has to be
// bigger than 8.5, not just any small breathing-room value.
const LABEL_GAP = 14;
// PAD_TOP: headroom for a non-latest point's own score-number annotation
// (drawn just above its dot) PLUS — for an odd-indexed point — that same
// point's date/label alternating to ABOVE the plot instead of its usual
// spot below it (see HealthScoreChart's per-point render: labelAbove).
// Sized so the two never overlap even when the topmost-scored point on the
// chart happens to land on an odd index.
const PAD_TOP = 48;
// PAD_BOTTOM: room for one label row — every point alternates between this
// row and the mirrored one above (PAD_TOP), so unlike an earlier version of
// this chart that stacked odd-indexed labels into a second row here, this
// only ever needs to fit one.
const PAD_BOTTOM = LABEL_GAP + LABEL_H + 9;
// Every node on this chart — baseline, "Started care", latest, and the
// future/tentative point, whichever of those exist — sits at an equal,
// fixed gap from its neighbors (see HealthScoreChart's `spacing`),
// VISIBLE_COUNT of them spanning the plot edge-to-edge with no scrolling
// needed; any further nodes continue at that same spacing past the right
// edge and are reached by scrolling. LABEL_W (each point's date/
// description box) is wide enough for the longest label this chart
// actually shows — "Follow-up planned →".
const VISIBLE_COUNT_MOBILE = 3;
const VISIBLE_COUNT_DESKTOP = 4;
const LABEL_W = 130;

// Where the tentative follow-up is booked — with the patient's Navigator.
const NAVIGATOR_BOOKING_PATH = '/patient/appointments/navigator';

function toHealthScore(riskScore) {
  return riskScore == null ? null : Math.max(0, Math.min(100, 100 - riskScore));
}

// Interpolates a Y value (height on the score line) for a date that isn't
// one of the scored points — used for "Started care" (patient
// registration), which carries no health score of its own but should
// still sit ON the existing baseline→latest curve at its own
// chronological position, the same way a real reading would. X is NOT
// interpolated any more — see insertStartedCare/buildTimeline below: every
// node, scored or not, now gets an equally spaced slot by its position in
// the sequence, not by date, so only the vertical position needs solving
// for here. Clamps to the first/last scored point when the date is
// outside the scored range entirely.
function interpolateYForDate(scoredPoints, dateStr) {
  if (!scoredPoints.length) return null;
  const t = new Date(dateStr).getTime();
  if (Number.isNaN(t)) return null;
  const lastIdx = scoredPoints.length - 1;
  if (t <= new Date(scoredPoints[0].date).getTime()) return scoredPoints[0].y;
  if (t >= new Date(scoredPoints[lastIdx].date).getTime()) return scoredPoints[lastIdx].y;
  for (let i = 0; i < lastIdx; i++) {
    const t0 = new Date(scoredPoints[i].date).getTime();
    const t1 = new Date(scoredPoints[i + 1].date).getTime();
    if (t >= t0 && t <= t1) {
      const frac = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
      return scoredPoints[i].y + frac * (scoredPoints[i + 1].y - scoredPoints[i].y);
    }
  }
  return scoredPoints[lastIdx].y;
}

// Inserts "Started care" (the patient's registration date) into the
// scored baseline/latest sequence as a real, dated node, at its actual
// chronological position — registration is not guaranteed to be
// chronologically first: a report's draw date can predate registration
// (history the patient brought with them — see V90's migration comment on
// registeredAt), so it can land before baseline, between baseline and
// latest, or (rarer) after latest.
//
// This used to be a separate floating overlay, positioned by
// interpolating BOTH x and y onto the baseline→latest line. That gave it
// no date of its own to show — nothing else ever read startedAt's actual
// value — and whenever it interpolated on or past the latest point's
// date (i.e. registration landed at or after the most recent report), it
// collapsed onto that point's exact (x,y) with nothing to tell the two
// apart. Folding it into the same sequence every other point renders
// through fixes both: it gets the standard date/label treatment in
// HealthScoreChart's shared per-point rendering, and its own equally
// spaced slot instead of a shared one.
function insertStartedCare(scoredPast, startedAt) {
  if (!startedAt) return scoredPast;
  const entry = { date: startedAt, label: 'Started care', healthScore: null, kind: 'started' };
  const t = new Date(startedAt).getTime();
  const insertAt = scoredPast.findIndex(n => t < new Date(n.date).getTime());
  const result = [...scoredPast];
  result.splice(insertAt === -1 ? result.length : insertAt, 0, entry);
  return result;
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

// Baseline and latest scored milestone (health score, ascending is
// healthier), plus one optional future/tentative point — at most 3 labeled
// points on this compact hero chart (see the in-between-milestones note
// below). Both this chart and the parent's trend/"Since" text call this
// same function, so "baseline" always means the same report in both places
// (the patient's true first scored report, not a capped window), and
// "latest" always means the same report the big score number up top does.
function buildScoreNodes(milestones, nextMilestone) {
  const allPast = (milestones || [])
    .filter(m => m.score != null)
    .map(m => ({ date: m.date, label: formatMarkerText(m.label), healthScore: toHealthScore(m.score), kind: 'past' }));
  // Baseline + latest only — any milestones in between (a clinical finding
  // like "TG/HDL Ratio flagged for review") pushed this compact hero chart
  // to 3-4 labeled points sharing LABEL_W's fixed 80px, truncating every
  // label past "Baseline" into an unreadable fragment. The full milestone
  // history still has a home: the Health Story page's own timeline.
  const past = allPast.length > 2 ? [allPast[0], allPast[allPast.length - 1]] : allPast;
  if (!nextMilestone) return past;
  return [...past, { date: nextMilestone.date, label: formatMarkerText(nextMilestone.label), healthScore: null, kind: 'future', tentative: nextMilestone.tentative }];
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
  // across breakpoint changes (mobile card ↔ full-width desktop hero). This
  // measures the SCROLLABLE plot area specifically (the ref sits on that div,
  // not the axis column beside it or the chart as a whole) — its own
  // allocated box width doesn't change when its (possibly wider) scrolling
  // content does, so it stays a true read of the visible viewport.
  const containerRef = useRef(null);
  const [measuredWidth, setMeasuredWidth] = useState(DEFAULT_CHART_W);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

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

  // past[0] is baseline, tagged explicitly rather than inferred from
  // position — once "Started care" is folded into the sequence below it
  // can itself land at index 0 (registration can predate a brought-in
  // historical baseline report), and the "Baseline" label must still
  // follow the actual baseline milestone, not whichever node ends up
  // first.
  const past = buildScoreNodes(journey.milestones, null)
    .map((p, i) => ({ ...p, isBaseline: i === 0 }));
  const withFuture = buildScoreNodes(journey.milestones, journey.nextMilestone);
  const future = withFuture.length > past.length ? withFuture[withFuture.length - 1] : null;

  // baseline + "Started care" + latest, in date order (insertStartedCare
  // no-ops if there's no registration date), then the future/tentative
  // point always last — it's a projection, not a dated fact to sort by.
  const timelineBase = insertStartedCare(past, journey.startedAt);
  const timeline = future ? [...timelineBase, future] : timelineBase;
  const n = timeline.length;

  const updateScrollButtons = React.useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 2);
  }, []);

  // Defaults to the LEFT (baseline/"Started care"/latest, no scrolling
  // needed) rather than jumping straight to the upcoming/tentative point —
  // that point is deliberately placed at the same fixed spacing past
  // whichever nodes fit in view, off the right edge, and scrolling RIGHT
  // is how you reveal it.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.scrollLeft = 0;
    updateScrollButtons();
  }, [n, measuredWidth, updateScrollButtons]);

  if (past.length === 0) {
    return (
      <div ref={containerRef} style={{ padding: '32px 4px', textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
        Your health score will show up here once you have a report.
      </div>
    );
  }

  const containerWidth = Math.round(measuredWidth) || DEFAULT_CHART_W;
  // Flatter on a phone-width card so the hero fits more of the screen above
  // the fold alongside the chapter cards and the "Ask about your health
  // story" bar below it — the fixed 170 was tuned back when the chart sat
  // in a narrower, unmeasured mobile card and had no such competition for
  // vertical space.
  const CHART_H = containerWidth < 400 ? 166 : 206;

  const latestScore = past[past.length - 1].healthScore;
  const scores = past.map(p => p.healthScore);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  // A little headroom above/below the real min/max so the line never
  // touches the plot's top or bottom edge.
  const axisMin = Math.max(0, Math.floor((minScore - 8) / 10) * 10);
  const axisMax = Math.min(100, Math.ceil((maxScore + 8) / 10) * 10);
  const axisRange = Math.max(10, axisMax - axisMin);

  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;

  // Equal spacing, viewport-windowed: VISIBLE_COUNT nodes span the plot
  // edge-to-edge (the first at the left edge, the VISIBLE_COUNT-th at the
  // right edge) — 3 on a phone-width card, 4 on anything wider. Any
  // further nodes sit past the right edge at that same fixed spacing and
  // are reached by scrolling — same scroll mechanism as before, just
  // driven by "how many nodes actually exist" rather than a hardcoded
  // single future-point offset. Replaces the old "baseline left edge /
  // latest centered / future off past pastPlotW's edge" special-casing,
  // which only ever handled exactly 2-3 nodes.
  const visibleCount = containerWidth < 480 ? VISIBLE_COUNT_MOBILE : VISIBLE_COUNT_DESKTOP;
  // When more nodes continue past the right edge, the last visible node's
  // label (LABEL_W wide, centred on it) must still fit inside the viewport —
  // otherwise "21 Aug 2…" / "LDL +3 marke…" is cut off by the scroller. Inset
  // the right edge by half a label in that case.
  const rightInset = n > visibleCount ? Math.max(PAD_X, LABEL_W / 2) : PAD_X;
  const pastPlotW = containerWidth - PAD_X - rightInset;
  const spacing = pastPlotW / (visibleCount - 1);
  const CHART_W = PAD_X * 2 + Math.max(0, n - 1) * spacing;
  const scrollable = CHART_W > containerWidth + 1;

  // Pass 1: x for every node (sequential, equally spaced) and y for every
  // node with a real score (past) or that levels with the latest one
  // (future). "Started care" has neither yet — its y depends on every
  // past point's y already being known, so it's solved in pass 2 below.
  const scoredForInterpolation = [];
  const withXY = timeline.map((node, i) => {
    const x = PAD_X + i * spacing;
    let y = null;
    if (node.kind === 'past') {
      y = PAD_TOP + plotH * (1 - (node.healthScore - axisMin) / axisRange);
      scoredForInterpolation.push({ date: node.date, y });
    } else if (node.kind === 'future') {
      y = PAD_TOP + plotH * (1 - (latestScore - axisMin) / axisRange); // levels with the latest real reading
    }
    return { ...node, x, y };
  });

  // Pass 2: "Started care" sits on the interpolated score line between its
  // neighboring scored points (or clamps to whichever end it falls
  // outside of) — same idea the old x+y overlay used, just for y alone
  // now that x is a fixed sequential slot.
  const points = withXY.map(p =>
    p.kind === 'started' ? { ...p, y: interpolateYForDate(scoredForInterpolation, p.date) } : p);

  const latestIdx = points.map(p => p.kind).lastIndexOf('past');

  const solidPoints = points.filter(p => p.kind !== 'future');
  const solidPathD = solidPoints.length > 1
    ? `M ${solidPoints[0].x},${solidPoints[0].y}` + smoothPathCommands(solidPoints)
    : null;
  const areaPathD = solidPoints.length > 1
    ? `M ${PAD_X},${CHART_H - PAD_BOTTOM} L ${solidPoints[0].x},${solidPoints[0].y}`
      + smoothPathCommands(solidPoints)
      + ` L ${solidPoints[solidPoints.length - 1].x},${CHART_H - PAD_BOTTOM} Z`
    : null;
  const dashedPath = future
    ? `${solidPoints[solidPoints.length - 1].x},${solidPoints[solidPoints.length - 1].y} ${points[n - 1].x},${points[n - 1].y}`
    : null;

  function scrollByPage(direction) {
    const el = containerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * containerWidth * 0.8, behavior: 'smooth' });
  }

  return (
    <div style={{ position: 'relative', display: 'flex' }}>
      <div
        ref={containerRef}
        onScroll={updateScrollButtons}
        className="today-chart-scroll"
        style={{
          flex: 1, minWidth: 0, overflowX: 'auto', scrollBehavior: 'smooth',
          // Fade the right edge while more nodes continue past it, so the
          // next point's label reads as "scroll for more" instead of as text
          // cut off mid-word ("Fo…").
          ...(canScrollRight ? {
            WebkitMaskImage: 'linear-gradient(to right, black calc(100% - 36px), transparent)',
            maskImage: 'linear-gradient(to right, black calc(100% - 36px), transparent)',
          } : null),
        }}
      >
        <svg viewBox={`0 0 ${CHART_W} ${CHART_H}`} width={CHART_W} height={CHART_H}
          role="img" aria-label="Health score trend">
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
            const isLatest = i === latestIdx;
            const isFuture = p.kind === 'future';
            // "Started care" gets the same solid-dot treatment as a real
            // reviewed report — product feedback was that it should read
            // as one more node on this timeline, not a lesser marker —
            // and now runs through this same shared per-point rendering
            // (date + label alternating above/below, same as every other
            // point) instead of a separate floating overlay with no date
            // of its own.
            const isStarted = p.kind === 'started';
            const solidDot = isLatest || isStarted;
            const r = isLatest ? 7 : isFuture ? 6 : 4.5;
            // A centered label box would run off the canvas for a point
            // near either edge — the first point in particular, whose x sits
            // at PAD_X, far short of half LABEL_W. Clamping the BOX back
            // on-canvas alone left the TEXT centered around the clamped
            // box's own middle, nowhere near the point's real x (e.g. the
            // first point's label reading ~53px to the right of its own
            // node instead of under it). Left/right-aligning the text
            // specifically when the box was clamped keeps it hugging the
            // edge nearest the point instead of drifting into the box's
            // unclamped center — a point with room to breathe on both
            // sides still centers exactly as before.
            const naturalLabelX = p.x - LABEL_W / 2;
            const labelX = Math.max(0, Math.min(CHART_W - LABEL_W, naturalLabelX));
            const labelAlign = naturalLabelX < labelX ? 'left' : naturalLabelX > labelX ? 'right' : 'center';
            // Alternate each point's own date/label between the row below
            // the plot and a mirrored row above it — the first point's label
            // below its node, the second above, and so on — rather than
            // every label defaulting to the same side, which read as one
            // dense strip under the line instead of a label clearly paired
            // with its own point.
            const labelAbove = i % 2 === 1;
            const labelY = labelAbove
              ? PAD_TOP - LABEL_GAP - LABEL_H
              : CHART_H - PAD_BOTTOM + LABEL_GAP;
            return (
              <g key={`${p.date}-${p.kind}-${i}`}>
                {isLatest && <circle cx={p.x} cy={p.y} r={r * 3.4} fill="url(#healthScoreGlow)" />}
                {labelAbove && (
                  <line x1={p.x} y1={PAD_TOP - 2} x2={p.x} y2={labelY + LABEL_H + 2}
                    stroke="var(--border)" strokeWidth="1" />
                )}
                {!isLatest && p.healthScore != null && (
                  <text x={p.x} y={p.y - r - 4} textAnchor="middle" fontSize="12" fontWeight="700"
                    fontFamily="var(--font-mono)" fill="var(--teal)">
                    {p.healthScore}
                  </text>
                )}
                <circle
                  cx={p.x} cy={p.y} r={r}
                  fill={solidDot ? 'var(--teal)' : 'var(--bg-surface)'}
                  stroke={isFuture ? 'var(--amber)' : solidDot ? 'none' : 'var(--teal)'}
                  strokeWidth={isFuture ? 1.5 : solidDot ? 0 : 2}
                  strokeDasharray={isFuture ? '2 2' : undefined}
                />
                <foreignObject x={labelX} y={labelY} width={LABEL_W} height={LABEL_H}>
                  {/* eslint-disable-next-line react/no-unknown-property */}
                  <div xmlns="http://www.w3.org/1999/xhtml" style={{
                    textAlign: labelAlign,
                    fontFamily: 'var(--font-body)', lineHeight: 1.3, fontSize: 10,
                  }}>
                    <div style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                      title={formatShortDate(p.date)}>{formatShortDate(p.date)}</div>
                    <div title={p.isBaseline ? 'Baseline' : p.label} style={{
                      color: isFuture ? 'var(--amber)' : solidDot ? 'var(--teal)' : 'var(--text-muted)',
                      fontWeight: isLatest || isFuture ? 700 : 500, fontSize: 11,
                      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                    }}>
                      {p.isBaseline ? 'Baseline' : isFuture ? `${p.label} →` : p.label}
                    </div>
                  </div>
                </foreignObject>
              </g>
            );
          })}
        </svg>
      </div>

      {scrollable && canScrollLeft && (
        <button type="button" aria-label="Scroll to earlier reports" onClick={() => scrollByPage(-1)}
          className="today-chart-nav today-chart-nav--left">
          <span aria-hidden="true" style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>
            <Icon name="chevronRight" size={14} />
          </span>
        </button>
      )}
      {scrollable && canScrollRight && (
        <button type="button" aria-label="Scroll to more recent reports" onClick={() => scrollByPage(1)}
          className="today-chart-nav today-chart-nav--right">
          <Icon name="chevronRight" size={14} />
        </button>
      )}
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
      <div className="today-chapter-eyebrow" style={{ color: accent }}>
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
          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{note}</span>
          {noteAction && <span style={{ fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>{noteAction} →</span>}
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

const bookMenuItemStyle = {
  display: 'flex', alignItems: 'center', gap: 10, width: '100%',
  padding: '11px 14px', fontSize: 13, color: 'var(--text-primary)',
  background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left',
  fontFamily: 'var(--font-body)',
};

// Replaces the old lab-test-only "Book" quick action: the sublabel now
// covers both booking targets the patient portal actually has (a doctor
// visit and a lab test), so a single click can no longer pick one for them.
// Opens a small popover instead of a new page — there's no combined
// booking screen to send them to.
function BookQuickAction({ navigate }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    function handleKey(e) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const go = (to) => { setOpen(false); navigate(to); };

  return (
    <div ref={ref} style={{ position: 'relative', flex: 1 }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="card today-quick-action"
        aria-haspopup="true"
        aria-expanded={open}
        style={{
          margin: 0, width: '100%', display: 'flex', alignItems: 'center', gap: 10,
          cursor: 'pointer', textAlign: 'left', border: '1px solid var(--border)',
        }}
      >
        <div aria-hidden="true" className="today-quick-action-icon" style={{
          width: 34, height: 34, borderRadius: 'var(--radius-md)', background: 'var(--teal-bg)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--teal)',
        }}>
          <Icon name="calendar" size={16} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-primary)' }}>Book</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Doctor · Lab test</div>
        </div>
      </button>

      {open && (
        <div role="menu" style={{
          position: 'absolute', bottom: 'calc(100% + 8px)', left: 0, right: 0,
          background: 'var(--bg-surface)', border: '1px solid var(--border)',
          borderRadius: 10, boxShadow: 'var(--shadow-md)', overflow: 'hidden', zIndex: 20,
        }}>
          <button role="menuitem" type="button" onClick={() => go('/patient/appointments/book')} style={bookMenuItemStyle}>
            <Icon name="calendar" size={14} /> Book a doctor visit
          </button>
          <div style={{ height: 1, background: 'var(--border)' }} />
          <button role="menuitem" type="button" onClick={() => go('/patient/lab-tests/order')} style={bookMenuItemStyle}>
            <Icon name="vial" size={14} /> Order a lab test
          </button>
        </div>
      )}
    </div>
  );
}

// First sentence of a care-plan description, minus the clarifying clause after
// its em dash — the same shortening PatientCarePlanPage uses for its cards.
function shortItemTitle(description) {
  const first = (description || '').split(/(?<=\.)\s+/)[0] || '';
  const dash = first.indexOf('\u2014');
  return (dash > -1 ? first.slice(0, dash) : first).replace(/\.\s*$/, '').trim() || 'Care plan item';
}

// Everything the patient has to do, as one row each, plus the headline count.
// Shared by the Metric-oriented screen (below) and the Simplified one
// (PatientTodaySimpleView), so both always agree on what needs attention.
export function buildAttention({ summary, journey, labReminders = [] }) {
  // One row per thing the patient has to do, each linking to where it is
  // cleared. The headline count is the sum of the rows — every open care plan
  // item counts individually, plus one for an unbooked follow-up and one for
  // results nobody has reviewed — so "3 items need attention" always matches
  // the three rows underneath it.
  //
  // summary.openActionItems already excludes [TEST] debris and blank doctor
  // notes the same way PatientCarePlanPage.jsx does (see
  // utils/carePlanItems.js), so these counts agree with that page's "Open".
  const openActionItems = summary.openActionItems ?? 0;
  const followUpBooked = !!journey.nextMilestone && !journey.nextMilestone.tentative;

  const attentionRows = [
    // Lab-day reminders first: a collection today or tomorrow is the most
    // time-sensitive thing on the list (the WhatsApp reminders go out at the
    // same moments — see utils/labTestReminders.js).
    ...labReminders.map(r => ({
      key: `lab-${r.id}`,
      icon: 'vial',
      title: r.title,
      meta: r.meta,
      to: r.to,
    })),
    ...(summary.openItems || []).map(item => ({
      key: `care-${item.id}`,
      icon: 'clipboard',
      title: isLabTestSuggestion(item.description) ? 'Lab tests to order' : shortItemTitle(item.description),
      meta: isLabTestSuggestion(item.description)
        ? (item.dueDate ? `Suggested by your doctor · due ${formatShortDate(item.dueDate)}` : 'Suggested by your doctor')
        : (item.dueDate ? `Care plan · due ${formatShortDate(item.dueDate)}` : 'Care plan'),
      // A doctor's lab-test suggestion goes straight to the order flow.
      to: isLabTestSuggestion(item.description) ? LAB_TEST_ORDER_PATH : '/patient/care-plan',
    })),
    ...(summary.lastResult ? [] : [{
      key: 'results',
      icon: 'document',
      title: 'Review your results',
      meta: 'Upload a report to get started',
      to: '/patient/records',
    }]),
    ...(followUpBooked ? [] : [{
      key: 'follow-up',
      icon: 'calendar',
      // A follow-up is a check-in with the patient's own Navigator, not a
      // doctor visit — send them to the Navigator booking card, not the
      // general doctor-booking flow.
      title: 'Book an appointment with your Navigator',
      meta: journey.nextMilestone
        ? `Tentative · ${formatShortDate(journey.nextMilestone.date)}`
        : 'Nothing scheduled yet',
      cta: 'Book',
      to: NAVIGATOR_BOOKING_PATH,
    }]),
  ];
  // Care-plan items reach us only as a count when no list came back; keep the
  // headline honest by padding with a single summary row in that case.
  if (openActionItems > 0 && !(summary.openItems || []).length) {
    attentionRows.unshift({
      key: 'care-count',
      icon: 'clipboard',
      title: `${openActionItems} care plan item${openActionItems === 1 ? '' : 's'}`,
      meta: 'Care plan',
      to: '/patient/care-plan',
    });
  }
  const pendingCount = (summary.openItems || []).length
    ? attentionRows.length
    : openActionItems + attentionRows.filter(r => r.key !== 'care-count').length;
  return { attentionRows, pendingCount, followUpBooked };
}

// Latest health score (0-100, higher is better) and its change since the
// baseline report — null score when no scored report exists yet.
export function summarizeHealthScore(journey) {
  const past = buildScoreNodes(journey.milestones, null);
  return {
    past,
    score: past.length ? past[past.length - 1].healthScore : null,
    trendPct: computeTrendPct(past),
  };
}


// The Health Score card: the score-over-time graph plus a footer with the
// change since baseline. Shared by the Metric-oriented Today screen (footer
// greets the patient) and the Health Story page (showGreeting={false}: the
// footer names the score instead), so both always draw the same graph.
export function HealthScoreHero({ patient, journey, showGreeting = true }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const { past, score, trendPct } = summarizeHealthScore(journey);

  return (
    <div className="card today-hero-card" style={{ margin: 0, position: 'relative' }}>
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
            {showGreeting ? greeting : 'Health score'}
          </div>
          <div className="today-greeting-name" style={{ fontFamily: 'var(--font-display)', fontStyle: showGreeting ? 'italic' : 'normal', fontSize: 26, fontWeight: 700, color: 'var(--text-primary)' }}>
            {showGreeting ? `${patient?.firstName || 'there'}.` : (score != null ? Math.round(score) : '—')}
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
  );
}

export default function PatientTodayView({ patient, summary, journey, labReminders = [] }) {
  const navigate = useNavigate();
  const [attentionOpen, setAttentionOpen] = useState(false);

  const { attentionRows, pendingCount } = buildAttention({ summary, journey, labReminders });
  const MAX_ATTENTION_ROWS = 3;
  const visibleRows = attentionRows.slice(0, MAX_ATTENTION_ROWS);
  const hiddenCount = pendingCount - visibleRows.length;

  return (
    <div className="page-shell page-shell--wide today-page" style={{ display: 'flex', flexDirection: 'column' }}>
      <HealthScoreHero patient={patient} journey={journey} />

      {/* ── Attention card ── */}
      {/* A single headline number backed by one tappable row per item, so the
          patient sees what the count is made of and can clear each one in a
          tap, instead of a number plus a cluster of identical pills. */}
      <section
        className={`today-attention ${pendingCount > 0 ? '' : 'today-attention--clear'}`}
        aria-label="Items needing your attention"
      >
        {pendingCount > 0 ? (
          <button
            type="button"
            className="today-attention-head today-attention-toggle"
            aria-expanded={attentionOpen}
            aria-controls="today-attention-list"
            onClick={() => setAttentionOpen(o => !o)}
          >
            <span className="today-attention-count" aria-hidden="true">{pendingCount}</span>
            <span className="today-attention-heading">
              {`${pendingCount} item${pendingCount === 1 ? '' : 's'} need${pendingCount === 1 ? 's' : ''} attention`}
            </span>
            <span className={`today-attention-chevron ${attentionOpen ? 'is-open' : ''}`} aria-hidden="true">
              <Icon name="chevronRight" size={16} />
            </span>
          </button>
        ) : (
          <div className="today-attention-head">
            <span className="today-attention-count" aria-hidden="true"><Icon name="check" size={14} /></span>
            <div className="today-attention-heading">You&rsquo;re all caught up</div>
          </div>
        )}
        {pendingCount > 0 && attentionOpen && (
          <ul className="today-attention-list" id="today-attention-list">
            {visibleRows.map(row => (
              <li key={row.key}>
                <button type="button" className="today-attention-row" onClick={() => navigate(row.to)}>
                  <span className="today-attention-icon" aria-hidden="true">
                    <Icon name={row.icon} size={16} />
                  </span>
                  <span className="today-attention-text">
                    <span className="today-attention-title">{row.title}</span>
                    <span className="today-attention-meta">{row.meta}</span>
                  </span>
                  {row.cta
                    ? <span className="today-attention-cta">{row.cta}</span>
                    : <Icon name="chevronRight" size={14} />}
                </button>
              </li>
            ))}
          </ul>
        )}
        {attentionOpen && hiddenCount > 0 && (
          <button type="button" className="today-attention-more" onClick={() => navigate('/patient/care-plan')}>
            +{hiddenCount} more in your care plan →
          </button>
        )}
      </section>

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
              accent="var(--red)"
              accentBg="var(--red-bg)"
              accentText="var(--red)"
              eyebrow="Latest milestone"
              date={journey.latestMilestone.date}
              title={formatMarkerText(journey.latestMilestone.label)}
              note={formatMarkerText(journey.latestMilestone.detail)}
              onClick={journey.latestMilestone.reportId
                ? () => navigate(`/patient/results/${journey.latestMilestone.reportId}`)
                : undefined}
            />
          )}
          {journey.nextMilestone && (
            <ChapterCard
              accent="var(--amber)"
              accentBg="var(--amber-bg)"
              accentText="var(--amber-text)"
              eyebrow="Upcoming milestone"
              date={journey.nextMilestone.date}
              title={formatMarkerText(journey.nextMilestone.label)}
              note={journey.nextMilestone.tentative ? 'Tentative — book to confirm' : formatMarkerText(journey.nextMilestone.detail)}
              noteAction={journey.nextMilestone.tentative ? 'Book' : null}
              onClick={() => navigate(journey.nextMilestone.tentative ? NAVIGATOR_BOOKING_PATH : '/patient/appointments')}
            />
          )}
        </div>
      </div>

      {/* ── Quick actions ── */}
      <div style={{ display: 'flex', gap: 12 }}>
        <QuickActionButton icon="importInto" label="Upload" sublabel="Add report" onClick={() => navigate('/patient/upload')} />
        <BookQuickAction navigate={navigate} />
      </div>

      <AskPreviuBar />
    </div>
  );
}
