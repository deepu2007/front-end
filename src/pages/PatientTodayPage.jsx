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
// This file only fetches the data (summary/journey/recordsCount) and
// handles the HEAVY-mode redirect/loading states; the screen itself is
// PatientTodayView, shared by both portal appearance themes (see its own
// header comment) — formatShortDate/AskPreviuBar below are exported for it
// to reuse rather than duplicating either.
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
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { useHeavyAssistantRedirect } from '../hooks/useHeavyAssistantRedirect';
import { fetchPatientSummary } from '../services/patientSummary';
import { healthJourneyAPI, healthRecordAPI } from '../services/api';
import Icon from '../components/Icon';
import PatientTodayView from './PatientTodayView';

export function formatShortDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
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

  return (
    <PatientAppShell>
      {loading
        ? <TodaySkeleton />
        : <PatientTodayView patient={patient} summary={summary} journey={journey} recordsCount={recordsCount} />}
    </PatientAppShell>
  );
}
