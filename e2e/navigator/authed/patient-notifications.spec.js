// e2e/navigator/authed/patient-notifications.spec.js
//
// Covers the Notifications card on the Navigator's patient detail page
// (PatientDetailPage.js): two checkboxes — WhatsApp and in-app (bell) —
// that an ADMIN or HEALTH_NAVIGATOR uses to pause a patient's notifications.
// Each change saves straight away via
// PUT /patients/{id}/notification-preferences, always with BOTH fields.
//
// The PUT is stubbed with page.route, so this never changes a real patient's
// preferences and runs even before the backend endpoint is deployed.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

const PREFS_URL = /\/patients\/[^/]+\/notification-preferences$/;

// Opens the first patient in the list. Returns false if there are none.
async function openFirstPatient(page) {
  await page.goto('/patients');
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });

  const firstPatientRow = page.getByTestId('patient-row-link').first();
  if ((await firstPatientRow.count()) === 0) {
    return false; // No patients in this environment — nothing to open.
  }

  await firstPatientRow.click();
  await expect(page).toHaveURL(/\/patients\/[^/]+$/);
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  return true;
}

test.describe('Patient detail — Notifications card', () => {
  test('is visible to a navigator, and toggling sends the PUT with both fields', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');

    // Echo the body back as the "updated preferences", like the real endpoint.
    const requests = [];
    await page.route(PREFS_URL, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    });

    const opened = await openFirstPatient(page);
    test.skip(!opened, 'No patients in this environment to open');

    const card = page.locator('.card').filter({ has: page.getByText('Notifications', { exact: true }) });
    await expect(card).toBeVisible();

    const whatsapp = card.getByRole('checkbox', { name: 'WhatsApp messages' });
    const inApp    = card.getByRole('checkbox', { name: 'In-app (bell) notifications' });
    await expect(whatsapp).toBeVisible();
    await expect(inApp).toBeVisible();

    const whatsappBefore = await whatsapp.isChecked();
    const inAppBefore    = await inApp.isChecked();

    const putDone = page.waitForRequest(req => PREFS_URL.test(req.url()) && req.method() === 'PUT');
    await whatsapp.click();
    await putDone;

    expect(requests).toHaveLength(1);
    expect(requests[0]).toEqual({
      whatsappNotificationPreference: !whatsappBefore,
      appNotificationPreference: inAppBefore,
    });
    await expect(whatsapp).toBeChecked({ checked: !whatsappBefore });
    await expect(whatsapp).toBeEnabled();
  });
});
