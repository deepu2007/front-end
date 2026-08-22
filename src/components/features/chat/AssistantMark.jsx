// src/components/features/chat/AssistantMark.jsx
// The Previu Assistant's mark — one sparkle, used everywhere the assistant
// speaks or is named.
//
// There used to be two marks for one speaker: a teal sparkle in the chat header
// and the welcome bubble, and a 🩺 stethoscope on every message the same
// assistant sent. A stethoscope also over-claims — this assistant books and
// explains, and its own footer tells the patient to verify anything clinical
// with their care team, so it should not be wearing a clinician's badge.

import React from 'react';

const TEAL       = '#0d9488';
const TEAL_LIGHT = '#ccfbf1';

/** The sparkle glyph on its own — for placing on a coloured ground. */
export function SparkleIcon({ size = 20, color = '#fff' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color} aria-hidden="true">
      <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z" />
    </svg>
  );
}

/**
 * The assistant's avatar: the sparkle in a circle.
 *
 * `solid` is the header treatment — white mark on filled teal, at the one place
 * the assistant is introduced. In the transcript the tinted version is used
 * instead: the same mark, but light enough that a column of them doesn't
 * outweigh what the assistant is actually saying.
 */
export default function AssistantMark({ size = 32, solid = false }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: solid ? TEAL : TEAL_LIGHT,
      border: solid ? 'none' : `1.5px solid ${TEAL_LIGHT}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      flexShrink: 0, alignSelf: 'flex-end',
    }}>
      <SparkleIcon size={Math.round(size * 0.5)} color={solid ? '#fff' : TEAL} />
    </div>
  );
}
