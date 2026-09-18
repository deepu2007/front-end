// e2e/navigator/login.spec.js
const { test, expect } = require('@playwright/test');
const { NavigatorLoginPage } = require('../pages/NavigatorLoginPage');

test.describe('Navigator login (/nav-login)', () => {
  test('renders the email/password tab by default', async ({ page }) => {
    const loginPage = new NavigatorLoginPage(page);
    await loginPage.goto();

    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
    await expect(loginPage.submitButton).toBeVisible();
  });

  test('switches to the WhatsApp OTP tab', async ({ page }) => {
    const loginPage = new NavigatorLoginPage(page);
    await loginPage.goto();

    await loginPage.whatsappTab.click();
    await expect(loginPage.whatsappInput).toBeVisible();
    await expect(loginPage.emailInput).toBeHidden();
  });

  test('shows an error for invalid credentials', async ({ page }) => {
    const loginPage = new NavigatorLoginPage(page);
    await loginPage.goto();
    await loginPage.loginWithEmail('not-a-real-user@previu.health', 'wrong-password');

    await expect(loginPage.errorAlert).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/nav-login/);
  });

  test('logs in and reaches the dashboard', async ({ page }) => {
    const email = process.env.NAVIGATOR_EMAIL;
    const password = process.env.NAVIGATOR_PASSWORD;
    test.skip(!email || !password, 'NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD not set');

    const loginPage = new NavigatorLoginPage(page);
    await loginPage.goto();
    await loginPage.loginWithEmail(email, password);

    await expect(page).toHaveURL(/dashboard/);
  });
});
