// src/utils/currentNavigator.js
//
// Resolving "which navigator row am I?" — needed by ProfilePage and by the
// forced password-change gate, both of which have to PUT/PATCH against the
// caller's own id.
//
// It is not simply user.id: the JWT subject is the EMAIL for navigator
// accounts, so AuthContext's decodeJwtId often stores an email string there.
//
// Both screens used to fall back to navigatorAPI.list() — fetching every staff
// member in the system to find one row. That is the only reason the list
// endpoint had to stay readable by non-admins, and it meant any staff member
// could enumerate every colleague's email and phone. GET /api/navigators/me
// exists so that stops being necessary.
//
// The list() fallback is kept deliberately, for one reason: it makes this work
// against a backend that does not have /me yet, so the frontend can deploy
// ahead of the API instead of in lockstep with it. Once the backend rollout is
// everywhere, the fallback can go — and it will start failing with 403 for
// non-admins at that point anyway, which is the correct end state.

import { navigatorAPI } from '../services/api';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUUID(val) {
  return !!val && UUID_RE.test(val);
}

/**
 * The caller's own navigator row.
 * @throws if the account cannot be resolved.
 */
export async function fetchCurrentNavigator(user) {
  try {
    const res = await navigatorAPI.me();
    if (res.data?.id) return res.data;
  } catch {
    // Older backend without /me — fall through to the list scan below.
  }

  const res = await navigatorAPI.list();
  const me = Array.isArray(res.data)
    ? res.data.find(u => u.email === user?.email)
    : null;
  if (!me) throw new Error('Could not resolve your account. Please sign out and back in.');
  return me;
}

/**
 * The caller's own navigator id, using user.id directly when the JWT happened
 * to carry a UUID rather than an email.
 */
export async function resolveNavigatorId(user) {
  if (isValidUUID(user?.id)) return user.id;
  return (await fetchCurrentNavigator(user)).id;
}
