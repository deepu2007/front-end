// e2e/subscriber/authed/dashboard.spec.js
// Runs with the session e2e/setup/subscriber.setup.js already saved.
const { test, expect } = require('@playwright/test');
const { hasSavedSession } = require('../../helpers/authFile');

// See e2e/patient/authed/today.spec.js for why this check lives inside the
// test body rather than at module scope.
test('dashboard loads for a logged-in subscriber', async ({ page }) => {
  test.skip(!hasSavedSession('subscriber'), 'No saved subscriber session — set SUBSCRIBER_EMAIL/SUBSCRIBER_PASSWORD to enable');

  await page.goto('/subscriber/dashboard');
  await expect(page).toHaveURL(/subscriber\/dashboard/);
});
