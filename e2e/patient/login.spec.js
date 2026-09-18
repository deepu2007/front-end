// e2e/patient/login.spec.js
const { test, expect } = require('@playwright/test');
const { PatientLoginPage } = require('../pages/PatientLoginPage');

test.describe('Patient login (/login)', () => {
  test('renders the WhatsApp OTP tab by default', async ({ page }) => {
    const loginPage = new PatientLoginPage(page);
    await loginPage.goto();

    await expect(loginPage.otpPhoneInput).toBeVisible();
  });

  test('switches to the password tab', async ({ page }) => {
    const loginPage = new PatientLoginPage(page);
    await loginPage.goto();

    await loginPage.passwordTab.click();
    await expect(loginPage.passwordPhoneInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
  });

  test('shows an error for invalid credentials', async ({ page }) => {
    const loginPage = new PatientLoginPage(page);
    await loginPage.goto();
    await loginPage.loginWithPassword('9999999999', 'wrong-password');

    await expect(loginPage.errorText).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/login/);
  });

  test('logs in with phone + password', async ({ page }) => {
    const phone = process.env.PATIENT_PHONE;
    const password = process.env.PATIENT_PASSWORD;
    test.skip(!phone || !password, 'PATIENT_PHONE/PATIENT_PASSWORD not set');

    const loginPage = new PatientLoginPage(page);
    await loginPage.goto();
    await loginPage.loginWithPassword(phone, password);

    await expect(page).not.toHaveURL(/\/login$/);
  });
});
