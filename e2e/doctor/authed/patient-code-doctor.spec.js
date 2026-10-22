// e2e/doctor/authed/patient-code-doctor.spec.js
//
// Doctor portal: My Patients (DoctorPatientsPage), a patient's page
// (DoctorPatientDetailPage) and the escalation queue (EscalationQueue, doctor
// mode — the same component the navigator queue uses) show the patient code
// from the server — PRV-TEST01 — where they used to show INV-<shortId> and
// PRV-<shortId>. A patient with no code shows "—" in the desktop table, and
// nothing on the phone line and the patient page; a nameless escalation with
// no code reads "Unknown patient".
//
// Stubs and checks: e2e/helpers/patientCodeStubs.js. Every GET is stubbed and
// every write is aborted and asserted absent.
//
// NOTE: playwright.config.js has no doctor-authed project (same as
// doctor-lists-mobile.spec.js), so run this file directly. It needs a saved
// doctor session at e2e/.auth/doctor.json and skips cleanly without one.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const {
  CODE, PATIENTS, NULL_PATIENT, PHONE, DESKTOP,
  adoptSavedSession, skipWithoutSession, stubApi, staffRoutes,
  settle, expectNoBuiltIds, expectNoOverflow, open,
} = require('../../helpers/patientCodeStubs');

const test = authedTest('doctor');
test.use({ timezoneId: 'Asia/Kolkata' });

let writes;
test.beforeEach(async ({ page }) => {
  skipWithoutSession(test, 'doctor');
  await adoptSavedSession(page, 'doctor');
});
test.afterEach(() => {
  if (writes) expect(writes, 'no write was attempted').toEqual([]);
  writes = undefined;
});

const nameOf = p => `${p.firstName} ${p.lastName}`;
const row = (page, p) => page.locator('.dr-mlist tbody tr.dr-mlist-row', { hasText: nameOf(p) });

async function openPatients(page) {
  await open(test, page, '/doctor/patients', 'doctor');
  await expect(page.locator('.dr-mlist tbody tr.dr-mlist-row')).toHaveCount(PATIENTS.length, { timeout: 20_000 });
  // The list loads twice on open (mount, then the search debounce).
  await page.waitForTimeout(600);
  await expect(page.locator('.dr-mlist tbody tr.dr-mlist-row')).toHaveCount(PATIENTS.length, { timeout: 20_000 });
  await settle(page);
}
async function openDetail(page, p) {
  await open(test, page, `/doctor/patients/${p.id}`, 'doctor');
  await expect(page.locator('.patient-name-lg')).toHaveText(nameOf(p), { timeout: 20_000 });
  await settle(page);
}
async function openEscalations(page) {
  await open(test, page, '/doctor/escalations', 'doctor');
  await expect(page.locator('.esc-item').first()).toBeVisible({ timeout: 20_000 });
  await settle(page);
}

test.describe('Patient code — doctor portal', () => {
  test('My Patients, desktop: the line under the name is patientCode, "—" without one', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openPatients(page);
    await expect(row(page, PATIENTS[0]).locator('.cell-sub.mono')).toHaveText(CODE);
    await expect(row(page, NULL_PATIENT).locator('.cell-sub.mono')).toHaveText('—');
    await expectNoBuiltIds(page);
  });

  test('My Patients, phone: the detail line carries patientCode, and drops it without one', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(PHONE);
    await openPatients(page);
    await expect(row(page, PATIENTS[0]).locator('.dr-mlist-sub')).toHaveText(`66 yrs · 10 Oct 26 · ${CODE} · 2 visits`);
    await expect(row(page, NULL_PATIENT).locator('.dr-mlist-sub')).toHaveText('64 yrs · 12 Oct 26 · 0 visits');
    await expectNoBuiltIds(page);
  });

  test('Patient page: the hero meta line ends with patientCode', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openDetail(page, PATIENTS[0]);
    await expect(page.locator('.patient-meta-lg').first()).toHaveText(`66 yrs · MALE · +91 98765 43211 · ${CODE}`);
    await expectNoBuiltIds(page);
  });

  test('Patient page without a code: the meta line simply ends at the phone', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openDetail(page, NULL_PATIENT);
    await expect(page.locator('.patient-meta-lg').first()).toHaveText('64 yrs · FEMALE · +91 98765 43213');
    await expectNoBuiltIds(page);
  });

  test('Escalations: a nameless card shows the code, or "Unknown patient" without one', async ({ page }) => {
    writes = await stubApi(page, staffRoutes({ theme: 'LIGHT' }));
    await page.setViewportSize(DESKTOP);
    await openEscalations(page);
    await expect(page.locator('.esc-item .esc-patient')).toHaveText(['Aarav Stub', CODE, 'Unknown patient']);
    await expectNoBuiltIds(page);
  });

  for (const [label, viewport] of [['1280px', DESKTOP], ['390px', PHONE]]) {
    for (const theme of ['LIGHT', 'DARK']) {
      test(`no horizontal overflow and no built ids — ${label} ${theme.toLowerCase()}`, async ({ page }) => {
        test.setTimeout(120_000); // four pages
        writes = await stubApi(page, staffRoutes({ theme }));
        await page.setViewportSize(viewport);
        for (const openPage of [openPatients, pg => openDetail(pg, PATIENTS[0]), pg => openDetail(pg, NULL_PATIENT), openEscalations]) {
          await openPage(page);
          await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
          await expectNoOverflow(page);
          await expectNoBuiltIds(page);
        }
      });
    }
  }
});
