// e2e/navigator/authed/users-form-autofill.spec.js
//
// Users → "+ Add User" form (UsersPage.js). In the dark theme Chrome autofilled
// First Name and Email with the logged-in admin's own details and painted them
// with its pale autofill background. The add form now opts out of autofill,
// and index.css covers any autofilled field with the theme surface and sets
// color-scheme per theme.
//
// What this can and can't check: Playwright's Chrome has no saved autofill
// profile, so the autofill paint itself is not reproducible here — that has to
// be checked by hand in a real Chrome. This covers the attributes, a hand-typed
// field's colours in the dark theme, and the computed color-scheme.
//
// Every API call (fetch/XHR) is stubbed: /navigators/me returns a DARK-theme
// profile so the theme is deterministic, /navigators returns an empty list,
// any other GET returns [] and any write is aborted and counted. Create User
// is never clicked and the form is never submitted.
//
// Needs an ADMIN session saved by e2e/setup/navigator.setup.js — the Users
// page is admin-only — and skips otherwise.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

const ME_URL = /\/navigators\/me(\?|$)/;

async function stubApi(page) {
  const writes = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${req.url()}`);
      return route.abort();
    }
    const url = req.url();
    if (ME_URL.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'e2e-admin', firstName: 'E2E', lastName: 'Admin',
          email: 'e2e-admin@example.com', role: 'ADMIN', theme: 'DARK',
        }),
      });
    }
    // Everything else — including /navigators, the page's own list, so the
    // table never shows real users — gets an empty array.
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  return writes;
}

// WCAG relative luminance of an rgb()/rgba() string.
function luminance(rgb) {
  const [r, g, b] = (rgb.match(/[\d.]+/g) || []).map(Number);
  const ch = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

async function openAddForm(page) {
  await page.goto('/users');
  await expect(page.locator('.app-shell')).toBeVisible({ timeout: 15_000 });
  // PrivateRoute sends a non-admin to /dashboard, so for them neither the button nor the notice ever appears.
  const addUser = page.getByRole('button', { name: '+ Add User' });
  await expect
    .poll(async () => (await addUser.count()) > 0 || !page.url().includes('/users'), { timeout: 15_000 })
    .toBe(true);
  test.skip(!page.url().includes('/users'), 'Saved navigator session is not an ADMIN — redirected away from /users');
  test.skip(
    (await page.getByText('Admin Access Required').count()) > 0,
    'Saved navigator session is not an ADMIN — Users page not reachable',
  );
  await page.getByRole('button', { name: '+ Add User' }).click();
  const form = page.locator('#user-form form');
  await expect(form).toBeVisible();
  return form;
}

test.describe('Users → Add User form — autofill and theme', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD (an ADMIN account) to enable');
  });

  test('add form and its text inputs opt out of autofill', async ({ page }) => {
    const writes = await stubApi(page);
    const form = await openAddForm(page);

    await expect(form).toHaveAttribute('autocomplete', 'off');

    const fields = [
      ['First name', 'new-user-first-name'],
      ['Last name', 'new-user-last-name'],
      ['user@previu.com', 'new-user-email'],
      ['e.g. 9876543210', 'new-user-whatsapp'],
    ];
    for (const [placeholder, name] of fields) {
      const input = form.getByPlaceholder(placeholder, { exact: true });
      await expect(input, placeholder).toHaveAttribute('autocomplete', 'off');
      await expect(input, placeholder).toHaveAttribute('name', name);
    }
    await expect(form.getByPlaceholder('e.g. 9876543210')).toHaveAttribute('type', 'tel');

    expect(writes).toEqual([]);
  });

  test('dark theme: typed field stays dark and readable; shell color-scheme is dark', async ({ page }) => {
    const writes = await stubApi(page);
    const form = await openAddForm(page);

    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');

    const firstName = form.getByPlaceholder('First name', { exact: true });
    await firstName.fill('Zara');
    await expect(firstName).toHaveValue('Zara');

    const { bg, fg } = await firstName.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, fg: cs.color };
    });
    const bgLum = luminance(bg);
    const fgLum = luminance(fg);
    expect(bgLum, `input background ${bg}`).toBeLessThan(0.2);
    const contrast = (Math.max(bgLum, fgLum) + 0.05) / (Math.min(bgLum, fgLum) + 0.05);
    expect(contrast, `text ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);

    const scheme = await page.locator('.app-shell').evaluate((el) => getComputedStyle(el).colorScheme);
    expect(scheme).toBe('dark');

    // Leave without submitting.
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('#user-form')).toHaveCount(0);
    expect(writes).toEqual([]);
  });
});
