import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/dashboard',    icon: '📊', label: 'Dashboard',     section: null },
  { to: '/patients',     icon: '👥', label: 'Patients',       section: 'Clinical' },
  { to: '/appointments', icon: '📅', label: 'Appointments',   section: null },
  { to: '/records',      icon: '📋', label: 'Health Records', section: null },
  { to: '/doctors',      icon: '🏥', label: 'Doctors',        section: 'Management' },
  { to: '/users',        icon: '👤', label: 'Users',           section: null, adminOnly: true },
  { to: '/settings',     icon: '⚙️', label: 'Settings',       section: null },
];


function PreviuLogo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 120" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="tg1" x1="10" y1="0" x2="90" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5ecf6e"/>
          <stop offset="100%" stopColor="#1a6b32"/>
        </linearGradient>
        <linearGradient id="tg2" x1="50" y1="0" x2="50" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7ee08a"/>
          <stop offset="100%" stopColor="#2d9448"/>
        </linearGradient>
      </defs>
      {/* Vertical stem */}
      <rect x="10" y="5" width="22" height="110" rx="4" fill="url(#tg1)"/>
      {/* Curved bowl of P */}
      <path d="M32 5 Q90 5 90 40 Q90 75 32 75 L32 5Z" fill="url(#tg2)"/>
      {/* Play triangle cutout (white) */}
      <path d="M38 22 L68 40 L38 58 Z" fill="white"/>
    </svg>
  );
}
      <path d="M20 10 L20 90 L38 90 L38 62 Q55 68 65 58 Q82 48 82 35 Q82 15 62 10 Z" fill="url(#pg2)"/>
      {/* Rounded top-right of P (lighter) */}
      <path d="M38 10 Q80 10 80 35 Q80 55 50 60 L38 58 Z" fill="url(#pg1)" opacity="0.9"/>
      {/* Play triangle cutout (white) */}
      <path d="M44 28 L62 38 L44 48 Z" fill="white"/>
      {/* Dark fold shadow on stem */}
      <path d="M20 10 L38 10 L38 90 L20 90 Z" fill="#156b30" opacity="0.3"/>
    </svg>
  );
}

export function Topbar({ breadcrumbs = [], onHamburger }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = user
    ? user.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'NA';

  return (
    <header className="topbar">
      {onHamburger && (
        <button className="hamburger-btn" onClick={onHamburger} style={{ marginLeft: 8 }}>☰</button>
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
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'ADMIN';
  let lastSection = null;

  const initials = user?.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'NA';

  const ROLE_LABELS = {
    ADMIN:            'Admin',
    HEALTH_NAVIGATOR: 'Health Navigator',
    DOCTOR:           'Doctor',
    SUPPORT_STAFF:    'Support Staff',
  };

  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`} style={{ display: 'flex', flexDirection: 'column' }}>
      {/* Main nav */}
      <div style={{ flex: 1 }}>
        {NAV.filter(item => !item.adminOnly || isAdmin).map((item) => {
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
              >
                <span className="nav-icon">{item.icon}</span>
                {item.label}
              </NavLink>
            </React.Fragment>
          );
        })}
      </div>

      {/* Bottom: Profile + Logout */}
      <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', padding: '12px 0' }}>
        {/* User profile row */}
        <div
          onClick={() => navigate('/profile')}
          style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '10px 16px', cursor: 'pointer',
            transition: 'background 0.15s', borderRadius: 0,
          }}
          onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
          onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
        >
          <div style={{
            width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
            background: 'linear-gradient(135deg, var(--brand-accent), #8a6020)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 700, color: '#fff',
          }}>{initials}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#fff',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user?.name || 'Navigator'}
            </div>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 1 }}>
              {ROLE_LABELS[user?.role] || user?.role}
            </div>
          </div>
          <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)' }}>›</span>
        </div>

        {/* Logout */}
        <div
          onClick={logout}
          style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '9px 16px', cursor: 'pointer',
            color: 'rgba(255,255,255,0.45)', fontSize: 13,
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(192,57,43,0.15)'; e.currentTarget.style.color = '#e74c3c'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'rgba(255,255,255,0.45)'; }}
        >
          <span style={{ fontSize: 16, width: 20, textAlign: 'center' }}>🚪</span>
          Sign Out
        </div>
      </div>
    </aside>
  );
}

export function AppShell({ children, breadcrumbs }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-shell">
      <Topbar breadcrumbs={breadcrumbs} onHamburger={() => setSidebarOpen(o => !o)} />
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}
      <main className="main-content">
        {children}
      </main>
    </div>
  );
}
