// e2e/setup/navigator.setup.js
// Logs in once as a navigator/staff user and saves the session so
// e2e/navigator/authed/*.spec.js can skip the login step entirely.
// Skips (not fails) when credentials aren't provided — keeps `npx playwright
// test` runnable for a contributor who only wants the logged-out specs.

const { test: setup } = require('@playwright/test');
const { NavigatorLoginPage } = require('../pages/NavigatorLoginPage');

const authFile = 'e2e/.auth/navigator.json';

setup('authenticate as navigator', async ({ page }) => {
  const email = process.env.NAVIGATOR_EMAIL;
  const password = process.env.NAVIGATOR_PASSWORD;
  setup.skip(!email || !password, 'NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD not set');

  const loginPage = new NavigatorLoginPage(page);
  await loginPage.goto();
  await loginPage.loginWithEmail(email, password);
  await page.waitForURL('**/dashboard');

  await page.context().storageState({ path: authFile });
});
