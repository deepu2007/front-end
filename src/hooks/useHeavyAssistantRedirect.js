// src/hooks/useHeavyAssistantRedirect.js
// Shared by every in-app patient screen that must never be shown to a
// HEAVY-assistant-mode patient (PatientTodayPage, ChatPage) — however they
// arrived there (RootRedirect, a stale bookmark, browser back). The
// post-login flow (PatientLoginPage.resolvePostLoginRoute) already sends a
// HEAVY patient straight here at login; this hook is the same check run
// again on mount, so a HEAVY patient never gets stuck on an in-app screen
// just because they reached it some other way.

import { useEffect } from 'react';

// Configurable so a real deployment can point this at wherever the external
// experience actually lives, same pattern as REACT_APP_API_URL elsewhere.
export const HEAVY_CHAT_URL = process.env.REACT_APP_HEAVY_CHAT_URL
  || 'https://qa.previu.health/patient/chat';

// BUG (17 Sep 2026): on the qa.previu.health deployment, HEAVY_CHAT_URL's
// default IS this same app's own /patient/chat route. Redirecting to it
// unconditionally reloads the page a HEAVY patient is already on, which
// re-mounts this same hook, which redirects again — an infinite reload loop
// (reported as "the screen keeps flickering"). Skipping the redirect when
// it would only reload the current URL fixes the loop regardless of whether
// HEAVY_CHAT_URL happens to collide with this app's own origin.
function pointsAtCurrentPage(url) {
  try {
    const target = new URL(url, window.location.href);
    return target.origin === window.location.origin
      && target.pathname === window.location.pathname;
  } catch {
    return false;
  }
}

// profile loads asynchronously (usually < 1s), so a HEAVY patient can briefly
// see the page mount before this fires — the same trade-off
// resolvePostLoginRoute already accepts at login.
export function useHeavyAssistantRedirect(assistantMode) {
  useEffect(() => {
    if (assistantMode === 'HEAVY' && !pointsAtCurrentPage(HEAVY_CHAT_URL)) {
      window.location.href = HEAVY_CHAT_URL;
    }
  }, [assistantMode]);
}
