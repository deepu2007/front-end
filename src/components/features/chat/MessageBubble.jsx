// src/components/features/chat/MessageBubble.jsx
// FIXED: renders \n as proper line breaks using pre-wrap whitespace

import React from 'react';
import ToolStatusCard from './ToolStatusCard';

const TOOL_LABELS = {
  book_appointment: { emoji: '📅', label: 'Checking appointments' },
  order_lab_test:   { emoji: '🧪', label: 'Looking up lab tests' },
  update_profile:   { emoji: '👤', label: 'Updating your profile' },
};

export default function MessageBubble({ message }) {
  const { role, text, streaming, toolStatuses = [] } = message;
  const isUser = role === 'user';

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: isUser ? 'flex-end' : 'flex-start',
      marginBottom: '16px',
      width: '100%',
    }}>
      {/* Tool status cards — shown above assistant text */}
      {!isUser && toolStatuses.length > 0 && (
        <div style={{ marginBottom: '8px', width: '100%', maxWidth: '480px' }}>
          {toolStatuses.map((ts, i) => (
            <ToolStatusCard
              key={`${ts.toolName}-${i}`}
              toolName={ts.toolName}
              status={ts.status}
              labels={TOOL_LABELS}
            />
          ))}
        </div>
      )}

      {/* Bubble */}
      {(text || streaming) && (
        <div style={{
          maxWidth: '75%',
          padding: '12px 16px',
          borderRadius: isUser ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
          background: isUser
            ? 'linear-gradient(135deg, #1a6cf0 0%, #0d4fc4 100%)'
            : '#f0f4ff',
          color: isUser ? '#ffffff' : '#1a1a2e',
          fontSize: '15px',
          lineHeight: '1.6',
          boxShadow: isUser
            ? '0 2px 8px rgba(26,108,240,0.25)'
            : '0 1px 4px rgba(0,0,0,0.08)',
          // FIXED: pre-wrap preserves \n line breaks from Claude's response
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}>
          {text}
          {streaming && (
            <span style={{
              display: 'inline-block',
              width: '8px', height: '14px',
              background: isUser ? 'rgba(255,255,255,0.7)' : '#1a6cf0',
              borderRadius: '1px',
              marginLeft: '3px',
              verticalAlign: 'middle',
              animation: 'cursor-blink 0.9s step-end infinite',
            }} />
          )}
        </div>
      )}

      <style>{`
        @keyframes cursor-blink {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0; }
        }
      `}</style>
    </div>
  );
}
