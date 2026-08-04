// src/components/EmptyState.jsx
//
// Replaces bare "No X yet" text across the doctor and subscriber portals.
// Renders via the shared .empty-state/.empty-icon/.empty-title/.empty-desc
// classes (index.css) so it matches the Navigator portal's own empty states
// (e.g. PatientListPage, DashboardPage) instead of a one-off inline style.
// Props:
//   icon     — emoji or SVG (string)
//   title    — what's missing
//   message  — why it's empty + what to do
//   action   — optional { label, onClick } for a CTA button
//   compact  — tighter padding, for empty states inside small summary cards
//              rather than filling a whole page
import React from 'react';

export default function EmptyState({ icon = '📭', title, message, action, compact = false }) {
  return (
    <div className="empty-state" style={compact ? { padding: '20px 12px' } : undefined}>
      <div className="empty-icon" aria-hidden="true" style={compact ? { fontSize: 28, marginBottom: 8 } : undefined}>
        {icon}
      </div>
      {title && <div className="empty-title">{title}</div>}
      {message && <p className="empty-desc">{message}</p>}
      {action && (
        <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
