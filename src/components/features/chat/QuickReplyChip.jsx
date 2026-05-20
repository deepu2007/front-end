// src/components/features/chat/QuickReplyChip.jsx
import React from 'react';

const SUGGESTIONS = [
  { label: '📅 Book an appointment', text: 'I'd like to book an appointment with a doctor.' },
  { label: '🧪 Order a lab test',    text: 'I want to order a lab test.' },
  { label: '👤 Update my profile',   text: 'I need to update my contact details.' },
  { label: '📋 My appointments',     text: 'Can you show me my upcoming appointments?' },
];

export default function QuickReplyChip({ onSelect, disabled }) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '8px',
        padding: '4px 0 12px',
      }}
    >
      {SUGGESTIONS.map((s) => (
        <button
          key={s.text}
          onClick={() => onSelect(s.text)}
          disabled={disabled}
          style={{
            padding: '8px 14px',
            borderRadius: '20px',
            border: '1.5px solid #bdd0fb',
            background: disabled ? '#f8f9fa' : '#e8f0fe',
            color: disabled ? '#aaa' : '#1a47a0',
            fontSize: '13px',
            fontWeight: 500,
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            whiteSpace: 'nowrap',
          }}
          onMouseEnter={(e) => {
            if (!disabled) {
              e.currentTarget.style.background = '#d2e3fc';
              e.currentTarget.style.borderColor = '#1a6cf0';
            }
          }}
          onMouseLeave={(e) => {
            if (!disabled) {
              e.currentTarget.style.background = '#e8f0fe';
              e.currentTarget.style.borderColor = '#bdd0fb';
            }
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
