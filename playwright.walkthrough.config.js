// playwright.walkthrough.config.js
//
// A separate, screenshot-only suite for the product walkthrough deck
// (docs/walkthrough). It walks the screens the deck shows, in the real
// deployed app, and saves a PNG per slide to e2e/walkthrough/screenshots/.
//
//   npm run e2e:walkthrough            # all three portals
//   npx playwright test -c playwright.walkthrough.config.js --project=walkthrough-doctor
//
// It is NOT part of the regression suite: the main playwright.config.js never
// matches *.walkthrough.js, and CI runs this only from the manual
// "Walkthrough screenshots" workflow. It is read-only: it opens pages and
// expands panels but never submits a form, books, pays, orders or uploads, so
// it is safe to point at QA. (The deck's register, upload, booking, payment and
// order-a-test slides create real data or charges and are not automated here.)
//
// Same environment as the regression suite (see e2e/README.md), plus
// DOCTOR_EMAIL / DOCTOR_PASSWORD for the doctor portal. A portal without
// credentials is skipped, not failed.

const { defineConfig, devices } = require('@playwright/test');

const BASE_URL = process.env.PREVIU_BASE_URL || 'https://previu-nav-app.vercel.app';
// 1600 CSS px wide. At 1360 the navigator/doctor patient page header is squeezed (the patient's name wraps
// onto two lines, the condition chips stack in a narrow column and the tab labels wrap), which looked
// cramped in the deck. From about 1440 px up it lays out on one line, like a normal laptop browser window.
const DESKTOP = { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 };
const PHONE = {
  ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
  isMobile: true, hasTouch: true,
};

module.exports = defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  reporter: [['list']],
  outputDir: 'e2e/walkthrough/screenshots/_failures',
  use: {
    baseURL: BASE_URL,
    colorScheme: 'dark',
    timezoneId: 'Asia/Kolkata',
    // A failed step (a login, a screen) leaves a screenshot of what the page showed, inside
    // the uploaded artifact folder, so the cause is visible without re-running locally.
    screenshot: 'only-on-failure',
    video: 'off',
    trace: 'off',
  },
  projects: [
    // Navigator login here may use a walkthrough-only account (see the file).
    { name: 'setup-navigator', testMatch: 'walkthrough/navigator.setup.walkthrough.js' },
    { name: 'setup-doctor', testMatch: 'setup/doctor.setup.js' },
    // The patient login here retries (see the file); the regular suite's does not, on purpose.
    { name: 'setup-patient', testMatch: 'walkthrough/patient.setup.walkthrough.js' },
    { name: 'walkthrough-navigator', use: DESKTOP, testMatch: 'walkthrough/navigator.walkthrough.js', dependencies: ['setup-navigator'] },
    { name: 'walkthrough-doctor', use: DESKTOP, testMatch: 'walkthrough/doctor.walkthrough.js', dependencies: ['setup-doctor'] },
    { name: 'walkthrough-patient', use: PHONE, testMatch: 'walkthrough/patient.walkthrough.js', dependencies: ['setup-patient'] },
  ],
});
