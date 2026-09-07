// src/components/SubscriberLayout.js
// Guardian Dubai subscriber-facing AppShell — mirrors PatientLayout.js
// exactly (same Topbar/Sidebar structure, same existing CSS classes from
// index.css: topbar, sidebar, nav-item, app-shell, main-content, etc.).
// No new CSS introduced — per FIGMA_TO_CODE_CHECKLIST Section 5, reusing
// the existing shell pattern rather than inventing a new one, since no
// Figma frame exists for this screen.

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useSubscriber } from '../context/SubscriberContext';
import AccountMenu from './AccountMenu';
import Icon from './Icon';

const SUBSCRIBER_NAV = [
  { to: '/subscriber/dashboard', icon: 'people', label: 'My Family',       section: null },
  { to: '/subscriber/chat',      icon: 'chat', label: 'Chat',            section: null },
  { to: '/subscriber/plan',      icon: 'card', label: 'Plan & Billing',  section: null },
];

function PreviuLogo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="sg1" x1="20" y1="10" x2="80" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5dd172"/>
          <stop offset="100%" stopColor="#1a7a3a"/>
        </linearGradient>
        <linearGradient id="sg2" x1="10" y1="10" x2="60" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3db85a"/>
          <stop offset="100%" stopColor="#156b30"/>
        </linearGradient>
      </defs>
      <path d="M20 10 L20 90 L38 90 L38 62 Q55 68 65 58 Q82 48 82 35 Q82 15 62 10 Z" fill="url(#sg2)"/>
      <path d="M38 10 Q80 10 80 35 Q80 55 50 60 L38 58 Z" fill="url(#sg1)" opacity="0.9"/>
      <path d="M44 28 L62 38 L44 48 Z" fill="white"/>
      <path d="M20 10 L38 10 L38 90 L20 90 Z" fill="#156b30" opacity="0.3"/>
    </svg>
  );
}

export function SubscriberTopbar({ breadcrumbs = [], onMenuToggle }) {
  const { subscriber, logout } = useSubscriber();
  const navigate = useNavigate();

  const initials = subscriber
    ? `${subscriber.firstName?.[0] ?? ''}${subscriber.lastName?.[0] ?? ''}`.toUpperCase()
    : 'G';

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
          <div className="tagline">Guardian Dubai</div>
        </div>
      </div>

      <nav className="topbar-breadcrumb">
        {breadcrumbs.map((crumb, i) => (
          <React.Fragment key={crumb.label}>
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
        <AccountMenu
          initials={initials}
          name={subscriber ? `${subscriber.firstName} ${subscriber.lastName}` : 'Guardian'}
          role="Subscriber"
          secondary={subscriber?.email}
          onLogout={logout}
        />
      </div>
    </header>
  );
}

export function SubscriberSidebar({ isOpen, onClose }) {
  return (
    <aside className={`sidebar${isOpen ? ' open' : ''}`}>
      {SUBSCRIBER_NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
          onClick={onClose}
        >
          <span className="nav-icon"><Icon name={item.icon} /></span>
          {item.label}
        </NavLink>
      ))}
    </aside>
  );
}

export function SubscriberAppShell({ children, breadcrumbs }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleMenu = useCallback(() => setMenuOpen(prev => !prev), []);
  const closeMenu  = useCallback(() => setMenuOpen(false), []);

  return (
    <div className="app-shell">
      <SubscriberTopbar breadcrumbs={breadcrumbs} onMenuToggle={toggleMenu} />
      <SubscriberSidebar isOpen={menuOpen} onClose={closeMenu} />
      {menuOpen && (
        <div className="sidebar-overlay" onClick={closeMenu} aria-hidden="true" />
      )}
      <main className="main-content">
        {children}
      </main>
    </div>
  );
}
