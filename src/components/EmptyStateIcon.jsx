// src/components/EmptyStateIcon.jsx
//
// The icon set for EmptyState.
//
// WHY SVG AND NOT EMOJI
// ---------------------
// Every empty state in the portal used an emoji: 📋 on My Care Plan, 🗂️ on My
// Documents, 🧬 on My Health Story, 📭 as the EmptyState default. A new patient
// sees all of those in one sitting, because on their first login every page is
// empty, and they do not look like one product:
//
//   - each emoji is a different colour, drawn by a different vendor (Apple,
//     Segoe, Noto), at a different optical weight and a different apparent size
//     for the same font-size;
//   - the palette is navy/gold/cream and the emoji are none of those;
//   - several have no glyph on some Android builds and fall back to tofu.
//
// One 20px stroke set in --brand-accent inside a tinted badge gives the six
// screens a single visual voice, which is the whole of what "consistent" means
// here.
//
// Stroke-only, currentColor, 1.6px — matching a 20px optical grid so the icons
// sit at the same weight as each other. Add sparingly: a shared icon set earns
// its keep by being small enough that every glyph looks related.
import React from 'react';

const ICONS = {
  // My Care Plan — a clipboard of assigned action items.
  clipboard: (
    <>
      <path d="M8 4h4a1 1 0 0 1 1 1v1H7V5a1 1 0 0 1 1-1Z" />
      <path d="M7 6H5.5A1.5 1.5 0 0 0 4 7.5v8A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 14.5 6H13" />
      <path d="M7.5 10.5h5M7.5 13.5h3" />
    </>
  ),
  // Lab Tests — a sample vial. Drawn 5 units wide with a semicircular base: a
  // narrower tube reads as a bare vertical stroke at 20px, which is what the
  // first attempt did.
  vial: (
    <>
      <path d="M6.5 3h7" />
      <path d="M8 3v10a2 2 0 0 0 4 0V3" />
      <path d="M8.1 10.2h3.8" />
    </>
  ),
  // My Documents — a folder of uploads.
  folder: (
    <>
      <path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h2.8a1.5 1.5 0 0 1 1.06.44L10 6.5h5a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 15 16H5a1.5 1.5 0 0 1-1.5-1.5v-8Z" />
    </>
  ),
  // My Health Story — a marker trajectory over time.
  trend: (
    <>
      <path d="M3.5 16.5V4" />
      <path d="M3.5 16.5H17" />
      <path d="M6 13l3-3.5 2.5 2L16 6.5" />
      <circle cx="16" cy="6.5" r="1.2" />
    </>
  ),
  // Care Team — the people looking after this patient.
  people: (
    <>
      <circle cx="8" cy="7.5" r="2.5" />
      <path d="M3.5 16.5c0-2.2 2-4 4.5-4s4.5 1.8 4.5 4" />
      <path d="M13.5 5.6a2.5 2.5 0 0 1 0 4.8" />
      <path d="M14.5 12.9c1.3.5 2.2 1.9 2.2 3.6" />
    </>
  ),
  // My Appointments — a scheduled visit.
  calendar: (
    <>
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5h9A1.5 1.5 0 0 1 16 6.5v8A1.5 1.5 0 0 1 14.5 16h-9A1.5 1.5 0 0 1 4 14.5v-8Z" />
      <path d="M4 8.5h12M7.5 3.5v3M12.5 3.5v3" />
    </>
  ),
  // Fallback, and the shape for "a list with nothing in it".
  inbox: (
    <>
      <path d="M3.5 11.5 6 5.8A1.5 1.5 0 0 1 7.4 5h5.2a1.5 1.5 0 0 1 1.4.8l2.5 5.7" />
      <path d="M3.5 11.5h3.2l.9 1.8h4.8l.9-1.8h3.2v3A1.5 1.5 0 0 1 15 16H5a1.5 1.5 0 0 1-1.5-1.5v-3Z" />
    </>
  ),
};

/** The icon names EmptyState accepts. Anything else is treated as an emoji. */
export const EMPTY_ICON_NAMES = Object.keys(ICONS);

export default function EmptyStateIcon({ name, size = 20 }) {
  const glyph = ICONS[name] || ICONS.inbox;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {glyph}
    </svg>
  );
}
