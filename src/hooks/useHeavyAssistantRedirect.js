// src/hooks/useHeavyAssistantRedirect.js
// Shared by every in-app patient screen that must never be shown to a
// HEAVY-assistant-mode patient (PatientTodayPage, ChatPage) — however they
// arrived there (RootRedirect, a stale bookmark, browser back). The
// post-login flow (PatientLoginPage.resolvePostLoginRoute) already sends a
// HEAVY patient straight here at login; this hook is the same check run
// again on mount, so a HEAVY patient never gets stuck on an in-app screen
// just because they reached it some other way.

import { useEffect } from 'react';

export const HEAVY_CHAT_URL = 'https://qa.previu.health/patient/chat';

// profile loads asynchronously (usually < 1s), so a HEAVY patient can briefly
// see the page mount before this fires — the same trade-off
// resolvePostLoginRoute already accepts at login.
export function useHeavyAssistantRedirect(assistantMode) {
  useEffect(() => {
    if (assistantMode === 'HEAVY') {
      window.location.href = HEAVY_CHAT_URL;
    }
  }, [assistantMode]);
}
