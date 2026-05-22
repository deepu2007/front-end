// src/pages/ChatPage.jsx
// UPDATED: wrapped in PatientAppShell so header + sidebar show post patient login.

import React, { useMemo } from 'react';
import { PatientAppShell } from '../components/PatientLayout';
import ChatWindow from '../components/features/chat/ChatWindow';
import { useChat } from '../hooks/useChat';

// Read patient directly from localStorage — works both with and without PatientProvider
function getPatient() {
  try { return JSON.parse(localStorage.getItem('previu_patient')); }
  catch { return null; }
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
      {error && (
        <div style={{
          padding: '10px 16px', background: '#fee2e2', color: '#c0392b',
          fontSize: 13, textAlign: 'center', borderBottom: '1px solid #fca5a5',
          margin: '-24px -24px 24px',
        }}>
          {error} — please try again.
        </div>
      )}
      <div style={{
        height: 'calc(100vh - 64px)',  // full height minus topbar
        display: 'flex', flexDirection: 'column',
        margin: '-24px',               // cancel AppShell padding
        overflow: 'hidden',
      }}>
        <ChatWindow
          displayMessages={displayMessages}
          isLoading={isLoading}
          onSend={sendMessage}
          onClear={clearChat}
          patient={patient}
        />
      </div>
    </PatientAppShell>
  );
}
