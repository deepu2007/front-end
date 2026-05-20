// src/components/features/chat/MessageBubble.jsx
// Redesigned: assistant avatar, timestamps, better bubble styling,
// professional spacing matching reference screenshot

import React from 'react';
import ToolStatusCard from './ToolStatusCard';

const C = {
  green:        '#1a7a3c',
  greenLight:   '#e8f5ec',
  greenBorder:  '#b7dfc4',
  white:        '#ffffff',
  gray100:      '#f0f2f5',
  gray200:      '#e4e6ea',
  gray400:      '#9ca3af',
  textPrimary:  '#1a1a2e',
  textMuted:    '#6b7280',
  userBubble:   '#1a7a3c',
  assistBubble: '#ffffff',
};

const TOOL_LABELS = {
  book_appointment: { emoji: '📅', label: 'Checking appointments' },
  order_lab_test:   { emoji: '🧪', label: 'Looking up lab tests' },
  update_profile:   { emoji: '👤', label: 'Updating your profile' },
};

function AssistantAvatar({ size = 32 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: C.greenLight,
      border: `2px solid ${C.greenBorder}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.45, flexShrink: 0, alignSelf: 'flex-end',
    }}>
      🩺
    </div>
  );
}

export default function MessageBubble({ message, timestamp, compact }) {
  const { role, text, streaming, toolStatuses = [], error } = message;
  const isUser   = role === 'user';
  const avatarSz = compact ? 28 : 32;

  return (
    <div style={{
      display: 'flex',
      flexDirection: isUser ? 'row-reverse' : 'row',
      alignItems: 'flex-end',
      gap: 8,
      marginBottom: compact ? 10 : 14,
      animation: 'slide-up 0.18s ease',
    }}>

      {/* Assistant avatar */}
      {!isUser && <AssistantAvatar size={avatarSz} />}

      {/* Column: tool cards + bubble + timestamp */}
      <div style={{
        display: 'flex', flexDirection: 'column',
        alignItems: isUser ? 'flex-end' : 'flex-start',
        maxWidth: compact ? '82%' : '75%',
        gap: 4,
      }}>

        {/* Tool status cards */}
        {!isUser && toolStatuses.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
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
            padding: compact ? '9px 13px' : '11px 15px',
            borderRadius: isUser
              ? '18px 18px 4px 18px'
              : '18px 18px 18px 4px',
            background: isUser ? C.userBubble : C.assistBubble,
            color: isUser ? C.white : C.textPrimary,
            fontSize: compact ? 13 : 14,
            lineHeight: 1.65,
            boxShadow: isUser
              ? '0 1px 6px rgba(26,122,60,0.25)'
              : '0 1px 3px rgba(0,0,0,0.08)',
            border: isUser ? 'none' : `1px solid ${C.gray200}`,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            ...(error ? { borderColor: '#fca5a5', background: '#fff5f5' } : {}),
          }}>
            {text}
            {streaming && (
              <span style={{
                display: 'inline-block', width: 7, height: 13,
                background: isUser ? 'rgba(255,255,255,0.7)' : C.green,
                borderRadius: 1, marginLeft: 3, verticalAlign: 'middle',
                animation: 'cursor-blink 0.9s step-end infinite',
              }} />
            )}
          </div>
        )}

        {/* Timestamp */}
        {timestamp && !streaming && (
          <span style={{
            fontSize: 10, color: C.textMuted,
            marginTop: 1,
            paddingLeft: isUser ? 0 : 2,
            paddingRight: isUser ? 2 : 0,
          }}>
            {timestamp}
          </span>
        )}
      </div>

      {/* Spacer for user side (no avatar) */}
      {isUser && <div style={{ width: avatarSz, flexShrink: 0 }} />}
    </div>
  );
}
