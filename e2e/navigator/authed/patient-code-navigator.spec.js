// e2e/navigator/authed/patient-code-navigator.spec.js
//
// Navigator portal: the Patients list (PatientListPage), Appointments
// (AppointmentsPage) and the escalation queue (EscalationQueue, navigator
// mode) show the patient code from the server — PRV-TEST01 — and never an id
// built from the patient's UUID. A row with no code shows "—" (Patients),
// nothing (Appointments) or "Unknown patient" (a nameless escalation).
//
// Stubs and checks: e2e/helpers/patientCodeStubs.js. Every GET is stubbed and
// every write is aborted and asserted absent. Skips without a saved navigator
// session.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const {
  CODE, NULL_PATIENT, PHONE, DESKTOP,
  adoptSavedSession, skipWithoutSession, stubApi, staffRoutes,
  settle, expectNoBuiltIds, expectNoOverflow, open,
} = require('../../helpers/patientCodeStubs');

const test = authedTest('navigator');
test.use({ timezoneId: 'Asia/Kolkata' });

let writes;
test.beforeEach(async ({ page }) => {
  skipWithoutSession(test, 'navigator');
  await adoptSavedSession(page, 'navigator');
});
test.afterEach(() => {
  if (writes) expect(writes, 'no write was attempted').toEqual([]);
  writes = undefined;
});

const nullName = `${NULL_PATIENT.firstName} ${NULL_PATIENT.lastName}`;

async function openPatients(page) {
  await open(test, page, '/patients', 'navigator');
  await expect(page.locator('tbody tr', { hasText: nullName })).toBeVisible({ timeout: 20_000 });
  await settle(page);
}
async function openAppointments(page) {
  await open(test, page, '/appointments', 'navigator');
  await expect(page.locator('tr.mlist-row', { hasText: nullName })).toHaveCount(1, { timeout: 20_000 });
  await settle(page);
}
async function openEscalations(page) {
  await open(test, page, '/escalations', 'navigator');
  await expect(page.locator('.esc-item').first()).toBeVisible({ timeout: 20_000 });
  await settle(page);
}

test.describe('Patient code — navigator portal', () => {
  test('Patients list: the code column shows patientCode, "—" when there is none', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openPatients(page);
    await expect(page.locator('tbody tr', { hasText: 'Aarav Stub' }).locator('td .mono')).toHaveText(CODE);
    await expect(page.locator('tbody tr', { hasText: nullName }).locator('td .mono')).toHaveText('—');
    await expectNoBuiltIds(page);
  });

  test('Appointments: the patient line shows patientCode, nothing when there is none', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openAppointments(page);
    // The code is the muted line under the patient's name (.appts-sub).
    await expect(page.locator('tr.mlist-row', { hasText: 'Aarav Stub' }).locator('.mlist-c-main .appts-sub')).toHaveText(CODE);
    await expect(page.locator('tr.mlist-row', { hasText: nullName }).locator('.mlist-c-main .appts-sub')).toHaveText('');
    await expectNoBuiltIds(page);
  });

  test('Escalations: a nameless card shows the code, or "Unknown patient" without one', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openEscalations(page);
    const names = page.locator('.esc-item .esc-patient');
    await expect(names).toHaveText(['Aarav Stub', CODE, 'Unknown patient']);
    await expectNoBuiltIds(page);
  });

  for (const [label, viewport] of [['1280px', DESKTOP], ['390px', PHONE]]) {
    for (const theme of ['LIGHT', 'DARK']) {
      test(`no horizontal overflow and no built ids — ${label} ${theme.toLowerCase()}`, async ({ page }) => {
        test.setTimeout(90_000); // three pages
        writes = await stubApi(page, staffRoutes({ theme }));
        await page.setViewportSize(viewport);
        for (const openPage of [openPatients, openAppointments, openEscalations]) {
          await openPage(page);
          await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
          await expectNoOverflow(page);
          await expectNoBuiltIds(page);
        }
      });
    }
  }
});
