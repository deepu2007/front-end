// src/components/NotificationBell.jsx
//
// The topbar notification bell — shared by all three portals.
//
// DEF-027: "Notification bell non-functional across Patient, Navigator, Doctor."
// The bell was a button with a title attribute and no handler. This replaces it
// with a real dropdown backed by useNotifications, and PatientTopbar — which had
// no bell at all — gets the same component rather than its own copy.
//
// TC-N002 relates: the navigator's 2-hour escalation SLA badge had no surface to
// live on ("no Escalations section in sidebar"). Critical escalations now appear
// here, with an OVERDUE state once the SLA is breached.
//
// STYLING
// Uses the existing .topbar-icon-btn class plus the notification-specific rules
// added to src/index.css. Per PREVIU_DESIGN_TOKENS.md: no Tailwind, no component
// library, no hardcoded hex — every colour is a var(--token).

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { formatMarkerText } from '../utils/markerNames';
import { useNavigate } from 'react-router-dom';
import { useNotifications } from '../hooks/useNotifications';
import Icon from './Icon';

function relativeTime(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.floor((Date.now() - then) / 60_000);
  if (minutes < 1)    return 'just now';
  if (minutes < 60)   return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24)     return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7)       return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/**
 * @param {'PATIENT'|'NAVIGATOR'|'DOCTOR'} role
 * @param {string} [patientId] required for role PATIENT — care plan is patient-scoped
 * @param {boolean} [canReview] the signed-in account is a DOCTOR or HEALTH_NAVIGATOR (not ADMIN)
 * @param {boolean} [canFollowUp] the signed-in account is a HEALTH_NAVIGATOR (not ADMIN)
 * @param {boolean} [appNotificationsOff] the patient turned in-app notifications
 *        off in Settings. Ignored for every role but PATIENT (see useNotifications).
 */
export default function NotificationBell({ role, patientId, plan, canReview, canFollowUp, appNotificationsOff }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  const { turnedOff, items, loading, error, unreadCount, hasCritical, refresh } =
    useNotifications({ role, patientId, plan, canReview, canFollowUp, appNotificationsOff, enabled: true });

  // Close on outside click and on Escape. Both, not just the click: a dropdown
  // that traps focus with no keyboard way out is unusable with a screen reader.
  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleToggle = useCallback(() => {
    setOpen(prev => {
      // Refresh on OPEN rather than relying on the poll — the user clicking the
      // bell is the strongest signal they want current data, and the poll
      // interval is deliberately slow (see useNotifications).
      if (!prev) refresh();
      return !prev;
    });
  }, [refresh]);

  function handleItemClick(item) {
    setOpen(false);
    if (item.to) navigate(item.to);
  }

  function handleOpenSettings() {
    setOpen(false);
    navigate('/patient/settings#notifications');
  }

  const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <div className="notif-wrap" ref={wrapRef}>
      <button
        type="button"
        className="topbar-icon-btn notif-btn"
        onClick={handleToggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={turnedOff
          ? 'Notifications — turned off'
          : unreadCount > 0
            ? `Notifications — ${unreadCount} unread`
            : 'Notifications — none'}
        title="Notifications"
      >
        <Icon name="bell" size={17} />
        {unreadCount > 0 && (
          <span className={`notif-badge${hasCritical ? ' notif-badge--critical' : ''}`}>
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-panel-header">
            <span className="notif-panel-title">Notifications</span>
            {unreadCount > 0 && (
              <span className="notif-panel-count">{unreadCount}</span>
            )}
          </div>

          <div className="notif-list">
            {turnedOff && (
              <div className="notif-empty">
                In-app notifications are turned off.
                <div>
                  <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 10 }}
                    onClick={handleOpenSettings}>
                    Notification settings
                  </button>
                </div>
              </div>
            )}

            {!turnedOff && loading && items.length === 0 && (
              <div className="notif-empty">Loading…</div>
            )}

            {!loading && error && (
              <div className="notif-empty notif-empty--error">{error}</div>
            )}

            {!turnedOff && !loading && !error && items.length === 0 && (
              <div className="notif-empty">
                <div className="notif-empty-icon"><Icon name="check" size={20} /></div>
                You&rsquo;re all caught up
              </div>
            )}

            {items.map(item => (
              <button
                type="button"
                key={item.id}
                className={`notif-item notif-item--${item.severity.toLowerCase()}`}
                onClick={() => handleItemClick(item)}
              >
                <span className="notif-item-icon" aria-hidden="true">{item.icon}</span>
                <span className="notif-item-text">
                  <span className="notif-item-title">{formatMarkerText(item.title)}</span>
                  {item.body && <span className="notif-item-body">{formatMarkerText(item.body)}</span>}
                  <span className="notif-item-time">{relativeTime(item.at)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
