// e2e/doctor/authed/patient-snapshot-alignment.spec.js
//
// The snapshot strip on the doctor's patient page (PatientSnapshot.jsx, with
// RiskTrendCard.jsx as its first tile): Risk | Open items | Last visit | Next visit.
//
// The four tiles share one grid row, so they read as one strip only when their
// content lines up:
//   - every label, and every main value, starts at the same height
//   - every tile's content starts at the same left edge (the Risk tile has the
//     same 1px border as the others, with no wider accent edge)
//   - "View reports →" starts where the line of text above it starts
//   - Open items is a <button>: stretched to the row's height, it used to
//     centre its content; it is pinned to the top like the others
//
// A LOW → MODERATE rise keeps its loud state: the red "▲ … · was LOW" chip.
//
// Everything the page reads is answered by page.route, so the spec never
// depends on what is in the environment, and nothing is written:
//
//   - GET /doctor/patients/:id               → PATIENT
//   - GET /doctor/triage-reports             → REPORTS (34 LOW → 53 MODERATE)
//   - GET /doctor/action-items               → 14 open items
//   - GET /doctor/appointments               → one completed visit
//   - GET /patients/:id/effective-panel      → 38 recommendations
//   - GET /navigators/me                     → the theme to render in
//   - every other GET under /api/            → []
//   - every write, to any URL                → recorded and aborted; each test
//                                               asserts there were none
//
// NOTE: playwright.config.js has no doctor-authed project, so the default
// config does not pick this file up (same as the other doctor/authed specs).
// It needs a saved doctor session at e2e/.auth/doctor.json and skips cleanly
// without one. It also has to run against a build that has this change, i.e.
// PREVIU_BASE_URL pointing at a preview or a local build.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('doctor');

const WIDE = [1280, 1440, 1920];
const THEMES = ['LIGHT', 'DARK'];
const HEIGHT = 900;

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = body => ({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

const PID = '5f0e6a12-9c3b-4d7e-8a21-000000000001';
const markers = pairs => JSON.stringify({
  risk_level: 'moderate', markers: pairs.map(([name, status]) => ({ name, status, value: 1 })),
});
// Newest first: a rise from LOW into MODERATE.
const REPORTS = [
  { id: 'r2', patientId: PID, consensusRiskScore: 53, consensusRiskLevel: 'MODERATE', drawDate: '2026-09-18', createdAt: '2026-09-18T10:00:00Z',
    claudeRawResponse: markers([['HbA1c', 'high'], ['LDL Cholesterol', 'high'], ['Vitamin D', 'low'], ['TSH', 'elevated'], ['ALT', 'normal']]) },
  { id: 'r1', patientId: PID, consensusRiskScore: 34, consensusRiskLevel: 'LOW', drawDate: '2026-03-02', createdAt: '2026-03-02T10:00:00Z',
    claudeRawResponse: markers([['HbA1c', 'elevated'], ['LDL Cholesterol', 'high'], ['Vitamin D', 'normal'], ['TSH', 'normal']]) },
];
const PATIENT = {
  id: PID, patientCode: 'PRV-7K3M9Q', firstName: 'Aarav', lastName: 'Sharma', age: 66, gender: 'MALE',
  phone: '+91 98765 43211', email: 'aarav@example.com', navigatorName: 'Kavya Menon',
  triagePriority: 'MODERATE', triageScore: 53, visitCount: 2, lastVisitDate: '2026-09-18',
  primaryCondition: 'HbA1c, LDL Cholesterol, Vitamin D +14 more',
};
const ITEMS = Array.from({ length: 14 }, (_, i) => ({
  id: `a${i}`, patientId: PID, description: `Item ${i + 1}`, priority: 'ROUTINE', completed: false,
}));
const APPTS = [{
  id: 'ap1', patient: { id: PID }, appointmentDate: '2026-09-18', appointmentTime: '10:30:00',
  status: 'COMPLETED', appointmentType: 'Consultation',
}];
const PANEL = { recommendations: Array.from({ length: 38 }, (_, i) => ({ id: i })) };

async function stubPage(page, theme) {
  const calls = { blockedWrites: [] };

  // Registered first, so it is tried last: a write to any URL, API or not.
  await page.route('**/*', (route) => {
    const req = route.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.fallback();
    calls.blockedWrites.push(`${req.method()} ${req.url()}`);
    return route.abort();
  });

  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() !== 'GET') {
      calls.blockedWrites.push(`${req.method()} ${new URL(req.url()).pathname}`);
      return route.abort();
    }
    const p = new URL(req.url()).pathname.replace(/^.*?\/api/, '');
    if (p === '/navigators/me') return route.fulfill(json({ theme }));
    if (p === `/doctor/patients/${PID}`) return route.fulfill(json(PATIENT));
    if (p === '/doctor/triage-reports') return route.fulfill(json(REPORTS));
    if (p === '/doctor/action-items') return route.fulfill(json(ITEMS));
    if (p === '/doctor/appointments') return route.fulfill(json(APPTS));
    if (p === `/patients/${PID}/effective-panel`) return route.fulfill(json(PANEL));
    return route.fulfill(json([]));
  });

  return calls;
}

// Found by content rather than by class, so this also runs (and fails) on a
// build without the fix.
const strip = page => page.locator('.stats-row').filter({ hasText: 'Open items' });
const cards = page => strip(page).locator(':scope > .stat-card');

async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

async function openLoaded(page, theme) {
  await page.goto(`/doctor/patients/${PID}`);
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
  await expect(cards(page)).toHaveCount(4, { timeout: 20_000 });
  await expect(cards(page).first().locator('.stat-value')).toHaveText('53');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
}

// Per tile: its box, and the ink box (a Range over the text, so element
// padding and negative margins don't count) of its label, value and the
// line of text the "View reports" link sits under.
async function measure(page) {
  return cards(page).evaluateAll(els => els.map((card) => {
    const box = el => el && el.getBoundingClientRect();
    const ink = (el) => {
      if (!el) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const link = card.querySelector('.card-link');
    const c = box(card);
    return {
      tag: card.tagName,
      x: c.x, y: c.y, w: c.width, h: c.height,
      borderLeft: getComputedStyle(card).borderLeftWidth,
      paddingTop: parseFloat(getComputedStyle(card).paddingTop),
      borderTop: parseFloat(getComputedStyle(card).borderTopWidth),
      label: ink(card.querySelector('.stat-label')),
      value: ink(card.querySelector('.stat-value')),
      link: ink(link),
      above: ink(link?.parentElement.firstElementChild),
    };
  }));
}

async function hasNoHorizontalScroll(page) {
  return page.evaluate(() => {
    const mc = document.querySelector('.main-content');
    return document.documentElement.scrollWidth <= window.innerWidth
      && (!mc || mc.scrollWidth <= mc.clientWidth);
  });
}

// Soft, so one run reports every misaligned tile rather than the first.
const near = (a, b, what, tol = 1) => expect.soft(Math.abs(a - b), what).toBeLessThanOrEqual(tol);

let calls;

test.beforeEach(() => {
  test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
});

test.afterEach(() => {
  if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
  calls = undefined;
});

for (const width of WIDE) {
  for (const theme of THEMES) {
    test.describe(`Doctor patient snapshot — ${width}px, ${theme.toLowerCase()}`, () => {
      test.use({ viewport: { width, height: HEIGHT } });

      test('the four tiles line up: labels, values, left edges, heights, the link', async ({ page }) => {
        calls = await stubPage(page, theme);
        await openLoaded(page, theme);

        const m = await measure(page);
        expect(m.map(c => c.tag)).toEqual(['DIV', 'BUTTON', 'DIV', 'DIV']);
        const [risk] = m;

        const NAMES = ['Risk', 'Open items', 'Last visit', 'Next visit'];
        m.forEach((c, i) => {
          const n = NAMES[i];
          // One row; labels and values at one height, content at one left edge.
          near(c.y, risk.y, `${n}: tile top`);
          near(c.label.y, risk.label.y, `${n}: label top`);
          near(c.value.y, risk.value.y, `${n}: value top`);
          near(c.label.x - c.x, risk.label.x - risk.x, `${n}: label left inset`);
          near(c.value.x - c.x, risk.value.x - risk.x, `${n}: value left inset`);
          // Same size; the Open items button fills its cell.
          near(c.h, risk.h, `${n}: height`);
          near(c.w, risk.w, `${n}: width`);
          // Same border, so no tile is indented by a wider edge.
          expect.soft(c.borderLeft, `${n}: left border width`).toBe(m[1].borderLeft);
        });

        // "View reports →" starts where the text above it starts.
        expect(risk.link).not.toBeNull();
        near(risk.link.x, risk.above.x, '"View reports" left edge vs the text above it');

        // The LOW → MODERATE rise is still the loud state.
        const chip = cards(page).first().locator('.chip.bad');
        await expect(chip).toBeVisible();
        await expect(chip).toContainText('▲ 19');
        await expect(chip).toContainText('was LOW');

        expect(await hasNoHorizontalScroll(page)).toBe(true);
      });

      test('Open items is still a left-aligned button, reachable and usable by keyboard', async ({ page }) => {
        calls = await stubPage(page, theme);
        await openLoaded(page, theme);

        const items = page.getByRole('button', { name: 'Open items: 14. Show the list' });
        await expect(items).toHaveJSProperty('tagName', 'BUTTON');
        await expect(items).toHaveCSS('text-align', 'left');
        await expect(items.locator('.stat-value')).toHaveText('14');

        // Tab from "View reports" (the Risk tile's last stop) lands on it.
        await cards(page).first().locator('.card-link').focus();
        await page.keyboard.press('Tab');
        await expect(items).toBeFocused();

        // Enter opens the list, as a click does.
        await page.keyboard.press('Enter');
        const drawer = page.getByRole('dialog', { name: 'Open items' });
        await expect(drawer).toBeVisible();
        await drawer.getByRole('button', { name: 'Close' }).click();
        await expect(drawer).toHaveCount(0);
        // And a click still opens it.
        await items.click();
        await expect(drawer).toBeVisible();
      });
    });
  }
}

test.describe('Doctor patient snapshot — 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const theme of THEMES) {
    test(`${theme.toLowerCase()}: Open items' label is at the top, the link lines up`, async ({ page }) => {
      calls = await stubPage(page, theme);
      await openLoaded(page, theme);

      const m = await measure(page);
      const items = m[1];
      // At the top of its tile, where its row-mate Risk has its label — not
      // centred in the tile Risk stretches to its own height.
      near(items.label.y, m[0].label.y, 'Open items: label top vs Risk label top');
      expect.soft(items.label.y - items.y, 'Open items: label inset from the tile top')
        .toBeLessThanOrEqual(items.borderTop + items.paddingTop + 2);
      near(m[0].link.x, m[0].above.x, '"View reports" left edge vs the text above it');

      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });
  }
});
