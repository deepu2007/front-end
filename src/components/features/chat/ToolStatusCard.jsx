// src/components/features/chat/ToolStatusCard.jsx
// Redesigned: cleaner pill style, Previu green theme

import React from 'react';

export default function ToolStatusCard({ toolName, status, labels }) {
  const meta    = labels[toolName] ?? { emoji: '⚙️', label: toolName };
  const running = !status || status === 'running';

  return (
    <div style={{
      display: 'inline-flex', alignItems: 'center', gap: 7,
      padding: '5px 12px',
      borderRadius: 20,
      background: running ? '#e8f5ec' : '#f0fdf4',
      border: `1px solid ${running ? '#b7dfc4' : '#86efac'}`,
      fontSize: 12, fontWeight: 500,
      color: running ? '#166534' : '#15803d',
      width: 'fit-content',
    }}>
      <span style={{ fontSize: 13 }}>{meta.emoji}</span>
      <span>{meta.label}</span>
      {running && (
        <span style={{ display: 'flex', gap: 3, alignItems: 'center', marginLeft: 2 }}>
          {[0, 0.2, 0.4].map((delay, i) => (
            <span key={i} style={{
              width: 4, height: 4, borderRadius: '50%',
              background: '#1a7a3c',
              animation: `dot-bounce 1s ease-in-out ${delay}s infinite`,
            }} />
          ))}
        </span>
      )}
      {status === 'done'  && <span style={{ color: '#15803d' }}>✓</span>}
      {status === 'error' && <span style={{ color: '#dc2626' }}>✗</span>}
    </div>
  );
}
