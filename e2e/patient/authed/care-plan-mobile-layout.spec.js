// e2e/patient/authed/care-plan-mobile-layout.spec.js
//
// /patient/care-plan at phone width (390x844): the action items stack in one
// column of full-width cards that grow to fit their content. They used to sit
// in a 2-up sideways strip of fixed-height (260px) cards, which left ~99px of
// text width per card — four-line titles, dates breaking mid-phrase, the
// "Order these tests" button running past its card, and every card scrolling
// inside itself. Desktop (1280px) keeps the 3-across strip.
//
// The care-plan request is stubbed with three items: a doctor's lab-test
// suggestion (markers + due date), an ordinary item and a completed one. Other
// reads go to the real backend; every write is aborted and recorded, and each
// test asserts there were none. "Order these tests" is never clicked — the
// only click is the page's own "All" filter tab, which is local state.
//
// Runs with the session e2e/setup/patient.setup.js already saved — no login
// step here, same pattern as today.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const ANY_API_URL   = /\/api\//;
const CARE_PLAN_URL = /\/api\/patients\/[^/?]+\/care-plan(\?|$)/;

function isoDate(daysFromToday) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return d.toISOString().slice(0, 10);
}

const ITEMS = [
  {
    id: 'e2e-careplan-lab',
    description: 'Lab tests suggested: HbA1c, Fasting glucose, Lipid profile, TSH. Repeat in 6 weeks.',
    priority: 'HIGH', completed: false, authorRole: 'DOCTOR',
    createdAt: isoDate(-3), dueDate: isoDate(40),
  },
  {
    id: 'e2e-careplan-followup',
    description: 'Schedule a follow-up consultation with your physician.',
    priority: 'MEDIUM', completed: false, authorRole: 'NAVIGATOR',
    createdAt: isoDate(-5),
  },
  {
    id: 'e2e-careplan-done',
    description: 'Book an eye examination.',
    priority: 'LOW', completed: true, authorRole: 'NAVIGATOR',
    createdAt: isoDate(-20),
  },
];

async function stubCarePlan(page) {
  const unexpectedWrites = [];

  // Registered first, so it is matched last (Playwright tries the most
  // recently registered route first): reads fall through to the real
  // backend, writes never leave the browser.
  await page.route(ANY_API_URL, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    unexpectedWrites.push(`${route.request().method()} ${route.request().url()}`);
    await route.abort();
  });

  await page.route(CARE_PLAN_URL, (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ json: ITEMS });
  });

  return { unexpectedWrites };
}

const cards = (page) => page.locator('.careplan-card');

async function openCarePlanShowingAll(page) {
  await page.goto('/patient/care-plan');
  await expect(page).not.toHaveURL(/\/login$/);
  // Open is the default filter; "All" brings the completed item in too.
  await page.getByRole('button', { name: 'All', exact: true }).click();
  await expect(cards(page)).toHaveCount(ITEMS.length, { timeout: 15_000 });
}

test.describe('Patient Care Plan — layout', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  });

  test('phone width: cards stack full width, fit their content, nothing scrolls sideways', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { unexpectedWrites } = await stubCarePlan(page);
    await openCarePlanShowingAll(page);

    const viewportWidth = 390;
    const contentWidth = await page.locator('.careplan-carousel').evaluate(el => el.clientWidth);

    const boxes = [];
    for (let i = 0; i < ITEMS.length; i++) {
      const box = await cards(page).nth(i).boundingBox();
      expect(box, `card ${i} has a box`).not.toBeNull();
      expect(box.x, `card ${i} left edge`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `card ${i} right edge`).toBeLessThanOrEqual(viewportWidth);
      expect(box.width, `card ${i} width`).toBeGreaterThanOrEqual(contentWidth * 0.9);
      boxes.push(box);
    }
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].y, `card ${i} sits below card ${i - 1}`)
        .toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].height);
    }

    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);

    const inner = await cards(page).evaluateAll(els => els.map(el => ({
      scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
    })));
    inner.forEach((c, i) => {
      expect(c.scrollHeight, `card ${i} has no inner scroll`).toBeLessThanOrEqual(c.clientHeight);
    });

    const order = page.getByRole('button', { name: 'Order these tests' });
    await expect(order).toBeVisible();
    const orderBox = await order.boundingBox();
    expect(orderBox.height).toBeGreaterThanOrEqual(40);

    expect(unexpectedWrites).toEqual([]);
  });

  test('desktop width: cards stay three in a row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const { unexpectedWrites } = await stubCarePlan(page);
    await openCarePlanShowingAll(page);

    const boxes = [];
    for (let i = 0; i < ITEMS.length; i++) boxes.push(await cards(page).nth(i).boundingBox());
    for (let i = 1; i < boxes.length; i++) {
      expect(Math.abs(boxes[i].y - boxes[0].y), `card ${i} shares the first card's row`).toBeLessThanOrEqual(1);
      expect(boxes[i].x, `card ${i} sits right of card ${i - 1}`)
        .toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width);
    }

    expect(unexpectedWrites).toEqual([]);
  });
});
