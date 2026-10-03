// e2e/walkthrough/patient.setup.walkthrough.js
//
// Patient login for the walkthrough suite only. The regular suite's
// e2e/setup/patient.setup.js deliberately never retries (a retry after a 429
// only spends more of the same rate-limit budget). That is the wrong trade for
// this suite: the QA patient account is shared with the push- and PR-triggered
// regression runs, and a walkthrough run started a few minutes after one of
// them intermittently gets no session token within 15s (runs 2 and 4), which
// failed the whole job and skipped every patient screen.
//
// So: try up to three times, waiting a minute between tries for the limit to
// clear. If the patient still cannot sign in, leave the reason and a picture of
// the page in the artifact and skip the patient screens (the other portals
// still run), rather than failing the job.

const fs = require('fs');
const path = require('path');
const { test: setup } = require('@playwright/test');
const { PatientLoginPage } = require('../pages/PatientLoginPage');
const { OUT } = require('./helpers');

const authFile = 'e2e/.auth/patient.json';
const ATTEMPTS = 3;
const WAIT_BETWEEN_MS = 60_000;

setup.describe.configure({ retries: 0 });

setup('authenticate as patient (with retries)', async ({ page }) => {
  setup.setTimeout(ATTEMPTS * (30_000 + WAIT_BETWEEN_MS));
  const phone = process.env.PATIENT_PHONE;
  const password = process.env.PATIENT_PASSWORD;
  setup.skip(!phone || !password, 'PATIENT_PHONE/PATIENT_PASSWORD not set');

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const loginPage = new PatientLoginPage(page);
    await loginPage.goto();
    await loginPage.loginWithPassword(phone, password);
    const ok = await page
      .waitForFunction(() => !!localStorage.getItem('previu_token'), undefined, { timeout: 15_000 })
      .then(() => true, () => false);
    if (ok) {
      await page.context().storageState({ path: authFile });
      return;
    }
    fs.mkdirSync(path.join(OUT, '_skipped'), { recursive: true });
    await page.screenshot({ path: path.join(OUT, '_skipped', `patient_login_attempt_${attempt}.png`) }).catch(() => {});
    console.log(`  patient login attempt ${attempt}/${ATTEMPTS} gave no session on ${page.url()}`);
    if (attempt < ATTEMPTS) await page.waitForTimeout(WAIT_BETWEEN_MS);
  }
  fs.appendFileSync(path.join(OUT, '_skipped.txt'),
    `Patient login failed ${ATTEMPTS} times; patient screens skipped. See _skipped/patient_login_attempt_*.png\n`);
  setup.skip(true, `Patient could not sign in after ${ATTEMPTS} attempts (see _skipped/patient_login_attempt_*.png)`);
});
