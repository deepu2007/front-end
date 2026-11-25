// e2e/patient/authed/notification-preferences.spec.js
//
// Covers the patient's own Notifications section on Settings → Preferences
// (PatientSettingsPage.jsx): two checkboxes — WhatsApp and in-app (bell) —
// each saved straight away via PUT /patients/{id}/notification-preferences,
// always with BOTH fields. Turning in-app off empties the topbar bell
// without a reload.
//
// The PUT is stubbed with page.route, so this never changes the real
// patient's preferences. The profile GET the page refetches afterwards is
// passed through to the real backend with the stubbed values merged in —
// otherwise the refetch would report the unchanged real values and flip the
// checkbox back.
//
// Runs with the session e2e/setup/patient.setup.js already saved — no login
// step here, same pattern as today.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const PREFS_URL   = /\/api\/patients\/[^/]+\/notification-preferences$/;
const PROFILE_URL = /\/api\/patients\/[^/?]+$/;

// Stubs the PUT and keeps the profile GET consistent with it. Returns the
// list of PUT bodies the page sent.
async function stubPreferences(page) {
  const requests = [];
  let saved = null;

  await page.route(PREFS_URL, async (route) => {
    if (route.request().method() !== 'PUT') return route.fallback();
    const body = route.request().postDataJSON();
    requests.push(body);
    saved = body;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });

  await page.route(PROFILE_URL, async (route) => {
    if (route.request().method() !== 'GET' || !saved) return route.fallback();
    // The test can end while this fetch is still in flight; Playwright then throws "route.fetch: Test ended" from
    // here, which the run reports as an error outside any test. Nothing is left to fulfil at that point.
    try {
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, ...saved } });
    } catch {
      /* page or test already closed */
    }
  });

  return requests;
}

async function openNotificationsSection(page) {
  await page.goto('/patient/settings#notifications');
  await expect(page).not.toHaveURL(/\/login$/);
  const section = page.locator('#notifications');
  await expect(section).toBeVisible({ timeout: 15_000 });
  return section;
}

test.describe('Patient settings — Notifications', () => {
  test('section is visible, and toggling WhatsApp sends the PUT with both fields', async ({ page }) => {
    test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');

    const requests = await stubPreferences(page);
    const section = await openNotificationsSection(page);

    const whatsapp = section.getByRole('checkbox', { name: 'WhatsApp messages' });
    const inApp    = section.getByRole('checkbox', { name: 'In-app (bell) notifications' });
    await expect(whatsapp).toBeVisible();
    await expect(inApp).toBeVisible();
    await expect(section.getByText(/does not stop login codes/)).toBeVisible();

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

  test('turning in-app off empties the bell without a reload', async ({ page }) => {
    test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');

    const requests = await stubPreferences(page);
    const section = await openNotificationsSection(page);

    const inApp = section.getByRole('checkbox', { name: 'In-app (bell) notifications' });
    // Already off for this account — make sure we're testing the off transition.
    if (!(await inApp.isChecked())) {
      await inApp.click();
      await expect(inApp).toBeEnabled();
    }

    const putDone = page.waitForRequest(req => PREFS_URL.test(req.url()) && req.method() === 'PUT');
    await inApp.click();
    await putDone;

    expect(requests.at(-1)).toMatchObject({ appNotificationPreference: false });
    expect(Object.keys(requests.at(-1)).sort())
      .toEqual(['appNotificationPreference', 'whatsappNotificationPreference']);

    const bell = page.getByRole('button', { name: 'Notifications — turned off' });
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page.getByRole('dialog', { name: 'Notifications' }))
      .toContainText('In-app notifications are turned off');
  });
});
