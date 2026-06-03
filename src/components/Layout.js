import React, { useState, useCallback, useRef, useEffect } from 'react';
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
  { to: '/doctor/analytics',     icon: '📊', label: 'Analytics',      section: null,       doctorOnly: true },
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
          background: '#fff', border: '1px solid #e5e1d8',
          borderRadius: 10, minWidth: 200,
          boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
          zIndex: 200, overflow: 'hidden',
        }}>
          {/* User identity */}
          <div style={{
            padding: '12px 16px',
            borderBottom: '1px solid #f0ece4',
            background: '#faf8f4',
          }}>
            <div style={{ fontWeight: 600, fontSize: 13, color: '#0d1e35' }}>
              {user?.name || user?.email}
            </div>
            <div style={{ fontSize: 11, color: '#8b8070', marginTop: 2 }}>
              {user?.role === 'DOCTOR' ? 'Doctor' :
               user?.role === 'ADMIN' ? 'Admin' : 'Health Navigator'}
            </div>
            <div style={{ fontSize: 11, color: '#b8a898', marginTop: 1 }}>
              {user?.email}
            </div>
          </div>

          {/* Settings link */}
          <NavLink
            to="/settings"
            onClick={() => setOpen(false)}
            style={{ display: 'flex', alignItems: 'center', gap: 10,
              padding: '11px 16px', fontSize: 13, color: '#0d1e35',
              textDecoration: 'none', transition: 'background .12s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#faf8f4'}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
          >
            <span style={{ fontSize: 16 }}>⚙️</span> Settings
          </NavLink>

          <div style={{ height: 1, background: '#f0ece4' }} />

          {/* Sign out — clearly labelled, gold left accent on hover */}
          <button
            onClick={handleLogout}
            style={{
              display: 'flex', alignItems: 'center', gap: 10,
              width: '100%', padding: '11px 16px', fontSize: 13,
              color: '#9b2c2c', background: 'none', border: 'none',
              cursor: 'pointer', fontFamily: "'DM Sans', sans-serif",
              textAlign: 'left', transition: 'background .12s',
            }}
            onMouseEnter={e => e.currentTarget.style.background = '#fdf0f0'}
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
        <button className="topbar-icon-btn" title="Notifications">🔔</button>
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


