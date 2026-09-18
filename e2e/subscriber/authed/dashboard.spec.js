// e2e/subscriber/authed/dashboard.spec.js
// Runs with the session e2e/setup/subscriber.setup.js already saved.
const { test, expect } = require('@playwright/test');

test('dashboard loads for a logged-in subscriber', async ({ page }) => {
  await page.goto('/subscriber/dashboard');
  await expect(page).toHaveURL(/subscriber\/dashboard/);
});
