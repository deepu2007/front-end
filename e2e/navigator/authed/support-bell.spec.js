// e2e/navigator/authed/support-bell.spec.js
//
// The staff bell (useNotifications.js) must only poll endpoints the signed-in
// role is allowed to read. A 403 from any fetch() to the API is treated as an
// expired session (utils/sessionExpiry.js), so one forbidden bell source signs
// the user out on the first poll after login. SUPPORT_STAFF is shown the
// NAVIGATOR bell but SecurityConfig limits GET /api/doctor/** to
// HEALTH_NAVIGATOR/ADMIN/DOCTOR, which is how support staff were signed out.
//
// Every API GET is stubbed, with a 403 wherever the real backend would answer
// that role with one (FORBIDDEN below), so nothing reaches a real backend and
// a forbidden request shows up here exactly as it does in production. Every
// non-GET is aborted and recorded — the bell has no reason to write anything.
//
// Sessions: e2e/.auth/<file>.json for each role (see SESSIONS). The real
// e2e/.auth/navigator.json is also used for whichever role it was saved as.
// The stored token/user are seeded into localStorage on whatever origin the
// app is served from, so a session saved against another origin still works;
// the token is never sent anywhere real because every API call is stubbed.
// A role with no session file skips.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

test.use({ serviceWorkers: 'block' });

const POLL_INTERVAL_MS = 60_000; // useNotifications.js

const SESSIONS = {
  SUPPORT_STAFF:    'support-staff',
  ADMIN:            'admin',
  HEALTH_NAVIGATOR: 'health-navigator',
  DOCTOR:           'doctor',
};

// Where each role lands after login (App.js sends a DOCTOR to /doctor/home).
const LANDING = {
  SUPPORT_STAFF:    '/dashboard',
  ADMIN:            '/dashboard',
  HEALTH_NAVIGATOR: '/dashboard',
  DOCTOR:           '/doctor/home',
};

// What SecurityConfig / @PreAuthorize would 403 for each role, among the
// endpoints the staff bell can reach.
const DOCTOR_PATHS    = /\/api\/doctor\//;
const REVIEW_PATHS    = /\/api\/report-reviews\//;
const NAVIGATOR_PATHS = /\/api\/navigator\//;
const FORBIDDEN = {
  SUPPORT_STAFF:    [DOCTOR_PATHS, REVIEW_PATHS, NAVIGATOR_PATHS],
  ADMIN:            [REVIEW_PATHS, NAVIGATOR_PATHS],
  HEALTH_NAVIGATOR: [],
  DOCTOR:           [NAVIGATOR_PATHS],
};

// Bell sources each role must still poll (fetch() requests, path + query).
const EXPECTED = {
  SUPPORT_STAFF: ['/api/conversations'],
  ADMIN: [
    '/api/conversations',
    '/api/doctor/critical-escalations',
    '/api/doctor/critical-escalations?view=ACTIVE&assignedToMe=true',
  ],
  HEALTH_NAVIGATOR: [
    '/api/conversations',
    '/api/doctor/critical-escalations',
    '/api/doctor/critical-escalations?view=ACTIVE&assignedToMe=true',
    '/api/navigator/follow-up-escalations',
    '/api/report-reviews/pending',
  ],
  DOCTOR: [
    '/api/conversations',
    '/api/doctor/critical-escalations?view=ACTIVE',
    '/api/report-reviews/pending',
  ],
};

// Bell sources a role is allowed to read but must not poll — the
// assigned-to-me hand-off is a navigator's queue, not a doctor's.
const NOT_POLLED = {
  SUPPORT_STAFF:    [],
  ADMIN:            [],
  HEALTH_NAVIGATOR: [],
  DOCTOR:           ['/api/doctor/critical-escalations?view=ACTIVE&assignedToMe=true'],
};

const UNREAD_CONVERSATION = {
  id: 'e2e-conv-1',
  unreadCount: 2,
  counterpartName: 'E2E Patient',
  conversationType: 'PATIENT_NAVIGATOR',
  lastMessageAt: new Date().toISOString(),
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

// { token, user } for a role, or null when no session for it is saved.
function sessionFor(role) {
  const candidates = [SESSIONS[role], 'navigator'];
  for (const file of candidates) {
    if (!hasSavedSession(file)) continue;
    const state = JSON.parse(fs.readFileSync(authFilePath(file), 'utf8'));
    for (const origin of state.origins || []) {
      const get = (name) => origin.localStorage.find(e => e.name === name)?.value;
      const token = get('previu_token');
      const user = get('previu_user');
      if (token && user && JSON.parse(user).role === role) return { token, user };
    }
  }
  return null;
}

function apiPath(url) {
  const u = new URL(url);
  const i = u.pathname.indexOf('/api/');
  return u.pathname.slice(i) + u.search;
}

async function stubApi(page, role) {
  const log = { bellGets: [], forbiddenGets: [], nonGets: [] };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (method !== 'GET') {
      log.nonGets.push(`${method} ${apiPath(req.url())}`);
      return route.abort();
    }
    const path = apiPath(req.url());
    if (req.resourceType() === 'fetch') log.bellGets.push(path);
    if (FORBIDDEN[role].some(re => re.test(path))) {
      log.forbiddenGets.push(path);
      return route.fulfill({ status: 403, headers: CORS, contentType: 'application/json', body: '{"message":"Forbidden"}' });
    }
    const body = /^\/api\/conversations(\?|$)/.test(path) ? [UNREAD_CONVERSATION] : [];
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return log;
}

// Seeds the session once per tab. Re-seeding on every navigation would put the
// token straight back after a sign-out redirect and hide exactly the bug.
async function seedSession(page, { token, user }) {
  await page.addInitScript(({ token, user }) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_token', token);
    localStorage.setItem('previu_user', user);
  }, { token, user });
}

for (const role of Object.keys(SESSIONS)) {
  test(`staff bell for ${role} polls only what the role may read, and keeps the session`, async ({ page }) => {
    const session = sessionFor(role);
    test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

    const log = await stubApi(page, role);
    await seedSession(page, session);
    await page.clock.install();

    await page.goto(LANDING[role]);
    const bell = page.locator('.notif-btn');
    await expect(bell).toBeVisible({ timeout: 15_000 });

    await bell.click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await expect(panel).toBeVisible();
    await expect(panel.locator('.notif-item-title', { hasText: '2 new messages' })).toBeVisible();

    // Through one full poll, plus the 1.2s sign-out redirect delay.
    const firstPoll = log.bellGets.length;
    await page.clock.runFor(POLL_INTERVAL_MS + 2_000);
    await expect.poll(() => log.bellGets.length).toBeGreaterThan(firstPoll);

    expect(log.forbiddenGets, 'requested endpoints this role is forbidden').toEqual([]);
    for (const path of EXPECTED[role]) {
      expect(log.bellGets.filter(p => p === path).length, `bell polls ${path} on load and on the timer`)
        .toBeGreaterThanOrEqual(2);
    }
    for (const path of NOT_POLLED[role]) {
      expect(log.bellGets, `bell must not poll ${path}`).not.toContain(path);
    }
    expect(log.nonGets, 'non-GET requests attempted').toEqual([]);

    await expect(page).toHaveURL(new RegExp(LANDING[role]));
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
    await expect(bell).toBeVisible();
  });
}
