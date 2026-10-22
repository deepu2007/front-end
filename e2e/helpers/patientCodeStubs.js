// e2e/helpers/patientCodeStubs.js
//
// Shared by the e2e/<role>/authed/patient-code-*.spec.js specs: every page
// that shows a patient's ID shows the real patient code the server returns
// (patientCode, e.g. PRV-7K3M9Q) through src/utils/patientCode.js, and never
// one built from the patient's id — no INV-<shortId>, no PRV-<shortId>, no
// UUID. A missing code shows "—" or nothing.
//
// Every patient, appointment, escalation and beneficiary below carries
// patientCode PRV-TEST01 except one per list, whose code is null. Ids are
// real-shaped UUIDs and shortIds are hex, so a page that still builds an ID
// from either shows text the leak checks catch.
//
// Every GET is answered by page.route; every other request is recorded and
// aborted, and each test asserts none was attempted.
const fs = require('fs');
const { expect } = require('@playwright/test');
const { authFilePath, hasSavedSession } = require('./authFile');

const CODE = 'PRV-TEST01';
const uuid = n => `5f0e6a12-9c3b-4d7e-8a21-${String(n).padStart(12, '0')}`;
const shortId = n => `9D0EB9E${n}`;

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = body => ({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

// ── Stub data ────────────────────────────────────────────────────────────────

const person = (n, firstName, patientCode) => ({
  id: uuid(n), shortId: shortId(n), patientCode, firstName, lastName: 'Stub',
});

// Navigator Patients list and doctor My Patients. The last row has no code.
const PATIENTS = [
  { ...person(1, 'Aarav', CODE), gender: 'MALE', phone: '+91 98765 43211', dateOfBirth: '1960-04-12', status: 'ACTIVE',
    age: 66, lastVisitDate: '2026-10-10', visitCount: 2, triagePriority: 'HIGH' },
  { ...person(2, 'Diya', CODE), gender: 'FEMALE', phone: '+91 98765 43212', dateOfBirth: '1958-01-30', status: 'ACTIVE',
    age: 68, lastVisitDate: '2026-10-11', visitCount: 1, triagePriority: 'LOW' },
  { ...person(3, 'Meera', null), gender: 'FEMALE', phone: '+91 98765 43213', dateOfBirth: '1962-07-05', status: 'ACTIVE',
    age: 64, lastVisitDate: '2026-10-12', visitCount: 0, triagePriority: 'MODERATE' },
];
const NULL_PATIENT = PATIENTS[2];

const APPOINTMENTS = PATIENTS.map((p, i) => ({
  id: uuid(100 + i),
  patientId: p.id,
  patientName: `${p.firstName} ${p.lastName}`,
  patientCode: p.patientCode,
  appointmentDate: `2026-11-0${i + 2}`,
  appointmentTime: '10:30:00',
  status: 'CONFIRMED',
  appointmentType: 'CONSULTATION',
  consultationMode: 'IN_PERSON',
  doctorName: 'Dr. Stub',
}));

const iso = minutesAgo => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const esc = (n, patient, extra) => ({
  id: uuid(200 + n), patientId: patient.id, patientName: `${patient.firstName} ${patient.lastName}`,
  patientCode: patient.patientCode, status: 'NOTIFIED', riskLevel: 'CRITICAL', hasDoctor: true,
  acuteAlertDetail: `Potassium 6.${n} mmol/L`, notifiedAt: iso(40 - n), createdAt: iso(40 - n), ...extra,
});
// The code is the label only when the name is missing; the last has neither.
const ESCALATIONS = [
  esc(1, PATIENTS[0]),
  esc(2, PATIENTS[1], { patientName: null }),
  esc(3, NULL_PATIENT, { patientName: null }),
];

const BENEFICIARIES = PATIENTS.slice(1).map(p => ({
  patientId: p.id, patientCode: p.patientCode, firstName: p.firstName, lastName: p.lastName,
  latestRiskLevel: 'LOW', previuAge: 61, carePlanStatus: 'ACTION_PLAN_SET', openLabOrders: 1,
}));

// The logged-in patient's own record (GET /patients/{id}).
const patientProfile = ({ theme, patientCode }) => ({
  ...person(9, 'Aarav', patientCode), gender: 'MALE', dateOfBirth: '1960-04-12',
  phone: '+91 98765 43211', email: 'aarav.stub@example.com', theme, assistantMode: 'LIGHT',
});

// ── Session ──────────────────────────────────────────────────────────────────

// A saved session is localStorage on the origin it was saved from. Copy it onto
// whichever origin is under test (e.g. a local build), so one saved session
// serves both. Every GET is stubbed, so only the session's shape matters.
async function adoptSavedSession(page, portal) {
  const state = JSON.parse(fs.readFileSync(authFilePath(portal), 'utf8'));
  const entries = (state.origins || []).flatMap(o => o.localStorage || []);
  await page.addInitScript((items) => {
    for (const { name, value } of items) localStorage.setItem(name, value);
  }, entries);
}

function skipWithoutSession(test, portal) {
  test.skip(!hasSavedSession(portal), `No saved ${portal} session (e2e/.auth/${portal}.json) — run setup-${portal} with credentials to enable`);
}

// ── Stubs ────────────────────────────────────────────────────────────────────

// `routes` is [regex on pathname, (url) => body]; the first match answers.
// Any other GET gets []. Returns the writes that were attempted (and aborted).
async function stubApi(page, routes) {
  const writes = [];
  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
      return route.abort();
    }
    const url = new URL(req.url());
    const path = url.pathname.replace(/^.*?\/api/, '');
    const hit = routes.find(([re]) => re.test(path));
    return route.fulfill(json(hit ? hit[1](url, path) : []));
  });
  return writes;
}

// Staff (navigator and doctor) portals: theme from GET /navigators/me.
const staffRoutes = ({ theme }) => [
  [/^\/navigators\/me$/, () => ({ theme })],
  [/^\/patients$/, () => ({ content: PATIENTS, totalPages: 1, totalElements: PATIENTS.length })],
  [/^\/appointments$/, () => ({ content: APPOINTMENTS, totalPages: 1, totalElements: APPOINTMENTS.length })],
  [/^\/doctor\/patients$/, () => ({
    patients: PATIENTS, totalPages: 1, totalElements: PATIENTS.length, page: 0,
    stats: { total: PATIENTS.length, highRisk: 1, pendingActions: 0, recentUploads: 0 },
  })],
  [/^\/doctor\/patients\/[^/]+$/, (url, path) => {
    const id = path.split('/').pop();
    return { ...(PATIENTS.find(p => p.id === id) || PATIENTS[0]), navigatorName: 'Kavya Menon', appointments: [], reports: [] };
  }],
  [/^\/doctor\/critical-escalations$/, url => (url.searchParams.get('view') === 'RESOLVED' ? [] : ESCALATIONS)],
];

// ── Checks ───────────────────────────────────────────────────────────────────

const UUID_RE = /[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}/i;
// A code built from an id: "PRV-" + a shortId/hex/UUID, or anything longer
// than a real 6-character code.
const BUILT_RE = /PRV-(?:[0-9a-f]{7,}|\S{9,})/i;

async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

// Visible text plus title/aria-label text, where a truncated row's full
// value lives.
async function pageText(page) {
  return page.evaluate(() => [
    document.body.innerText,
    ...[...document.querySelectorAll('[title], [aria-label]')]
      .map(el => `${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''}`),
  ].join('\n'));
}

async function expectNoBuiltIds(page) {
  const text = await pageText(page);
  expect(text, 'no INV- id on the page').not.toMatch(/INV-/);
  expect(text, 'no PRV- code built from an id').not.toMatch(BUILT_RE);
  expect(text, 'no UUID on the page').not.toMatch(UUID_RE);
  // The escalation queue's old fallback: "Patient" + the id's first 8 chars.
  expect(text, 'no "Patient <id prefix>" label').not.toMatch(/\bPatient [0-9a-f]{8}\b/i);
}

async function expectNoOverflow(page) {
  await settle(page);
  const o = await page.evaluate(() => {
    const doc = document.documentElement;
    const mc = document.querySelector('.main-content');
    return {
      page: doc.scrollWidth - doc.clientWidth,
      main: mc ? mc.scrollWidth - mc.clientWidth : 0,
    };
  });
  expect(o, 'no horizontal overflow').toEqual({ page: 0, main: 0 });
}

async function open(test, page, path, portal) {
  await page.goto(path);
  if (/login/.test(page.url())) test.skip(true, `The saved ${portal} session did not open ${path}`);
}

module.exports = {
  CODE, PATIENTS, NULL_PATIENT, APPOINTMENTS, ESCALATIONS, BENEFICIARIES, patientProfile,
  PHONE, DESKTOP,
  adoptSavedSession, skipWithoutSession, stubApi, staffRoutes,
  settle, pageText, expectNoBuiltIds, expectNoOverflow, open,
};
