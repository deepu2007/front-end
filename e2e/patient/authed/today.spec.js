// e2e/patient/authed/today.spec.js
// Runs with the session e2e/setup/patient.setup.js already saved.
const { test, expect } = require('@playwright/test');
const { hasSavedSession } = require('../../helpers/authFile');

test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');

test('portal loads for a logged-in patient', async ({ page }) => {
  await page.goto('/patient/today');
  await expect(page).not.toHaveURL(/\/login$/);
});
