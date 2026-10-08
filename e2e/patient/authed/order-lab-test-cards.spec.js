// e2e/patient/authed/order-lab-test-cards.spec.js
//
// The plan cards on the patient's Order a Lab Test page (step 1, "Choose
// Test") are .select-card buttons: selection is exposed through aria-pressed
// and a corner check, Enter/Space select from the keyboard, and the nested
// "View tests →" button opens the details without changing the selection.
// In the dark theme the selected card stays dark (it used to turn cream,
// hiding its near-white title) and "View tests →" stays readable.
//
// The catalog (POST /labtest/panel-pricing) and the package details are
// stubbed with page.route, and the profile has its theme and gender pinned.
// Every other write to the API — lab-test orders included — is aborted and
// recorded, and each test asserts there were none. "Find Available Slots" is
// never clicked, so nothing past step 1 runs.
//
// Runs with the session e2e/setup/patient.setup.js already saved — no login
// step here, same pattern as today.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const ANY_API_URL       = /\/api\//;
const PROFILE_URL       = /\/api\/patients\/[^/?]+$/;
const PANEL_PRICING_URL = /\/api\/labtest\/panel-pricing$/;
const PACKAGE_URL       = /\/api\/labtest\/catalog\/package\/[^/?]+$/;

const PLANS = [
  { code: 'T1',          skuId: 'E2E-SKU-T1',     name: 'T1 — Essential Panel', price: 1499, testsIncluded: 12, fasting: true },
  { code: 'T2',          skuId: 'E2E-SKU-T2',     name: 'T2 — Standard Panel',  price: 2999, testsIncluded: 48, fasting: true },
  { code: 'TUMOUR_MALE', skuId: 'E2E-SKU-TUMOUR', name: 'Tumour Panel (Male)',  price: 3499, testsIncluded: 6,  fasting: false },
];

async function stubLabTestPage(page, { theme = 'LIGHT' } = {}) {
  const unexpectedWrites = [];

  // Registered first, so it is matched last (Playwright tries the most
  // recently registered route first): reads fall through to the real
  // backend, writes never leave the browser.
  await page.route(ANY_API_URL, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    unexpectedWrites.push(`${route.request().method()} ${route.request().url()}`);
    await route.abort();
  });

  await page.route(PROFILE_URL, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const json = await response.json().catch(() => ({}));
    await route.fulfill({
      response,
      json: { ...json, theme, gender: 'MALE', assistantMode: 'LIGHT' },
    });
  });

  // panel-pricing is a read sent as a POST — answered here, never forwarded.
  await page.route(PANEL_PRICING_URL, (route) => route.fulfill({
    json: {
      panels: PLANS.map(p => ({
        code: p.code, name: p.name, skuId: p.skuId, skuType: 'SSKU',
        price: p.price, testsIncluded: p.testsIncluded, fasting: p.fasting,
      })),
    },
  }));

  await page.route(PACKAGE_URL, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({
      json: { testsIncluded: [
        { name: 'TSH', code: 'TSH', groupName: 'THYROID' },
        { name: 'HbA1c', code: 'HBA', groupName: 'DIABETES' },
      ] },
    });
  });

  return { unexpectedWrites };
}

async function openOrderPage(page) {
  await page.goto('/patient/lab-tests/order');
  await expect(page).not.toHaveURL(/\/login$/);
  await expect(card(page, PLANS[0].name)).toBeVisible({ timeout: 15_000 });
}

const cards = (page) => page.locator('.select-card');
const card  = (page, name) => cards(page).filter({ hasText: name });
const viewTests = (page, name) => card(page, name).getByRole('button', { name: 'View tests →' });
// The modal has two: the header's × (aria-label) and the footer's text button.
const closeButton = (dialog) => dialog.getByRole('button', { name: 'Close', exact: true }).first();

async function expectOnlySelected(page, name) {
  for (const plan of PLANS) {
    await expect(card(page, plan.name)).toHaveAttribute('aria-pressed', String(plan.name === name));
  }
}

// Runs in the page: the element's effective background (its own, composited
// over every translucent ancestor) and its text colour, as [r, g, b] 0–255.
function readColours(el, textSelector) {
  const parse = (s) => {
    const m = s.match(/rgba?\(([^)]+)\)/);
    if (!m) return [0, 0, 0, 0];
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  };
  const layers = [];
  for (let n = el; n; n = n.parentElement) {
    const c = parse(getComputedStyle(n).backgroundColor);
    if (c[3] > 0) layers.push(c);
    if (c[3] >= 1) break;
  }
  let bg = [255, 255, 255];
  for (const [r, g, b, a] of layers.reverse()) {
    bg = [r * a + bg[0] * (1 - a), g * a + bg[1] * (1 - a), b * a + bg[2] * (1 - a)];
  }
  const textEl = textSelector ? el.querySelector(textSelector) : el;
  const text = parse(getComputedStyle(textEl).color).slice(0, 3);
  return { bg, text };
}

function luminance([r, g, b]) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test.describe('Patient Order a Lab Test — plan cards', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  });

  test('click and Space select one card at a time', async ({ page }) => {
    const { unexpectedWrites } = await stubLabTestPage(page);
    await openOrderPage(page);

    await expect(cards(page)).toHaveCount(PLANS.length);
    await expectOnlySelected(page, null);

    await card(page, PLANS[0].name).click();
    await expectOnlySelected(page, PLANS[0].name);

    await card(page, PLANS[1].name).focus();
    await page.keyboard.press('Space');
    await expectOnlySelected(page, PLANS[1].name);

    expect(unexpectedWrites).toEqual([]);
  });

  test('selecting a second card moves the selection', async ({ page }) => {
    const { unexpectedWrites } = await stubLabTestPage(page);
    await openOrderPage(page);

    await card(page, PLANS[0].name).click();
    await expectOnlySelected(page, PLANS[0].name);
    await card(page, PLANS[2].name).click();
    await expectOnlySelected(page, PLANS[2].name);

    expect(unexpectedWrites).toEqual([]);
  });

  test('"View tests →" opens the details without changing the selection', async ({ page }) => {
    const { unexpectedWrites } = await stubLabTestPage(page);
    await openOrderPage(page);

    await card(page, PLANS[0].name).click();
    await expectOnlySelected(page, PLANS[0].name);

    // Mouse, on an unselected card.
    await viewTests(page, PLANS[1].name).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(PLANS[1].name);
    await expectOnlySelected(page, PLANS[0].name);
    await closeButton(dialog).click();
    await expect(dialog).toHaveCount(0);

    // Keyboard: Enter and Space on the nested button must not reach the card.
    for (const key of ['Enter', 'Space']) {
      await viewTests(page, PLANS[2].name).focus();
      await page.keyboard.press(key);
      await expect(dialog).toBeVisible();
      await expectOnlySelected(page, PLANS[0].name);
      await closeButton(dialog).click();
      await expect(dialog).toHaveCount(0);
    }

    expect(unexpectedWrites).toEqual([]);
  });

  test('dark theme: the selected card stays dark and every label is readable', async ({ page }) => {
    const { unexpectedWrites } = await stubLabTestPage(page, { theme: 'DARK' });
    await openOrderPage(page);
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');

    await card(page, PLANS[0].name).click();
    await expectOnlySelected(page, PLANS[0].name);
    // Let the background transition finish before reading colours.
    await page.waitForTimeout(300);

    const selected = await card(page, PLANS[0].name).evaluate(readColours, '.select-card__title');
    expect(luminance(selected.bg)).toBeLessThan(0.2);
    expect(contrast(selected.text, selected.bg)).toBeGreaterThanOrEqual(4.5);

    for (const plan of PLANS.slice(1)) {
      const unselected = await card(page, plan.name).evaluate(readColours, '.select-card__action');
      expect(contrast(unselected.text, unselected.bg), `${plan.name} "View tests →"`).toBeGreaterThanOrEqual(4.5);
    }

    expect(unexpectedWrites).toEqual([]);
  });
});
