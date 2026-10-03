// e2e/walkthrough/navigator.setup.walkthrough.js
//
// Navigator login for the walkthrough suite only. It signs in as
// WALKTHROUGH_NAVIGATOR_EMAIL / WALKTHROUGH_NAVIGATOR_PASSWORD when those are set,
// else as NAVIGATOR_EMAIL / NAVIGATOR_PASSWORD like the regular suite.
//
// Why a separate pair: the screens (AI report review, the doctor-flagged markers
// card) only exist for a navigator who has the right patient assigned, and that
// is often not the account the regression suite logs in as. A walkthrough-only
// pair lets the deck use the navigator who has the data without changing the
// regression suite's account or reassigning anyone's patients.

const { test: setup } = require('@playwright/test');
const { NavigatorLoginPage } = require('../pages/NavigatorLoginPage');

const authFile = 'e2e/.auth/navigator.json';

setup('authenticate as navigator (walkthrough account)', async ({ page }) => {
  const email = process.env.WALKTHROUGH_NAVIGATOR_EMAIL || process.env.NAVIGATOR_EMAIL;
  const password = process.env.WALKTHROUGH_NAVIGATOR_PASSWORD || process.env.NAVIGATOR_PASSWORD;
  setup.skip(!email || !password, 'WALKTHROUGH_NAVIGATOR_EMAIL/PASSWORD (or NAVIGATOR_EMAIL/PASSWORD) not set');

  const loginPage = new NavigatorLoginPage(page);
  await loginPage.goto();
  await loginPage.loginWithEmail(email, password);
  await page.waitForFunction(() => !!localStorage.getItem('previu_token'), undefined, { timeout: 15000 });

  await page.context().storageState({ path: authFile });
});
