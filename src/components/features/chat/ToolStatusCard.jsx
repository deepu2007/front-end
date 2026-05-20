// src/components/features/chat/ToolStatusCard.jsx
import React from 'react';

export default function ToolStatusCard({ toolName, status, labels }) {
  const meta = labels[toolName] ?? { emoji: '⚙️', label: toolName };
  const running = status === 'running' || status === undefined;

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 12px',
        borderRadius: '20px',
        background: running ? '#e8f0fe' : '#e6f4ea',
        border: `1px solid ${running ? '#bdd0fb' : '#b7dfbc'}`,
        marginBottom: '6px',
        fontSize: '13px',
        color: running ? '#1a47a0' : '#1a6b2e',
        fontWeight: 500,
      }}
    >
      <span>{meta.emoji}</span>
      <span>{meta.label}</span>
      {running && (
        <span
          style={{
            display: 'flex',
            gap: '3px',
            alignItems: 'center',
          }}
        >
          {[0, 0.2, 0.4].map((delay, i) => (
            <span
              key={i}
              style={{
                width: '5px',
                height: '5px',
                borderRadius: '50%',
                background: '#1a6cf0',
                animation: `dot-bounce 1s ease-in-out ${delay}s infinite`,
              }}
            />
          ))}
        </span>
      )}
      {status === 'done' && <span>✓</span>}
      {status === 'error' && <span style={{ color: '#c0392b' }}>✗</span>}
    </div>
  );
}
