// e2e/subscriber/authed/dashboard.spec.js
// Runs with the session e2e/setup/subscriber.setup.js already saved.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

// See e2e/helpers/authedTest.js for why storageState is resolved through a
// custom fixture (authedTest) rather than the project's static
// use.storageState path.
const test = authedTest('subscriber');

test('dashboard loads for a logged-in subscriber', async ({ page }) => {
  test.skip(!hasSavedSession('subscriber'), 'No saved subscriber session — set SUBSCRIBER_EMAIL/SUBSCRIBER_PASSWORD to enable');

  await page.goto('/subscriber/dashboard');
  await expect(page).toHaveURL(/subscriber\/dashboard/);
});
