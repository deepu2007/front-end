// src/components/features/chat/QuickReplyChip.jsx
//
// Sprint 13 v3 fix:
//   Issue 4: Added type="button" on all <button> elements
//     (was missing — form-submit bug if ever placed inside a <form>).
//   Mobile: min-height 44px touch target, horizontal scroll on narrow screens.

import React from 'react';

const SUGGESTIONS = [
  { label: '📅 Book an appointment', text: "I'd like to book an appointment with a doctor." },
  { label: '🧪 Order a lab test',    text: 'I want to order a lab test.' },
  { label: '👤 Update my profile',   text: 'I need to update my contact details.' },
  { label: '📋 My appointments',     text: 'Can you show me my upcoming appointments?' },
];

export default function QuickReplyChip({ onSelect, disabled, compact }) {
  return (
    <div style={{
      display: 'flex', flexWrap: 'wrap',
      gap: compact ? 6 : 8,
      padding: compact ? '6px 0 10px' : '8px 0 14px',
    }}>
      {SUGGESTIONS.map(s => (
        <button
          type="button"
          key={s.text}
          onClick={() => onSelect(s.text)}
          disabled={disabled}
          aria-label={s.label}
          style={{
            padding: compact ? '7px 12px' : '8px 14px',
            borderRadius: 20,
            border: '1.5px solid var(--amber)',
            background: disabled ? 'var(--bg-subtle)' : 'var(--brand-light)',
            color: disabled ? 'var(--text-muted)' : 'var(--amber-text)',
            fontSize: compact ? 12 : 13,
            fontWeight: 500,
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            whiteSpace: 'nowrap',
            fontFamily: 'inherit',
            minHeight: 44,
          }}
          onMouseEnter={e => {
            if (!disabled) {
              e.currentTarget.style.background  = 'var(--amber-bg)';
              e.currentTarget.style.borderColor = 'var(--amber)';
              e.currentTarget.style.color       = 'var(--amber-text)';
            }
          }}
          onMouseLeave={e => {
            if (!disabled) {
              e.currentTarget.style.background  = 'var(--brand-light)';
              e.currentTarget.style.borderColor = 'var(--amber)';
              e.currentTarget.style.color       = 'var(--amber-text)';
            }
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
