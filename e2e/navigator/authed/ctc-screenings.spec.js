// e2e/navigator/authed/ctc-screenings.spec.js
//
// Covers CTC screenings with no last name. Last name is optional now (only
// first name is required), so a record can come back with lastName: null.
// The list row, the detail heading, breadcrumb and avatar label must read the
// first name alone — never "Lakshmi null", never a trailing space — and the
// new-record form must send lastName as null, not '', when it is left blank.
//
// Every /ctc-screenings API call is stubbed with page.route, so this writes
// nothing and does not depend on what the environment's records contain. Any
// write the stub doesn't expect is aborted rather than let through.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

const STUB_ID = 'e2e-ctc-no-last-name';

const STUB_RECORD = {
  id: STUB_ID,
  firstName: 'Lakshmi',
  lastName: null,
  gender: 'FEMALE',
  status: 'SCREENED',
  campName: 'E2E Camp',
};

// Routes the API calls, not the SPA's own page loads — /ctc-screenings is
// also a frontend route, so document requests fall through to the app.
// Returns the bodies of the create (POST) requests it caught.
async function stubCtcApi(page) {
  const created = [];
  await page.route(url => /\/ctc-screenings(\/|$)/.test(url.pathname), async (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();

    const path = new URL(req.url()).pathname;
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

    if (req.method() === 'GET') {
      if (path.endsWith('/ctc-screenings/stats')) return json({});
      if (/\/ctc-screenings(\/search)?$/.test(path)) {
        return json({ screenings: [STUB_RECORD], totalPages: 1, totalElements: 1 });
      }
      if (path.endsWith(`/ctc-screenings/${STUB_ID}`)) return json(STUB_RECORD);
    }
    if (req.method() === 'POST' && path.endsWith('/ctc-screenings')) {
      created.push(req.postDataJSON());
      return json(STUB_RECORD);
    }
    return route.abort();
  });
  return created;
}

async function expectExactText(locator, expected) {
  // toHaveText trims and collapses whitespace, which would hide a trailing
  // space — compare the raw textContent instead.
  await expect(locator).toBeVisible({ timeout: 15_000 });
  const text = await locator.textContent();
  expect(text).toBe(expected);
  expect(text).not.toContain('null');
}

test.describe('CTC screenings — optional last name', () => {
  test('list row and detail page show the first name alone when there is no last name', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    await stubCtcApi(page);

    await page.goto('/ctc-screenings');
    await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
    const nameCell = page.locator('tbody tr').first().locator('td.cell-stack > div').first();
    await expectExactText(nameCell, 'Lakshmi');

    await page.goto(`/ctc-screenings/${STUB_ID}`);
    await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
    await expectExactText(page.locator('.patient-name-lg'), 'Lakshmi');
    await expectExactText(page.locator('.topbar-breadcrumb').getByText('Lakshmi'), 'Lakshmi');
    const avatar = page.locator('.patient-avatar-lg');
    await expect(avatar).toHaveAttribute('aria-label', 'Lakshmi');
    await expect(avatar).toHaveText('L');
  });

  test('new-record form: Last Name is optional and a blank one is sent as null', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    const created = await stubCtcApi(page);

    await page.goto('/ctc-screenings/new');
    const field = (label) => page.locator('.form-group').filter({
      has: page.locator('.form-label', { hasText: new RegExp(`^${label}\\*?$`) }),
    });

    const lastName = field('Last Name');
    await expect(lastName).toBeVisible({ timeout: 15_000 });
    await expect(lastName.locator('.required')).toHaveCount(0);
    await expect(lastName.locator('input')).not.toHaveAttribute('required', /.*/);
    await expect(field('First Name').locator('.required')).toHaveCount(1);

    await field('First Name').locator('input').fill('Lakshmi');
    const posted = page.waitForRequest(req =>
      req.method() === 'POST' && /\/ctc-screenings$/.test(new URL(req.url()).pathname));
    await page.getByRole('button', { name: /Save Screening/ }).click();
    await posted;

    expect(created).toHaveLength(1);
    expect(created[0]).toHaveProperty('firstName', 'Lakshmi');
    expect(created[0]).toHaveProperty('lastName', null);
    await expect(page).toHaveURL(new RegExp(`/ctc-screenings/${STUB_ID}$`));
  });
});
