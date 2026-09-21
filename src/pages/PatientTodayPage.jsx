// src/pages/PatientTodayPage.jsx
// Route: /patient/today
//
// The light-assistant-mode landing screen (PatientSettingsPage's "Light"
// option) — a status-first summary shown post-login instead of jumping
// straight into the Previu Assistant chat. The chat screen (/patient/chat,
// "Previu Assistant" in the sidebar) stays reachable separately, and stays
// the only place for the care-plan/bio-age stat cards and the book
// appointment/order lab test/view care plan quick actions — see
// ChatWindow.jsx/WelcomeBubble.jsx's isLightMode handling. This page
// intentionally does not duplicate them.
//
// Data sources, all read-only, no new writes from this page:
//   - fetchPatientSummary (services/patientSummary.js) — triage history,
//     care plan, previu age (still used here for the "care plan updated"
//     checklist item and the records summary bar). Shared with ChatPage's
//     welcome bubble.
//   - healthJourneyAPI.get — the timeline + latest/next milestone
//     (backend: HealthJourneyService, computed from registration date +
//     triage history + upcoming appointments; nothing new is stored).
//   - healthRecordAPI.list — record count for the summary bar.

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell, UploadIcon } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { useHeavyAssistantRedirect } from '../hooks/useHeavyAssistantRedirect';
import { fetchPatientSummary } from '../services/patientSummary';
import { healthJourneyAPI, healthRecordAPI } from '../services/api';
import Icon from '../components/Icon';
import PatientTodayDarkView from './PatientTodayDarkView';

export function formatShortDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ─── Checklist chip ──────────────────────────────────────────────────────────
// Font/padding/gap trimmed down from the base .badge size so all three chips
// fit on one row even at 360px — three full-text chips ("Results reviewed",
// "Care plan updated", "Follow-up scheduled") don't fit at .badge's normal
// 11px/10px-padding sizing on a phone, which is what was pushing the third
// one onto its own row.
function ChecklistChip({ label, done }) {
  return (
    <span className="badge" style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      background: done ? 'var(--green-bg, #e8f5ec)' : 'var(--bg-subtle)',
      color: done ? 'var(--green, #166534)' : 'var(--text-muted)',
      textTransform: 'none', letterSpacing: 'normal', fontWeight: 500,
      fontSize: 10, padding: '3px 7px', whiteSpace: 'nowrap', flexShrink: 0,
    }}>
      <Icon name="check" size={9} />
      {label}
    </span>
  );
}

// ─── Latest / Next milestone card ────────────────────────────────────────────
// Only a report-backed milestone (a triage result, carrying reportId from the
// backend) has a results page to link to — same rule the chart's own dots
// use. "Next milestone" is always future/tentative and never carries one.
function MilestoneCard({ label, milestone }) {
  const navigate = useNavigate();
  if (!milestone) return null;
  const clickable = !!milestone.reportId;
  return (
    <div
      className="card milestone-card"
      role={clickable ? 'link' : undefined}
      tabIndex={clickable ? 0 : undefined}
      style={clickable ? { cursor: 'pointer' } : undefined}
      onClick={clickable ? () => navigate(`/patient/results/${milestone.reportId}`) : undefined}
      onKeyDown={clickable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/patient/results/${milestone.reportId}`); } } : undefined}
    >
      <div aria-hidden="true" className="milestone-card-icon">
        <Icon name="document" size={14} />
      </div>
      <div className="milestone-card-body">
        <div style={{ fontSize: 9.5, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
          {label}
        </div>
        <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2, lineHeight: 1.25 }}>
          {milestone.label}
        </div>
        <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.25 }}>
          {formatShortDate(milestone.date)}{milestone.detail ? ` · ${milestone.detail}` : ''}
        </div>
      </div>
    </div>
  );
}

// ─── Health Journey trajectory chart ──────────────────────────────────────────
// The vertical position is real, not decorative: it tracks the risk score
// behind each report (Milestone.score from the backend). A node with no
// score (Started care, Doctor appointment, the next/tentative follow-up) —
// or the very first scored node, with nothing yet to compare against — sits
// at the same level as whatever came before it. Only a change between two
// consecutive SCORES moves the line: a lower score (improving) steps up, a
// higher score (worse) steps down.
const NODE_SPACING = 110;
// 20 Sep 2026: trimmed from 162/30 — the Health Journey card ran noticeably
// tall on mobile, mostly empty plot area above the line for the common case
// of one or two nodes. Still enough PAD_TOP for the score number above the
// highest possible dot (see below) without touching the svg's top edge.
const CHART_HEIGHT = 148;
// >= half the label foreignObject's width (110, see LABEL_WIDTH below) so the
// first/last node's date+label box never extends past the svg's own left/right
// edge — an svg element clips overflow by default, which was truncating
// "Results reviewed" into "sults reviewed" at the left edge.
const PAD_X = 60;
// Headroom above the highest possible dot for its score number — the score
// renders above the dot, not below, so it never collides with the date/label
// block under the plot.
const PAD_TOP = 26;
const LABEL_ZONE = 62; // date + up-to-two-line label text under the plot
const LABEL_WIDTH = 110;

// One step per consecutive score-to-score change — deliberately not scaled by
// how much the score moved, since two reports months apart and two a week
// apart both just say "better" or "worse", not "by how much".
function computeLevels(nodes) {
  let level = 0;
  let lastScore = null;
  return nodes.map(node => {
    const score = node.score;
    if (score != null && lastScore != null) {
      if (score < lastScore) level += 1;
      else if (score > lastScore) level -= 1;
    }
    if (score != null) lastScore = score;
    return level;
  });
}

function JourneyChart({ milestones, nextMilestone }) {
  const scrollRef = useRef(null);
  const navigate = useNavigate();

  // The chart is wider than a phone screen once there are more than ~4
  // nodes (width scales with NODE_SPACING per node), so it opens as a
  // horizontal scroller. Left-aligned by default that hides the most
  // recent milestone — the one thing a returning patient actually wants to
  // see — behind a swipe most won't discover. Scroll to the right edge on
  // mount instead, so "where things stand now" is what's on screen; the
  // full history is still one swipe left away.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [milestones, nextMilestone]);

  if (!milestones || milestones.length === 0) {
    return (
      <div style={{
        padding: '20px 4px', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center',
      }}>
        Your health journey will show up here once you have a report or an upcoming visit.
      </div>
    );
  }

  const nodes = [
    ...milestones.map(m => ({ ...m, kind: 'past' })),
    ...(nextMilestone ? [{ ...nextMilestone, kind: 'future' }] : []),
  ];
  const n = nodes.length;
  const lastPastIndex = milestones.length - 1;
  const plotH = CHART_HEIGHT - PAD_TOP - LABEL_ZONE;
  const width = Math.max(560, PAD_X * 2 + (n - 1) * NODE_SPACING);
  const plotW = width - PAD_X * 2;

  const levels = computeLevels(nodes);
  const minLevel = Math.min(...levels);
  const maxLevel = Math.max(...levels);
  const levelRange = maxLevel - minLevel;

  const points = nodes.map((node, i) => {
    const t = n === 1 ? 1 : i / (n - 1);
    const y = levelRange === 0
      ? PAD_TOP + plotH / 2 // no score ever changed — flat line, mid-height
      : PAD_TOP + plotH * (1 - (levels[i] - minLevel) / levelRange);
    return { ...node, x: n === 1 ? PAD_X : PAD_X + t * plotW, y };
  });

  const solidPoints = points.slice(0, milestones.length);
  const solidPath = solidPoints.map(p => `${p.x},${p.y}`).join(' ');
  const dashedPath = nextMilestone
    ? `${points[lastPastIndex].x},${points[lastPastIndex].y} ${points[n - 1].x},${points[n - 1].y}`
    : null;

  return (
    <div ref={scrollRef} style={{
      overflowX: 'auto', overflowY: 'hidden', margin: '4px -4px 4px',
      WebkitOverflowScrolling: 'touch',
    }}>
      <svg width={width} height={CHART_HEIGHT} style={{ display: 'block', minWidth: '100%' }} role="img"
        aria-label="Health journey timeline">
        {solidPoints.length > 1 && (
          <polyline points={solidPath} fill="none" stroke="var(--teal, #0d9488)" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" />
        )}
        {dashedPath && (
          <polyline points={dashedPath} fill="none" stroke="var(--text-muted)" strokeWidth="2"
            strokeDasharray="5 5" strokeLinecap="round" />
        )}
        {points.map((p, i) => {
          const isLatest = i === lastPastIndex;
          const isFuture = p.kind === 'future';
          const r = isLatest ? 7 : isFuture ? 6 : 5;
          const node = (
            <>
              <circle
                cx={p.x} cy={p.y} r={r}
                fill={isFuture ? 'var(--bg-surface, #fff)' : 'var(--teal, #0d9488)'}
                stroke={isFuture ? 'var(--text-muted)' : 'var(--teal, #0d9488)'}
                strokeWidth={isFuture ? 2 : isLatest ? 3 : 0}
                strokeDasharray={isFuture ? '2 2' : undefined}
              />
              {p.score != null && (
                <text x={p.x} y={p.y - r - 8} textAnchor="middle" fontSize="11" fontWeight="700"
                  fontFamily="var(--font-mono)" fill="var(--teal, #0d9488)">
                  {p.score}
                </text>
              )}
              <foreignObject x={p.x - LABEL_WIDTH / 2} y={CHART_HEIGHT - LABEL_ZONE + 6} width={LABEL_WIDTH} height={LABEL_ZONE - 6}>
                {/* eslint-disable-next-line react/no-unknown-property */}
                <div xmlns="http://www.w3.org/1999/xhtml" style={{
                  textAlign: 'center', fontFamily: 'var(--font-body)', lineHeight: 1.3,
                }}>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatShortDate(p.date)}</div>
                  <div style={{ fontSize: 12, fontWeight: isLatest ? 700 : 600, color: 'var(--text-primary)' }}>
                    {p.label}
                  </div>
                </div>
              </foreignObject>
            </>
          );

          // Only a report-backed milestone (a triage result, carrying
          // reportId from the backend) has a results page to link to —
          // Started care, a doctor appointment, and the tentative/upcoming
          // node never do.
          if (p.reportId) {
            return (
              <a key={`${p.date}-${i}`} href={`/patient/results/${p.reportId}`}
                onClick={(e) => { e.preventDefault(); navigate(`/patient/results/${p.reportId}`); }}
                aria-label={`View result from ${formatShortDate(p.date)}`}
                style={{ cursor: 'pointer' }}>
                {node}
              </a>
            );
          }
          return <g key={`${p.date}-${i}`}>{node}</g>;
        })}
      </svg>
    </div>
  );
}

// ─── Ask Previu input — hands off to the chat screen ─────────────────────────
export function AskPreviuBar() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');

  function submit() {
    const trimmed = value.trim();
    if (trimmed) {
      sessionStorage.setItem('previu_chat_prompt', trimmed);
      // Unlike PatientTriageResultPage's "Ask Previu" button, which only
      // pre-fills a suggested question for the patient to review, this bar
      // is the patient's own typed query — it should land already sent, not
      // sitting in the textarea a second time.
      sessionStorage.setItem('previu_chat_autosubmit', '1');
    }
    navigate('/patient/chat');
  }

  return (
    <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0, padding: '10px 10px 10px 16px' }}>
      <Icon name="chat" size={16} />
      <input
        value={value}
        onChange={e => setValue(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') submit(); }}
        placeholder="Ask about your health story…"
        style={{
          flex: 1, border: 'none', outline: 'none', background: 'transparent',
          fontSize: 14, fontFamily: 'var(--font-body)', color: 'var(--text-primary)',
        }}
      />
      <button
        type="button"
        onClick={submit}
        aria-label="Ask Previu"
        className="btn btn-accent"
        style={{ borderRadius: '50%', width: 34, height: 34, padding: 0, flexShrink: 0 }}
      >
        <Icon name="chat" size={14} />
      </button>
    </div>
  );
}

function TodaySkeleton() {
  return (
    <div>
      <style>{`@keyframes today-pulse{0%,100%{opacity:.55}50%{opacity:1}}`}</style>
      {[28, 180, 220].map((h, i) => (
        <div key={i} style={{
          height: h, background: 'var(--bg-hover, #ede8df)', borderRadius: 12,
          marginBottom: 14, animation: 'today-pulse 1.4s ease-in-out infinite',
        }} />
      ))}
    </div>
  );
}

export default function PatientTodayPage() {
  const navigate = useNavigate();
  const { patient, profile } = usePatient();
  useHeavyAssistantRedirect(profile?.assistantMode);

  const [summary, setSummary] = useState(null); // null = loading
  const [journey, setJourney] = useState(null);
  const [recordsCount, setRecordsCount] = useState(null);

  const fetchedRef = useRef(false);

  useEffect(() => {
    if (fetchedRef.current) return;
    if (!patient?.id) return;
    if (profile?.assistantMode === 'HEAVY') return; // redirecting away, don't bother fetching
    fetchedRef.current = true;
    const token = localStorage.getItem('previu_token');
    if (!token) return;

    fetchPatientSummary(patient.id, token)
      .then(setSummary)
      .catch(() => setSummary({
        lastResult: null, openActionItems: 0, totalActionItems: 0,
        previuAge: null, previuAgeDelta: null, triageHistoryCount: 0,
      }));

    healthJourneyAPI.get(patient.id)
      .then(res => setJourney(res.data))
      .catch(err => {
        console.error('PatientTodayPage: health-journey fetch failed', err);
        setJourney({ startedAt: null, milestones: [], latestMilestone: null, nextMilestone: null });
      });

    healthRecordAPI.list(patient.id)
      .then(res => setRecordsCount(Array.isArray(res.data) ? res.data.length : (res.data?.content?.length ?? 0)))
      .catch(() => setRecordsCount(0));
  }, [patient?.id, profile?.assistantMode]);

  if (!patient) return null; // PatientRoute already guards this route
  // HEAVY patients are being redirected to the external chat by
  // useHeavyAssistantRedirect above — render nothing rather than flashing
  // the Light-mode Today content while that navigation is in flight.
  if (profile?.assistantMode === 'HEAVY') return null;

  const loading = summary === null || journey === null;

  if (!loading && profile?.theme === 'DARK') {
    return (
      <PatientAppShell>
        <PatientTodayDarkView patient={patient} summary={summary} journey={journey} recordsCount={recordsCount} />
      </PatientAppShell>
    );
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  }).toUpperCase();

  const needsAttention = !loading && (
    summary.openActionItems > 0 || summary.lastResult?.consensusRiskLevel === 'HIGH'
  );

  return (
    <PatientAppShell>
      {loading ? <TodaySkeleton /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* ── Greeting ── */}
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
              {dateLabel}
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', margin: '4px 0 10px' }}>
              {greeting}, {patient?.firstName || 'there'}.
            </div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600,
              color: needsAttention ? 'var(--amber-text, #92400e)' : 'var(--green, #166534)',
            }}>
              <Icon name={needsAttention ? 'alert' : 'check'} size={14} />
              {needsAttention ? 'A few things need your attention' : 'Nothing needs your attention today'}
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'nowrap', marginTop: 12 }}>
              <ChecklistChip label="Results reviewed" done={!!summary.lastResult} />
              <ChecklistChip label="Care plan updated" done={summary.totalActionItems > 0} />
              <ChecklistChip label="Follow-up scheduled"
                done={!!journey.nextMilestone && !journey.nextMilestone.tentative} />
            </div>
          </div>

          {/* ── Health Journey ── */}
          <div className="card journey-card" style={{ margin: 0 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
              Your Health Journey
            </div>
            {journey.startedAt && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Following your health since {formatShortDate(journey.startedAt)}.
              </div>
            )}
            <JourneyChart milestones={journey.milestones} nextMilestone={journey.nextMilestone} />
            {(journey.latestMilestone || journey.nextMilestone) && (
              <div className="milestone-row">
                <MilestoneCard label="Latest milestone" milestone={journey.latestMilestone} />
                <MilestoneCard label="Next milestone" milestone={journey.nextMilestone} />
              </div>
            )}
          </div>

          {/* Mobile only — see .journey-upload-btn / .topbar-upload in
              index.css. Desktop keeps the topbar's "Upload report"; on a
              phone that made the topbar's icon row crowded. Sits below the
              Health Journey card rather than in its header (20 Sep 2026 —
              was cramped next to the title and, wrapping to its own full-
              width row on a narrow screen anyway, added height to the card
              for no layout benefit) — same footprint as the "Ask about your
              health story" bar and the records-summary button right below
              it, so the three read as one stack of actions/entry points
              rather than one living inside a content card. */}
          <button
            type="button"
            onClick={() => navigate('/patient/upload')}
            className="btn btn-accent journey-upload-btn"
            aria-label="Upload report"
            style={{ width: '100%' }}
          >
            <UploadIcon size={14} />
            Upload report
          </button>

          <AskPreviuBar />

          {/* ── Records summary ── */}
          <button
            type="button"
            onClick={() => navigate('/patient/records')}
            className="card"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              margin: 0, padding: '14px 16px', cursor: 'pointer', textAlign: 'left', width: '100%',
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {recordsCount ?? 0} record{recordsCount === 1 ? '' : 's'} · {summary.triageHistoryCount} physician review{summary.triageHistoryCount === 1 ? '' : 's'} · {summary.totalActionItems > 0 ? '1 active care plan' : 'no active care plan yet'}
            </span>
            <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>›</span>
          </button>
        </div>
      )}
    </PatientAppShell>
  );
}
