// e2e/walkthrough/navigator.walkthrough.js
// Navigator-portal screens in the walkthrough deck (desktop). Read-only: the
// booking form is opened but never submitted. Skipped without
// NAVIGATOR_EMAIL / NAVIGATOR_PASSWORD.
const { shoot, requireVisible, portalTest } = require('./helpers');

const test = portalTest('navigator', 'NAVIGATOR_EMAIL and NAVIGATOR_PASSWORD');
// Independent tests: a screen that fails must not stop the ones after it.

async function open(page, path) {
  await page.goto(path);
  await page.waitForLoadState('networkidle').catch(() => {});
}

/**
 * Patients list rows are not clickable; each has a "View" button. Opens the patient named in
 * WALKTHROUGH_PATIENT (a search term, for example "Niranjan") when set, otherwise the first
 * one. Naming one matters for the doctor-flagged-markers screen, which only exists for a patient
 * whose report the doctor has picked markers on. Skips when the navigator has no such patient.
 */
async function openFirstPatient(page) {
  await open(page, '/patients');
  const wanted = (process.env.WALKTHROUGH_PATIENT || '').trim();
  console.log(wanted
    ? `  patient search term set (${wanted.length} characters)`
    : '  WALKTHROUGH_PATIENT is empty: opening the first patient in the list');
  if (wanted) {
    await page.locator('.search-input').fill(wanted);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(800);
  }
  const view = page.locator('tbody').getByRole('button', { name: /view/i }).first();
  await requireVisible(test, view, wanted ? `No patient matching "${wanted}" for this navigator` : 'No patients assigned to this navigator');
  await view.click();
  await requireVisible(test, page.getByRole('button', { name: /book appointment/i }), 'Patient page did not load');
}

test('10a Sign-in page (logged out)', async ({ browser }) => {
  const ctx = await browser.newContext({
    baseURL: process.env.PREVIU_BASE_URL || 'https://previu-nav-app.vercel.app',
    colorScheme: 'dark', viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2,
    // Playwright Test applies the project's fixtures to browser.newContext() too, including the
    // saved navigator session, so without this the "logged out" page is the signed-in dashboard.
    storageState: { cookies: [], origins: [] },
  });
  const page = await ctx.newPage();
  await open(page, '/nav-login');
  // The page opens on the WhatsApp tab; the email and password fields are on the other one.
  await page.getByRole('button', { name: 'Email & Password' }).click({ timeout: 5000 }).catch(() => {});
  await requireVisible(test, page.locator('#nav-email'), 'Sign-in page did not load');
  await shoot(page, '10a_nav_login', [{ n: 1, at: '#nav-email' }, { n: 2, at: '#nav-password' }, { n: 3, at: 'button[type="submit"]' }]);
  await ctx.close();
});

test('10b Dashboard', async ({ page }) => {
  await open(page, '/dashboard');
  await requireVisible(test, page.locator('.stat-card').first(), 'Dashboard did not load');
  await shoot(page, '10b_nav_dashboard', [{ n: 1, at: '.stat-card >> nth=0' }, { n: 2, at: '.stat-card >> nth=2' }], 1500);
});

test('22b AI report review (navigator)', async ({ page }) => {
  // The review queue is the "AI Actions to Review" tab of Escalations & Notes; the dashboard only shows its count.
  await open(page, '/escalations?tab=ai');
  const row = page.locator('#report-reviews button.card-row').first();
  await requireVisible(test, row, 'No AI report waiting for review in this navigator\'s queue');
  await row.click();
  await page.locator('#report-reviews').scrollIntoViewIfNeeded();
  await shoot(page, '22b_review_navigator', [
    { n: 1, at: 'text=Doctor flagged', noScroll: true },
    { n: 2, at: 'button:has-text("Adjust")', noScroll: true },
  ]);
});

test('10c Escalations', async ({ page }) => {
  await open(page, '/escalations');
  await requireVisible(test, page.locator('.esc-item, .tabs-bar').first(), 'Escalations did not load');
  await shoot(page, '10c_nav_escalations', [{ n: 1, at: '.esc-item >> nth=0' }, { n: 2, at: '.tabs-bar' }]);
});

test('11a Patient page and 22c doctor-flagged markers', async ({ page }) => {
  await openFirstPatient(page);
  await shoot(page, '11a_nav_patient', [{ n: 1, at: 'button:has-text("Book Appointment")' }, { n: 2, at: 'button:has-text("Wallet Ledger")' }], 1500);
  const flagged = page.getByText('Flagged by the doctor');
  const has = await flagged.first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  test.skip(!has, 'This patient has no doctor-flagged markers yet (22c not captured)');
  await shoot(page, '22c_nav_flagged', [{ n: 1, at: 'text=Flagged by the doctor >> xpath=..' }]);
});

test('11b Book appointment form (not submitted)', async ({ page }) => {
  await openFirstPatient(page);
  await page.getByRole('button', { name: /book appointment/i }).first().click();
  await requireVisible(test, page.locator('select[required]').first(), 'Booking form did not load');
  await shoot(page, '11b_nav_book', [{ n: 1, at: 'text=Wallet balance' }, { n: 2, at: 'select[required] >> nth=0' }]);
});

test('11d Wallet ledger', async ({ page }) => {
  await openFirstPatient(page);
  await page.getByRole('button', { name: /wallet ledger/i }).first().click();
  await requireVisible(test, page.getByText(/current balance/i), 'Wallet did not load');
  await shoot(page, '11d_nav_wallet', [{ n: 1, at: 'text=Current balance' }]);
});
