// src/components/doctor/SlideOverDrawer.jsx
//
// Generic right-edge slide-over panel. Built for DoctorTriageView.jsx's
// Documents/Notes icons (20 Jul 2026 UX pass — pulled these two out of the
// main tab bar since they're reference material about the PATIENT, not
// interpretations of THIS triage result, and were competing for tab-bar
// space with the actual clinical tabs). Generic shell, not tied to either
// use case — pass whatever content as children.

import React, { useEffect } from 'react';

export default function SlideOverDrawer({ open, title, icon, onClose, children }) {
  // Close on Escape — standard expectation for any overlay/drawer.
  useEffect(() => {
    if (!open) return;
    function handleKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        display: 'flex', justifyContent: 'flex-end',
      }}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: 'absolute', inset: 0,
          background: 'rgba(13,30,53,0.35)',
        }}
      />

      {/* Panel — full width on mobile, capped on desktop */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative', height: '100%',
          width: 'min(420px, 100vw)',
          background: 'var(--rpt-bg, #f7f4ef)',
          boxShadow: '-8px 0 32px rgba(0,0,0,0.18)',
          display: 'flex', flexDirection: 'column',
          animation: 'rpt-drawer-in 0.2s ease-out',
        }}
      >
        <style>{`
          @keyframes rpt-drawer-in {
            from { transform: translateX(100%); }
            to   { transform: translateX(0); }
          }
        `}</style>

        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px', borderBottom: '1px solid var(--rpt-line, #ddd8cf)',
          background: 'var(--rpt-surface, #fff)', flexShrink: 0,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {icon && <span style={{ fontSize: 18 }}>{icon}</span>}
            <span style={{
              fontFamily: 'var(--rpt-ff)', fontSize: 17,
              color: 'var(--rpt-navy)', fontWeight: 500,
            }}>
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              border: 'none', background: 'none', fontSize: 18,
              cursor: 'pointer', color: 'var(--rpt-ink-3)', padding: 4,
            }}
          >
            ✕
          </button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 20 }}>
          {children}
        </div>
      </div>
    </div>
  );
}
