// e2e/navigator/authed/search-pickers-theme.spec.js
//
// Covers the two type-ahead chat pickers in the Navigator portal:
//   - PatientSearchPicker   — Patient Messages → "+" (New message)
//   - SubscriberSearchPicker — patient detail → Guardian Dubai → "Link to a subscriber"
//
// The patient picker's card was hardcoded #fff, so in the dark theme it
// rendered as a white card with the theme's near-white text on it. Both
// pickers now use .dialog/.dialog--picker and the shared .picker-* classes.
//
// Every search is stubbed with page.route, and nothing in the result list
// is clicked, so no conversation is started and no patient is linked. As a
// backstop, any POST/PUT that would do either is aborted and counted.
//
// The theme is whatever the saved navigator session's profile says (Layout.js
// sets it on .app-shell). The "card is not white" check only applies in the
// dark theme; the readability check runs in both.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');

const PATIENT_SEARCH_URL = /\/patients\/search(\?|$)/;
const SUBSCRIBER_SEARCH_URL = /\/subscribers\/search(\?|$)/;
// createOrGet a conversation / link a patient to a subscriber.
const WRITE_URL = /\/(conversations|patients\/[^/]+\/subscriber-link)(\/|\?|$)/;

const STUB_PATIENT = { id: 'e2e-picker-patient', firstName: 'Zara', lastName: 'Quillfeather', phone: '+91 98765 43210' };
const STUB_SUBSCRIBER = { id: 'e2e-picker-subscriber', firstName: 'Omar', lastName: 'Fenwhistle', email: 'omar.fenwhistle@example.com' };

// Fail closed: abort any write the pickers could trigger, and record it.
async function blockWrites(page) {
  const writes = [];
  await page.route(WRITE_URL, (route) => {
    const method = route.request().method();
    if (method === 'GET') return route.fallback();
    // Opening /patient-messages selects a conversation and marks it read (useHumanChat). That is the page, not
    // the picker, and the app ignores its failure, so abort it without counting it.
    if (method === 'PATCH' && /\/conversations\/[^/]+\/read$/.test(route.request().url())) return route.abort();
    writes.push(`${method} ${route.request().url()}`);
    return route.abort();
  });
  return writes;
}

async function currentTheme(page) {
  return page.locator('.app-shell').first().getAttribute('data-theme');
}

// WCAG contrast ratio between an element's text colour and the opaque
// background it sits on (walks up past transparent ancestors).
async function contrastOf(locator) {
  return locator.evaluate((el) => {
    const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const bgOf = (node) => {
      for (let n = node; n; n = n.parentElement) {
        const [r, g, b, a = 1] = parse(getComputedStyle(n).backgroundColor);
        if (a > 0.95) return [r, g, b];
      }
      return [255, 255, 255];
    };
    const lum = ([r, g, b]) => {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    };
    const fg = lum(parse(getComputedStyle(el).color));
    const bg = lum(bgOf(el));
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
}

async function expectPickerThemed(page, dialog, theme) {
  const card = dialog.locator('.dialog--picker');
  await expect(card).toBeVisible();

  if (theme === 'dark') {
    const bg = await card.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg, 'picker card background in dark theme').not.toBe('rgb(255, 255, 255)');

    const inputBg = await dialog.locator('input.form-input').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(inputBg, 'search input background in dark theme').not.toBe('rgb(255, 255, 255)');
  }

  expect(await contrastOf(dialog.locator('.picker-title')), 'title contrast').toBeGreaterThanOrEqual(4.5);
}

async function expectRowReadable(row, name, meta) {
  await expect(row).toBeVisible();
  const nameEl = row.locator('.picker-row__name');
  const metaEl = row.locator('.picker-muted').first();
  await expect(nameEl).toHaveText(name);
  await expect(metaEl).toHaveText(meta);
  expect(await contrastOf(nameEl), 'result name contrast').toBeGreaterThanOrEqual(4.5);
  expect(await contrastOf(metaEl), 'result phone/email contrast').toBeGreaterThanOrEqual(4.5);
}

test.describe('Chat search pickers — theme', () => {
  test('patient picker follows the theme and its results are readable', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');

    const writes = await blockWrites(page);
    const searches = [];
    await page.route(PATIENT_SEARCH_URL, async (route) => {
      searches.push(new URL(route.request().url()).searchParams.get('searchTerm'));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ patients: [STUB_PATIENT], totalElements: 1 }),
      });
    });

    await page.goto('/patient-messages');
    const plus = page.getByRole('button', { name: 'New message' });
    await expect(plus).toBeVisible({ timeout: 15_000 });
    await plus.click();

    // A doctor session gets NewConversationPicker here instead — not covered.
    const dialog = page.getByRole('dialog', { name: 'Message a patient' });
    await expect(dialog).toBeVisible();
    test.skip((await dialog.locator('.dialog--picker').count()) === 0, 'Session is not a navigator — PatientSearchPicker not shown');

    const theme = await currentTheme(page);
    test.info().annotations.push({ type: 'theme', description: theme || 'unknown' });

    await expect(dialog.getByText("Start typing a patient's name or phone number.")).toBeVisible();
    await expectPickerThemed(page, dialog, theme);

    await dialog.getByRole('textbox', { name: 'Search patients' }).fill('Zara');
    const row = dialog.locator('.picker-row').filter({ hasText: 'Zara Quillfeather' });
    await expectRowReadable(row, 'Zara Quillfeather', STUB_PATIENT.phone);

    // Hover uses --bg-hover, and the row stays readable on it.
    await row.hover();
    expect(await contrastOf(row.locator('.picker-row__name')), 'hovered name contrast').toBeGreaterThanOrEqual(4.5);

    expect(searches).toContain('Zara');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    expect(writes).toEqual([]);
  });

  test('subscriber picker follows the theme and its results are readable', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');

    const writes = await blockWrites(page);
    await page.route(SUBSCRIBER_SEARCH_URL, (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([STUB_SUBSCRIBER]),
    }));

    // Team Chat has no control that opens this picker today, so it is reached
    // through SubscriberLinkPanel on a patient's Overview tab — which only
    // offers it when that patient is not yet linked to a subscriber.
    await page.goto('/patients');
    await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
    const firstPatientRow = page.getByTestId('patient-row-link').first();
    test.skip((await firstPatientRow.count()) === 0, 'No patients in this environment to open');
    await firstPatientRow.click();
    await expect(page).toHaveURL(/\/patients\/[^/]+$/);
    await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });

    const linkButton = page.getByRole('button', { name: 'Link to a subscriber' });
    test.skip((await linkButton.count()) === 0, 'First patient is already linked — subscriber picker not reachable');
    await linkButton.click();

    const dialog = page.getByRole('dialog', { name: 'Find a subscriber' });
    await expect(dialog).toBeVisible();

    const theme = await currentTheme(page);
    test.info().annotations.push({ type: 'theme', description: theme || 'unknown' });

    await expect(dialog.getByText("Start typing a subscriber's name or email.")).toBeVisible();
    await expectPickerThemed(page, dialog, theme);

    await dialog.getByRole('textbox', { name: 'Search subscribers' }).fill('Omar');
    const row = dialog.locator('.picker-row').filter({ hasText: 'Omar Fenwhistle' });
    await expectRowReadable(row, 'Omar Fenwhistle', STUB_SUBSCRIBER.email);

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    expect(writes).toEqual([]);
  });
});
