// e2e/setup/doctor.setup.js
// Logs in once as a doctor and saves the session for the walkthrough suite
// (e2e/walkthrough/doctor.walkthrough.js). Doctors sign in on the same page as
// navigators; the account's role decides which portal they land in, so this
// waits for the token rather than for the navigator's /dashboard URL.
// Skips (not fails) when DOCTOR_EMAIL / DOCTOR_PASSWORD are not set.

const { test: setup } = require('@playwright/test');
const { NavigatorLoginPage } = require('../pages/NavigatorLoginPage');

const authFile = 'e2e/.auth/doctor.json';

setup('authenticate as doctor', async ({ page }) => {
  const email = process.env.DOCTOR_EMAIL;
  const password = process.env.DOCTOR_PASSWORD;
  setup.skip(!email || !password, 'DOCTOR_EMAIL/DOCTOR_PASSWORD not set');

  const loginPage = new NavigatorLoginPage(page);
  await loginPage.goto();
  await loginPage.loginWithEmail(email, password);
  await page.waitForFunction(() => !!localStorage.getItem('previu_token'), undefined, { timeout: 15000 });

  await page.context().storageState({ path: authFile });
});
