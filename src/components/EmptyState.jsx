// src/components/EmptyState.jsx
//
// Replaces bare "No X yet" text across the doctor portal.
// Props:
//   icon     — emoji or SVG (string)
//   title    — what's missing
//   message  — why it's empty + what to do
//   action   — optional { label, onClick } for a CTA button

import React from 'react';

export default function EmptyState({ icon = '📭', title, message, action }) {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: 10,
      padding: '48px 24px',
      textAlign: 'center',
      fontFamily: "'DM Sans', sans-serif",
    }}>
      <div style={{ fontSize: 36, lineHeight: 1, opacity: 0.7 }}
        aria-hidden="true">
        {icon}
      </div>
      {title && (
        <div style={{
          fontFamily: "'Playfair Display', serif",
          fontSize: 17,
          fontWeight: 500,
          color: 'var(--dp-navy, #0d1e35)',
          marginTop: 4,
        }}>
          {title}
        </div>
      )}
      {message && (
        <p style={{
          fontSize: 13,
          color: 'var(--dp-muted, #6b7280)',
          maxWidth: 320,
          lineHeight: 1.6,
          margin: 0,
        }}>
          {message}
        </p>
      )}
      {action && (
        <button
          onClick={action.onClick}
          style={{
            marginTop: 6,
            background: 'var(--dp-navy, #0d1e35)',
            color: '#fff',
            border: 'none',
            borderRadius: 8,
            padding: '8px 18px',
            fontSize: 13,
            fontWeight: 500,
            cursor: 'pointer',
            fontFamily: "'DM Sans', sans-serif",
          }}
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
