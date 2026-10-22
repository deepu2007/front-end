// e2e/patient/authed/patient-code-patient.spec.js
//
// Patient portal: Settings (PatientSettingsPage, /patient/settings) shows the
// patient's own code read-only on the profile hero — "Patient ID: PRV-TEST01",
// from GET /patients/{id} (PatientContext's profile). A profile with no code
// shows no Patient ID line at all, and nothing built from the patient's id.
//
// Stubs and checks: e2e/helpers/patientCodeStubs.js. Every GET is stubbed and
// every write is aborted and asserted absent. Skips without a saved patient
// session.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const {
  CODE, PHONE, DESKTOP, patientProfile,
  adoptSavedSession, skipWithoutSession, stubApi,
  settle, expectNoBuiltIds, expectNoOverflow, open,
} = require('../../helpers/patientCodeStubs');

const test = authedTest('patient');

let writes;
test.beforeEach(async ({ page }) => {
  skipWithoutSession(test, 'patient');
  await adoptSavedSession(page, 'patient');
});
test.afterEach(() => {
  if (writes) expect(writes, 'no write was attempted').toEqual([]);
  writes = undefined;
});

const stub = (page, { theme = 'LIGHT', patientCode = CODE } = {}) => stubApi(page, [
  [/^\/patients\/[^/]+$/, () => patientProfile({ theme, patientCode })],
]);

// The hero's name is the cached login patient's; the code comes from the
// profile, so wait for that to load.
async function openSettings(page) {
  const profile = page.waitForResponse(r => /\/api\/patients\/[^/]+$/.test(new URL(r.url()).pathname), { timeout: 20_000 });
  await open(test, page, '/patient/settings', 'patient');
  await profile;
  await expect(page.locator('.tabs-bar')).toBeVisible({ timeout: 20_000 });
  await settle(page);
}

test.describe('Patient code — patient portal', () => {
  test('Settings shows the patient\'s own code, read-only', async ({ page }) => {
    writes = await stub(page);
    await page.setViewportSize(DESKTOP);
    await openSettings(page);
    const code = page.getByTestId('patient-code');
    await expect(code).toHaveText(`Patient ID: ${CODE}`);
    // Text, not a field: nothing to type into.
    await expect(code.locator('input, textarea, [contenteditable="true"]')).toHaveCount(0);
    await expectNoBuiltIds(page);
  });

  test('Settings without a code shows no Patient ID line', async ({ page }) => {
    writes = await stub(page, { patientCode: null });
    await page.setViewportSize(DESKTOP);
    await openSettings(page);
    await expect(page.getByTestId('patient-code')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('Patient ID');
    await expectNoBuiltIds(page);
  });

  for (const [label, viewport] of [['1280px', DESKTOP], ['390px', PHONE]]) {
    for (const theme of ['LIGHT', 'DARK']) {
      test(`no horizontal overflow — ${label} ${theme.toLowerCase()}`, async ({ page }) => {
        writes = await stub(page, { theme });
        await page.setViewportSize(viewport);
        await openSettings(page);
        await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
        await expect(page.getByTestId('patient-code')).toBeVisible();
        await expectNoOverflow(page);
        await expectNoBuiltIds(page);
      });
    }
  }
});
