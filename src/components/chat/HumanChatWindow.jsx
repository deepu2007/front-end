// src/components/chat/HumanChatWindow.jsx
//
// Shared two-way chat UI for Patient↔Doctor, Patient↔Navigator, and
// Navigator↔Doctor threads. Used from all three portals — CSS variables
// with hex fallbacks throughout (var(--token, #hex)) rather than the
// patient portal's strict CSS-var-only rule or the doctor/navigator
// portal's inline-hex convention, since this one component genuinely
// renders in both.
//
// Deliberately NOT built on top of ChatWindow.jsx (the AI HealthBot UI) —
// that component carries a lot of AI-specific chrome (tool status cards,
// welcome bubble, quick actions, widget message types) that doesn't apply
// here. This is a plain two-person message list + composer.

import React, { useEffect, useRef, useState } from 'react';

function formatTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

export default function HumanChatWindow({
  counterpartName,
  counterpartRole,   // 'PATIENT' | 'DOCTOR' | 'NAVIGATOR' — for the header subtitle
  counterpartId,     // used to infer which messages are "mine": a conversation only ever has 2 parties, so any sender that ISN'T the counterpart must be me — avoids needing to resolve "my own id" client-side, which is awkward for staff (JWT subject is email, not id)
  messages,
  loading,
  error,
  sending,
  onSend,
  onBack,            // optional — when provided, shows a "← Back" control (mobile only, via .chatinbox-back-btn CSS defined by the parent page) that returns to the thread list instead of showing both panes at once
}) {
  const [input, setInput] = useState('');
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    onSend(trimmed);
    setInput('');
    textareaRef.current?.focus();
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, width: '100%',
      boxSizing: 'border-box', background: 'var(--bg-canvas, #f0ece4)', borderRadius: 12,
      border: '1px solid var(--border, #ddd8cf)', overflow: 'hidden',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '14px 18px', background: 'var(--brand-dark, #0d1e35)',
        flexShrink: 0,
      }}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to conversation list"
            className="chatinbox-back-btn"
            style={{
              display: 'none', // shown only on mobile — see the media query each parent page defines
              border: 'none', background: 'none', color: '#fff',
              fontSize: 20, cursor: 'pointer', padding: '0 4px 0 0', flexShrink: 0,
              alignItems: 'center', lineHeight: 1,
            }}
          >
            ←
          </button>
        )}
        <div style={{
          width: 36, height: 36, borderRadius: '50%',
          background: 'var(--brand-accent, #b8843a)',
          color: 'var(--text-inverse, #fff)', display: 'flex',
          alignItems: 'center', justifyContent: 'center',
          fontSize: 13, fontWeight: 700, flexShrink: 0,
        }}>
          {initials(counterpartName)}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{
            fontFamily: 'var(--font-body, "DM Sans", sans-serif)', fontSize: 14,
            fontWeight: 700, color: 'var(--text-inverse, #fff)',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {counterpartName || 'Conversation'}
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)' }}>
            {counterpartRole === 'DOCTOR' ? 'Doctor' : counterpartRole === 'NAVIGATOR' ? 'Navigator' : counterpartRole === 'PATIENT' ? 'Patient' : counterpartRole === 'SUBSCRIBER' ? 'Subscriber' : ''}
          </div>
        </div>
      </div>

      {/* Message list */}
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Auto-margin spacer: pushes a short thread down so it sits just above
            the composer instead of stranding it at the top under a block of
            empty space. Collapses to nothing once the list overflows, so
            scrolling still behaves — unlike justify-content: flex-end, which
            clips the first messages when the content is taller than the box. */}
        <div style={{ marginTop: 'auto' }} />

        {loading && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted, #9c9488)', fontSize: 13, marginTop: 20 }}>
            Loading conversation…
          </div>
        )}

        {!loading && messages.length === 0 && (
          <div style={{ textAlign: 'center', color: 'var(--text-muted, #9c9488)', fontSize: 13, marginTop: 20 }}>
            No messages yet — say hello.
          </div>
        )}

        {messages.map((m) => {
          const isMine = m.senderId !== counterpartId;
          return (
            <div key={m.id} style={{ display: 'flex', minWidth: 0, justifyContent: isMine ? 'flex-end' : 'flex-start' }}>
              <div style={{
                maxWidth: '75%', minWidth: 0, padding: '9px 14px', borderRadius: isMine ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                background: isMine ? 'var(--brand-dark, #0d1e35)' : 'var(--bg-surface, #ffffff)',
                color: isMine ? 'var(--text-inverse, #fff)' : 'var(--text-primary, #1a1a2e)',
                border: isMine ? 'none' : '1px solid var(--border, #ddd8cf)',
                fontSize: 13.5, lineHeight: 1.5, fontFamily: 'var(--font-body, "DM Sans", sans-serif)',
                boxSizing: 'border-box',
              }}>
                {!isMine && (
                  <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 3, color: 'var(--brand-accent, #b8843a)' }}>
                    {m.senderName}
                  </div>
                )}
                <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.body}</div>
                <div style={{
                  fontSize: 10, marginTop: 4, textAlign: 'right',
                  color: isMine ? 'rgba(255,255,255,0.6)' : 'var(--text-muted, #9c9488)',
                }}>
                  {formatTime(m.createdAt)}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Error banner */}
      {error && (
        <div style={{ padding: '8px 18px', background: 'var(--red-bg, #fdecea)', color: 'var(--red, #c0392b)', fontSize: 12, flexShrink: 0 }}>
          ⚠ {error}
        </div>
      )}

      {/* Composer */}
      <div style={{
        display: 'flex', gap: 8, padding: '12px 14px',
        borderTop: '1px solid var(--border, #ddd8cf)',
        background: 'var(--bg-surface, #ffffff)', flexShrink: 0,
      }}>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder="Type a message…"
          aria-label="Type a message"
          style={{
            flex: 1, resize: 'none', borderRadius: 20,
            border: '1.5px solid var(--border, #ddd8cf)', padding: '9px 16px',
            fontSize: 13.5, fontFamily: 'var(--font-body, "DM Sans", sans-serif)',
            outline: 'none', maxHeight: 100, overflowY: 'auto',
            background: 'var(--bg-subtle, #f7f4ef)', color: 'var(--text-primary, #1a1a2e)',
          }}
        />
        <button
          type="button"
          onClick={handleSend}
          disabled={!input.trim() || sending}
          aria-label="Send message"
          style={{
            width: 40, height: 40, borderRadius: '50%', border: 'none', flexShrink: 0,
            background: !input.trim() || sending ? 'var(--bg-subtle, #e8e4dc)' : 'var(--brand-accent, #b8843a)',
            color: !input.trim() || sending ? 'var(--text-muted, #9c9488)' : '#fff',
            cursor: !input.trim() || sending ? 'not-allowed' : 'pointer',
            fontSize: 16,
          }}
        >
          {sending ? '⏳' : '➤'}
        </button>
      </div>
    </div>
  );
}
