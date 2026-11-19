// playwright.config.js
//
// Drives the real, rendered Previu frontend (Navigator/doctor, patient,
// subscriber portals) in an actual browser — complements the API-level
// suite in tests/ (which hits the backend directly, no browser involved).
//
// Two ways to point this at something:
//   - Leave PREVIU_BASE_URL unset (the default, and what CI does) — tests
//     run against the stable Vercel deployment, https://previu-nav-app.vercel.app.
//     That origin is already on the backend's CORS allow-list (SecurityConfig),
//     unlike a throwaway localhost:3000 copy: production's CORS was
//     deliberately narrowed to real, known frontend origins (security audit
//     finding), and a locally-built-and-served copy in CI was getting its
//     preflight rejected with a 403 — every patient-auth test failed with
//     "Something went wrong. Please try again." (the fetch()-threw catch
//     branch in PatientLoginPage.jsx), never a 401/429, because the request
//     never reached Spring Boot at all. See PR discussion for the full trace.
//   - Set PREVIU_BASE_URL explicitly to point elsewhere instead — a Vercel PR
//     preview, a QA URL, or http://localhost:3000 for local dev against
//     your own uncommitted build. webServer only spins up a local static
//     server when the resolved BASE_URL is actually localhost.
//
// Trade-off worth knowing: testing the stable deployment means these tests
// verify the app as currently deployed, not this branch's own uncommitted
// frontend changes. Do NOT "fix" that by pointing this config at a PR preview
// URL: the setup projects type the real QA passwords into the login page of
// whatever site is under test, so a PR's own code would receive them. A pull
// request is covered by the mocked suite instead (playwright.mocked.config.js,
// the "UI Tests (mocked)" workflow): this commit's build, every API call
// mocked, no secrets. This config runs after the QA deploy of a push to main,
// nightly and by hand (e2e.yml).
//
// Auth: each portal logs in once via its *.setup.js project and saves the
// resulting session to e2e/.auth/<portal>.json (gitignored). Specs under
// e2e/<portal>/authed/ reuse that saved session instead of logging in again
// — see e2e/README.md. A portal whose setup was skipped (no credentials in
// env) has its authed specs skip too, via e2e/helpers/authFile.js — they
// don't run and fail on a missing storageState file.

const { defineConfig, devices } = require('@playwright/test');

const CI = !!process.env.CI;
const BASE_URL = process.env.PREVIU_BASE_URL || 'https://previu-nav-app.vercel.app';
const IS_LOCAL_TARGET = /^https?:\/\/localhost(:|\/|$)/.test(BASE_URL);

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

  // Only spin up a local static server when BASE_URL actually resolves to
  // localhost (an explicit local-dev override) — the default (the stable
  // Vercel deployment) and any other explicit PREVIU_BASE_URL are "point at
  // something already running", not "build one for me".
  webServer: IS_LOCAL_TARGET ? {
    command: 'npx serve -s build -l 3000',
    url: BASE_URL,
    reuseExistingServer: !CI,
    timeout: 120_000,
  } : undefined,

  projects: [
    // Login-once fixtures — run first, save session state, never assert anything themselves.
    { name: 'setup-navigator', testMatch: 'setup/navigator.setup.js' },
    { name: 'setup-patient', testMatch: 'setup/patient.setup.js' },
    { name: 'setup-subscriber', testMatch: 'setup/subscriber.setup.js' },

    // Logged-out specs: login pages, registration, validation — the bulk of today's suite.
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      // mocked/ has its own config (playwright.mocked.config.js) and needs no deployment.
      testIgnore: ['**/setup/**', '**/authed/**', '**/mocked/**'],
    },

    // Logged-in specs: reuse the session a *.setup.js project already saved.
    // storageState is deliberately NOT set here (no `storageState:
    // 'e2e/.auth/<portal>.json'`) — each spec's own `test` (built via
    // e2e/helpers/authedTest.js) resolves it lazily instead, falling back to
    // no stored state when the setup project was skipped rather than run.
    // Setting it here would make Playwright read that path eagerly and
    // throw ENOENT on a missing file, which is exactly what happens when
    // credentials for that portal aren't configured.
    {
      name: 'navigator-authed',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'navigator/authed/**/*.spec.js',
      dependencies: ['setup-navigator'],
    },
    {
      name: 'patient-authed',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'patient/authed/**/*.spec.js',
      dependencies: ['setup-patient'],
    },
    {
      name: 'subscriber-authed',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'subscriber/authed/**/*.spec.js',
      dependencies: ['setup-subscriber'],
    },
  ],
});
