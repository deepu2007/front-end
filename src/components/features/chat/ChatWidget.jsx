// src/components/features/chat/ChatWidget.jsx
// Floating chat bubble + slide-up panel.
// Mounted inside WelcomePage (and optionally SlotPicker / RegisterPage).
// Reads previu_patient from localStorage — set by WelcomePage after session resolve.

import React, { useState, useMemo } from 'react';
import ChatWindow from './ChatWindow';
import { useChat } from '../../../hooks/useChat';

function getPatientFromStorage() {
  try {
    const raw = localStorage.getItem('previu_patient');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const patient = useMemo(() => getPatientFromStorage(), []);
  const { displayMessages, isLoading, error, sendMessage, clearChat } = useChat(patient);

  if (!patient) return null; // no session — don't show the bubble

  return (
    <>
      {/* ── Slide-up chat panel ── */}
      {open && (
        <div style={{
          position: 'fixed',
          bottom: 88,
          right: 20,
          width: 360,
          height: 520,
          borderRadius: 16,
          boxShadow: '0 8px 40px rgba(0,0,0,0.18)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 9999,
          // Animate in
          animation: 'chat-slide-up 0.22s ease',
        }}>
          {error && (
            <div style={{
              padding: '8px 14px', background: '#fee2e2', color: '#c0392b',
              fontSize: 12, textAlign: 'center', flexShrink: 0,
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
            onClose={() => setOpen(false)}
            compact
          />
        </div>
      )}

      {/* ── Floating bubble button ── */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-label={open ? 'Close chat' : 'Open Previu Assistant'}
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          width: 56,
          height: 56,
          borderRadius: '50%',
          border: 'none',
          background: 'linear-gradient(135deg, #1a7a3c 0%, #0f5a2a 100%)',
          color: '#fff',
          fontSize: 24,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 16px rgba(26,122,60,0.45)',
          zIndex: 10000,
          transition: 'transform 0.18s ease, box-shadow 0.18s ease',
        }}
        onMouseEnter={e => {
          e.currentTarget.style.transform = 'scale(1.08)';
          e.currentTarget.style.boxShadow = '0 6px 24px rgba(26,122,60,0.55)';
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform = 'scale(1)';
          e.currentTarget.style.boxShadow = '0 4px 16px rgba(26,122,60,0.45)';
        }}
      >
        {open ? '✕' : '💬'}
      </button>

      {/* Unread dot — shown when chat is closed and there are messages */}
      {!open && displayMessages.length > 0 && (
        <div style={{
          position: 'fixed',
          bottom: 70,
          right: 20,
          width: 10,
          height: 10,
          borderRadius: '50%',
          background: '#e53e3e',
          border: '2px solid #fff',
          zIndex: 10001,
        }} />
      )}

      <style>{`
        @keyframes chat-slide-up {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </>
  );
}
