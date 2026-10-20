// e2e/navigator/authed/patient-activity-trail.spec.js
//
// Covers the Activity tab on the Navigator's patient detail page
// (PatientActivityTrail.jsx): the event types added in V146 and V171 used to
// render as their raw enum name with a "•", and a long name pushed the row
// wider than a phone screen. Each now has a plain-language label, an unmapped
// type is turned into a sentence-case label, and the title row wraps.
//
// The audit-log response is stubbed with page.route, so this writes nothing
// and does not depend on what the real trail happens to contain.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

const UNKNOWN_TYPE = 'SOME_FUTURE_EVENT_TYPE_WITH_AN_EXCEPTIONALLY_LONG_NAME_THAT_NO_FRONTEND_KNOWS_ABOUT_YET';

const STUB_ENTRIES = [
  { id: 'e2e-1', eventType: 'AADHAR_NUMBER_REVEALED', actorType: 'NAVIGATOR', comment: 'Aadhaar number revealed', createdAt: '2026-10-01T10:00:00Z' },
  { id: 'e2e-2', eventType: 'WHATSAPP_NOTIFICATION_PREFERENCE_CHANGED', actorType: 'PATIENT', comment: 'WhatsApp notifications turned off', createdAt: '2026-10-01T09:00:00Z' },
  { id: 'e2e-3', eventType: 'APP_NOTIFICATION_PREFERENCE_CHANGED', actorType: 'PATIENT', comment: 'In-app notifications turned on', createdAt: '2026-10-01T08:00:00Z' },
  // A long unbroken token in the comment too, so the comment's wrapping is exercised.
  { id: 'e2e-4', eventType: UNKNOWN_TYPE, actorType: 'SYSTEM', comment: 'x'.repeat(200), createdAt: '2026-10-01T07:00:00Z' },
];

test.describe('Patient detail — Activity tab labels and wrapping', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows friendly labels, no raw enum names, and no sideways scroll at 390px', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');

    await page.route('**/patients/*/audit-log**', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ entries: STUB_ENTRIES, totalPages: 1 }),
    }));

    await page.goto('/patients');
    await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
    const firstPatientRow = page.getByTestId('patient-row-link').first();
    test.skip((await firstPatientRow.count()) === 0, 'No patients in this environment to open');

    await firstPatientRow.click();
    await expect(page).toHaveURL(/\/patients\/[^/]+$/);
    await page.getByRole('button', { name: 'Activity', exact: true }).click();

    await expect(page.getByText('Aadhaar number viewed', { exact: true })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('WhatsApp notifications changed', { exact: true })).toBeVisible();
    await expect(page.getByText('In-app notifications changed', { exact: true })).toBeVisible();
    await expect(page.getByText(
      'Some future event type with an exceptionally long name that no frontend knows about yet',
      { exact: true },
    )).toBeVisible();

    for (const raw of STUB_ENTRIES.map(e => e.eventType)) {
      await expect(page.getByText(raw)).toHaveCount(0);
    }

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
});
