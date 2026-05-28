import React, { useState, useCallback } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  // ── Navigator + Admin only ───────────────────────────────────────────────
  { to: '/dashboard',       icon: '📊', label: 'Dashboard',      section: null,         hideForDoctor: true },
  { to: '/patients',        icon: '👥', label: 'Patients',        section: 'Clinical',   hideForDoctor: true },
  { to: '/appointments',    icon: '📅', label: 'Appointments',    section: null,         hideForDoctor: true },
  { to: '/lab-tests',       icon: '🧪', label: 'Lab Tests',       section: null,         hideForDoctor: true },
  { to: '/records',         icon: '📋', label: 'Health Records',  section: null,         hideForDoctor: true },
  { to: '/doctors',         icon: '🏥', label: 'Doctors',         section: 'Management', hideForDoctor: true },
  { to: '/users',           icon: '👤', label: 'Users',           section: null,         adminOnly: true },

  // ── Doctor only ──────────────────────────────────────────────────────────
  { to: '/doctor/patients',      icon: '👥', label: 'My Patients',    section: 'Clinical', doctorOnly: true },
  { to: '/doctor/appointments',  icon: '📅', label: 'Appointments',   section: null,       doctorOnly: true },
  { to: '/doctor/triage-reports',icon: '📋', label: 'Triage Reports', section: null,       doctorOnly: true },

  // ── Shared ───────────────────────────────────────────────────────────────
  { to: '/settings', icon: '⚙️', label: 'Settings', section: null },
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

export function Topbar({ breadcrumbs = [], onMenuToggle }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = user
    ? user.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'NA';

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
          <div className="tagline">Patient Management</div>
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
        <button className="topbar-icon-btn" title="Notifications">🔔</button>
        <button className="topbar-icon-btn" title="Help">❓</button>
        <div
          className="topbar-avatar"
          title={`${user?.name} · ${user?.role || 'Navigator'}`}
          onClick={logout}
          style={{ cursor: 'pointer' }}
        >
          {initials}
        </div>
      </div>
    </header>
  );
}

export function Sidebar({ isOpen, onClose }) {
  const { user } = useAuth();
  const isAdmin  = user?.role === 'ADMIN';
  const isDoctor = user?.role === 'DOCTOR';
  let lastSection = null;

  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`}>
      {NAV
        .filter(item => {
          if (item.adminOnly    && !isAdmin)  return false;
          if (item.doctorOnly   && !isDoctor) return false;
          if (item.hideForDoctor && isDoctor) return false;
          return true;
        })
        .map((item) => {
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
    </aside>
  );
}

export function AppShell({ children, breadcrumbs }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleMenu = useCallback(() => setMenuOpen(prev => !prev), []);
  const closeMenu  = useCallback(() => setMenuOpen(false), []);

  return (
    <div className="app-shell">
      <Topbar breadcrumbs={breadcrumbs} onMenuToggle={toggleMenu} />
      <Sidebar isOpen={menuOpen} onClose={closeMenu} />
      {menuOpen && (
        <div className="sidebar-overlay" onClick={closeMenu} aria-hidden="true" />
      )}
      <main className="main-content">
        {children}
      </main>
    </div>
  );
}
