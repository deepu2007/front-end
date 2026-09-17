// e2e/setup/patient.setup.js
// Logs in once as a patient (password tab — deterministic, unlike OTP which
// needs a real WhatsApp message) and saves the session for
// e2e/patient/authed/*.spec.js.

const { test: setup } = require('@playwright/test');
const { PatientLoginPage } = require('../pages/PatientLoginPage');

const authFile = 'e2e/.auth/patient.json';

setup('authenticate as patient', async ({ page }) => {
  const phone = process.env.PATIENT_PHONE;
  const password = process.env.PATIENT_PASSWORD;
  setup.skip(!phone || !password, 'PATIENT_PHONE/PATIENT_PASSWORD not set');

  const loginPage = new PatientLoginPage(page);
  await loginPage.goto();
  await loginPage.loginWithPassword(phone, password);

  // Destination varies (onboarding / today / HEAVY chat — see
  // resolvePostLoginRoute in PatientLoginPage.jsx) — just wait to leave /login.
  await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 15000 });

  await page.context().storageState({ path: authFile });
});
