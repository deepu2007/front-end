// e2e/navigator/authed/dashboard.spec.js
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here. This is the pattern every future authenticated
// Navigator-portal spec should follow: land straight on the page under
// test instead of repeating a login flow.
const { test, expect } = require('@playwright/test');
const { hasSavedSession } = require('../../helpers/authFile');

test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');

test('dashboard loads for a logged-in navigator', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.locator('.page-header, h1')).toBeVisible();
});
