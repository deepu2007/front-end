// e2e/navigator/authed/patient-notes.spec.js
//
// Covers the Notes tab consolidation on the Navigator's patient detail page
// (PatientDetailPage.js): it used to show a read-only list of the doctor's
// clinical notes plus a completely separate single-overwrite
// `patients.notes` textarea ("Navigator Notes") that a doctor never saw and
// that only ever kept the LAST thing typed. It now reuses DoctorNotesTab —
// the same composer + append-only list the doctor portal already uses — so
// a navigator's note lands in the same stream, tagged with its own role
// badge (🧭) instead of the old hardcoded 🩺 "Doctor" icon.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

// Opens the first patient in the list and switches to its Notes tab. Not a
// shared helper (yet) — this is the only spec that needs it so far; extract
// it if a second one does.
async function openFirstPatientNotesTab(page) {
  await page.goto('/patients');
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });

  const firstPatientRow = page.getByTestId('patient-row-link').first();
  if ((await firstPatientRow.count()) === 0) {
    return false; // No patients in this environment — nothing to open.
  }

  await firstPatientRow.click();
  await expect(page).toHaveURL(/\/patients\/[^/]+$/);
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  return true;
}

test.describe('Patient detail — Notes tab (shared Doctor Notes stream)', () => {
  test('renders the shared Clinical Notes composer, not the old two-card split', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    const opened = await openFirstPatientNotesTab(page);
    test.skip(!opened, 'No patients in this environment to open');

    // The composer DoctorNotesTab already gives the doctor portal.
    await expect(page.locator('.card-title').filter({ hasText: /^Clinical Notes/ })).toBeVisible();
    await expect(page.getByPlaceholder(/Record your clinical observation/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save note' })).toBeVisible();

    // The retired UI this replaced must not reappear.
    await expect(page.getByText("Doctor's Clinical Notes")).toHaveCount(0);
    await expect(page.getByPlaceholder(/Add navigator notes, observations/)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save Notes' })).toHaveCount(0);
  });

  test('posting a note shows it immediately, tagged with the Navigator role badge', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    const opened = await openFirstPatientNotesTab(page);
    test.skip(!opened, 'No patients in this environment to open');

    const marker = `[E2E] Navigator note ${Date.now()}`;
    await page.getByPlaceholder(/Record your clinical observation/).fill(marker);
    // Record what the app sends and what the backend answers, so a failure below says which side is wrong.
    const created = page.waitForResponse(
      (r) => r.request().method() === 'POST' && /\/doctor\/notes$/.test(new URL(r.url()).pathname),
    );
    await page.getByRole('button', { name: 'Save note' }).click();
    const response = await created;
    const sent = response.request().postData();
    const answered = await response.json().catch(() => null);
    const trace = `request ${sent} -> ${response.status()} ${JSON.stringify(answered)}`;

    // Posted via doctorNoteAPI.create with this session's own email — the backend
    // (PreviuAgenticPlatform#221) resolves that email's actual Navigator.Role and tags the note
    // NAVIGATOR, not "Dr. …".
    expect(response.ok(), trace).toBe(true);
    expect(answered?.authorRole, trace).toBe('NAVIGATOR');

    // The card shows the compass icon (NOTE_ROLE_ICON.NAVIGATOR, an aria-hidden SVG — it used to be the 🧭
    // emoji) right next to the text this test just posted, confirming the round trip end to end rather than
    // just that *some* note somewhere has that icon. The compass is the only note icon whose needle path
    // starts at "M12.6 7.4" (components/Icon.jsx).
    const postedContent = page.getByText(marker, { exact: true });
    await expect(postedContent).toBeVisible({ timeout: 10_000 });
    const postedCard = postedContent.locator('xpath=..');
    await expect(postedCard.locator('svg path[d^="M12.6 7.4"]'), trace).toHaveCount(1);
  });
});
