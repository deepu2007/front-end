import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { to: '/dashboard',    icon: '📊', label: 'Dashboard',     section: null },
  { to: '/patients',     icon: '👥', label: 'Patients',       section: 'Clinical' },
  { to: '/appointments', icon: '📅', label: 'Appointments',   section: null },
  { to: '/records',      icon: '📋', label: 'Health Records', section: null },
  { to: '/doctors',      icon: '🏥', label: 'Doctors',        section: 'Management' },
  { to: '/settings',     icon: '⚙️', label: 'Settings',       section: null },
];

export function Topbar({ breadcrumbs = [] }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const initials = user
    ? user.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'NA';

  return (
    <header className="topbar">
      <div className="topbar-logo">
        <div>
          <div className="wordmark">Previu</div>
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

export function Sidebar() {
  let lastSection = null;

  return (
    <aside className="sidebar">
      {NAV.map((item) => {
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
    </aside>
  );
}

export function AppShell({ children, breadcrumbs }) {
  return (
    <div className="app-shell">
      <Topbar breadcrumbs={breadcrumbs} />
      <Sidebar />
      <main className="main-content">
        {children}
      </main>
    </div>
  );
}
