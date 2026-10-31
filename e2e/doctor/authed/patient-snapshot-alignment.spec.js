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
//   - Open items is a <button>: stretched to the row's height, it used to
//     centre its content; it is pinned to the top like the others
//
// At >=1200px the strip is one compact row: Risk takes two shares of the width
// (2:1:1:1) with "View reports →" in its header, the score beside a chart drawn
// at its real pixel size (11px text, band values "70"/"40" in a left margin),
// and the drivers line below, clamped to two lines with the full text in its
// title. Below 1200px the tiles stack as before and "View reports →" starts
// where the drivers line above it starts.
//
// A LOW → MODERATE rise keeps its loud state: the red "▲ … · was LOW" chip.
//
// Everything the page reads is answered by page.route, so the spec never
// depends on what is in the environment, and nothing is written:
//
//   - GET /doctor/patients/:id               → PATIENT
//   - GET /doctor/triage-reports             → REPORTS (34 LOW → 53 MODERATE),
//                                               REPORTS_LONG (long marker names)
//                                               or [] (no reports yet)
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

const COMPACT = [1280, 1920];
const THEMES = ['LIGHT', 'DARK'];
const HEIGHT = 900;
const MAX_ROW = 175;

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
// Every marker worse, with names long enough that the drivers line needs
// more than two lines at 1280px.
const LONG = [
  'Glycated Haemoglobin (HbA1c, IFCC standardised)', 'Low-Density Lipoprotein Cholesterol (calculated)',
  'Thyroid Stimulating Hormone', 'Alanine Aminotransferase', 'Serum Creatinine', 'Vitamin B12',
  'Uric Acid', 'Triglycerides', 'C-Reactive Protein',
];
const REPORTS_LONG = [
  { ...REPORTS[0], claudeRawResponse: markers(LONG.map(n => [n, 'high'])) },
  { ...REPORTS[1], claudeRawResponse: markers(LONG.map(n => [n, 'normal'])) },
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

async function stubPage(page, theme, reports = REPORTS) {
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
    if (p === '/doctor/triage-reports') return route.fulfill(json(reports));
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
const riskChart = page => cards(page).first().locator('svg[role="img"]');

async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

async function openLoaded(page, theme, riskValue = '53') {
  await page.goto(`/doctor/patients/${PID}`);
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
  await expect(cards(page)).toHaveCount(4, { timeout: 20_000 });
  // The Open items tile is a plain "Loading…" box until the action-items call answers; measure only once it is the button.
  await expect(page.getByRole('button', { name: /^Open items:/ })).toBeVisible({ timeout: 20_000 });
  await expect(cards(page).first().locator('.stat-value')).toHaveText(riskValue);
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  // The chart's labels are drawn once it knows its size.
  if (riskValue !== '—') await expect(riskChart(page).locator('text').first()).toBeAttached();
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
    const value = card.querySelector('.stat-value');
    const c = box(card);
    const cs = getComputedStyle(card);
    return {
      tag: card.tagName,
      x: c.x, y: c.y, w: c.width, h: c.height,
      borderLeft: cs.borderLeftWidth,
      paddingTop: parseFloat(cs.paddingTop),
      borderTop: parseFloat(cs.borderTopWidth),
      // The right edge of the content box.
      contentRight: c.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight),
      label: ink(card.querySelector('.stat-label')),
      value: ink(value),
      // Its line box (every value is a block, grid or flex item).
      valueLine: box(value),
      valueSize: value && parseFloat(getComputedStyle(value).fontSize),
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

// Anything (text or box, chart labels included) that pokes out of its tile.
async function spills(page) {
  return cards(page).evaluateAll(els => els.flatMap((card, i) => {
    const cr = card.getBoundingClientRect();
    const out = [];
    card.querySelectorAll('*').forEach((el) => {
      if (el.closest('svg') && el.tagName !== 'text' && el.tagName !== 'svg') return;
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5 || r.top < cr.top - 0.5 || r.bottom > cr.bottom + 0.5) {
        out.push(`tile ${i}: <${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}"`);
      }
    });
    return out;
  }));
}

// Soft, so one run reports every misaligned tile rather than the first.
const near = (a, b, what, tol = 1) => expect.soft(Math.abs(a - b), what).toBeLessThanOrEqual(tol);
const NAMES = ['Risk', 'Open items', 'Last visit', 'Next visit'];

// Shared by every width: one row, labels and values at one height, content at
// one left edge, equal heights, the same border on every tile.
//
// mixedSizes (>=1200px, where Last/Next visit drop to 22px on a 30px line):
// a smaller font's ink box starts lower although its glyphs line up, so the
// values' line tops are compared, and ink tops only between equal sizes.
//
// values: false at 1024px, where the Risk header's date wraps onto a second
// line and pushes the score ~14px below the other values. That predates the
// compact layout (which starts at 1200px) and is left as it is.
function expectLinedUp(m, { mixedSizes = false, values = true } = {}) {
  expect(m.map(c => c.tag)).toEqual(['DIV', 'BUTTON', 'DIV', 'DIV']);
  const [risk] = m;
  m.forEach((c, i) => {
    const n = NAMES[i];
    near(c.y, risk.y, `${n}: tile top`);
    near(c.label.y, risk.label.y, `${n}: label top`);
    if (values && mixedSizes) near(c.valueLine.y, risk.valueLine.y, `${n}: value line top`);
    if (values && (!mixedSizes || c.valueSize === risk.valueSize)) near(c.value.y, risk.value.y, `${n}: value top`);
    near(c.label.x - c.x, risk.label.x - risk.x, `${n}: label left inset`);
    near(c.value.x - c.x, risk.value.x - risk.x, `${n}: value left inset`);
    near(c.h, risk.h, `${n}: height`);
    expect.soft(c.borderLeft, `${n}: left border width`).toBe(m[1].borderLeft);
  });
}

async function expectRiseChip(page) {
  const chip = cards(page).first().locator('.chip.bad');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText('▲ 19');
  await expect(chip).toContainText('was LOW');
}

async function expectOpenItemsButton(page) {
  const items = page.getByRole('button', { name: 'Open items: 14 routine. Show the list' });
  await expect(items).toHaveJSProperty('tagName', 'BUTTON');
  await expect(items).toHaveCSS('text-align', 'left');
  await expect(items.locator('.stat-value')).toHaveText('14 routine');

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
  // And a click anywhere on the tile opens it: near its bottom-right corner,
  // well below its text.
  const box = await items.boundingBox();
  await items.click({ position: { x: box.width - 6, y: box.height - 6 } });
  await expect(drawer).toBeVisible();
}

let calls;

test.beforeEach(() => {
  test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
});

test.afterEach(() => {
  if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
  calls = undefined;
});

for (const width of COMPACT) {
  for (const theme of THEMES) {
    test.describe(`Doctor patient snapshot — ${width}px, ${theme.toLowerCase()}`, () => {
      test.use({ viewport: { width, height: HEIGHT } });

      test('one compact row: 2:1:1:1, lined up, the link in the Risk header', async ({ page }) => {
        calls = await stubPage(page, theme);
        await openLoaded(page, theme);

        const m = await measure(page);
        expectLinedUp(m, { mixedSizes: true });
        const [risk, items] = m;

        // Risk takes two shares, the other three one each.
        near(risk.w, 2 * items.w, 'Risk width vs twice Open items', 2);
        m.slice(1).forEach((c, i) => near(c.w, items.w, `${NAMES[i + 1]}: width`, 2));

        // "View reports →" is top-right: on the label's line, at the content's right edge.
        expect(risk.link).not.toBeNull();
        near(risk.link.y + risk.link.height / 2, risk.label.y + risk.label.height / 2,
          '"View reports" centre vs the Risk label centre', 4);
        near(risk.link.right, risk.contentRight, '"View reports" right edge vs the content edge', 2);
        expect.soft(risk.link.bottom, '"View reports" sits above the score').toBeLessThan(risk.value.y);

        const box = await strip(page).boundingBox();
        expect.soft(box.height, 'row height').toBeLessThanOrEqual(MAX_ROW);

        await expectRiseChip(page);
        expect(await spills(page)).toEqual([]);
        expect(await hasNoHorizontalScroll(page)).toBe(true);
      });

      test('the chart is drawn at its pixel size, with readable text and band labels', async ({ page }) => {
        calls = await stubPage(page, theme);
        await openLoaded(page, theme);

        const chart = riskChart(page);
        const sizes = await chart.evaluate((svg) => {
          const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
          return [...svg.querySelectorAll('text')].map(t => parseFloat(getComputedStyle(t).fontSize) * scale);
        });
        expect(sizes.length).toBeGreaterThan(0);
        sizes.forEach(s => expect.soft(s, 'chart text size (px)').toBeGreaterThanOrEqual(11));

        // "70" / "40" in the left margin, named in full for hover and screen readers.
        const bands = await chart.locator('text:has(title)').evaluateAll(ts => ts.map(t => ({
          title: t.querySelector('title').textContent,
          aria: t.getAttribute('aria-label'),
          text: [...t.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(),
        })));
        expect(bands).toEqual([
          { title: 'High 70', aria: 'High 70', text: '70' },
          { title: 'Moderate 40', aria: 'Moderate 40', text: '40' },
        ]);
      });

      test('the chart tooltip stays inside the tile and clear of the band labels', async ({ page }) => {
        calls = await stubPage(page, theme);
        await openLoaded(page, theme);

        const chart = riskChart(page);
        const points = chart.locator('circle[tabindex="0"]');
        const tip = chart.locator('g[pointer-events="none"]');
        const n = await points.count();
        expect(n).toBe(REPORTS.length);

        const check = async (how, i) => {
          await expect(tip, `${how} point ${i}: tooltip shown`).toHaveCount(1);
          const r = await chart.evaluate((svg) => {
            const card = svg.closest('.stat-card');
            const cs = getComputedStyle(card);
            const c = card.getBoundingClientRect();
            const t = svg.querySelector('g[pointer-events="none"] rect').getBoundingClientRect();
            const hit = b => b.left < t.right && t.left < b.right && b.top < t.bottom && t.top < b.bottom;
            return {
              inside: t.left >= c.left + parseFloat(cs.borderLeftWidth) - 0.5
                && t.right <= c.right - parseFloat(cs.borderRightWidth) + 0.5
                && t.top >= c.top + parseFloat(cs.borderTopWidth) - 0.5
                && t.bottom <= c.bottom - parseFloat(cs.borderBottomWidth) + 0.5,
              covers: [...svg.querySelectorAll('text:has(title)')]
                .filter(b => hit(b.getBoundingClientRect())).map(b => b.getAttribute('aria-label')),
            };
          });
          expect.soft(r.inside, `${how} point ${i}: tooltip inside the Risk tile`).toBe(true);
          expect.soft(r.covers, `${how} point ${i}: band labels under the tooltip`).toEqual([]);
        };

        for (let i = 0; i < n; i++) {
          await points.nth(i).hover();
          await check('hover', i);
          await page.mouse.move(0, 0);
          await expect(tip).toHaveCount(0);
        }
        for (let i = 0; i < n; i++) {
          await points.nth(i).focus();
          await check('focus', i);
        }
      });

      test('Open items is still a left-aligned button, reachable and usable by keyboard', async ({ page }) => {
        calls = await stubPage(page, theme);
        await openLoaded(page, theme);
        await expectOpenItemsButton(page);
      });
    });
  }

  test.describe(`Doctor patient snapshot — ${width}px, edge cases`, () => {
    test.use({ viewport: { width, height: HEIGHT } });

    test('a long drivers list is clamped to two lines, the full text in its title', async ({ page }) => {
      calls = await stubPage(page, 'LIGHT', REPORTS_LONG);
      await openLoaded(page, 'LIGHT');

      const drivers = cards(page).first().locator('.risk-card-drivers');
      const d = await drivers.evaluate((el) => {
        const cs = getComputedStyle(el);
        const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
        const text = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
        return { lines: text / lh, clipped: el.scrollHeight > el.clientHeight + 1, title: el.title };
      });
      expect.soft(d.lines, 'drivers line count').toBeLessThanOrEqual(2.05);
      if (width === 1280) expect.soft(d.clipped, 'the text needs more than two lines here, so it is clamped').toBe(true);
      expect(d.title).toMatch(/^Worse since last report: /);
      LONG.forEach(n => expect.soft(d.title, 'full text in the title').toContain(n));

      expect(await spills(page)).toEqual([]);
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });

    test('no reports yet: the row stays compact and the Risk tile reads clearly', async ({ page }) => {
      calls = await stubPage(page, 'LIGHT', []);
      await openLoaded(page, 'LIGHT', '—');

      const risk = cards(page).first();
      await expect(risk.locator('.stat-label')).toHaveText('Risk');
      await expect(risk.locator('.stat-change')).toHaveText('No reports yet');
      await expect(risk.locator('.stat-change')).toBeVisible();
      expect(parseFloat(await risk.locator('.stat-change').evaluate(el => getComputedStyle(el).fontSize)))
        .toBeGreaterThanOrEqual(12);

      const m = await measure(page);
      m.forEach((c, i) => {
        near(c.label.y, m[0].label.y, `${NAMES[i]}: label top`);
        near(c.h, m[0].h, `${NAMES[i]}: height`);
      });
      const box = await strip(page).boundingBox();
      expect.soft(box.height, 'row height').toBeLessThanOrEqual(MAX_ROW);
      expect(await spills(page)).toEqual([]);
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });
  });
}

// Below 1200px the strip is unchanged: the same checks as before this layout.
test.describe('Doctor patient snapshot — 1024px', () => {
  test.use({ viewport: { width: 1024, height: HEIGHT } });

  for (const theme of THEMES) {
    test(`${theme.toLowerCase()}: the four tiles line up and the link sits under the drivers line`, async ({ page }) => {
      calls = await stubPage(page, theme);
      await openLoaded(page, theme);

      const m = await measure(page);
      expectLinedUp(m, { values: false });
      near(m[0].link.x, m[0].above.x, '"View reports" left edge vs the text above it');
      expect.soft(m[0].link.y, '"View reports" sits below the score').toBeGreaterThan(m[0].value.bottom);

      await expectRiseChip(page);
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });

    test(`${theme.toLowerCase()}: Open items is still a button, reachable and usable by keyboard`, async ({ page }) => {
      calls = await stubPage(page, theme);
      await openLoaded(page, theme);
      await expectOpenItemsButton(page);
    });
  }
});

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
