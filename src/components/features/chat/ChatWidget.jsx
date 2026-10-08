// src/components/features/chat/ChatWidget.jsx
// UPDATED: navy bubble with gold border — matches Previu navigator portal

import React, { useState, useMemo } from 'react';
import ChatWindow from './ChatWindow';
import { useChat } from '../../../hooks/useChat';

function getPatientFromStorage() {
  try {
    const raw = localStorage.getItem('previu_patient');
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const patient         = useMemo(() => getPatientFromStorage(), []);
  const { displayMessages, isLoading, error, sendMessage, clearChat } = useChat(patient);

  if (!patient) return null;

  return (
    <>
      {/* Slide-up chat panel */}
      {open && (
        <div style={{
          position: 'fixed', bottom: 90, right: 20,
          width: 370, height: 560,
          borderRadius: 16,
          boxShadow: '0 12px 40px rgba(13,30,53,0.22), 0 2px 8px rgba(0,0,0,0.08)',
          overflow: 'hidden',
          display: 'flex', flexDirection: 'column',
          zIndex: 9999,
          animation: 'widget-slide-up 0.22s cubic-bezier(0.34,1.56,0.64,1)',
          border: '1px solid rgba(184,132,58,0.2)',  // subtle gold border
        }}>
          {error && (
            <div style={{
              padding: '7px 14px', background: 'var(--red-bg)', color: 'var(--red)',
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

      {/* Floating bubble — navy with gold border */}
      <button
        onClick={() => setOpen(o => !o)}
        aria-label={open ? 'Close chat' : 'Open Ask Previu'}
        style={{
          position: 'fixed', bottom: 24, right: 24,
          width: 56, height: 56, borderRadius: '50%', border: 'none',
          background: open
            ? 'var(--brand-dark)'
            : 'linear-gradient(135deg, var(--brand-navy) 0%, var(--brand-dark) 100%)',
          color: 'var(--text-on-brand-dark)',
          cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          // Gold ring — matches brand-accent
          boxShadow: '0 4px 16px rgba(13,30,53,0.4), 0 0 0 2px var(--brand-accent)',
          zIndex: 10000,
          transition: 'transform 0.18s ease, box-shadow 0.18s ease',
        }}
        onMouseEnter={e => {
          e.currentTarget.style.transform  = 'scale(1.08)';
          e.currentTarget.style.boxShadow  = '0 6px 24px rgba(13,30,53,0.5), 0 0 0 2px var(--brand-accent)';
        }}
        onMouseLeave={e => {
          e.currentTarget.style.transform  = 'scale(1)';
          e.currentTarget.style.boxShadow  = '0 4px 16px rgba(13,30,53,0.4), 0 0 0 2px var(--brand-accent)';
        }}
      >
        {open
          ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M18 6L6 18M6 6l12 12" stroke="white" strokeWidth="2.5"
                strokeLinecap="round"/>
            </svg>
          : <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"
                stroke="white" strokeWidth="2" strokeLinecap="round"
                strokeLinejoin="round"/>
            </svg>
        }
      </button>

      {/* Unread dot */}
      {!open && displayMessages.length > 0 && (
        <div style={{
          position: 'fixed', bottom: 70, right: 20,
          width: 10, height: 10, borderRadius: '50%',
          background: 'var(--brand-accent)',   // gold dot — brand-accent
          border: '2px solid var(--bg-surface)',
          zIndex: 10001,
        }} />
      )}

      <style>{`
        @keyframes widget-slide-up {
          from { opacity: 0; transform: translateY(20px) scale(0.96); }
          to   { opacity: 1; transform: translateY(0)   scale(1); }
        }
      `}</style>
    </>
  );
}
