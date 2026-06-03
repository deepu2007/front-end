// src/pages/ChatPage.jsx
// Patient chat — primary touchpoint for the patient portal.

import React, { useMemo } from 'react';
import { PatientAppShell } from '../components/PatientLayout';
import ChatWindow from '../components/features/chat/ChatWindow';
import { useChat } from '../hooks/useChat';

function getPatient() {
  try { return JSON.parse(localStorage.getItem('previu_patient')); }
  catch { return null; }
}

// Loading skeleton — shown while messages are being fetched
function ChatSkeleton() {
  return (
    <div style={{ padding: '24px 16px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {[80, 60, 90, 50].map((w, i) => (
        <div key={i} style={{
          display: 'flex', justifyContent: i % 2 === 0 ? 'flex-start' : 'flex-end',
        }}>
          <div style={{
            width: `${w}%`, maxWidth: 320, height: 44,
            background: 'var(--bg-subtle, #f7f4ef)',
            borderRadius: i % 2 === 0 ? '4px 16px 16px 16px' : '16px 4px 16px 16px',
            animation: 'pulse 1.5s ease-in-out infinite',
          }} />
        </div>
      ))}
      <style>{`@keyframes pulse { 0%,100%{opacity:.6} 50%{opacity:1} }`}</style>
    </div>
  );
}

// Error state — actionable, not just "please try again"
function ChatError({ error, onRetry }) {
  const isSession = error?.toLowerCase?.().includes('session') ||
                    error?.toLowerCase?.().includes('401') ||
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
      <button
        onClick={isSession ? () => window.location.href = '/login' : onRetry}
        style={{
          marginTop: 4, background: 'var(--brand-accent, #b8843a)',
          color: '#fff', border: 'none', borderRadius: 8,
          padding: '10px 22px', fontSize: 13, fontWeight: 600,
          cursor: 'pointer', fontFamily: 'var(--font-body)',
        }}
      >
        {isSession ? 'Sign in again →' : 'Try again'}
      </button>
    </div>
  );
}

export default function ChatPage() {
  const patient = useMemo(() => getPatient(), []);
  const { displayMessages, isLoading, error, sendMessage, clearChat } = useChat(patient);

  if (!patient) {
    return (
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        height: '100vh', fontFamily: 'var(--font-body, system-ui)', color: '#64748b',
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

        {/* Error state — replaces the bare inline error */}
        {error && !isLoading && (
          <ChatError error={error} onRetry={() => window.location.reload()} />
        )}

        {/* Chat window — only shown when not in error state */}
        {!error && (
          <ChatWindow
            displayMessages={displayMessages}
            isLoading={isLoading}
            onSend={sendMessage}
            onClear={clearChat}
            patient={patient}
          />
        )}
      </div>
    </PatientAppShell>
  );
}

