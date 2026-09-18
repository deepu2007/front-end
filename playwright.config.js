// playwright.config.js
//
// Drives the real, deployed Previu frontend (Navigator/doctor, patient,
// subscriber portals) in an actual browser — complements the API-level
// suite in tests/ (which hits the backend directly, no browser involved).
//
// PREVIU_BASE_URL should point at a deployed instance (a Vercel preview URL
// in CI, or http://localhost:3000 against a local `npm start` for
// day-to-day authoring). Falls back to localhost for local development.
//
// Auth: each portal logs in once via its *.setup.js project and saves the
// resulting session to e2e/.auth/<portal>.json (gitignored). Specs under
// e2e/<portal>/authed/ reuse that saved session instead of logging in again
// — see e2e/setup/README.md.

const { defineConfig, devices } = require('@playwright/test');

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
