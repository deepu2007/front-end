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

  // Not waitForURL — PatientLoginPage.jsx's handleAuthSuccess writes the
  // token to localStorage unconditionally, then EITHER navigates away
  // (normal case: onboarding/today/HEAVY chat, see resolvePostLoginRoute)
  // OR swaps in ChangePasswordScreen in place without navigating at all
  // (mustChangePassword accounts). Waiting for a URL change hangs forever
  // for the second case even though login already succeeded, which is all
  // this setup needs.
  await page.waitForFunction(() => !!localStorage.getItem('previu_token'), { timeout: 15000 });

  await page.context().storageState({ path: authFile });
});
