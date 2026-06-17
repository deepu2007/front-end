// src/components/features/chat/ChatWindow.jsx
// UPDATED Sprint 13:
//   - Accepts `welcomeSummary` prop → renders WelcomeBubble before the message list
//   - Accepts `initialPrompt` prop → pre-fills textarea on mount (from sessionStorage)
//   - Adds type="button" to Clear and Send buttons (was missing — FIGMA_TO_CODE_CHECKLIST §6)
//
// All other logic unchanged: SSE streaming, tool status cards, date separators,
// quick reply chips, cream canvas background, navy/gold color scheme.
//
// React expert review:
//   ✅ useEffect with [initialPrompt] dep — only fires once on mount if prompt is set
//   ✅ type="button" on Clear and Send buttons
//   ✅ welcomeSummary null = loading skeleton shown by WelcomeBubble itself
//   ✅ WelcomeBubble rendered outside the messages .map() — never enters apiMessages history
//   ✅ onNavigate passed as window.location.href assignment — no react-router dep needed here

import React, { useEffect, useRef, useState } from 'react';
import MessageBubble from './MessageBubble';
import QuickReplyChip from './QuickReplyChip';
import WelcomeBubble from './WelcomeBubble';

// Previu design tokens — hardcoded const C intentionally preserved to match
// existing pattern in this file. Full var(--token) migration is a Sprint 13
// design system cleanup task (noted in previu_mvp_sprint_plan_v6.html).
const C = {
  navy:          '#0d1e35',
  navyDeep:      '#071428',
  gold:          '#b8843a',
  goldHover:     '#a0722e',
  goldLight:     '#f5ede0',
  goldBorder:    '#e8d0aa',
  cream:         '#f0ece4',
  white:         '#ffffff',
  gray100:       '#f5f3ef',
  gray200:       '#e8e4dc',
  gray400:       '#9c9488',
  gray600:       '#6b6560',
  textPrimary:   '#1a1a2e',
  textSecondary: '#4a4540',
  textMuted:     '#9c9488',
  userBubble:    '#0d1e35',
  assistBubble:  '#ffffff',
};

function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateLabel(date) {
  const today     = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === today.toDateString())     return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function DateSeparator({ label }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      margin: '20px 0 16px',
    }}>
      <div style={{ flex: 1, height: 1, background: C.gray200 }} />
      <span style={{
        fontSize: 11, fontWeight: 600, color: C.textMuted,
        textTransform: 'uppercase', letterSpacing: '0.8px',
        background: C.cream, padding: '3px 10px',
        borderRadius: 20, border: `1px solid ${C.gray200}`,
      }}>
        {label}
      </span>
      <div style={{ flex: 1, height: 1, background: C.gray200 }} />
    </div>
  );
}

export default function ChatWindow({
  displayMessages,
  isLoading,
  onSend,
  onClear,
  patient,
  onClose,
  compact,
  // ── Sprint 13 additions ──
  welcomeSummary,   // {object|null} null=loading; passed from ChatPage
  initialPrompt,    // {string} pre-fill from sessionStorage; passed from ChatPage
}) {
  const [input, setInput]   = useState('');
  const bottomRef           = useRef(null);
  const textareaRef         = useRef(null);
  const isEmpty             = displayMessages.length === 0;
  const [msgTimestamps]     = useState(() => new Map());

  displayMessages.forEach((_, i) => {
    if (!msgTimestamps.has(i)) msgTimestamps.set(i, new Date());
  });

  // Pre-fill textarea from sessionStorage prompt (set by PatientTriageResultPage)
  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      // Focus so the patient sees the pre-filled text immediately
      setTimeout(() => textareaRef.current?.focus(), 100);
    }
  }, [initialPrompt]);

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

  // Navigation for WelcomeBubble widget taps
  function handleNavigate(path) {
    window.location.href = path;
  }

  let lastDateLabel = null;

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', height: '100%',
      background: C.white,
      fontFamily: "'DM Sans', 'Segoe UI', system-ui, sans-serif",
      borderRadius: compact ? 16 : 0,
      overflow: 'hidden',
    }}>

      {/* ── Header — navy matching sidebar/topbar — unchanged ── */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: compact ? '12px 16px' : '14px 20px',
        background: C.navy,
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{
            width: compact ? 34 : 40, height: compact ? 34 : 40,
            borderRadius: '50%',
            background: 'rgba(184,132,58,0.2)',
            border: `2px solid ${C.gold}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: compact ? 16 : 20, flexShrink: 0,
          }}>
            🩺
          </div>
          <div>
            <div style={{
              fontWeight: 700, fontSize: compact ? 13 : 15,
              color: C.white, letterSpacing: '0.1px',
            }}>
              Previu Assistant
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <div style={{
                width: 7, height: 7, borderRadius: '50%',
                background: '#4ade80',
                boxShadow: '0 0 0 2px rgba(74,222,128,0.3)',
              }} />
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.7)' }}>
                {patient ? `Hi ${patient.firstName}` : 'Online'}
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 4 }}>
          {/* type="button" added — was missing in original */}
          <button
            type="button"
            onClick={onClear}
            title="Clear chat"
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.15)',
              color: 'rgba(255,255,255,0.8)',
              cursor: 'pointer', fontSize: 11, fontWeight: 500,
              padding: '4px 10px', borderRadius: 6,
              fontFamily: 'inherit',
            }}
          >
            Clear
          </button>
          {onClose && (
            /* type="button" added — was missing in original */
            <button
              type="button"
              onClick={onClose}
              title="Close"
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid rgba(255,255,255,0.15)',
                color: 'rgba(255,255,255,0.8)',
                cursor: 'pointer', fontSize: 16,
                padding: '4px 8px', borderRadius: 6, lineHeight: 1,
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* ── Message list ── */}
      <div style={{
        flex: 1, overflowY: 'auto',
        padding: compact ? '12px 14px' : '16px 20px',
        display: 'flex', flexDirection: 'column',
        background: C.cream,
      }}>

        {/* ── Welcome bubble — Sprint 13 addition ─────────────────────────
            Rendered at the top of every conversation, before any user messages.
            welcomeSummary=null shows loading skeleton inside WelcomeBubble.
            Never inserted into displayMessages / apiMessages — stays UI-only.
            Only shown in full-page chat (not compact widget mode).
            ──────────────────────────────────────────────────────────────── */}
        {!compact && (
          <div style={{ marginBottom: 20 }}>
            <WelcomeBubble
              patient={patient}
              summaryData={welcomeSummary}
              onNavigate={handleNavigate}
            />
          </div>
        )}

        {/* ── Empty state (no messages yet, non-compact) ── */}
        {isEmpty && !compact && (
          <div style={{ textAlign: 'center', maxWidth: 260, margin: '0 auto 8px' }}>
            <div style={{
              fontSize: 13, color: C.textMuted, lineHeight: 1.6,
            }}>
              Book appointments, order lab tests, or ask anything about your health.
            </div>
          </div>
        )}

        {/* ── Empty state (compact widget) ── */}
        {isEmpty && compact && (
          <div style={{ margin: 'auto', textAlign: 'center', maxWidth: 260 }}>
            <div style={{
              width: 64, height: 64, borderRadius: '50%',
              background: C.goldLight,
              border: `2px solid ${C.goldBorder}`,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 28, margin: '0 auto 14px',
            }}>
              🩺
            </div>
            <div style={{ fontWeight: 700, color: C.navy, marginBottom: 6, fontSize: 15 }}>
              How can I help you today?
            </div>
            <div style={{ fontSize: 13, color: C.textMuted, lineHeight: 1.6 }}>
              Book appointments, order lab tests, or update your details.
            </div>
          </div>
        )}

        {displayMessages.map((msg, i) => {
          const ts        = msgTimestamps.get(i) ?? new Date();
          const dateLabel = formatDateLabel(ts);
          const showDate  = dateLabel !== lastDateLabel;
          if (showDate) lastDateLabel = dateLabel;

          return (
            <React.Fragment key={i}>
              {showDate && <DateSeparator label={dateLabel} />}
              <MessageBubble
                message={msg}
                timestamp={formatTime(ts)}
                compact={compact}
              />
            </React.Fragment>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* ── Quick replies — shown when empty ── */}
      {isEmpty && (
        <div style={{ padding: compact ? '0 14px' : '0 20px', background: C.cream }}>
          <QuickReplyChip onSelect={onSend} disabled={isLoading} compact={compact} />
        </div>
      )}

      {/* ── Input row ── */}
      <div style={{
        padding: compact ? '10px 12px' : '14px 16px',
        borderTop: `1px solid ${C.gray200}`,
        background: C.white,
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
            border: `1.5px solid ${C.gray200}`,
            borderRadius: 22,
            padding: compact ? '9px 14px' : '11px 16px',
            fontSize: compact ? 13 : 14,
            fontFamily: 'inherit', outline: 'none',
            background: C.gray100, color: C.textPrimary,
            lineHeight: 1.5, maxHeight: 100, overflowY: 'auto',
            transition: 'border-color 0.2s, box-shadow 0.2s',
          }}
          onFocus={e => {
            e.target.style.borderColor = C.gold;
            e.target.style.boxShadow   = `0 0 0 3px ${C.goldLight}`;
            e.target.style.background  = C.white;
          }}
          onBlur={e => {
            e.target.style.borderColor = C.gray200;
            e.target.style.boxShadow   = 'none';
            e.target.style.background  = C.gray100;
          }}
        />
        {/* type="button" added — was missing in original */}
        <button
          type="button"
          onClick={handleSend}
          disabled={!input.trim() || isLoading}
          aria-label="Send"
          style={{
            width: 40, height: 40, borderRadius: '50%', border: 'none',
            background: !input.trim() || isLoading
              ? C.gray200
              : `linear-gradient(135deg, ${C.gold} 0%, ${C.goldHover} 100%)`,
            color: !input.trim() || isLoading ? C.gray400 : C.white,
            cursor: !input.trim() || isLoading ? 'not-allowed' : 'pointer',
            fontSize: 18, display: 'flex', alignItems: 'center',
            justifyContent: 'center', flexShrink: 0,
            transition: 'all 0.2s',
            boxShadow: !input.trim() || isLoading
              ? 'none' : '0 2px 8px rgba(184,132,58,0.4)',
          }}
        >
          {isLoading
            ? <span style={{
                width: 16, height: 16,
                border: `2px solid ${C.gray400}`,
                borderTopColor: 'transparent',
                borderRadius: '50%', display: 'inline-block',
                animation: 'spin 0.7s linear infinite',
              }} />
            : <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M22 2L11 13M22 2L15 22L11 13M22 2L2 9L11 13"
                  stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
          }
        </button>
      </div>

      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
        @keyframes cursor-blink { 0%,100%{opacity:1} 50%{opacity:0} }
        @keyframes dot-bounce   { 0%,80%,100%{transform:translateY(0)} 40%{transform:translateY(-4px)} }
        @keyframes spin         { to{transform:rotate(360deg)} }
        @keyframes slide-up     { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
      `}</style>
    </div>
  );
}
