// src/pages/ChatPage.jsx
// Patient chat — primary touchpoint for the patient portal.
//
// Sprint 13 changes (surgical — existing architecture preserved):
//   1. Fetch patient summary on mount (triage-history, care-plan, previu-age in parallel)
//      → pass as `welcomeSummary` prop to ChatWindow for the welcome bubble
//   2. Read + clear sessionStorage('previu_chat_prompt') on mount
//      → pass as `initialPrompt` prop to ChatWindow (pre-fills textarea)
//   3. Wrap <ChatWindow> in <ErrorBoundary> — closes P0 open item from sprint plan
//      (FIGMA_TO_CODE_CHECKLIST §5 — AI/SSE surfaces must be wrapped)
//   4. Fix: add type="button" to ChatError's button
//
// What is NOT changed:
//   - useChat() hook owns all displayMessages / apiMessages state
//   - chatService.js handles SSE parsing and tool loop — untouched
//   - ChatWindow, MessageBubble, QuickReplyChip, ToolStatusCard — only ChatWindow
//     receives two new props (welcomeSummary, initialPrompt)
//
// Constitution §III compliance:
//   Summary data passed to WelcomeBubble contains only factual counts and
//   Previu Age — no risk labels, no diagnoses, no medication suggestions.
//   ⚠ Dr. Ajay must review WelcomeBubble copy before go-live.
//
// React expert review:
//   ✅ useRef stale-closure guard on summary fetch (summaryFetchedRef)
//   ✅ Patient from localStorage('previu_patient') — matches existing pattern
//   ✅ Token from localStorage('previu_token') — matches existing chatService.js
//   ✅ Graceful degradation: summary fetch failure still opens chat normally
//   ✅ type="button" on ChatError button (was missing)
//   ✅ No Tailwind, no MUI

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { PatientAppShell } from '../components/PatientLayout';
import ErrorBoundary from '../components/ErrorBoundary';
import ChatWindow from '../components/features/chat/ChatWindow';
import { useChat } from '../hooks/useChat';

// ─── API base — matches chatService.js pattern exactly ────────────────────────
const API_BASE =
  process.env.REACT_APP_API_URL ||
  'https://previuagenticplatform-production.up.railway.app/api';

// ─── Patient from localStorage — matches existing getPatient() pattern ─────────
function getPatient() {
  try { return JSON.parse(localStorage.getItem('previu_patient')); }
  catch { return null; }
}

// ─── Parallel fetch of 3 patient summary endpoints ────────────────────────────
// All in a standalone async function — no fetch() inside component body
async function fetchPatientSummary(patientId, token) {
  const headers = {
    Authorization:  `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const [triageRes, carePlanRes, ageRes] = await Promise.allSettled([
    fetch(`${API_BASE}/patients/${patientId}/triage-history`, { headers }),
    fetch(`${API_BASE}/patients/${patientId}/care-plan`,      { headers }),
    fetch(`${API_BASE}/previu-age/${patientId}`,              { headers }),
    // NOTE: /previu-age/{id} — no double /api/ prefix (CONTEXT.md Sprint 10)
  ]);

  // Triage history — last lab date + pending count
  let lastLabDate      = null;
  let pendingLabCount  = 0;
  if (triageRes.status === 'fulfilled' && triageRes.value.ok) {
    const data    = await triageRes.value.json();
    const history = Array.isArray(data) ? data : [];
    lastLabDate   = history.length > 0
      ? (history[0].drawDate || history[0].createdAt || null)
      : null;
    pendingLabCount = history.filter(
      r => !r.consensus_risk_level && !r.risk_level
    ).length;
  }

  // Care plan — open action items
  let openActionItems = 0;
  if (carePlanRes.status === 'fulfilled' && carePlanRes.value.ok) {
    const data  = await carePlanRes.value.json();
    const items = Array.isArray(data) ? data : [];
    openActionItems = items.filter(
      i => i.status === 'PENDING' || i.status === 'IN_PROGRESS'
    ).length;
  }

  // Previu Age — 204 = fewer than 2 draws (CONTEXT.md Sprint 10)
  let previuAge      = null;
  let previuAgeDelta = null;
  if (ageRes.status === 'fulfilled' && ageRes.value.ok) {
    try {
      const data = await ageRes.value.json();
      previuAge      = data.previuAge   != null ? parseFloat(data.previuAge).toFixed(1)   : null;
      previuAgeDelta = data.delta       != null ? parseFloat(data.delta).toFixed(1)        : null;
    } catch {
      // 204 No Content or malformed — leave null, graceful degradation
    }
  }

  return { lastLabDate, pendingLabCount, openActionItems, previuAge, previuAgeDelta };
}

// ─── Loading skeleton — unchanged from original ────────────────────────────────
function ChatSkeleton() {
  return (
    <div style={{ padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[80, 60, 90, 50].map((w, i) => (
        <div key={i} style={{
          display: 'flex', justifyContent: i % 2 === 0 ? 'flex-start' : 'flex-end',
        }}>
          <div style={{
            width: `${w}%`, maxWidth: 320, height: 44,
            background: 'var(--bg-subtle)',
            borderRadius: i % 2 === 0 ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
            animation: 'pulse 1.5s ease-in-out infinite',
          }} />
        </div>
      ))}
      <style>{`@keyframes pulse { 0%,100%{opacity:.6} 50%{opacity:1} }`}</style>
    </div>
  );
}

// ─── Error state — type="button" fix added ────────────────────────────────────
function ChatError({ error, onRetry }) {
  const isSession = error?.toLowerCase?.().includes('session') ||
                    error?.toLowerCase?.().includes('401')     ||
                    error?.toLowerCase?.().includes('unauthorized');
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', height: '100%', padding: '40px 24px', gap: 12,
      fontFamily: 'var(--font-body)',
    }}>
      <div style={{ fontSize: 36 }}>💬</div>
      <div style={{
        fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 600,
        color: 'var(--text-primary)', textAlign: 'center',
      }}>
        {isSession ? 'Your session has expired' : 'Chat is unavailable right now'}
      </div>
      <div style={{
        fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center',
        maxWidth: 280, lineHeight: 1.6,
      }}>
        {isSession
          ? 'Please sign in again to continue your conversation.'
          : 'We could not connect to the chat service. This is usually temporary.'}
      </div>
      {/* type="button" added — was missing in original */}
      <button
        type="button"
        onClick={isSession ? () => window.location.href = '/login' : onRetry}
        style={{
          marginTop: 4, background: 'var(--brand-accent)',
          color: 'var(--text-inverse)', border: 'none', borderRadius: 8,
          padding: '10px 22px', fontSize: 13, fontWeight: 600,
          cursor: 'pointer', fontFamily: 'var(--font-body)',
        }}
      >
        {isSession ? 'Sign in again →' : 'Try again'}
      </button>
    </div>
  );
}

// ─── ChatPage ─────────────────────────────────────────────────────────────────
export default function ChatPage() {
  const patient = useMemo(() => getPatient(), []);
  const { displayMessages, isLoading, error, sendMessage, clearChat } = useChat(patient);

  // Welcome summary state
  const [welcomeSummary,  setWelcomeSummary]  = useState(null); // null = loading
  const [initialPrompt,   setInitialPrompt]   = useState('');

  // Stale-closure guard — prevents double-fetch in React Strict Mode
  const summaryFetchedRef = useRef(false);

  useEffect(() => {
    if (summaryFetchedRef.current) return;
    summaryFetchedRef.current = true;

    // Read + clear sessionStorage prompt set by PatientTriageResultPage
    // "Ask HealthBot" button (CONTEXT.md Sprint 12)
    const savedPrompt = sessionStorage.getItem('previu_chat_prompt');
    if (savedPrompt) {
      setInitialPrompt(savedPrompt);
      sessionStorage.removeItem('previu_chat_prompt');
    }

    // Fetch summary only if patient is logged in
    if (!patient?.id) return;
    const token = localStorage.getItem('previu_token');
    if (!token) return;

    fetchPatientSummary(patient.id, token)
      .then(data => setWelcomeSummary(data))
      .catch(err => {
        console.error('ChatPage: summary fetch failed', err);
        // Graceful degradation — show welcome bubble with empty/null fields
        // rather than blocking the chat
        setWelcomeSummary({
          lastLabDate:      null,
          pendingLabCount:  0,
          openActionItems:  0,
          previuAge:        null,
          previuAgeDelta:   null,
        });
      });
  }, [patient?.id]);

  // ── No patient in localStorage ────────────────────────────────────────────
  if (!patient) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', fontFamily: 'var(--font-body)', color: 'var(--text-muted)',
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🔒</div>
          <div>Please open the link sent to you on WhatsApp to start a chat.</div>
        </div>
      </div>
    );
  }

  return (
    <PatientAppShell breadcrumbs={[{ label: 'Chat Assistant' }]}>
      <div style={{
        height: 'calc(100vh - 64px)',
        display: 'flex', flexDirection: 'column',
        margin: '-24px', overflow: 'hidden',
      }}>
        {/* Loading skeleton */}
        {isLoading && displayMessages.length === 0 && <ChatSkeleton />}

        {/* Error state */}
        {error && !isLoading && (
          <ChatError error={error} onRetry={() => window.location.reload()} />
        )}

        {/* Chat window — wrapped in ErrorBoundary (P0 close, FIGMA_TO_CODE_CHECKLIST §5) */}
        {!error && (
          <ErrorBoundary label="Chat Assistant">
            <ChatWindow
              displayMessages={displayMessages}
              isLoading={isLoading}
              onSend={sendMessage}
              onClear={clearChat}
              patient={patient}
              welcomeSummary={welcomeSummary}
              initialPrompt={initialPrompt}
            />
          </ErrorBoundary>
        )}
      </div>
    </PatientAppShell>
  );
}
