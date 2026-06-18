// src/components/PatientLayout.js
// Patient-facing AppShell — mirrors Layout.js exactly.
// Same Topbar/Sidebar structure, same CSS classes, same nav pattern.
// Patient nav items: Chat, Appointments, Book Appointment, Lab Tests.

import React, { useState, useCallback } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { usePatient } from '../context/PatientContext';

const PATIENT_NAV = [
  { to: '/patient/chat',              icon: '💬', label: 'Chat Assistant',   section: null     },
  { to: '/patient/timeline',          icon: '📈', label: 'My Health Story',  section: 'Health' },
  { to: '/patient/appointments',      icon: '📅', label: 'My Appointments',  section: 'Health' },
  { to: '/patient/appointments/book', icon: '➕', label: 'Book Appointment', section: null     },
  // Lab Tests merges "My Lab Tests" and "Order Lab Test" — patients don't distinguish these
  { to: '/patient/lab-tests',         icon: '🧪', label: 'Lab Tests',        section: null     },
  { to: '/patient/previu-age',         icon: '🧬', label: 'My Biological Age', section: 'Health' },
  { to: '/patient/care-plan',          icon: '📋', label: 'My Care Plan',      section: 'Health' },
  { to: '/patient/settings',          icon: '⚙️', label: 'Settings',         section: 'Account'},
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

  // Sprint 13: show 'Complete your profile' nudge if patient skipped onboarding
  // and hasn't completed it yet. Disappears once previu_onboarding_complete is set.
  const showProfileNudge =
    localStorage.getItem('previu_onboarding_skipped') === 'true' &&
    !localStorage.getItem('previu_onboarding_complete');

  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`}>
      {PATIENT_NAV.map((item) => {
        const showSection = item.section && item.section !== lastSection;
        if (item.section) lastSection = item.section;

        return (
          <React.Fragment key={item.to}>
            {showSection && (
              <div className="sidebar-section">{item.section}</div>
            )}
            <NavLink
              to={item.to}
              className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
              onClick={onClose}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </NavLink>
          </React.Fragment>
        );
      })}

      {/* Sprint 13: onboarding completion nudge — visible only when skipped */}
      {showProfileNudge && (
        <>
          <div className="sidebar-section">Profile</div>
          <NavLink
            to="/patient/onboarding"
            className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
            onClick={onClose}
            style={{ borderLeft: '3px solid var(--brand-accent)' }}
          >
            <span className="nav-icon">✏️</span>
            Complete your profile
          </NavLink>
        </>
      )}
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


