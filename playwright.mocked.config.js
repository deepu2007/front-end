// playwright.mocked.config.js
//
// Credential-free, backend-free browser suite for the clinic visit workflow.
// Serves the Vite production build locally and answers EVERY API call with
// stateful in-test mocks (e2e/mocked/mockApi.js); an unmocked API request
// fails the test. Entirely separate from playwright.config.js (which targets
// the deployed app and needs real logins) and never touches it.
//
//   npm run test:e2e:mocked            # builds if needed, then runs e2e/mocked/**
//   npm run test:e2e:mocked -- -g "queue"   # extra args go to playwright

// Dates in fixtures are built with local-time arithmetic in node and read in
// the browser; pin both to one zone so the two always agree.
process.env.TZ = 'Asia/Kolkata';

const { defineConfig, devices } = require('@playwright/test');

const PORT = Number(process.env.MOCKED_PORT || 4173);
const BASE_URL = `http://127.0.0.1:${PORT}`;

module.exports = defineConfig({
  testDir: './e2e/mocked',
  testMatch: '**/*.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: process.env.CI ? 2 : 3,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-mocked', open: 'never' }]],
  outputDir: 'test-results-mocked',
  use: {
    baseURL: BASE_URL,
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `node scripts/serve-mocked.js ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } } },
  ],
});
