// e2e/navigator/authed/patient-detail-header.spec.js
//
// The navigator's patient detail page (PatientDetailPage.js): the header card
// no longer repeats the medical history as a "Conditions: …" badge (it is
// still the Diagnosis row on the Overview tab) or shows a "retests
// recommended" pill, so the effective-panel request that fed it is gone too.
// The Appointments tab drops its own "+ Book Appointment" — the header card
// already has one on every tab. Both appointment tables now read
// "Doctor / Navigator" and name the navigator when no doctor is attached,
// instead of a bare "—".
//
// Everything the page reads is answered by page.route, so nothing depends on
// what is in the environment, and nothing is written:
//
//   - GET /patients/{id}              → PATIENT
//   - GET /appointments/patient/{id}  → one doctor row, one navigator-only row
//   - GET /navigators/me              → the theme to render in
//   - every other GET                 → []
//   - every write                     → recorded and aborted; each test
//                                        asserts there were none
//
// Runs with the session e2e/setup/navigator.setup.js already saved and skips
// cleanly without one. That session is saved on whichever origin it logged
// in to; because every request is stubbed, its localStorage is copied onto
// the page's own origin, so this also runs against PREVIU_BASE_URL pointing
// at a preview or at a local build.
const fs = require('fs');
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';
// Appointment dates are date-only strings; pin the zone so they render stably.
test.use({ timezoneId: 'Asia/Kolkata' });

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

const PATIENT_ID = 'e2e-pd-1';
const PATIENT = {
  id: PATIENT_ID,
  firstName: 'Asha',
  lastName: 'Stub',
  gender: 'FEMALE',
  dateOfBirth: '1980-05-12',
  status: 'ACTIVE',
  patientCode: 'PRV-E2E001',
  riskLevel: 'High',
  // The HealthProfileForm format — what the removed header badge used to print.
  medicalHistory: 'Conditions: Type 2 Diabetes, Hypertension. Family history: Stroke.',
  navigatorName: 'Test Navigator',
};

// Both upcoming, so both also appear in the Overview table.
const DOCTOR_NAME = 'Dr. Stub Doctor';
const APPOINTMENTS = [
  { id: 'e2e-ap-doc', appointmentDate: '2026-11-10', appointmentTime: '10:30:00', doctorName: DOCTOR_NAME, appointmentType: 'Consultation', consultationMode: 'VIDEO', status: 'SCHEDULED' },
  { id: 'e2e-ap-nav', appointmentDate: '2026-11-12', appointmentTime: '15:00:00', doctorName: null, navigatorName: 'Test Navigator', appointmentType: 'Follow-up', consultationMode: 'PHONE', status: 'CONFIRMED' },
];

function savedLocalStorage() {
  const { origins = [] } = JSON.parse(fs.readFileSync(authFilePath('navigator'), 'utf8'));
  return origins.flatMap(o => o.localStorage || []);
}

// Returns { gets, writes } — every API path requested, and every write attempted.
async function stubPage(page, { theme = 'LIGHT' } = {}) {
  const log = { gets: [], writes: [] };
  await page.addInitScript((items) => {
    for (const { name, value } of items) if (!localStorage.getItem(name)) localStorage.setItem(name, value);
  }, savedLocalStorage());
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    const path = new URL(req.url()).pathname;
    if (req.method() !== 'GET') {
      log.writes.push(`${req.method()} ${path}`);
      return route.abort();
    }
    log.gets.push(path);
    if (path.endsWith(`/patients/${PATIENT_ID}`)) return json(route, PATIENT);
    if (path.endsWith(`/appointments/patient/${PATIENT_ID}`)) return json(route, APPOINTMENTS);
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return json(route, []);
  });
  return log;
}

// The tab panels enter with .fade-in-up; measure after it ends.
async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

async function openPatient(page) {
  await page.goto(`/patients/${PATIENT_ID}`);
  await expect(page.locator('.patient-hero')).toBeVisible({ timeout: 15_000 });
  await settle(page);
}

async function openAppointmentsTab(page) {
  await page.locator('.tabs-bar').getByRole('button', { name: 'Appointments', exact: true }).click();
  await expect(page.locator('.table-wrap table')).toBeVisible();
  await settle(page);
}

async function expectNoSidewaysScroll(page, where) {
  const { doc, main } = await page.evaluate(() => {
    const m = document.querySelector('.main-content');
    return {
      doc: { scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth },
      main: { scroll: m.scrollWidth, client: m.clientWidth },
    };
  });
  expect(doc.scroll, `${where}: page scrollWidth`).toBeLessThanOrEqual(doc.client);
  expect(main.scroll, `${where}: main-content scrollWidth`).toBeLessThanOrEqual(main.client);
}

// The "Doctor / Navigator" cell of the row for one appointment date.
function whoCell(table, date) {
  return table.locator('tbody tr', { hasText: date }).locator('td').nth(1);
}

test.describe('Patient detail — header card and appointment tables', () => {
  test.use({ viewport: DESKTOP });

  test('header has no Conditions or retests badge, and no effective-panel request', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const log = await stubPage(page);
    await openPatient(page);

    const hero = page.locator('.patient-hero');
    await expect(hero).toContainText('Asha Stub');
    await expect(hero).toContainText('High Risk');
    await expect(hero).not.toContainText('Conditions:');
    await expect(hero).not.toContainText('retests recommended');
    await expect(hero).not.toContainText('retest recommended');
    // The medical history is still on the record, as the Diagnosis row.
    await expect(page.locator('.info-row', { hasText: 'Diagnosis' })).toContainText('Type 2 Diabetes');

    expect(log.gets.some(p => p.endsWith(`/patients/${PATIENT_ID}`)), 'patient was loaded').toBe(true);
    expect(log.gets.filter(p => p.includes('/effective-panel')), 'effective-panel requests').toEqual([]);
    expect(log.writes, 'writes attempted').toEqual([]);
  });

  test('both tables read "Doctor / Navigator" and name the navigator when there is no doctor', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const log = await stubPage(page);
    await openPatient(page);

    const overview = page.locator('table.stack-table');
    await expect(overview.locator('thead th')).toHaveText(['Date', 'Doctor / Navigator', 'Type', 'Status']);
    await expect(whoCell(overview, '10 Nov 2026')).toHaveText(DOCTOR_NAME);
    await expect(whoCell(overview, '12 Nov 2026')).toHaveText('Test Navigator (Navigator)');

    await openAppointmentsTab(page);
    const table = page.locator('.table-wrap table');
    await expect(table.locator('thead th')).toHaveText(['Date & Time', 'Doctor / Navigator', 'Type', 'Mode', 'Status', 'Actions']);
    await expect(whoCell(table, '10 Nov 2026')).toHaveText(DOCTOR_NAME);
    await expect(whoCell(table, '12 Nov 2026')).toHaveText('Test Navigator (Navigator)');

    expect(log.writes, 'writes attempted').toEqual([]);
  });

  test('the Appointments tab has exactly one Book Appointment button — the header card\'s', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const log = await stubPage(page);
    await openPatient(page);
    await openAppointmentsTab(page);

    const book = page.getByRole('button', { name: /Book Appointment/ });
    await expect(book).toHaveCount(1);
    await expect(page.locator('.patient-hero').getByRole('button', { name: '+ Book Appointment' })).toBeVisible();
    // No empty row left where the tab's own button sat: the stat cards come first.
    const firstInPanel = page.locator('.tabs-bar + .fade-in-up > :first-child');
    await expect(firstInPanel.locator('.stat-card')).toHaveCount(4);

    expect(log.writes, 'writes attempted').toEqual([]);
  });
});

for (const [label, viewport] of [['1280px', DESKTOP], ['390px', PHONE]]) {
  for (const theme of ['LIGHT', 'DARK']) {
    test.describe(`Patient detail — ${label}, ${theme.toLowerCase()}`, () => {
      test.use({ viewport });

      test('no sideways scroll on the Overview or Appointments tab', async ({ page }) => {
        test.skip(!hasSavedSession('navigator'), SKIP_REASON);
        const log = await stubPage(page, { theme });
        await openPatient(page);
        await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
        await expectNoSidewaysScroll(page, 'Overview');

        await openAppointmentsTab(page);
        await expectNoSidewaysScroll(page, 'Appointments');

        expect(log.writes, 'writes attempted').toEqual([]);
      });
    });
  }
}
