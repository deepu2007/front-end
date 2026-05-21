// src/components/features/chat/QuickReplyChip.jsx
// UPDATED: gold accent colors matching Previu brand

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
            border: '1.5px solid #e8d0aa',           // gold border
            background: disabled ? '#f5f3ef' : '#f5ede0',  // gold light bg
            color: disabled ? '#9c9488' : '#7a5520',       // gold text
            fontSize: compact ? 12 : 13,
            fontWeight: 500,
            cursor: disabled ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s ease',
            whiteSpace: 'nowrap',
            fontFamily: 'inherit',
          }}
          onMouseEnter={e => {
            if (!disabled) {
              e.currentTarget.style.background   = '#eddbb8';
              e.currentTarget.style.borderColor  = '#b8843a';
              e.currentTarget.style.color        = '#5a3d10';
            }
          }}
          onMouseLeave={e => {
            if (!disabled) {
              e.currentTarget.style.background   = '#f5ede0';
              e.currentTarget.style.borderColor  = '#e8d0aa';
              e.currentTarget.style.color        = '#7a5520';
            }
          }}
        >
          {s.label}
        </button>
      ))}
    </div>
  );
}
