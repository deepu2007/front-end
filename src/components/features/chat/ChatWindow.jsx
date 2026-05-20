// src/components/features/chat/ChatWindow.jsx
// UPDATED: accepts optional onClose prop (used by ChatWidget floating panel)
// and compact prop (reduces header padding when embedded in widget).

import React, { useEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';
import QuickReplyChip from './QuickReplyChip';

export default function ChatWindow({ displayMessages, isLoading, onSend, onClear, patient, onClose, compact }) {
  const [input, setInput] = useState('');
  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const isEmpty = displayMessages.length === 0;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [displayMessages]);

  function handleSend() {
    const trimmed = input.trim();
    if (!trimmed || isLoading) return;
    onSend(trimmed);
    setInput('');
    textareaRef.current?.focus();
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      background: '#ffffff', fontFamily: "'DM Sans', var(--font-body, system-ui)",
    }}>

      {/* ── Header ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: compact ? '12px 14px' : '16px 20px',
        borderBottom: '1px solid #e8edf4',
        background: '#fafbff',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: compact ? 30 : 36, height: compact ? 30 : 36,
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #1a7a3c, #0f5a2a)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: compact ? 14 : 18, flexShrink: 0,
          }}>
            🩺
          </div>
          <div>
            <div style={{ fontWeight: 600, fontSize: compact ? 13 : 15, color: '#1a1a2e' }}>
              Previu Assistant
            </div>
            {patient && (
              <div style={{ fontSize: 11, color: '#5f7a99' }}>
                Hi {patient.firstName}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          <button
            onClick={onClear}
            title="Clear chat"
            style={{
              background: 'none', border: 'none', color: '#94a3b8',
              cursor: 'pointer', fontSize: 12, padding: '4px 8px', borderRadius: 6,
            }}
          >
            Clear
          </button>
          {/* Close button — only shown inside ChatWidget floating panel */}
          {onClose && (
            <button
              onClick={onClose}
              title="Close"
              style={{
                background: 'none', border: 'none', color: '#94a3b8',
                cursor: 'pointer', fontSize: 16, padding: '4px 8px', borderRadius: 6,
                lineHeight: 1,
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ── Message list ── */}
      <div style={{
        flex: 1, overflowY: 'auto', padding: compact ? '12px' : '20px',
        display: 'flex', flexDirection: 'column',
      }}>
        {isEmpty && (
          <div style={{
            margin: 'auto', textAlign: 'center', color: '#94a3b8', maxWidth: 280,
          }}>
            <div style={{ fontSize: 32, marginBottom: 10 }}>🩺</div>
            <div style={{ fontWeight: 600, color: '#475569', marginBottom: 4, fontSize: 14 }}>
              How can I help you today?
            </div>
            <div style={{ fontSize: 12, lineHeight: 1.6 }}>
              Book appointments, order lab tests, or update your details.
            </div>
          </div>
        )}

        {displayMessages.map((msg, i) => (
          <MessageBubble key={i} message={msg} />
        ))}

        <div ref={bottomRef} />
      </div>

      {/* ── Quick replies (only when empty) ── */}
      {isEmpty && (
        <div style={{ padding: compact ? '0 12px' : '0 20px' }}>
          <QuickReplyChip onSelect={onSend} disabled={isLoading} compact={compact} />
        </div>
      )}

      {/* ── Input row ── */}
      <div style={{
        padding: compact ? '8px 10px' : '12px 16px',
        borderTop: '1px solid #e8edf4',
        background: '#fafbff',
        display: 'flex', gap: 8, alignItems: 'flex-end', flexShrink: 0,
      }}>
        <textarea
          ref={textareaRef}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          disabled={isLoading}
          placeholder="Type a message…"
          style={{
            flex: 1, resize: 'none',
            border: '1.5px solid #d1ddf4', borderRadius: 10,
            padding: compact ? '8px 10px' : '10px 14px',
            fontSize: compact ? 13 : 15,
            fontFamily: 'inherit', outline: 'none',
            background: '#ffffff', color: '#1a1a2e',
            lineHeight: 1.5, maxHeight: 90, overflowY: 'auto',
            transition: 'border-color 0.2s',
          }}
          onFocus={e => (e.target.style.borderColor = '#1a7a3c')}
          onBlur={e => (e.target.style.borderColor = '#d1ddf4')}
        />
        <button
          onClick={handleSend}
          disabled={!input.trim() || isLoading}
          style={{
            width: 36, height: 36, borderRadius: '50%', border: 'none',
            background: !input.trim() || isLoading
              ? '#e2e8f0'
              : 'linear-gradient(135deg, #1a7a3c 0%, #0f5a2a 100%)',
            color: !input.trim() || isLoading ? '#94a3b8' : '#fff',
            cursor: !input.trim() || isLoading ? 'not-allowed' : 'pointer',
            fontSize: 16, display: 'flex', alignItems: 'center',
            justifyContent: 'center', flexShrink: 0,
            transition: 'all 0.2s',
            boxShadow: !input.trim() || isLoading ? 'none' : '0 2px 8px rgba(26,122,60,0.35)',
          }}
          aria-label="Send"
        >
          {isLoading
            ? <span style={{
                width: 14, height: 14,
                border: '2px solid #94a3b8', borderTopColor: 'transparent',
                borderRadius: '50%', display: 'inline-block',
                animation: 'spin 0.7s linear infinite',
              }} />
            : '↑'}
        </button>
      </div>

      <style>{`
        @keyframes cursor-blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes dot-bounce { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-4px)} }
        @keyframes spin { to{transform:rotate(360deg)} }
      `}</style>
    </div>
  );
}
