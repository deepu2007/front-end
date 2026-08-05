// src/components/PatientLayout.js
// Patient-facing AppShell — mirrors Layout.js exactly.
// Same Topbar/Sidebar structure, same CSS classes, same nav pattern.
//
// IA cleanup (Aug 2026): the sidebar had grown to 13 flat items, several of
// them actions rather than destinations. Trimmed to 9 by:
//   - Book Appointment  → still routes to /patient/appointments/book, now
//     reached via the "+ Book Appointment" button on My Appointments
//   - Upload Report     → still routes to /patient/upload, now reached via
//     the "+ Upload" button on My Documents
//   - My Biological Age → still routes to /patient/previu-age, now reached
//     via the "View full breakdown →" link on My Health Story
//   - My Plan           → folded into Wallet & Billing as a second tab
//     (still routes to /patient/subscription)
// No routes were removed, so no redirects were needed — every dropped nav
// item is still one click away from its new home.

import React, { useState, useCallback } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { usePatient } from '../context/PatientContext';
import NotificationBell from './NotificationBell';

const PATIENT_NAV = [
  { to: '/patient/chat',         icon: '💬', label: 'Chat Assistant',    section: null     },
  { to: '/patient/timeline',     icon: '📈', label: 'My Health Story',   section: 'Health' },
  { to: '/patient/records',      icon: '🗂️', label: 'My Documents',      section: 'Health' },
  // Lab Tests merges "My Lab Tests" and "Order Lab Test" — patients don't distinguish these
  { to: '/patient/lab-tests',    icon: '🧪', label: 'Lab Tests',         section: 'Health' },
  { to: '/patient/care-team',    icon: '🩺', label: 'Care Team',         section: 'Health' },
  { to: '/patient/appointments', icon: '📅', label: 'My Appointments',   section: 'Health' },
  { to: '/patient/care-plan',    icon: '📋', label: 'My Care Plan',      section: 'Health' },
  // Also covers /patient/subscription — that page is now the "Subscription"
  // tab inside Wallet & Billing rather than its own nav item.
  { to: '/patient/wallet', alsoActiveOn: ['/patient/subscription'], icon: '👛', label: 'Wallet & Billing', section: 'Account'},
  { to: '/patient/settings',     icon: '⚙️', label: 'Settings',          section: 'Account'},
];

function PreviuLogo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="pg1" x1="20" y1="10" x2="80" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5dd172"/>
          <stop offset="100%" stopColor="#1a7a3a"/>
        </linearGradient>
        <linearGradient id="pg2" x1="10" y1="10" x2="60" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3db85a"/>
          <stop offset="100%" stopColor="#156b30"/>
        </linearGradient>
      </defs>
      <path d="M20 10 L20 90 L38 90 L38 62 Q55 68 65 58 Q82 48 82 35 Q82 15 62 10 Z" fill="url(#pg2)"/>
      <path d="M38 10 Q80 10 80 35 Q80 55 50 60 L38 58 Z" fill="url(#pg1)" opacity="0.9"/>
      <path d="M44 28 L62 38 L44 48 Z" fill="white"/>
      <path d="M20 10 L38 10 L38 90 L20 90 Z" fill="#156b30" opacity="0.3"/>
    </svg>
  );
}

export function PatientTopbar({ breadcrumbs = [], onMenuToggle }) {
  const { patient, logout } = usePatient();
  const navigate = useNavigate();

  const initials = patient
    ? `${patient.firstName?.[0] ?? ''}${patient.lastName?.[0] ?? ''}`.toUpperCase()
    : 'P';

  return (
    <header className="topbar">
      <button
        className="hamburger-btn"
        onClick={onMenuToggle}
        aria-label="Toggle navigation menu"
        type="button"
      >
        ☰
      </button>

      <div className="topbar-logo">
        <PreviuLogo size={36} />
        <div>
          <div className="wordmark">PREVIU</div>
          <div className="tagline">Patient Portal</div>
        </div>
      </div>

      <nav className="topbar-breadcrumb">
        {breadcrumbs.map((crumb, i) => (
          <React.Fragment key={i}>
            {i > 0 && <span className="crumb-sep">/</span>}
            {i === breadcrumbs.length - 1
              ? <span className="crumb-active">{crumb.label}</span>
              : <span
                  style={{ cursor: 'pointer' }}
                  onClick={() => crumb.to && navigate(crumb.to)}
                >{crumb.label}</span>
            }
          </React.Fragment>
        ))}
      </nav>

      <div className="topbar-actions">
        {/* DEF-027: the patient topbar had NO bell at all — the navigator and
            doctor topbars had a non-functional one. Same component for all
            three; role='PATIENT' polls unread messages plus open urgent care
            plan actions. */}
        <NotificationBell role="PATIENT" patientId={patient?.id} />
        <div
          className="topbar-avatar"
          title={`${patient?.firstName} ${patient?.lastName} · Patient`}
          onClick={logout}
          style={{ cursor: 'pointer' }}
          title="Click to logout"
        >
          {initials}
        </div>
      </div>
    </header>
  );
}

export function PatientSidebar({ isOpen, onClose }) {
  let lastSection = null;
  const location = useLocation();

  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`}>
      {PATIENT_NAV.map((item) => {
        const showSection = item.section && item.section !== lastSection;
        if (item.section) lastSection = item.section;

        const matchesPath = (p) => location.pathname === p || location.pathname.startsWith(`${p}/`);
        const isActive = matchesPath(item.to) || (item.alsoActiveOn || []).some(matchesPath);

        return (
          <React.Fragment key={item.to}>
            {showSection && (
              <div className="sidebar-section">{item.section}</div>
            )}
            <NavLink
              to={item.to}
              className={`nav-item${isActive ? ' active' : ''}`}
              onClick={onClose}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </NavLink>
          </React.Fragment>
        );
      })}
    </aside>
  );
}

export function PatientAppShell({ children, breadcrumbs }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleMenu = useCallback(() => setMenuOpen(prev => !prev), []);
  const closeMenu  = useCallback(() => setMenuOpen(false), []);

  return (
    <div className="app-shell">
      <PatientTopbar breadcrumbs={breadcrumbs} onMenuToggle={toggleMenu} />
      <PatientSidebar isOpen={menuOpen} onClose={closeMenu} />
      {menuOpen && (
        <div className="sidebar-overlay" onClick={closeMenu} aria-hidden="true" />
      )}
      <main className="main-content">
        {children}
      </main>
    </div>
  );
}


