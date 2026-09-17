// src/pages/PatientTodayPage.jsx
// Route: /patient/today
//
// The light-assistant-mode landing screen (PatientSettingsPage's "Light"
// option) — a status-first summary shown post-login instead of jumping
// straight into the Previu Assistant chat. The chat screen (/patient/chat,
// "Previu Assistant" in the sidebar) stays reachable separately; this page
// covers the same ground the chat welcome bubble used to (care plan, bio
// age, quick actions), which is why those are now hidden there — see
// ChatWindow.jsx/WelcomeBubble.jsx's isLightMode handling.
//
// Data sources, all read-only, no new writes from this page:
//   - fetchPatientSummary (services/patientSummary.js) — triage history,
//     care plan, previu age. Shared with ChatPage's welcome bubble.
//   - healthJourneyAPI.get — the timeline + latest/next milestone
//     (backend: HealthJourneyService, computed from registration date +
//     triage history + upcoming appointments; nothing new is stored).
//   - healthRecordAPI.list — record count for the summary bar.

import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { useHeavyAssistantRedirect } from '../hooks/useHeavyAssistantRedirect';
import { fetchPatientSummary } from '../services/patientSummary';
import { healthJourneyAPI, healthRecordAPI } from '../services/api';
import Icon from '../components/Icon';

const QUICK_ACTIONS = [
  { label: '📅 Book appointment', to: '/patient/appointments/book', primary: true },
  { label: '🧪 Order lab test',   to: '/patient/lab-tests/order',   primary: false },
  { label: '📋 View care plan',   to: '/patient/care-plan',         primary: false },
];

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ─── Checklist chip ──────────────────────────────────────────────────────────
function ChecklistChip({ label, done }) {
  return (
    <span className="badge" style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      background: done ? 'var(--green-bg, #e8f5ec)' : 'var(--bg-subtle)',
      color: done ? 'var(--green, #166534)' : 'var(--text-muted)',
      textTransform: 'none', letterSpacing: 'normal', fontWeight: 500,
    }}>
      <Icon name="check" size={11} />
      {label}
    </span>
  );
}

// ─── Stat card (Care plan / Bio age) ─────────────────────────────────────────
function StatCard({ icon, label, value, subValue, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value}`}
      className="card"
      style={{
        display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 0', minWidth: 160,
        margin: 0, padding: '14px 16px', cursor: 'pointer', textAlign: 'left',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-muted)' }}>
        <Icon name={icon} size={14} /> {label}
      </div>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 20, fontWeight: 700, color: 'var(--text-primary)' }}>
        {value}
      </span>
      {subValue && <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{subValue}</span>}
    </button>
  );
}

// ─── Latest / Next milestone card ────────────────────────────────────────────
function MilestoneCard({ label, milestone }) {
  if (!milestone) return null;
  return (
    <div className="card" style={{ display: 'flex', gap: 12, flex: '1 1 240px', margin: 0, padding: '14px 16px' }}>
      <div aria-hidden="true" style={{
        width: 36, height: 36, borderRadius: '50%', background: 'var(--bg-subtle)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <Icon name="document" size={16} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {label}
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)', marginTop: 2 }}>
          {milestone.label}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
          {formatShortDate(milestone.date)}{milestone.detail ? ` · ${milestone.detail}` : ''}
        </div>
      </div>
    </div>
  );
}

// ─── Health Journey trajectory chart ──────────────────────────────────────────
// A single-series illustrative timeline, not a literal metric plot — the
// upward slope through past milestones is stylistic (matches the product's
// reference design), the same way a plan roadmap draws "progress" without a
// real y-axis. Solid dots + line for what happened; a dashed line to a
// hollow dot for the next (not-yet-happened) milestone, same convention as a
// projected/planned segment on a roadmap chart.
const NODE_SPACING = 110;
const CHART_HEIGHT = 140;
const PAD_X = 34;
const PAD_TOP = 16;
const LABEL_ZONE = 62; // date + up-to-two-line label text under the plot

function JourneyChart({ milestones, nextMilestone }) {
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

  const points = nodes.map((node, i) => {
    const t = n === 1 ? 1 : i / (n - 1);
    return {
      ...node,
      x: n === 1 ? PAD_X : PAD_X + t * plotW,
      y: PAD_TOP + plotH * (1 - t), // gentle upward trend, left to right
    };
  });

  const solidPoints = points.slice(0, milestones.length);
  const solidPath = solidPoints.map(p => `${p.x},${p.y}`).join(' ');
  const dashedPath = nextMilestone
    ? `${points[lastPastIndex].x},${points[lastPastIndex].y} ${points[n - 1].x},${points[n - 1].y}`
    : null;

  return (
    <div style={{ overflowX: 'auto', overflowY: 'hidden', margin: '4px -4px 8px' }}>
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
          return (
            <g key={`${p.date}-${i}`}>
              <circle
                cx={p.x} cy={p.y} r={r}
                fill={isFuture ? 'var(--bg-surface, #fff)' : 'var(--teal, #0d9488)'}
                stroke={isFuture ? 'var(--text-muted)' : 'var(--teal, #0d9488)'}
                strokeWidth={isFuture ? 2 : isLatest ? 3 : 0}
                strokeDasharray={isFuture ? '2 2' : undefined}
              />
              <foreignObject x={p.x - 55} y={CHART_HEIGHT - LABEL_ZONE + 6} width={110} height={LABEL_ZONE - 6}>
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
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ─── Ask Previu input — hands off to the chat screen ─────────────────────────
function AskPreviuBar() {
  const navigate = useNavigate();
  const [value, setValue] = useState('');

  function submit() {
    const trimmed = value.trim();
    if (trimmed) sessionStorage.setItem('previu_chat_prompt', trimmed);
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
    fetchedRef.current = true;
    if (!patient?.id) return;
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
  }, [patient?.id]);

  if (!patient) return null; // PatientRoute already guards this route

  const loading = summary === null || journey === null;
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
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <ChecklistChip label="Results reviewed" done={!!summary.lastResult} />
              <ChecklistChip label="Care plan updated" done={summary.totalActionItems > 0} />
              <ChecklistChip label="Follow-up scheduled"
                done={!!journey.nextMilestone && !journey.nextMilestone.tentative} />
            </div>
          </div>

          {/* ── Health Journey ── */}
          <div className="card" style={{ margin: 0 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                Your Health Journey
              </div>
              <button
                type="button"
                onClick={() => navigate('/patient/timeline')}
                style={{ border: 'none', background: 'none', color: 'var(--brand-accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-body)' }}
              >
                View journey →
              </button>
            </div>
            {journey.startedAt && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Following your health since {formatShortDate(journey.startedAt)}.
              </div>
            )}
            <JourneyChart milestones={journey.milestones} nextMilestone={journey.nextMilestone} />
            {(journey.latestMilestone || journey.nextMilestone) && (
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                <MilestoneCard label="Latest milestone" milestone={journey.latestMilestone} />
                <MilestoneCard label="Next milestone" milestone={journey.nextMilestone} />
              </div>
            )}
          </div>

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

          {/* ── Quick actions ── */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {QUICK_ACTIONS.map(a => (
              <button
                key={a.to}
                type="button"
                onClick={() => navigate(a.to)}
                className={`btn ${a.primary ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: '1 1 160px' }}
              >
                {a.label}
              </button>
            ))}
          </div>

          {/* ── Stat cards ── */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <StatCard
              icon="clipboard"
              label="Care plan"
              value={
                summary.openActionItems > 0 ? `${summary.openActionItems} open`
                  : summary.totalActionItems > 0 ? 'All done!' : 'Not set up yet'
              }
              subValue="Tap to view"
              onClick={() => navigate('/patient/care-plan')}
            />
            {summary.previuAge != null && (
              <StatCard
                icon="chart"
                label="Bio age"
                value={`${summary.previuAge} yrs`}
                subValue={summary.previuAgeDelta != null
                  ? `${Number(summary.previuAgeDelta) > 0 ? '+' : ''}${summary.previuAgeDelta} vs calendar` : null}
                onClick={() => navigate('/patient/previu-age')}
              />
            )}
          </div>
        </div>
      )}
    </PatientAppShell>
  );
}
