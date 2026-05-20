// src/pages/ChatPage.jsx
// UPDATED: reads previu_patient (not 'patient') to match api.js localStorage keys.
// Route target: /chat  — used if you want a standalone full-screen chat page.
// For the floating widget on /welcome, use ChatWidget instead.

import React, { useMemo } from 'react';
import ChatWindow from '../components/features/chat/ChatWindow';
import { useChat } from '../hooks/useChat';

/**
 * Read the patient identity stored by WelcomePage after session resolve.
 * Key: previu_patient — matches the key used in api.js (previu_token / previu_user pattern).
 */
function getPatientFromStorage() {
  try {
    const raw = localStorage.getItem('previu_patient');
    if (raw) return JSON.parse(raw);
    return null;
  } catch {
    return null;
  }
}

export default function ChatPage() {
  const patient = useMemo(() => getPatientFromStorage(), []);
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
    <div style={{
      display: 'flex', flexDirection: 'column',
      height: '100vh', maxWidth: 720, margin: '0 auto',
      boxShadow: '0 0 40px rgba(0,0,0,0.08)',
    }}>
      {error && (
        <div style={{
          padding: '10px 16px', background: '#fee2e2', color: '#c0392b',
          fontSize: 13, textAlign: 'center', borderBottom: '1px solid #fca5a5',
        }}>
          {error} — please try again.
        </div>
      )}
      <ChatWindow
        displayMessages={displayMessages}
        isLoading={isLoading}
        onSend={sendMessage}
        onClear={clearChat}
        patient={patient}
      />
    </div>
  );
}
