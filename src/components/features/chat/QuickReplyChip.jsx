// src/components/features/chat/QuickReplyChip.jsx
// Redesigned: cleaner chips, Previu green theme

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
          key={s.text}
          onClick={() => onSelect(s.text)}
          disabled={disabled}
          style={{
            padding: compact ? '7px 12px' : '8px 14px',
            borderRadius: 20,
            border: '1.5px solid #b7dfc4',
            background: disabled ? '#f8f9fa' : '#e8f5ec',
            color: disabled ? '#9ca3af' : '#166534',
            fontSize: compact ? 12 : 13,
            fontWeight: 500,
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            whiteSpace: 'nowrap',
            fontFamily: 'inherit',
          }}
          onMouseEnter={e => {
            if (!disabled) {
              e.currentTarget.style.background   = '#d1fae5';
              e.currentTarget.style.borderColor  = '#1a7a3c';
              e.currentTarget.style.color        = '#1a7a3c';
            }
          }}
          onMouseLeave={e => {
            if (!disabled) {
              e.currentTarget.style.background   = '#e8f5ec';
              e.currentTarget.style.borderColor  = '#b7dfc4';
              e.currentTarget.style.color        = '#166534';
            }
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
