// e2e/patient/authed/today.spec.js
// Runs with the session e2e/setup/patient.setup.js already saved.
const { test, expect } = require('@playwright/test');
const { hasSavedSession } = require('../../helpers/authFile');

// Checked inside the test body, not at module scope: a module-scope
// test.skip() is evaluated while Playwright is still building the full test
// list, before any project has actually run — including the setup-patient
// dependency this project relies on. On a fresh checkout (every CI run,
// since e2e/.auth/ is gitignored) that means the file never exists yet at
// that point, so the guard would skip unconditionally regardless of whether
// setup-patient goes on to succeed. Inside the test body it's evaluated at
// run time, after dependencies have already executed.
test('portal loads for a logged-in patient', async ({ page }) => {
  test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');

  await page.goto('/patient/today');
  await expect(page).not.toHaveURL(/\/login$/);
});
