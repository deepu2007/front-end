import React, { useState, useCallback, useRef, useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import NotificationBell from './NotificationBell';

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
  { to: '/doctor/analytics',     icon: '📊', label: 'Analytics',      section: null,       doctorOnly: true },

  // ── Team Chat (Navigator↔Doctor) — one nav item, two routes ─────────────
  { to: '/team-chat',        icon: '💬', label: 'Team Chat', section: null, hideForDoctor: true },
  { to: '/doctor/team-chat', icon: '💬', label: 'Team Chat', section: null, doctorOnly: true },

  // ── Patient Messages (Patient↔Navigator / Patient↔Doctor inbox) ─────────
  // 18 Jul 2026: added after a real gap — a patient-initiated conversation
  // was only discoverable by already being on that exact patient's own
  // page. This is the "did a patient message me" surface.
  { to: '/patient-messages',        icon: '📨', label: 'Patient Messages', section: null, hideForDoctor: true },
  { to: '/doctor/patient-messages', icon: '📨', label: 'Patient Messages', section: null, doctorOnly: true },

  // ── Shared ───────────────────────────────────────────────────────────────
  { to: '/settings', icon: '⚙️', label: 'Settings', section: null },
];

// Bottom tab items for doctor mobile — kept minimal (3 items max per HIG)
const DOCTOR_BOTTOM_TABS = [
  { to: '/doctor/patients',     icon: '👥', label: 'Patients'     },
  { to: '/doctor/appointments', icon: '📅', label: 'Appointments' },
  { to: '/doctor/analytics',    icon: '📊', label: 'Analytics'    },
  { to: '/settings',            icon: '⚙️', label: 'Settings'     },
];

function PreviuLogo({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none"
      xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      {/* Rounded square background — blue/purple gradient matching Figma */}
      <rect width="40" height="40" rx="10" fill="url(#logo-bg)"/>
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="var(--brand-logo-from, #5b6ef5)"/>
          <stop offset="100%" stopColor="var(--brand-logo-to, #8b5cf6)"/>
        </linearGradient>
      </defs>
      {/* Waveform / pulse line matching Figma icon */}
      <polyline
        points="5,20 10,20 13,12 16,28 19,14 22,26 25,18 28,22 31,20 35,20"
        stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

// ── Avatar dropdown — correct logout UX ──────────────────────────────────────
// Best practice: avatar opens a dropdown with the user's name + role displayed,
// then a labelled "Sign out" action. Clicking the avatar directly without
// a confirmation is a common source of accidental logouts.
function AvatarMenu({ user, logout }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const initials = user
    ? (user.firstName?.[0] || '') + (user.lastName?.[0] || '') || user.name?.split(' ').map(n => n[0]).join('').slice(0, 2)
    : 'NA';

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    function handleKey(e) { if (e.key === 'Escape') setOpen(false); }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [open]);

  const handleLogout = () => {
    setOpen(false);
    logout();
  };

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        className="topbar-avatar"
        onClick={() => setOpen(o => !o)}
        aria-label="Account menu"
        aria-expanded={open}
        aria-haspopup="true"
        title={`${user?.name} · ${user?.role || 'Navigator'}`}
      >
        {initials.toUpperCase()}
      </button>

      {open && (
        <div style={{
          position: 'absolute', top: 'calc(100% + 8px)', right: 0,
          background: 'var(--bg-surface)', border: '1px solid var(--border)',
          borderRadius: 10, minWidth: 200,
          boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
          zIndex: 200, overflow: 'hidden',
        }}>
          {/* User identity */}
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid var(--bg-canvas)',
            background: 'var(--bg-subtle)',
          }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>
              {user?.name || user?.email}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
              {user?.role === 'DOCTOR' ? 'Doctor' :
               user?.role === 'ADMIN' ? 'Admin' : 'Health Navigator'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
              {user?.email}
            </div>
          </div>

          {/* Settings link */}
          <NavLink
            to="/settings"
            onClick={() => setOpen(false)}
            style={{ display: 'flex', alignItems: 'center', gap: 10,
              padding: '11px 16px', fontSize: 13, color: 'var(--text-primary)',
              textDecoration: 'none', transition: 'background .12s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-subtle)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <span style={{ fontSize: 16 }}>⚙️</span> Settings
          </NavLink>

          <div style={{ height: 1, background: 'var(--bg-canvas)' }} />

          {/* Sign out — clearly labelled, gold left accent on hover */}
          <button
            onClick={handleLogout}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              width: '100%', padding: '11px 16px', fontSize: 13,
              color: 'var(--red)', background: 'none', border: 'none',
              cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
              textAlign: 'left', transition: 'background .12s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = 'var(--red-bg)'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <span style={{ fontSize: 16 }}>🚪</span> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export function Topbar({ breadcrumbs = [], onMenuToggle, isDoctor = false }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <header className="topbar">
      {/* Hamburger — hidden for doctor on mobile (they use bottom tabs instead) */}
      {!isDoctor && (
        <button
          className="hamburger-btn"
          onClick={onMenuToggle}
          aria-label="Toggle navigation menu"
          type="button"
        >
          ☰
        </button>
      )}
      {/* On desktop, doctors get a hamburger too since sidebar is always visible */}
      {isDoctor && (
        <button
          className="hamburger-btn hamburger-btn--desktop-only"
          onClick={onMenuToggle}
          aria-label="Toggle navigation menu"
          type="button"
        >
          ☰
        </button>
      )}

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
        {/* DEF-027: was `<button className="topbar-icon-btn" title="Notifications">🔔</button>`
            — no handler, no data, no panel, in all three portals. Role drives
            which sources the bell polls and where each item links to; see
            useNotifications. */}
        <NotificationBell role={user?.role === 'DOCTOR' ? 'DOCTOR' : 'NAVIGATOR'} />
        <button className="topbar-icon-btn" title="Help">❓</button>
        {/* Avatar with dropdown — replaces naked onClick logout */}
        <AvatarMenu user={user} logout={logout} />
      </div>
    </header>
  );
}

export function Sidebar({ isOpen, onClose }) {
  const { user, logout } = useAuth();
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

      {/* User card + sign out — Figma design shows avatar card with name/role at bottom */}
      <div style={{ marginTop: 'auto', borderTop: '1px solid rgba(255,255,255,0.07)', paddingTop: 12 }}>
        {/* Doctor / navigator identity card */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          padding: '8px 12px', marginBottom: 4,
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: '50%',
            background: 'linear-gradient(135deg, #1a9e75, #0d6efd)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 600, color: '#fff', flexShrink: 0,
          }}>
            {(user?.name || user?.email || 'U').charAt(0).toUpperCase()}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{
              fontSize: 13, fontWeight: 500, color: '#fff',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }}>
              {user?.name || user?.email || 'User'}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.45)' }}>
              {user?.role === 'DOCTOR' ? (user?.specialization || 'Doctor')
                : user?.role === 'ADMIN' ? 'Admin'
                : 'Health Navigator'}
            </div>
          </div>
        </div>
        <button
          onClick={logout}
          className="nav-item"
          style={{ width: '100%', background: 'none', border: 'none', cursor: 'pointer',
            textAlign: 'left', color: 'rgba(255,100,100,0.7)', fontFamily: 'inherit' }}
        >
          <span className="nav-icon">🚪</span>
          Sign out
        </button>
      </div>
    </aside>
  );
}

// ── Doctor bottom tab bar — mobile only (<768px) ──────────────────────────────
// Shown instead of sidebar for DOCTOR role on mobile.
// Logout lives here as a visible icon, not buried in a hamburger.
export function DoctorBottomTabBar() {
  const { logout } = useAuth();

  return (
    <nav className="doctor-bottom-tabs" aria-label="Doctor navigation">
      {DOCTOR_BOTTOM_TABS.map(tab => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            `doctor-tab-item${isActive ? ' doctor-tab-item--active' : ''}`
          }
        >
          <span className="doctor-tab-icon" aria-hidden="true">{tab.icon}</span>
          <span className="doctor-tab-label">{tab.label}</span>
        </NavLink>
      ))}

      {/* Sign out — always visible in bottom tab bar for doctors.
          Placing it here is consistent with iOS/Android app patterns
          and ensures it's always one tap away without digging into menus. */}
      <button
        className="doctor-tab-item doctor-tab-item--signout"
        onClick={logout}
        aria-label="Sign out"
      >
        <span className="doctor-tab-icon" aria-hidden="true">🚪</span>
        <span className="doctor-tab-label">Sign out</span>
      </button>
    </nav>
  );
}

export function AppShell({ children, breadcrumbs }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user } = useAuth();
  const isDoctor = user?.role === 'DOCTOR';

  const toggleMenu = useCallback(() => setMenuOpen(prev => !prev), []);
  const closeMenu  = useCallback(() => setMenuOpen(false), []);

  return (
    <div className="app-shell">
      <Topbar breadcrumbs={breadcrumbs} onMenuToggle={toggleMenu} isDoctor={isDoctor} />
      <Sidebar isOpen={menuOpen} onClose={closeMenu} />
      {menuOpen && (
        <div className="sidebar-overlay" onClick={closeMenu} aria-hidden="true" />
      )}
      <main className={`main-content${isDoctor ? ' main-content--doctor' : ''}`}>
        {children}
      </main>
      {/* Bottom tab bar — doctors on mobile only */}
      {isDoctor && <DoctorBottomTabBar />}
    </div>
  );
}




