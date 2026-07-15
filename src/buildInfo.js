// src/buildInfo.js
//
// 15 Jul 2026 — added after repeatedly losing time this session to "is the
// fix actually deployed, or is the browser just showing a cached version?"
// Vercel automatically exposes VERCEL_GIT_COMMIT_SHA and
// VERCEL_GIT_COMMIT_TIMESTAMP as build-time env vars; vercel.json maps them
// to REACT_APP_BUILD_SHA / REACT_APP_BUILD_TIME so Create React App bakes
// them into the client bundle (only REACT_APP_-prefixed vars are exposed to
// the browser — this is a CRA build-time restriction, not a Vercel one).
//
// This turns "is this deployed yet?" from a multi-round Network-tab/git-log
// diagnostic into a 2-second console check: open DevTools, look for the
// "[Previu] build:" line logged on every page load, or run
// `window.__PREVIU_BUILD__` directly in the console.
//
// Local dev (`npm start`) has neither env var set — falls back to "dev"
// rather than showing an empty/misleading value.

export const BUILD_SHA  = process.env.REACT_APP_BUILD_SHA  || 'dev';
export const BUILD_TIME = process.env.REACT_APP_BUILD_TIME || 'local';

// Short SHA (7 chars, matching how git/GitHub display short commit hashes)
export const BUILD_SHA_SHORT = BUILD_SHA === 'dev' ? 'dev' : BUILD_SHA.slice(0, 7);

export function logBuildInfo() {
  const info = { sha: BUILD_SHA_SHORT, fullSha: BUILD_SHA, builtAt: BUILD_TIME };
  console.log('[Previu] build:', info);
  // Also attach to window so it's checkable without scrolling console history —
  // just run `window.__PREVIU_BUILD__` in DevTools at any point.
  window.__PREVIU_BUILD__ = info;
  return info;
}
