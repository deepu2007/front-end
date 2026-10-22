// src/utils/notificationReadState.js
//
// Which bell notifications the user has already dealt with.
//
// The bell's items are derived at read time from live endpoints (see
// useNotifications.js), so there is no server-side notification row to flag as
// read. Read state therefore lives in the browser, per account, and is applied
// on top of each poll:
//
//   readAt   id -> epoch ms the user cleared it. An item stays hidden while
//            nothing newer has happened to it (see isRead) — a NEW message in
//            the same thread, later than readAt, brings it back.
//   history  snapshots of the last MAX_READ_HISTORY cleared items, newest
//            first, so the "Read" tab can still show them after the source
//            stops reporting them (e.g. a thread whose unread count the server
//            already reset when it was opened).
//
// Storage failures (private window, blocked site data) degrade to in-memory
// behaviour for the session rather than throwing.

export const MAX_READ_HISTORY = 20;

// readAt has to outlive the items it hides (a care-plan action stays on the
// bell until completed), but must not grow without bound.
const MAX_READ_MARKERS = 300;

export const NOTIFICATIONS_READ_EVENT = 'previu:notifications-read';

export const EMPTY_READ_STATE = { readAt: {}, history: [] };

function tokenSubject() {
  try {
    const jwt = localStorage.getItem('previu_token');
    const payload = jwt && JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.sub || '';
  } catch {
    return '';
  }
}

/** One store per signed-in account and portal, so two people sharing a browser don't clear each other's bell. */
export function readStateKey(role, patientId) {
  return `previu_notif_read_v1:${role}:${patientId || tokenSubject()}`;
}

export function loadReadState(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    if (!parsed || typeof parsed !== 'object') return EMPTY_READ_STATE;
    return {
      readAt: parsed.readAt && typeof parsed.readAt === 'object' ? parsed.readAt : {},
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_READ_HISTORY) : [],
    };
  } catch {
    return EMPTY_READ_STATE;
  }
}

export function saveReadState(key, state) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Not persisted — still correct for this session.
  }
}

/**
 * An item counts as read when it was cleared AND nothing has changed since.
 * `revisedAt` lets a source name the moment its content last changed when `at`
 * is not stable (lab-day reminders are stamped "now" on every poll).
 */
export function isRead(item, state) {
  const clearedAt = state.readAt[item.id];
  if (!clearedAt) return false;
  const changed = item.revisedAt ?? item.at;
  if (!changed) return true;
  const t = new Date(changed).getTime();
  return Number.isNaN(t) || t <= clearedAt;
}

/** Returns the next state with `items` marked read at `now`. */
export function withMarkedRead(state, items, now = Date.now()) {
  if (items.length === 0) return state;
  const readAt = { ...state.readAt };
  items.forEach(item => { readAt[item.id] = now; });

  const kept = Object.entries(readAt)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_READ_MARKERS);

  const ids = new Set(items.map(i => i.id));
  const snapshots = items.map(i => ({
    id: i.id, severity: i.severity, icon: i.icon, title: i.title, body: i.body,
    at: i.at, to: i.to, readAt: now,
  }));
  return {
    readAt: Object.fromEntries(kept),
    history: [...snapshots, ...state.history.filter(h => !ids.has(h.id))].slice(0, MAX_READ_HISTORY),
  };
}

/**
 * Lets any screen clear bell notifications by id without owning the bell's
 * state — the care team page uses it when a conversation is opened. The
 * mounted bell listens for the event and resolves the ids against its items.
 */
export function requestMarkNotificationsRead(ids) {
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_READ_EVENT, { detail: { ids } }));
}
