// e2e/setup/patient.setup.js
// Logs in once as a patient (password tab — deterministic, unlike OTP which
// needs a real WhatsApp message) and saves the session for
// e2e/patient/authed/*.spec.js.

const { test: setup } = require('@playwright/test');
const { PatientLoginPage } = require('../pages/PatientLoginPage');

const authFile = 'e2e/.auth/patient.json';

// See e2e/patient/login.spec.js for why: this hits the same rate-limited
// login endpoint, and a retry after a 429 only spends more of the same
// budget rather than recovering.
setup.describe.configure({ retries: 0 });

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
  // waitForFunction's signature is (pageFunction, arg, options) — the
  // timeout MUST go in the third slot. Passing it as the second argument
  // (as an earlier version of this file did) silently binds it to `arg`
  // instead, which this page function ignores entirely, so no explicit
  // timeout is ever applied and Playwright falls back to the whole test's
  // default 30s timeout — confirmed from real CI: the failure read "Test
  // timeout of 30000ms exceeded", not "Timeout 15000ms exceeded".
  await page.waitForFunction(() => !!localStorage.getItem('previu_token'), undefined, { timeout: 15000 });

  await page.context().storageState({ path: authFile });
});
