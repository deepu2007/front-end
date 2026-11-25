// e2e/navigator/authed/health-records-actions-mobile.spec.js
//
// Covers the action buttons on the Navigator's Health Records rows
// (HealthRecordsTab.js RecordRow). They used to sit in a non-shrinking,
// non-wrapping strip beside the record info, so at phone width a triaged
// blood test's five buttons ran past the card's edge and the card's
// overflow: hidden clipped them. On phones they now get their own full-width
// line (.doc-actions) and wrap; on desktop they stay on one line.
//
// The health-records GET is stubbed with page.route and every write is
// aborted, so this changes nothing and does not depend on what records the
// real patient has. No action button is ever clicked.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

const base = {
  fileName: 'e2e-report.pdf', fileSizeBytes: 245_000, drawDate: '2026-09-15',
  uploadedByName: 'E2E Navigator', hasExtractedText: false, latestTriage: null,
};

// labName is unique per record so each row can be found by its text.
// Expected buttons are accessible names, matched as substrings.
const RECORDS = [
  {
    record: {
      ...base, id: 'e2e-hr-triaged', recordType: 'BLOOD_TEST', processingStatus: 'TRIAGED',
      labName: 'E2E Lab Triaged', hasExtractedText: true,
      latestTriage: { consensusRiskLevel: 'LOW', hasAcuteAlert: false },
    },
    actions: ['View Triage', 'Re-run', 'Download', 'Edit record', 'Delete record'],
  },
  {
    record: {
      ...base, id: 'e2e-hr-failed', recordType: 'BLOOD_TEST', processingStatus: 'FAILED',
      labName: 'E2E Lab Failed', triageFailureReason: 'Stub failure', triageAttemptCount: 3,
    },
    actions: ['Retry', 'Download', 'Edit record', 'Delete record'],
  },
  {
    record: {
      ...base, id: 'e2e-hr-rx', recordType: 'PRESCRIPTION', processingStatus: 'UPLOADED',
      labName: 'E2E Lab Prescription',
    },
    actions: ['Download', 'Edit record', 'Delete record'],
  },
  {
    // EXTRACTED is the status StatusChip labels "Ready".
    record: {
      ...base, id: 'e2e-hr-ready', recordType: 'BLOOD_TEST', processingStatus: 'EXTRACTED',
      labName: 'E2E Lab Ready', hasExtractedText: true,
    },
    actions: ['Run Triage', 'Download', 'Edit record', 'Delete record'],
  },
];

async function stubHealthRecords(page) {
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') return route.abort();
    if (/\/patients\/[^/]+\/health-records$/.test(new URL(req.url()).pathname)) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(RECORDS.map(r => r.record)),
      });
    }
    return route.fallback();
  });
}

// Returns false when there is no patient to open.
async function openFirstPatientHealthRecords(page) {
  await page.goto('/patients');
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  const firstPatientRow = page.getByTestId('patient-row-link').first();
  if ((await firstPatientRow.count()) === 0) return false;

  await firstPatientRow.click();
  await expect(page).toHaveURL(/\/patients\/[^/]+$/);
  await page.getByRole('button', { name: 'Health Records', exact: true }).click();
  await expect(rowFor(page, RECORDS[0].record)).toBeVisible({ timeout: 10_000 });
  return true;
}

// The record row is the direct parent of its .doc-actions block.
function rowFor(page, record) {
  return page.locator('div:has(> .doc-actions)').filter({ hasText: record.labName });
}

test.describe('Patient detail — Health Records action buttons', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('every action is visible and inside the viewport at 390px, with no sideways scroll', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    await stubHealthRecords(page);
    const opened = await openFirstPatientHealthRecords(page);
    test.skip(!opened, 'No patients in this environment to open');

    const viewportWidth = page.viewportSize().width;
    for (const { record, actions } of RECORDS) {
      const row = rowFor(page, record);
      await expect(row).toBeVisible();
      for (const name of actions) {
        const button = row.getByRole('button', { name });
        await expect(button, `${record.id}: "${name}"`).toBeVisible();
        const box = await button.boundingBox();
        expect(box, `${record.id}: "${name}" has a box`).not.toBeNull();
        expect(box.x, `${record.id}: "${name}" left edge`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `${record.id}: "${name}" right edge`).toBeLessThanOrEqual(viewportWidth);
      }
    }

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  test('at 1280px the triaged record keeps all five actions on one line', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    await page.setViewportSize({ width: 1280, height: 900 });
    await stubHealthRecords(page);
    const opened = await openFirstPatientHealthRecords(page);
    test.skip(!opened, 'No patients in this environment to open');

    const { record, actions } = RECORDS[0];
    const row = rowFor(page, record);
    // Measure every button in one frame. The tab fades in with a 16px translateY (.fade-in-up), so reading
    // boundingBox() button by button samples a moving row: 627, 622, 621... in the failed run.
    const handles = [];
    for (const name of actions) {
      const button = row.getByRole('button', { name });
      await expect(button).toBeVisible();
      handles.push(await button.elementHandle());
    }
    const tops = await page.evaluate(
      (els) => els.map((el) => Math.round(el.getBoundingClientRect().top)),
      handles,
    );
    expect(new Set(tops).size, `button tops: ${tops.join(', ')}`).toBe(1);
  });
});
