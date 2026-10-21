// e2e/navigator/authed/availability-mobile.spec.js
//
// Covers the phone layout of the availability editor on /navigator/availability
// (DoctorAvailabilityEditor.jsx, the "Availability editor — phone layout" block
// in index.css). The same component renders /doctor/availability and
// /doctors/:id/availability, so this layout applies there too.
//
// Below 768px the weekly schedule is one bordered card of day rows: each day
// is a button (day name, a one-line summary of its ranges, a chevron), closed
// by default. Opening it shows its ranges as time inputs with a trash button
// per range and an "Add hours" button. A closed day's inputs stay mounted but
// are display:none, so collapsing never loses an unsaved edit. The overrides
// list is one bordered card of rows with an icon button to clear each. Above
// 768px every day is shown open exactly as before, and the last test pins
// that.
//
// Every availability request (and everything else the page asks for) is
// stubbed with page.route, and every write is aborted AND recorded: each test
// asserts none was attempted. Nothing here clicks Remove, Clear, Add or Save,
// or types into a time input — the tests only expand and collapse rows (and
// the read-only Change history disclosure).
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as escalation-notes-mobile.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

// Monday one range, Tuesday two, Wednesday none, Thursday one; the rest none.
const WEEKLY = { ranges: [
  { dayOfWeek: 1, startTime: '09:00:00', endTime: '13:00:00' },
  { dayOfWeek: 2, startTime: '09:00:00', endTime: '13:00:00' },
  { dayOfWeek: 2, startTime: '14:00:00', endTime: '17:00:00' },
  { dayOfWeek: 4, startTime: '10:00:00', endTime: '16:30:00' },
] };
const SUMMARIES = [
  ['Monday', '09:00–13:00'],
  ['Tuesday', '09:00–13:00 · 14:00–17:00'],
  ['Wednesday', 'Not working this day'],
  ['Thursday', '10:00–16:30'],
  ['Friday', 'Not working this day'],
  ['Saturday', 'Not working this day'],
  ['Sunday', 'Not working this day'],
];
// One day off (with a reason) and one custom-hours entry.
const OVERRIDES = [
  { date: '2026-10-28', blocked: true, ranges: [], reason: 'Conference' },
  { date: '2026-11-03', blocked: false, ranges: [{ startTime: '09:00:00', endTime: '13:00:00' }], reason: null },
];
const AUDIT = { content: [
  { eventType: 'WEEKLY_SCHEDULE_UPDATED', createdAt: '2026-10-20T09:15:00Z', comment: 'Weekly schedule replaced with a longer comment that has to wrap at phone width', actorType: 'NAVIGATOR' },
  { eventType: 'OVERRIDE_SET', createdAt: '2026-10-19T11:00:00Z', comment: null, actorType: 'NAVIGATOR' },
] };

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the list of writes attempted (all aborted); every test expects it empty.
async function stubPage(page, { theme = 'LIGHT', overrides = OVERRIDES } = {}) {
  const writes = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${req.url()}`);
      return route.abort();
    }
    const path = new URL(req.url()).pathname;
    if (/\/navigators\/me\/availability\/weekly$/.test(path)) return json(route, WEEKLY);
    if (/\/navigators\/me\/availability\/overrides$/.test(path)) return json(route, overrides);
    if (/\/navigators\/me\/availability\/audit-log$/.test(path)) return json(route, AUDIT);
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return json(route, []);
  });
  return writes;
}

const toggles = page => page.locator('.avail-day-toggle');
const weeklyTimeInputs = page => page.locator('.avail-days input[type="time"]');

async function openPage(page, { theme = 'LIGHT', overrides = OVERRIDES } = {}) {
  await page.goto('/navigator/availability');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await expect(page.locator('.avail-day')).toHaveCount(7, { timeout: 15_000 });
  if (overrides.length) await expect(page.locator('.avail-ov-row')).toHaveCount(overrides.length);
  else await expect(page.getByText('No days off or custom hours in the next 90 days.')).toBeVisible();
}

async function expectNoSidewaysScroll(page) {
  const { doc, main } = await page.evaluate(() => {
    const m = document.querySelector('.main-content');
    return {
      doc: { scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth },
      main: { scroll: m.scrollWidth, client: m.clientWidth },
    };
  });
  expect(doc.scroll, 'page scrollWidth').toBeLessThanOrEqual(doc.client);
  expect(main.scroll, 'main-content scrollWidth').toBeLessThanOrEqual(main.client);
}

// The bottom of the first screen: the viewport, or the top of anything fixed
// to the bottom of it (a bottom tab bar).
function foldOf() {
  let y = window.innerHeight;
  for (const el of document.querySelectorAll('body *')) {
    const s = getComputedStyle(el);
    if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') continue;
    const b = el.getBoundingClientRect();
    if (b.height > 0 && b.top > window.innerHeight / 2 && b.top < y) y = b.top;
  }
  return y;
}

// Programmatic focus is refused by an element that isn't rendered, so this
// tells us whether keyboard users could land on it.
function canTakeFocus(el) {
  el.focus();
  const focused = document.activeElement === el;
  if (focused) el.blur();
  return focused;
}

// WCAG contrast of el's text (or icon) colour against its background: every
// painted layer from the first opaque one down to el, blended.
function contrastOf(el) {
  const parse = c => c.match(/rgba?\(([^)]+)\)/)[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  const lum = ([r, g, b]) => {
    const lin = [r, g, b].map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const layers = [];
  for (let n = el; n; n = n.parentElement) {
    const c = parse(getComputedStyle(n).backgroundColor);
    if ((c[3] ?? 1) === 0) continue;
    layers.push(c);
    if ((c[3] ?? 1) === 1) break;
  }
  let bg = [255, 255, 255];
  for (const [r, g, b, a = 1] of layers.reverse()) bg = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
  const fg = lum(parse(getComputedStyle(el).color));
  const b = lum(bg);
  return { ratio: (Math.max(fg, b) + 0.05) / (Math.min(fg, b) + 0.05), bgLum: b };
}

test.describe('Availability editor — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('collapsed: seven 64–72px day rows on the first screen, one-line summaries, inputs mounted but unreachable', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    await expect(toggles(page)).toHaveCount(7);
    const fold = await page.evaluate(foldOf);
    for (const [i, [day, summary]] of SUMMARIES.entries()) {
      const t = toggles(page).nth(i);
      await expect(t).toHaveAttribute('aria-expanded', 'false');
      await expect(t.locator('.avail-day-title')).toHaveText(day);
      await expect(t.locator('.avail-day-summary')).toHaveText(summary);

      const tb = await t.boundingBox();
      expect(tb.height, `${day} row height`).toBeGreaterThanOrEqual(64);
      expect(tb.height, `${day} row height`).toBeLessThanOrEqual(72);
      expect(tb.y + tb.height, `${day} row above the fold`).toBeLessThanOrEqual(fold);

      const s = t.locator('.avail-day-summary');
      const { h, lh, nowrap } = await s.evaluate(el => ({
        h: el.getBoundingClientRect().height,
        lh: parseFloat(getComputedStyle(el).lineHeight),
        nowrap: getComputedStyle(el).whiteSpace === 'nowrap' && getComputedStyle(el).textOverflow === 'ellipsis',
      }));
      expect(h, `${day} summary is one line`).toBeLessThan(lh * 1.5);
      expect(nowrap, `${day} summary ellipsis`).toBe(true);

      const bodyId = await t.getAttribute('aria-controls');
      await expect(page.locator(`#${bodyId}`)).toBeHidden();
    }

    // The four ranges' inputs are in the DOM but neither shown nor focusable.
    await expect(weeklyTimeInputs(page)).toHaveCount(8);
    for (const input of await weeklyTimeInputs(page).all()) {
      await expect(input).toBeHidden();
      expect(await input.evaluate(canTakeFocus)).toBe(false);
    }
    // Desktop-only controls are gone on phones.
    await expect(page.getByRole('button', { name: '+ Add range', includeHidden: true })).toHaveCount(7);
    for (const b of await page.getByRole('button', { name: '+ Add range', includeHidden: true }).all()) await expect(b).toBeHidden();

    // Save stays at the bottom of the weekly card: 44px, full width.
    const save = page.getByRole('button', { name: /Save weekly schedule/ });
    const sb = await save.boundingBox();
    expect(sb.height).toBeGreaterThanOrEqual(44);
    const lastDay = await toggles(page).nth(6).boundingBox();
    expect(sb.y).toBeGreaterThan(lastDay.y + lastDay.height);
    const contentWidth = await save.evaluate(el => {
      const card = el.closest('.card');
      const cs = getComputedStyle(card);
      return card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    });
    expect(Math.round(sb.width)).toBe(Math.round(contentWidth));

    // Intro: same wording, 13px muted, 1.4 line height.
    const intro = page.locator('.avail-intro');
    await expect(intro).toHaveText(/Changes take effect immediately\./);
    expect(await intro.evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight])).toEqual(['13px', '18.2px']);

    await expectNoSidewaysScroll(page);
    expect(writes).toEqual([]);
  });

  test('tap expands a day: 44px From/To inputs, a named 44px remove button, Add hours; collapsing keeps inputs mounted', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    const tuesday = toggles(page).nth(1);
    await tuesday.tap();
    await expect(tuesday).toHaveAttribute('aria-expanded', 'true');
    const body = page.locator(`#${await tuesday.getAttribute('aria-controls')}`);
    await expect(body).toBeVisible();
    expect(await tuesday.locator('.avail-day-chevron').evaluate(el => getComputedStyle(el).transform)).not.toBe('none');

    const ranges = body.locator('.avail-range');
    await expect(ranges).toHaveCount(2);
    const expected = [['09:00', '13:00'], ['14:00', '17:00']];
    for (const [i, [from, to]] of expected.entries()) {
      const row = ranges.nth(i);
      const fromInput = row.getByLabel('From', { exact: true });
      const toInput = row.getByLabel('To', { exact: true });
      await expect(fromInput).toHaveValue(from);
      await expect(toInput).toHaveValue(to);
      for (const input of [fromInput, toInput]) {
        expect((await input.boundingBox()).height).toBeGreaterThanOrEqual(44);
        expect(await input.evaluate(el => getComputedStyle(el).fontSize)).toBe('16px');
      }
      const remove = row.getByRole('button', { name: `Remove ${from} to ${to} on Tuesday` });
      await expect(remove).toBeVisible();
      const rb = await remove.boundingBox();
      expect(rb.height).toBeGreaterThanOrEqual(44);
      expect(rb.width).toBeGreaterThanOrEqual(44);
      // The desktop text button is there but hidden.
      const textRemove = row.getByRole('button', { name: 'Remove', exact: true, includeHidden: true });
      await expect(textRemove).toHaveCount(1);
      await expect(textRemove).toBeHidden();
    }
    const add = body.getByRole('button', { name: 'Add hours' });
    await expect(add).toBeVisible();
    expect((await add.boundingBox()).height).toBeGreaterThanOrEqual(44);

    // Several days can be open at once.
    const monday = toggles(page).nth(0);
    await monday.tap();
    await expect(monday).toHaveAttribute('aria-expanded', 'true');
    await expect(tuesday).toHaveAttribute('aria-expanded', 'true');

    // An empty day opens to just the Add hours button.
    const wednesday = toggles(page).nth(2);
    await wednesday.tap();
    const wedBody = page.locator(`#${await wednesday.getAttribute('aria-controls')}`);
    await expect(wedBody.locator('.avail-range')).toHaveCount(0);
    await expect(wedBody.getByRole('button', { name: 'Add hours' })).toBeVisible();

    // Collapse Tuesday: still mounted with the same values, but hidden and unfocusable.
    await tuesday.tap();
    await expect(tuesday).toHaveAttribute('aria-expanded', 'false');
    await expect(body).toBeHidden();
    await expect(ranges).toHaveCount(2);
    await expect(ranges.nth(1).getByLabel('From', { exact: true })).toHaveValue('14:00');
    for (const input of await body.locator('input[type="time"]').all()) {
      expect(await input.evaluate(canTakeFocus)).toBe(false);
    }
    await expect(page.getByRole('button', { name: /^Remove .* on Tuesday$/ })).toHaveCount(0);

    // Keyboard focus on a day row shows a ring.
    await monday.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(monday).toBeFocused();
    expect(await monday.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');

    await expectNoSidewaysScroll(page);
    expect(writes).toEqual([]);
  });

  test('days off & custom hours: 44px form, one card of 64px rows with a named Clear icon button; history fits', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    const form = page.locator('.avail-ov-form');
    for (const field of await form.locator('input, select').all()) {
      expect((await field.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await field.evaluate(el => getComputedStyle(el).fontSize)).toBe('16px');
    }
    expect((await form.getByRole('button', { name: 'Save', exact: true }).boundingBox()).height).toBeGreaterThanOrEqual(44);

    const rows = page.locator('.avail-ov-row');
    const lines = [
      ['2026-10-28', 'Blocked', 'Conference'],
      ['2026-11-03', '09:00-13:00', null],
    ];
    for (const [i, [date, what, reason]] of lines.entries()) {
      const row = rows.nth(i);
      expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(64);
      await expect(row.locator('.avail-ov-date')).toHaveText(date);
      expect(Number(await row.locator('.avail-ov-date').evaluate(el => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(600);
      await expect(row.locator('.avail-ov-what')).toHaveText(what);
      if (reason) await expect(row.locator('.avail-ov-reason')).toHaveText(reason, { useInnerText: true });
      else await expect(row.locator('.avail-ov-reason')).toHaveCount(0);
      const clear = row.getByRole('button', { name: `Clear ${date}` });
      await expect(clear).toBeVisible();
      const cb = await clear.boundingBox();
      expect(cb.height).toBeGreaterThanOrEqual(44);
      expect(cb.width).toBeGreaterThanOrEqual(44);
      const textClear = row.getByRole('button', { name: 'Clear', exact: true, includeHidden: true });
      await expect(textClear).toHaveCount(1);
      await expect(textClear).toBeHidden();
    }

    // Change history (a read-only disclosure) fits the phone width.
    await page.getByRole('button', { name: /Change history/ }).click();
    await expect(page.getByText('Date override set')).toBeVisible();
    await expectNoSidewaysScroll(page);

    // Nothing ends behind a bottom bar: the last card ends above the fold
    // once the page is scrolled to the end.
    await page.locator('.main-content').evaluate(el => el.scrollTo(0, el.scrollHeight));
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const lastCard = await page.locator('.main-content .card').last().boundingBox();
    expect(lastCard.y + lastCard.height).toBeLessThanOrEqual(await page.evaluate(foldOf));

    expect(writes).toEqual([]);
  });

  test('no overrides keeps the empty-state text', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page, { overrides: [] });
    await openPage(page, { overrides: [] });
    await expect(page.locator('.avail-ov-row')).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    test(`${theme.toLowerCase()} theme: text and icon contrast`, async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      const writes = await stubPage(page, { theme });
      await openPage(page, { theme });
      await toggles(page).nth(1).tap();

      const els = page.locator([
        '.avail-intro', '.avail-day-title', '.avail-day-summary', '.avail-day-chevron',
        '.avail-range-sep', '.avail-icon-btn', '.avail-ov-date', '.avail-ov-what', '.avail-ov-reason',
      ].join(', ')).filter({ visible: true });
      expect(await els.count()).toBeGreaterThan(20);
      for (const el of await els.all()) {
        const { ratio, bgLum } = await el.evaluate(contrastOf);
        const label = `${theme} ${await el.evaluate(e => e.getAttribute('class') || e.getAttribute('aria-label'))}`;
        expect(ratio, `${label} contrast`).toBeGreaterThanOrEqual(4.5);
        if (theme === 'DARK') expect(bgLum, `${label} background is dark`).toBeLessThan(0.2);
        else expect(bgLum, `${label} background is light`).toBeGreaterThan(0.5);
      }
      expect(writes).toEqual([]);
    });
  }
});

test.describe('Availability editor — desktop layout unchanged', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('at 1280px every day is open with its ranges, text Remove / + Add range / Clear, no phone controls', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    for (const t of await toggles(page).all()) await expect(t).toBeHidden();
    for (const b of await page.locator('.avail-day-body').all()) await expect(b).toBeVisible();
    await expect(page.locator('.avail-day-name')).toHaveText(SUMMARIES.map(([d]) => d));
    await expect(page.getByRole('button', { name: '+ Add range' }).filter({ visible: true })).toHaveCount(7);
    await expect(page.getByRole('button', { name: 'Remove', exact: true }).filter({ visible: true })).toHaveCount(4);
    await expect(weeklyTimeInputs(page).filter({ visible: true })).toHaveCount(8);
    await expect(page.getByText('Not working this day').filter({ visible: true })).toHaveCount(4);
    await expect(page.locator('.avail-icon-btn, .avail-add-btn').filter({ visible: true })).toHaveCount(0);
    for (const input of await weeklyTimeInputs(page).all()) {
      expect((await input.boundingBox()).width).toBe(130);
    }

    // Override rows: tinted, "date — what (reason)" on one line, text Clear.
    const rows = page.locator('.avail-ov-row');
    await expect(rows.nth(0).locator('.avail-ov-text')).toHaveText('2026-10-28 — Blocked (Conference)', { useInnerText: true });
    await expect(rows.nth(1).locator('.avail-ov-text')).toHaveText('2026-11-03 — 09:00-13:00', { useInnerText: true });
    for (const row of await rows.all()) {
      expect(await row.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
      await expect(row.getByRole('button', { name: 'Clear', exact: true })).toBeVisible();
    }

    const intro = page.locator('.avail-intro');
    expect(await intro.evaluate(el => [getComputedStyle(el).fontSize, getComputedStyle(el).lineHeight])).toEqual(['13px', '20.8px']);
    expect(writes).toEqual([]);
  });
});
