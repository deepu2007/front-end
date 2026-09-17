// e2e/setup/subscriber.setup.js
// Logs in once as a Guardian Dubai subscriber and saves the session for
// e2e/subscriber/authed/*.spec.js.

const { test: setup } = require('@playwright/test');
const { SubscriberLoginPage } = require('../pages/SubscriberLoginPage');

const authFile = 'e2e/.auth/subscriber.json';

setup('authenticate as subscriber', async ({ page }) => {
  const email = process.env.SUBSCRIBER_EMAIL;
  const password = process.env.SUBSCRIBER_PASSWORD;
  setup.skip(!email || !password, 'SUBSCRIBER_EMAIL/SUBSCRIBER_PASSWORD not set');

  const loginPage = new SubscriberLoginPage(page);
  await loginPage.goto();
  await loginPage.login(email, password);
  await page.waitForURL('**/subscriber/dashboard');

  await page.context().storageState({ path: authFile });
});
