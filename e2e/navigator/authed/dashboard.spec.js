// e2e/navigator/authed/dashboard.spec.js
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here. This is the pattern every future authenticated
// Navigator-portal spec should follow: land straight on the page under
// test instead of repeating a login flow.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

// See e2e/helpers/authedTest.js for why storageState is resolved through a
// custom fixture (authedTest) rather than the project's static
// use.storageState path.
const test = authedTest('navigator');

test('dashboard loads for a logged-in navigator', async ({ page }) => {
  test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');

  await page.goto('/dashboard');
  await expect(page).toHaveURL(/dashboard/);
  // The dashboard opens with a greeting banner (not a .page-header or an h1).
  await expect(page.getByText(/^Good (morning|afternoon|evening),/)).toBeVisible();
});
