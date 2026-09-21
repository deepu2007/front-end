// e2e/patient/authed/today.spec.js
// Runs with the session e2e/setup/patient.setup.js already saved.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

// See e2e/helpers/authedTest.js for why storageState is resolved through a
// custom fixture (authedTest) rather than the project's static
// use.storageState path.
const test = authedTest('patient');

test('portal loads for a logged-in patient', async ({ page }) => {
  // Evaluated at run time (after setup-patient has already run), not at
  // module scope — see e2e/helpers/authedTest.js for the full story.
  test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');

  await page.goto('/patient/today');
  await expect(page).not.toHaveURL(/\/login$/);
});
