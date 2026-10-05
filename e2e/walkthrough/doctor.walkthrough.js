// e2e/walkthrough/doctor.walkthrough.js
// Doctor-portal screens in the walkthrough deck (desktop), including the
// Smart Report tabs and the AI report review queue. Read-only: nothing is
// saved, ticked actions are not submitted. Skipped without
// DOCTOR_EMAIL / DOCTOR_PASSWORD.
const { shoot, requireVisible, portalTest } = require('./helpers');

const test = portalTest('doctor', 'DOCTOR_EMAIL and DOCTOR_PASSWORD');
// Independent tests: a screen that fails must not stop the ones after it.

async function open(page, path) {
  await page.goto(path);
  await page.waitForLoadState('networkidle').catch(() => {});
}

/** Open the first patient in My Patients; skips the screen when there is none. */
async function openFirstPatient(page) {
  await open(page, '/doctor/patients');
  const row = page.locator('tbody tr, .card-row').first();
  await requireVisible(test, row, 'No patients in this doctor\'s cohort');
  await row.click();
  await requireVisible(test, page.locator('.tab-btn', { hasText: 'Health Records' }), 'Patient page did not load');
}

/** From a patient page, open the first health record's report. */
async function openFirstReport(page) {
  await openFirstPatient(page);
  await page.locator('.tab-btn', { hasText: 'Health Records' }).click();
  const rec = page.locator('.card-row[role=button]').first();
  await requireVisible(test, rec, 'This patient has no health records');
  await rec.click();
  await requireVisible(test, page.locator('button.rpt-tab').first(), 'The report did not open');
}

test('21a Dashboard', async ({ page }) => {
  await open(page, '/doctor/home');
  await requireVisible(test, page.locator('.stat-card').first(), 'Dashboard did not load');
  await shoot(page, '21a_doc_dashboard', [
    { n: 1, at: 'button.stat-card--alert' },
    { n: 2, at: '#report-reviews' },
  ], 1800);
});

test('22a AI report review (doctor)', async ({ page }) => {
  await open(page, '/doctor/home');
  const row = page.locator('#report-reviews button.card-row').first();
  await requireVisible(test, row, 'No AI report waiting for review in this doctor\'s queue');
  await row.click();
  await page.locator('#report-reviews').scrollIntoViewIfNeeded();
  const box = page.locator('#report-reviews input[type=checkbox]').first();
  if (await box.count()) await box.check();
  await shoot(page, '22a_review_doctor', [
    { n: 1, at: '#report-reviews .badge-unknown >> nth=0', noScroll: true },
    { n: 2, at: 'text=Doctor flagged', noScroll: true },
    { n: 3, at: 'label.card-row >> nth=0', noScroll: true },
    { n: 4, at: 'button:has-text("Agree")', noScroll: true },
  ]);
});

test('20b Appointments and 20c visit briefing', async ({ page }) => {
  await open(page, '/doctor/appointments');
  const appt = page.locator('button.card-row').first();
  // The page opens on Upcoming. When nothing is upcoming (the booked visit has passed), look at
  // All instead of skipping: the screen and the visit briefing look the same for a past visit.
  const hasUpcoming = await appt.waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
  if (!hasUpcoming) await page.getByRole('button', { name: 'All', exact: true }).click({ timeout: 5000 }).catch(() => {});
  await requireVisible(test, appt, 'No appointments for this doctor, upcoming or past');
  await shoot(page, '20b_doc_appts', [{ n: 1, at: 'button.card-row >> nth=0' }]);
  await appt.click();
  await requireVisible(test, page.getByText('Before the visit'), 'Visit page did not load');
  await shoot(page, '20c_doc_visit', [{ n: 1, at: 'text=Before the visit >> xpath=ancestor::div[contains(@class,"card")][1]' }], 1500);
});

test('21a Patient page', async ({ page }) => {
  await openFirstPatient(page);
  await shoot(page, '21a_doc_patient', [{ n: 1, at: '[aria-label="Open clinical notes"]' }], 1500);
});

test('21b Report, markers picker, Smart Report tabs', async ({ page }) => {
  await openFirstReport(page);
  await shoot(page, '21b_doc_report', [], 1200);
  const picker = page.getByText('Markers needing attention');
  if (await picker.count()) await shoot(page, '23a_doc_marker_picker', [{ n: 1, at: 'text=Markers needing attention >> xpath=ancestor::div[2]' }]);
  // Every report tab the doctor sees, one screenshot each (names follow the tab).
  const tabs = page.locator('button.rpt-tab');
  const count = await tabs.count();
  for (let i = 0; i < count; i++) {
    const label = (await tabs.nth(i).innerText()).trim();
    await tabs.nth(i).click();
    await page.waitForTimeout(1200);
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    await shoot(page, `smart_report_${String(i + 1).padStart(2, '0')}_${slug}`, [], 600);
  }
});

test('21f Escalations', async ({ page }) => {
  await open(page, '/doctor/escalations');
  await requireVisible(test, page.locator('.esc-item').first(), 'No escalations for this doctor');
  await page.locator('.esc-head').first().click().catch(() => {});
  await shoot(page, '21f_doc_escalations', [{ n: 1, at: '.esc-item >> nth=0' }]);
});
