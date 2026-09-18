// e2e/subscriber/login.spec.js
const { test, expect } = require('@playwright/test');
const { SubscriberLoginPage } = require('../pages/SubscriberLoginPage');

test.describe('Subscriber login (/subscriber-login)', () => {
  test('renders the login form by default', async ({ page }) => {
    const loginPage = new SubscriberLoginPage(page);
    await loginPage.goto();

    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
  });

  test('switches to the registration form', async ({ page }) => {
    const loginPage = new SubscriberLoginPage(page);
    await loginPage.goto();

    await loginPage.createAccountLink.click();
    await expect(loginPage.page.locator('#sub-first-name')).toBeVisible();
    await expect(loginPage.page.locator('#sub-country')).toBeVisible();
  });

  test('shows an error for invalid credentials', async ({ page }) => {
    const loginPage = new SubscriberLoginPage(page);
    await loginPage.goto();
    await loginPage.login('not-a-real-subscriber@example.com', 'wrong-password');

    await expect(loginPage.errorAlert).toBeVisible({ timeout: 10000 });
  });

  test('logs in and reaches the subscriber dashboard', async ({ page }) => {
    const email = process.env.SUBSCRIBER_EMAIL;
    const password = process.env.SUBSCRIBER_PASSWORD;
    test.skip(!email || !password, 'SUBSCRIBER_EMAIL/SUBSCRIBER_PASSWORD not set');

    const loginPage = new SubscriberLoginPage(page);
    await loginPage.goto();
    await loginPage.login(email, password);

    await expect(page).toHaveURL(/subscriber\/dashboard/);
  });
});
