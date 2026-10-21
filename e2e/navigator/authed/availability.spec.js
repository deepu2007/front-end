// e2e/navigator/authed/availability.spec.js
//
// Covers the availability editor on /navigator/availability
// (DoctorAvailabilityEditor.jsx, the "My availability" block in index.css).
// The same component renders /doctor/availability and /doctors/:id/availability.
//
// Layout: page head with a Save changes button (disabled until something
// changes), a weekly-hours card of seven day rows (switch, name, From/To time
// pickers, Add hours), a weekly-total summary, and a Time off & custom hours
// card whose rows have an overflow menu.
//
// Every availability request is stubbed with page.route, and every write is
// aborted AND recorded: each test asserts none was attempted. Nothing here
// clicks Save, Add exception or Remove exception — the tests only toggle
// local state (switches, Add hours, Copy Monday) and open the exception form.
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
// [day, hours, switched on]
const SUMMARIES = [
  ['Monday', '09:00 – 13:00', true],
  ['Tuesday', '09:00 – 13:00, 14:00 – 17:00', true],
  ['Wednesday', '', false],
  ['Thursday', '10:00 – 16:30', true],
  ['Friday', '', false],
  ['Saturday', '', false],
  ['Sunday', '', false],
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


const days = page => page.locator('.avail-day');
const saveBtn = page => page.getByRole('button', { name: 'Save changes' });

async function openPage(page, { theme = 'LIGHT', overrides = OVERRIDES } = {}) {
  await page.goto('/navigator/availability');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await expect(days(page)).toHaveCount(7, { timeout: 15_000 });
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


test.describe('Availability editor', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('weekly rows, summary and exceptions render from the stubbed data', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    await expect(page.getByRole('heading', { name: 'My availability' })).toBeVisible();
    await expect(page.locator('.avail-day__name')).toHaveText(SUMMARIES.map(([d]) => d));

    const switches = page.getByRole('switch');
    await expect(switches).toHaveCount(7);
    for (const [i, [, , on]] of SUMMARIES.entries()) {
      await expect(switches.nth(i)).toHaveAttribute('aria-checked', String(on));
    }
    await expect(days(page).nth(1).getByLabel('Tuesday from')).toHaveCount(2);
    await expect(days(page).nth(1).getByLabel('Tuesday from').first()).toHaveValue('09:00');
    await expect(days(page).nth(1).getByLabel('Tuesday to').nth(1)).toHaveValue('17:00');
    await expect(page.getByText('No appointments can be booked')).toHaveCount(4);

    // 4 + 7 + 0 + 6.5 hours.
    await expect(page.locator('.avail-summary__value')).toHaveText('17.5 hours');
    await expect(page.locator('.avail-summary__note')).toHaveText('Across 3 working days');
    await expect(page.getByText('17.5 bookable hours per week')).toBeVisible();

    const rows = page.locator('.avail-ov-row');
    await expect(rows.nth(0).locator('.avail-ov-title')).toHaveText('Conference');
    await expect(rows.nth(0).locator('.avail-ov-what')).toHaveText('Wednesday · Unavailable all day');
    await expect(rows.nth(0).locator('.avail-tag')).toHaveText('Time off');
    await expect(rows.nth(1).locator('.avail-ov-title')).toHaveText('Custom hours');
    await expect(rows.nth(1).locator('.avail-ov-what')).toHaveText('Tuesday · Available 9:00 AM – 1:00 PM');
    await expect(rows.nth(1).locator('.avail-tag')).toHaveText('Custom hours');
    await expect(rows.nth(0).getByRole('button', { name: 'Actions for 2026-10-28' })).toBeVisible();

    await expect(saveBtn(page)).toBeDisabled();
    expect(writes).toEqual([]);
  });

  test('editing is local: switches, Add hours and Copy Monday update totals and enable Save', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    // Switch Wednesday on: default 09:00–17:00.
    await page.getByRole('switch', { name: 'Wednesday available' }).click();
    await expect(days(page).nth(2).getByLabel('Wednesday from')).toHaveValue('09:00');
    await expect(days(page).nth(2).getByLabel('Wednesday to')).toHaveValue('17:00');
    await expect(saveBtn(page)).toBeEnabled();
    await expect(page.locator('.avail-summary__value')).toHaveText('25.5 hours');

    // Switching it back off restores the saved state, so Save is disabled again.
    await page.getByRole('switch', { name: 'Wednesday available' }).click();
    await expect(page.getByText('No appointments can be booked')).toHaveCount(4);
    await expect(saveBtn(page)).toBeDisabled();

    // Add hours continues from the end of the last range.
    await days(page).nth(0).getByRole('button', { name: 'Add hours' }).click();
    await expect(days(page).nth(0).getByLabel('Monday from').nth(1)).toHaveValue('13:00');
    await expect(days(page).nth(0).getByLabel('Monday to').nth(1)).toHaveValue('15:00');
    await expect(days(page).nth(0).getByRole('button', { name: /^Remove .* on Monday$/ })).toHaveCount(1);

    // An end before the start is flagged and blocks Save.
    await days(page).nth(0).getByLabel('Monday to').nth(1).selectOption('12:00');
    await expect(page.getByText('End time must be after the start time.')).toBeVisible();
    await expect(saveBtn(page)).toBeDisabled();

    // Drop the invalid extra range, then copy Monday's 09:00–13:00 to the weekdays.
    await days(page).nth(0).getByRole('button', { name: /^Remove .* on Monday$/ }).click();
    await page.getByRole('button', { name: 'Copy Monday to weekdays' }).click();
    for (const d of ['Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
      await expect(page.getByLabel(`${d} from`)).toHaveCount(1);
      await expect(page.getByLabel(`${d} to`)).toHaveValue('13:00');
    }
    await expect(page.locator('.avail-summary__note')).toHaveText('Across 5 working days');
    await expect(saveBtn(page)).toBeEnabled();
    expect(writes).toEqual([]);
  });

  test('Add exception opens the form; custom hours reveal From/To; Cancel closes it', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    await page.getByRole('button', { name: 'Add exception' }).click();
    const form = page.locator('.avail-ov-form');
    await expect(form).toBeVisible();
    await expect(form.getByLabel('Availability')).toHaveValue('blocked');
    await expect(form.getByLabel('Custom hours from')).toHaveCount(0);
    await form.getByLabel('Availability').selectOption('hours');
    await expect(form.getByLabel('Custom hours from')).toBeVisible();
    await expect(form.getByLabel('Custom hours to')).toBeVisible();

    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toHaveCount(0);

    // Change history is a read-only disclosure.
    await page.getByRole('button', { name: /Change history/ }).click();
    await expect(page.getByText('Date override set')).toBeVisible();
    expect(writes).toEqual([]);
  });

  test('no overrides keeps the empty-state text', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page, { overrides: [] });
    await openPage(page, { overrides: [] });
    await expect(page.locator('.avail-ov-row')).toHaveCount(0);
    expect(writes).toEqual([]);
  });
});

test.describe('Availability editor — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('one column, 44px controls, nothing scrolls sideways', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const writes = await stubPage(page);
    await openPage(page);

    // The weekly total sits above the weekly card on phones.
    const summary = await page.locator('.avail-summary').boundingBox();
    const weekly = await page.locator('.avail-days').boundingBox();
    expect(summary.y).toBeLessThan(weekly.y);

    for (const select of await page.locator('.avail-time__select').all()) {
      expect((await select.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(await select.evaluate(el => getComputedStyle(el).fontSize)).toBe('16px');
    }
    for (const sw of await page.getByRole('switch').all()) {
      const b = await sw.boundingBox();
      expect(b.width).toBeGreaterThanOrEqual(40);
    }
    await expect(saveBtn(page)).toBeVisible();

    await page.getByRole('button', { name: 'Add exception' }).click();
    for (const field of await page.locator('.avail-ov-form').locator('input, select').all()) {
      expect((await field.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await expectNoSidewaysScroll(page);
    expect(writes).toEqual([]);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    test(`${theme.toLowerCase()} theme: text and icon contrast`, async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      const writes = await stubPage(page, { theme });
      await openPage(page, { theme });

      const els = page.locator([
        '.avail-card__sub', '.avail-day__name', '.avail-day__state', '.avail-day__off', '.avail-range-sep',
        '.avail-card__total', '.avail-ov-title', '.avail-ov-what', '.avail-tag', '.avail-summary__value',
        '.avail-tip__text',
      ].join(', ')).filter({ visible: true });
      expect(await els.count()).toBeGreaterThan(20);
      for (const el of await els.all()) {
        const { ratio } = await el.evaluate(contrastOf);
        const label = `${theme} ${await el.evaluate(e => e.getAttribute('class'))}`;
        expect(ratio, `${label} contrast`).toBeGreaterThanOrEqual(4.5);
      }
      expect(writes).toEqual([]);
    });
  }
});
