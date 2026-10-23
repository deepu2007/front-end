// e2e/patient/authed/notification-targets.spec.js
//
// Where each patient bell notification goes when clicked — see
// src/utils/notificationTarget.js. Every API GET is stubbed so the bell shows
// one item of every kind a patient can get. Every non-GET is aborted and
// recorded with the page it came from: the bell must never send one; the page
// a click lands on may (the care team page marks the opened thread read), and
// those are listed as test annotations instead. The saved e2e/.auth/patient.json session is
// seeded into localStorage on whatever origin the app is served from, so the
// token never reaches a real backend. Skips without that session.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

test.use({ serviceWorkers: 'block' });

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();

function patientSession() {
  if (!hasSavedSession('patient')) return null;
  const state = JSON.parse(fs.readFileSync(authFilePath('patient'), 'utf8'));
  for (const origin of state.origins || []) {
    const get = (name) => origin.localStorage.find(e => e.name === name)?.value;
    const token = get('previu_token');
    const patient = get('previu_patient');
    if (token && patient) return { token, patient, patientId: JSON.parse(patient).id };
  }
  return null;
}

function apiPath(url) {
  const u = new URL(url);
  return u.pathname.slice(u.pathname.indexOf('/api/')) + u.search;
}

// appointmentDate (local YYYY-MM-DD) for tomorrow — see utils/labTestReminders.js.
function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function stubApi(page, patientId) {
  const log = { nonGets: [] };
  const bodies = [
    [/^\/api\/conversations(\?|$)/, [
      { id: 'conv-care', unreadCount: 1, counterpartName: 'Care Navigator', conversationType: 'PATIENT_NAVIGATOR', lastMessageAt: minutesAgo(5) },
    ]],
    [new RegExp(`^/api/patients/${patientId}/care-plan(\\?|$)`), [
      { id: 'cp-1', priority: 'URGENT', completed: false, description: 'Plain care action', createdAt: minutesAgo(6) },
      { id: 'cp-2', priority: 'HIGH', completed: false, description: 'Lab tests suggested: HbA1c', createdAt: minutesAgo(9) },
    ]],
    [/^\/api\/lab-test-orders(\?|$)/, { content: [
      { id: 'order-1', status: 'CONFIRMED', plan: 'Day Panel', appointmentDate: tomorrow(), appointmentTime: '09:00' },
    ] }],
    [new RegExp(`^/api/patients/${patientId}/health-records(\\?|$)`), [
      { id: 'rec-1', source: 'API', uploadedAt: minutesAgo(7), labName: 'Triage Lab', latestTriage: { id: 'tri-9' } },
      { id: 'rec-2', source: 'API', uploadedAt: minutesAgo(8), labName: 'Plain Lab' },
    ]],
  ];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = apiPath(req.url());
    if (method !== 'GET') {
      log.nonGets.push({ request: `${method} ${path}`, from: currentPath(page) });
      return route.abort();
    }
    const hit = bodies.find(([re]) => re.test(path));
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(hit ? hit[1] : []) });
  });
  return log;
}

async function seedSession(page, { token, patient }) {
  await page.addInitScript(({ token, patient }) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_token', token);
    localStorage.setItem('previu_patient', patient);
  }, { token, patient });
}

function currentPath(page) {
  const u = new URL(page.url());
  return u.pathname + u.search + u.hash;
}

// Bell item (matched by its text) → exact URL the click must land on.
const EXPECTED = [
  ['From Care Navigator',     '/patient/care-team?conversationId=conv-care'],
  ['Plain care action',       '/patient/care-plan'],
  ['Lab tests suggested',     '/patient/lab-tests/order'],
  ['Lab test tomorrow',       '/patient/lab-tests/order-1'],
  ['New report from Triage Lab', '/patient/results/tri-9'],
  ['New report from Plain Lab',  '/patient/records'],
  ["You're on the Free plan", '/patient/subscription'],
];

test('patient: every bell item goes to its /patient/ target', async ({ page }) => {
  const session = patientSession();
  test.skip(!session, 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');

  const log = await stubApi(page, session.patientId);
  await seedSession(page, session);

  for (const [text, path] of EXPECTED) {
    await page.goto('/patient/today');
    const bell = page.locator('.notif-btn');
    await expect(bell).toBeVisible({ timeout: 15_000 });
    await bell.click();
    const panel = page.getByRole('dialog', { name: 'Notifications' });
    await panel.locator('.notif-item-main', { hasText: text }).click();
    await expect.poll(() => currentPath(page), `"${text}" goes to ${path}`).toBe(path);
    expect(currentPath(page)).toMatch(/^\/patient\//);
  }

  const destinations = EXPECTED.map(([, path]) => path);
  const fromDestinations = log.nonGets.filter(n => destinations.includes(n.from));
  expect(log.nonGets.filter(n => !fromDestinations.includes(n)), 'non-GET requests attempted').toEqual([]);
  fromDestinations.forEach(n => test.info().annotations.push({
    type: 'aborted destination-page write', description: `${n.request} (on ${n.from})`,
  }));
  expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  await expect(page).not.toHaveURL(/\/login$/);
});
