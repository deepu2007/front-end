// e2e/doctor/authed/recommendations-table.spec.js
//
// The Recommendations tab of the doctor's "AI Actions to Review" card
// (ReportReviewCard.jsx) on /doctor/home: one paged table of AI lifestyle
// points, decided in bulk after a confirm step.
//
// Everything the page reads is answered by page.route, so the specs never
// depend on what is in the environment, and nothing is written:
//
//   - GET  /report-reviews/lifestyle         → stub rows, paged like the server
//                                               ({ pending, reviewed, pendingTotal,
//                                               page, size }), or the old unpaged
//                                               shape with { legacy: true }
//   - GET  /report-reviews/pending|reviewed  → the other two tabs' stubs
//   - GET  /navigators/me                    → the theme to render in
//   - every other GET                        → []
//   - POST /doctor/lifestyle-items/bulk      → recorded and answered locally,
//                                               never sent to the backend
//   - every other write                      → recorded and aborted; each test
//                                               asserts there were none
//
// NOTE: playwright.config.js has no doctor-authed project, so the default
// config does not pick this file up (same as team-chat-directory.spec.js).
// It needs a saved doctor session at e2e/.auth/doctor.json and skips cleanly
// without one. It also has to run against a build that has this tab, i.e.
// PREVIU_BASE_URL pointing at a preview or at http://localhost:3000.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('doctor');
// Report dates are date-only strings; pin the zone so "1 Oct 2026" is stable.
test.use({ timezoneId: 'Asia/Kolkata' });

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

const NAMES = ['Asha Verma', 'Ravi Kumar', 'Meena Iyer', 'Joseph Mathew', 'Fatima Shaikh'];

// Deliberately NOT in date order: the table must keep the server's order.
function makeRows(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `e2e-rec-${i}`,
    patientId: `e2e-pat-${i % NAMES.length}`,
    patientName: NAMES[i % NAMES.length],
    domain: ['Diet', 'Sleep', 'Activity'][i % 3],
    habitChange: `Recommendation ${i}: walk 30 minutes after dinner`,
    timeWindow: '4 weeks',
    rationale: `Rationale ${i}: fasting glucose has risen since the last report.`,
    drawDate: `2026-10-${String(1 + ((i * 7) % 20)).padStart(2, '0')}`,
    createdAt: `2026-10-${String(1 + ((i * 3) % 20)).padStart(2, '0')}T09:00:00Z`,
  }));
}

const TO_REVIEW = [
  { triageResultId: 'e2e-t1', patientId: 'e2e-pat-0', patientName: 'Asha Verma', riskLevel: 'HIGH', riskScore: 72,
    drawDate: '2026-10-19', suggestedActions: [{ id: 'e2e-a1', title: 'Statin review', priority: 'HIGH' }] },
];
const REVIEWED = [
  { reviewId: 'e2e-r1', triageResultId: 'e2e-t9', patientId: 'e2e-pat-2', patientName: 'Meena Iyer', drawDate: '2026-10-01',
    riskLevel: 'MODERATE', riskScore: 44, outcome: 'ADJUSTED', note: 'Lower risk.', acceptedActionCount: 1, reviewedAt: '2026-10-10' },
];

/**
 * @param {object} opts
 * @param {Array}  opts.rows        every pending point, in server order
 * @param {boolean} [opts.legacy]   answer in the old unpaged shape (no pendingTotal)
 * @param {function} [opts.bulk]    (ids, action) => { succeeded, failed } or a number (HTTP status)
 * @param {string} [opts.theme]     'LIGHT' | 'DARK'
 */
async function stubPage(page, { rows, legacy = false, bulk, theme = 'LIGHT' }) {
  const calls = { lists: [], bulk: [], blockedWrites: [] };
  const decided = new Set();

  // Registered first, so it is tried last.
  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'GET') return route.fulfill(json([]));
    calls.blockedWrites.push(`${req.method()} ${new URL(req.url()).pathname}`);
    return route.abort();
  });

  await page.route(/\/api\/navigators\/me(\?|$)/, route => route.fulfill(json({ theme })));
  await page.route(/\/api\/report-reviews\/pending(\?|$)/, route => route.fulfill(json(TO_REVIEW)));
  await page.route(/\/api\/report-reviews\/reviewed(\?|$)/, route => route.fulfill(json(REVIEWED)));

  await page.route(/\/api\/report-reviews\/lifestyle(\?|$)/, (route) => {
    const url = new URL(route.request().url());
    calls.lists.push(url);
    const left = rows.filter(r => !decided.has(r.id));
    if (legacy) return route.fulfill(json({ pending: left, reviewed: [] }));
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const hits = q ? left.filter(r => `${r.patientName} ${r.habitChange}`.toLowerCase().includes(q)) : left;
    const pg = Number(url.searchParams.get('page') || 0);
    const size = Number(url.searchParams.get('size') || 25);
    return route.fulfill(json({
      pending: hits.slice(pg * size, pg * size + size), reviewed: [], pendingTotal: hits.length, page: pg, size,
    }));
  });

  await page.route(/\/api\/doctor\/lifestyle-items\/bulk(\?|$)/, (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.fallback();
    const body = req.postDataJSON();
    calls.bulk.push({ method: req.method(), path: new URL(req.url()).pathname, body });
    const reply = bulk ? bulk(body.ids, body.action) : { succeeded: body.ids, failed: [] };
    if (typeof reply === 'number') return route.fulfill(json({ message: 'error' }, reply));
    reply.succeeded.forEach(id => decided.add(id));
    return route.fulfill(json(reply));
  });

  return calls;
}

async function openTab(page) {
  await page.goto('/doctor/home');
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
  const tab = page.locator('#report-reviews [role=tab]', { hasText: 'Recommendations' });
  await expect(tab).toBeVisible({ timeout: 20_000 });
  await tab.click();
  return page.locator('#report-reviews .rrec');
}

const bodyRows = rec => rec.locator('tbody tr.rrec-row');
const rowBox = (rec, i) => bodyRows(rec).nth(i).locator('input[type=checkbox]');
const headerBox = rec => rec.getByRole('checkbox', { name: 'Select all on this page' });
const acceptBtn = rec => rec.getByRole('button', { name: 'Accept selected' });
const rejectBtn = rec => rec.getByRole('button', { name: 'Reject selected' });

let calls;

test.describe('Doctor dashboard — Recommendations table', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
  });

  test.afterEach(() => {
    if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
    calls = undefined;
  });

  test('keeps the server order, one table with a Patient column and no per-row buttons', async ({ page }) => {
    const rows = makeRows(6);
    calls = await stubPage(page, { rows });
    const rec = await openTab(page);
    await expect(bodyRows(rec)).toHaveCount(6);

    const shown = await bodyRows(rec).locator('.rrec-habit').allTextContents();
    expect(shown).toEqual(rows.map(r => r.habitChange));

    await expect(rec.locator('thead th')).toHaveText(['Select', 'Patient', 'Recommendation', 'Focus area', 'Window', 'Report date']);
    await expect(bodyRows(rec).first().locator('td.rrec-c-patient')).toHaveText('Asha Verma');
    await expect(bodyRows(rec).first().locator('td.rrec-c-date')).toHaveText('1 Oct 2026');
    // No "group by patient" headings and no per-row decisions.
    await expect(rec.locator('.field-label')).toHaveCount(0);
    await expect(rec.locator('tbody').getByRole('button', { name: /^(Accept|Reject)$/ })).toHaveCount(0);

    const first = calls.lists[0];
    expect(first.searchParams.get('page')).toBe('0');
    expect(first.searchParams.get('size')).toBe('25');
  });

  test('header count is pendingTotal, and the pager shows 25 a page', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(37) });
    const rec = await openTab(page);
    await expect(rec.locator('.rrec-title')).toHaveText('Recommendations (37)');
    await expect(bodyRows(rec)).toHaveCount(25);
    await expect(rec.getByText('Showing 1–25 of 37')).toBeVisible();

    await rowBox(rec, 0).check();
    await rec.getByRole('button', { name: 'Next page' }).click();
    await expect(rec.getByText('Showing 26–37 of 37')).toBeVisible();
    await expect(rec.locator('.rrec-count')).toHaveText('0 selected');
  });

  test('search is sent as q after the debounce and clears the selection', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(10) });
    const rec = await openTab(page);
    await rowBox(rec, 0).check();
    await expect(rec.locator('.rrec-count')).toHaveText('1 selected');

    const before = calls.lists.length;
    await rec.getByLabel('Search recommendations').fill('ravi');
    await page.waitForTimeout(150);
    expect(calls.lists.length, 'nothing is sent while typing').toBe(before);

    await expect.poll(() => calls.lists.some(u => u.searchParams.get('q') === 'ravi')).toBe(true);
    const sent = calls.lists.find(u => u.searchParams.get('q') === 'ravi');
    expect(sent.searchParams.get('page')).toBe('0');
    await expect(bodyRows(rec)).toHaveCount(2);
    await expect(rec.locator('.rrec-count')).toHaveText('0 selected');

    await rec.getByLabel('Search recommendations').fill('nobody');
    await expect(rec.getByText('No recommendations match')).toBeVisible();
    await expect(rec.getByLabel('Search recommendations')).toHaveAttribute('maxlength', '100');
  });

  test('header checkbox selects the page and shows the indeterminate state', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(4) });
    const rec = await openTab(page);
    await expect(rec.locator('.rrec-count')).toHaveText('0 selected');
    await expect(rec.locator('.rrec-count')).toHaveAttribute('aria-live', 'polite');

    await rowBox(rec, 1).check();
    await expect(rec.locator('.rrec-count')).toHaveText('1 selected');
    expect(await headerBox(rec).evaluate(el => el.indeterminate)).toBe(true);

    await headerBox(rec).click();
    await expect(rec.locator('.rrec-count')).toHaveText('4 selected');
    expect(await headerBox(rec).evaluate(el => el.indeterminate)).toBe(false);
    await expect(headerBox(rec)).toBeChecked();

    await headerBox(rec).click();
    await expect(rec.locator('.rrec-count')).toHaveText('0 selected');
  });

  test('both buttons are disabled with nothing selected and above 50', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(60) });
    // One page of 60 (registered last, so it wins over stubPage's paging).
    await page.route(/\/api\/report-reviews\/lifestyle(\?|$)/, route => route.fulfill(json({
      pending: makeRows(60), reviewed: [], pendingTotal: 60, page: 0, size: 100,
    })));
    const rec = await openTab(page);
    await expect(acceptBtn(rec)).toBeDisabled();
    await expect(rejectBtn(rec)).toBeDisabled();
    await expect(rec.getByText('Select rows to accept or reject')).toBeVisible();

    await rowBox(rec, 0).check();
    await expect(acceptBtn(rec)).toBeEnabled();
    await expect(rejectBtn(rec)).toBeEnabled();

    await headerBox(rec).click();
    await expect(rec.locator('.rrec-count')).toHaveText('60 selected');
    await expect(acceptBtn(rec)).toBeDisabled();
    await expect(rejectBtn(rec)).toBeDisabled();
    await expect(rec.getByText('Select 50 or fewer at a time')).toBeVisible();
    expect(calls.bulk).toEqual([]);
  });

  test('confirm then Accept sends the selected ids once', async ({ page }) => {
    const rows = makeRows(6);
    calls = await stubPage(page, { rows });
    const rec = await openTab(page);
    await rowBox(rec, 0).check();
    await rowBox(rec, 2).check();
    await rowBox(rec, 5).check();

    await acceptBtn(rec).click();
    const dialog = page.getByRole('dialog');
    // Rows 0 and 5 are the same patient.
    await expect(dialog).toContainText('Accept 3 recommendations for 2 patients?');
    await expect(dialog).toContainText("They will be added to the patients' Lifestyle tabs and care plans.");
    await expect(dialog.getByRole('textbox')).toHaveCount(0);

    await dialog.getByRole('button', { name: 'Accept 3' }).dblclick();
    await expect(dialog).toHaveCount(0);
    await expect(rec.getByText('3 accepted')).toBeVisible();

    expect(calls.bulk).toHaveLength(1);
    expect(calls.bulk[0].method).toBe('POST');
    expect(calls.bulk[0].path).toMatch(/\/api\/doctor\/lifestyle-items\/bulk$/);
    expect(calls.bulk[0].body).toEqual({ ids: [rows[0].id, rows[2].id, rows[5].id], action: 'ACCEPT' });

    // The page is fetched again and refills without the accepted rows.
    await expect(bodyRows(rec)).toHaveCount(3);
    await expect(rec.locator('.rrec-title')).toHaveText('Recommendations (3)');
  });

  test('Reject asks first, with no reason field; Cancel and Escape send nothing', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(3) });
    const rec = await openTab(page);
    await rowBox(rec, 0).check();

    await rejectBtn(rec).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Reject 1 recommendation for 1 patient?');
    await expect(dialog.getByRole('textbox')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(rejectBtn(rec)).toBeFocused();

    await acceptBtn(rec).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Cancel' }), 'focus stays inside the dialog').toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(acceptBtn(rec)).toBeFocused();

    expect(calls.bulk).toEqual([]);
    await expect(rec.locator('.rrec-count')).toHaveText('1 selected');
  });

  test('a partial failure keeps the failed rows selected and says why', async ({ page }) => {
    const rows = makeRows(4);
    calls = await stubPage(page, {
      rows,
      bulk: ids => ({ succeeded: ids.slice(0, 1), failed: [{ id: ids[1], reason: 'ALREADY_REVIEWED' }, { id: ids[2], reason: 'FAILED' }] }),
    });
    const rec = await openTab(page);
    await rowBox(rec, 0).check();
    await rowBox(rec, 1).check();
    await rowBox(rec, 2).check();
    await acceptBtn(rec).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Accept 3' }).click();

    await expect(rec.getByText('1 accepted, 2 failed')).toBeVisible();
    await expect(rec.getByText(`${rows[1].habitChange} (${rows[1].patientName}): it was already reviewed.`)).toBeVisible();
    await expect(rec.getByText(`${rows[2].habitChange} (${rows[2].patientName}): it couldn't be saved, please try again.`)).toBeVisible();

    await expect(bodyRows(rec)).toHaveCount(3);
    await expect(rec.locator('.rrec-count')).toHaveText('2 selected');
    await expect(bodyRows(rec).filter({ hasText: rows[1].habitChange }).locator('input[type=checkbox]')).toBeChecked();
    await expect(bodyRows(rec).filter({ hasText: rows[2].habitChange }).locator('input[type=checkbox]')).toBeChecked();
    expect(calls.bulk).toHaveLength(1);
  });

  test('a server error keeps the selection and offers Retry', async ({ page }) => {
    let fail = true;
    calls = await stubPage(page, { rows: makeRows(3), bulk: ids => (fail ? 500 : { succeeded: ids, failed: [] }) });
    const rec = await openTab(page);
    await rowBox(rec, 0).check();
    await rejectBtn(rec).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reject 1' }).click();

    await expect(rec.getByRole('alert')).toContainText("Couldn't reject the selected recommendations");
    await expect(rec.locator('.rrec-count')).toHaveText('1 selected');

    fail = false;
    await rec.getByRole('button', { name: 'Retry' }).click();
    await expect(rec.getByText('1 rejected')).toBeVisible();
    expect(calls.bulk.map(c => c.body.action)).toEqual(['REJECT', 'REJECT']);
  });

  test('a reply without pendingTotal (older server) is unpaged and disables bulk', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(30), legacy: true });
    const rec = await openTab(page);
    await expect(bodyRows(rec)).toHaveCount(30);
    await expect(rec.locator('.rrec-title')).toHaveText('Recommendations (30)');
    await expect(rec.getByRole('button', { name: 'Next page' })).toHaveCount(0);

    await rowBox(rec, 0).check();
    await expect(acceptBtn(rec)).toBeDisabled();
    await expect(rejectBtn(rec)).toBeDisabled();
    await expect(rec.getByText('Bulk actions need the updated server')).toBeVisible();

    // Search runs in the browser over the rows already loaded.
    const sent = calls.lists.length;
    await rec.getByLabel('Search recommendations').fill('meena');
    await expect(bodyRows(rec)).toHaveCount(6);
    await page.waitForTimeout(600);
    expect(calls.lists.length).toBe(sent);
  });

  test('the To review and Reviewed tabs render as before', async ({ page }) => {
    calls = await stubPage(page, { rows: makeRows(2) });
    await page.goto('/doctor/home');
    if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
    const card = page.locator('#report-reviews');
    await expect(card.getByRole('tab', { name: 'To review (1)' })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
    await expect(card.getByRole('tab', { name: 'Recommendations (2)' })).toBeVisible();
    const row = card.locator('button.card-row').first();
    await expect(row).toContainText('Asha Verma');
    await expect(row.locator('.badge')).toHaveText('HIGH · 72');
    await row.click();
    await expect(card.locator('label.card-row')).toContainText('Statin review');
    await expect(card.getByRole('button', { name: 'Agree' })).toBeVisible();

    await card.getByRole('tab', { name: 'Reviewed' }).click();
    await expect(card.locator('button.card-row').first()).toContainText('Meena Iyer');
    await expect(card.getByText('Adjusted')).toBeVisible();
    await expect(card.getByText('Your note: Lower risk.')).toBeVisible();
    await expect(card.locator('.rrec')).toHaveCount(0);
  });

  test('at 390x844 the rows are cards with 44px checkboxes and no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    calls = await stubPage(page, { rows: makeRows(8) });
    const rec = await openTab(page);
    await expect(bodyRows(rec)).toHaveCount(8);
    await expect(rec.locator('thead')).toBeHidden();

    const sizes = await rec.locator('.rrec-check').evaluateAll(els => els.map(e => {
      const r = e.getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)];
    }));
    for (const [w, h] of sizes) {
      expect(w).toBeGreaterThanOrEqual(44);
      expect(h).toBeGreaterThanOrEqual(44);
    }
    const heights = await bodyRows(rec).evaluateAll(els => els.map(e => e.getBoundingClientRect().height));
    heights.forEach(h => expect(h).toBeGreaterThanOrEqual(64));

    const overflow = await page.evaluate(() => {
      const main = document.querySelector('.main-content');
      return {
        doc: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        main: main ? main.scrollWidth - main.clientWidth : 0,
      };
    });
    expect(overflow).toEqual({ doc: 0, main: 0 });

    // The bulk bar sits above the bottom tab bar, not behind it.
    await bodyRows(rec).nth(4).scrollIntoViewIfNeeded();
    const bar = await rec.locator('.rrec-actions').boundingBox();
    const tabs = await page.locator('.doctor-bottom-tabs').boundingBox();
    if (bar && tabs) expect(bar.y + bar.height).toBeLessThanOrEqual(tabs.y + 1);
  });

  [['LIGHT', 1280], ['DARK', 1280], ['LIGHT', 390], ['DARK', 390]].forEach(([theme, width]) => {
    test(`text contrast is at least 4.5:1 in the ${theme.toLowerCase()} theme at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      calls = await stubPage(page, { rows: makeRows(4), theme });
      const rec = await openTab(page);
      await expect(page.locator(`.app-shell[data-theme="${theme.toLowerCase()}"]`)).toBeVisible();
      await rowBox(rec, 0).check(); // enables the bulk buttons, so they are checked too
      await rec.locator('.rrec-text').first().hover();

      const failures = await rec.evaluate(root => {
        const parse = (c) => {
          const m = /rgba?\(([^)]+)\)/.exec(c || '');
          if (!m) return null;
          const [r, g, b, a = 1] = m[1].split(',').map(Number);
          return { r, g, b, a };
        };
        const over = (top, bottom) => ({
          r: top.r * top.a + bottom.r * (1 - top.a),
          g: top.g * top.a + bottom.g * (1 - top.a),
          b: top.b * top.a + bottom.b * (1 - top.a),
          a: 1,
        });
        const lum = ({ r, g, b }) => {
          const f = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const background = (el) => {
          const layers = [];
          for (let n = el; n; n = n.parentElement) {
            const cs = getComputedStyle(n);
            const grad = /gradient/.test(cs.backgroundImage) ? parse(cs.backgroundImage) : null;
            if (grad && grad.a > 0) layers.push(grad);
            const c = parse(cs.backgroundColor);
            if (c && c.a > 0) layers.push(c);
            if (layers.length && layers[layers.length - 1].a >= 1) break;
          }
          let out = { r: 255, g: 255, b: 255, a: 1 };
          for (let i = layers.length - 1; i >= 0; i--) out = over(layers[i], out);
          return out;
        };
        const bad = [];
        root.querySelectorAll('*').forEach((el) => {
          const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
          if (!own || el.closest(':disabled') || el.closest('.mlist-sr-only')) return;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') return;
          const bg = background(el);
          const fg = over(parse(getComputedStyle(el).color), bg);
          const [hi, lo] = [lum(fg), lum(bg)].sort((x, y) => y - x);
          const ratio = (hi + 0.05) / (lo + 0.05);
          if (ratio < 4.5) bad.push(`${el.className || el.tagName} "${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
        });
        return bad;
      });
      expect(failures).toEqual([]);
    });
  });
});
