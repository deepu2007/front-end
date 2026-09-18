// playwright.config.js
//
// Drives the real, rendered Previu frontend (Navigator/doctor, patient,
// subscriber portals) in an actual browser — complements the API-level
// suite in tests/ (which hits the backend directly, no browser involved).
//
// Two ways to point this at something:
//   - Set PREVIU_BASE_URL to a deployed instance (a Vercel preview or QA
//     URL) — webServer is skipped entirely and tests hit that URL directly.
//   - Leave it unset — webServer builds and serves the app on
//     localhost:3000 itself, so `npx playwright test` works standalone with
//     no deploy and no manual `npm start` (it reuses one if you already have
//     it running locally). This is also what CI does today, since no
//     deployed-URL secret is configured yet.
//
// Auth: each portal logs in once via its *.setup.js project and saves the
// resulting session to e2e/.auth/<portal>.json (gitignored). Specs under
// e2e/<portal>/authed/ reuse that saved session instead of logging in again
// — see e2e/README.md. A portal whose setup was skipped (no credentials in
// env) has its authed specs skip too, via e2e/helpers/authFile.js — they
// don't run and fail on a missing storageState file.

const { defineConfig, devices } = require('@playwright/test');

const CI = !!process.env.CI;
const BASE_URL = process.env.PREVIU_BASE_URL || 'http://localhost:3000';

module.exports = defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI
    ? [
        ['html', { outputFolder: 'playwright-report', open: 'never' }],
        ['junit', { outputFile: 'playwright-report/results.xml' }],
        ['github'],
      ]
    : [['html', { outputFolder: 'playwright-report', open: 'never' }], ['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  // Skipped entirely when PREVIU_BASE_URL is set — that means "point at
  // something already running", not "build one for me".
  webServer: process.env.PREVIU_BASE_URL ? undefined : {
    command: 'npx serve -s build -l 3000',
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 120_000,
  },

  projects: [
    // Login-once fixtures — run first, save session state, never assert anything themselves.
    { name: 'setup-navigator', testMatch: 'setup/navigator.setup.js' },
    { name: 'setup-patient', testMatch: 'setup/patient.setup.js' },
    { name: 'setup-subscriber', testMatch: 'setup/subscriber.setup.js' },

    // Logged-out specs: login pages, registration, validation — the bulk of today's suite.
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: ['**/setup/**', '**/authed/**'],
    },

    // Logged-in specs: reuse the session a *.setup.js project already saved.
    {
      name: 'navigator-authed',
      use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/navigator.json' },
      testMatch: 'navigator/authed/**/*.spec.js',
      dependencies: ['setup-navigator'],
    },
    {
      name: 'patient-authed',
      use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/patient.json' },
      testMatch: 'patient/authed/**/*.spec.js',
      dependencies: ['setup-patient'],
    },
    {
      name: 'subscriber-authed',
      use: { ...devices['Desktop Chrome'], storageState: 'e2e/.auth/subscriber.json' },
      testMatch: 'subscriber/authed/**/*.spec.js',
      dependencies: ['setup-subscriber'],
    },
  ],
});
