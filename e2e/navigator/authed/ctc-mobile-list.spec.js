// e2e/navigator/authed/ctc-mobile-list.spec.js
//
// Covers the phone layout of the CTC Screenings list (CtcScreeningListPage.js,
// the "CTC Screenings list — phone layout" block in index.css). Below 768px
// the header is one line with a "⋯" menu, the four stats are one strip, the
// status chips share one scrolling line, and each row is initials, the name,
// a muted "gender · age · phone · camp" line, a third line with the overall
// result and case flags (only when there are any), a sentence-case status chip
// and a chevron; the whole row opens the record. Above 768px the desktop
// table is unchanged, and the last test pins that.
//
// Every request is stubbed with page.route, unknown GETs get an empty list,
// and every write is aborted, so this changes nothing and does not depend on
// real data. It never clicks Add screening or Import Screenings.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard-lists-mobile.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const REC = o => ({ gender: 'FEMALE', ageAtScreening: 45, phone: '9000085202', status: 'SCREENED', district: 'Ernakulam', registeredDate: '2026-09-14', ...o });
const SCREENINGS = [
  // One-word name, no last name, no camp, no result or flags: the plain row.
  REC({ id: 'e2e-ctc-m1', firstName: 'Lakshmi', lastName: null }),
  // Long name, wide chip, and a long camp name so the detail line wraps.
  REC({ id: 'e2e-ctc-m2', firstName: 'Parvathy Venkataraghavan Subramaniam', lastName: 'Chandrasekharan-Iyer-Ramakrishnan', status: 'FOLLOW_UP_NEEDED', campName: 'Government Higher Secondary School Camp, Kakkanad' }),
  // Result and open cases.
  REC({ id: 'e2e-ctc-m3', firstName: 'Meera', lastName: 'Krishnan', status: 'FOLLOW_UP_NEEDED', campName: 'Kakkanad Camp', overallResult: 'Suspicious', openOralCase: true, openCbeCase: true }),
  // Treatment flags as well as an open one.
  REC({ id: 'e2e-ctc-m4', firstName: 'Anitha', lastName: 'Menon', status: 'IN_TREATMENT', overallResult: 'Positive', treatmentOralCase: true, openPapSmearCase: true }),
  // Gender, age and camp missing; empty last name; DOB instead of an age.
  REC({ id: 'e2e-ctc-m5', firstName: 'Sita', lastName: '', gender: null, ageAtScreening: null, dateOfBirth: '1980-02-01', phone: '9000011111' }),
  REC({ id: 'e2e-ctc-m6', firstName: 'Rekha', lastName: 'Nair', status: 'CONVERTED_TO_PATIENT' }),
  REC({ id: 'e2e-ctc-m7', firstName: 'Divya', lastName: 'Pillai', status: 'CLOSED' }),
  REC({ id: 'e2e-ctc-m8', firstName: 'Kavya', lastName: 'Rao' }),
  REC({ id: 'e2e-ctc-m9', firstName: 'Nisha', lastName: 'Thomas' }),
  REC({ id: 'e2e-ctc-m10', firstName: 'Asha', lastName: 'Varghese' }),
];
const TOTAL = 37;
const PAGES = 4;
const STATS = { totalScreened: 128, openCases: 7, inTreatment: 12, converted: 30 };

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the list of GET URLs seen, so a test can assert a request was made.
async function stubCtc(page, { theme = 'LIGHT' } = {}) {
  const seen = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') return route.abort();
    const url = new URL(req.url());
    seen.push(url.pathname + url.search);
    if (/\/ctc-screenings\/stats$/.test(url.pathname)) return json(route, STATS);
    if (/\/ctc-screenings(\/search)?$/.test(url.pathname)) return json(route, { screenings: SCREENINGS, totalPages: PAGES, totalElements: TOTAL });
    const one = url.pathname.match(/\/ctc-screenings\/(e2e-ctc-m\d+)$/);
    if (one) return json(route, SCREENINGS.find(s => s.id === one[1]) || {});
    if (/\/navigators\/me$/.test(url.pathname)) return json(route, { theme });
    return json(route, []);
  });
  return seen;
}

const rows = page => page.locator('.ctc-mlist tbody tr.mlist-row');

async function openList(page, theme = 'LIGHT') {
  await page.goto('/ctc-screenings');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  await expect(rows(page)).toHaveCount(SCREENINGS.length);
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

// WCAG contrast of el's text against its background: every painted layer from
// the first opaque one down to el, blended (the dark-theme chip backgrounds
// are translucent tokens).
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
  let bg = [255, 255, 255]; // nothing opaque: the browser's white canvas
  for (const [r, g, b, a = 1] of layers.reverse()) bg = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
  const fg = lum(parse(getComputedStyle(el).color));
  const b = lum(bg);
  return { ratio: (Math.max(fg, b) + 0.05) / (Math.min(fg, b) + 0.05), bgLum: b };
}

// Box sizes to 0.01px, so sub-pixel layout (43.9999) doesn't fail a 44px check.
const px = v => Math.round(v * 100) / 100;
const clipped = el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis';

// Whether `needle` inside the detail line is painted, i.e. not cut off by its
// line clamp: the middle of every box of that text sits inside the line's own
// box. (A text box spans the font's full height, a little more than a 1.3
// line, so its edges can poke out by a pixel; clamped-away text is a whole
// line further down.)
function shows(sub, needle) {
  const span = [...sub.children].find(c => getComputedStyle(c).display !== 'none');
  const node = span.firstChild;
  const i = node.textContent.indexOf(needle);
  if (i < 0) return false;
  const range = document.createRange();
  range.setStart(node, i);
  range.setEnd(node, i + needle.length);
  const box = sub.getBoundingClientRect();
  const rects = [...range.getClientRects()];
  return rects.length > 0 && rects.every((r) => {
    const mid = (r.top + r.bottom) / 2;
    return mid > box.top && mid < box.bottom && r.right <= box.right + 0.5;
  });
}
const linesOf = el => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));

test.describe('CTC Screenings list — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('first screen: one-line header, one stat strip, one chip line, at least 6 rows, no sideways scroll', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubCtc(page);
    await openList(page);

    // Header: count instead of the subtitle, a 44px "⋯" and a 44px primary button.
    await expect(page.locator('.mlist-count')).toHaveText(`${TOTAL} screened`);
    await expect(page.locator('.page-subtitle')).toBeHidden();
    await expect(page.getByRole('button', { name: /Import Screenings/ })).toBeHidden();
    const more = page.getByRole('button', { name: 'More screening actions' });
    const add = page.getByRole('button', { name: 'Add screening' });
    for (const target of [more, add]) {
      const box = await target.boundingBox();
      expect(px(box.height)).toBeGreaterThanOrEqual(44);
      expect(px(box.width)).toBeGreaterThanOrEqual(44);
    }
    await expect(add.locator('svg')).toHaveCount(1);
    // One line, like the Patients header: title over the count on the left,
    // "⋯" then Add on the right, level with the title.
    const title = page.locator('.mlist-header .page-title');
    expect(await title.evaluate(linesOf), 'title is one line').toBe(1);
    expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth), 'title is not cut off').toBe(true);
    const [tb, cb, mb, ab] = await Promise.all([title, page.locator('.mlist-count'), more, add].map(l => l.boundingBox()));
    expect(cb.y, 'count under the title').toBeGreaterThanOrEqual(tb.y + tb.height - 1);
    expect(mb.x, '"⋯" right of the title').toBeGreaterThanOrEqual(tb.x + tb.width);
    expect(ab.x, 'Add right of "⋯"').toBeGreaterThan(mb.x + mb.width);
    expect(mb.y, '"⋯" level with the title').toBeLessThan(tb.y + tb.height);
    expect(ab.y, 'Add level with the title').toBeLessThan(tb.y + tb.height);

    // Stats: one row of four, number above label, Open Cases still amber.
    const cards = page.locator('.mlist-stats .stat-card');
    await expect(cards).toHaveCount(4);
    const tops = await cards.evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size, 'stat cards share one row').toBe(1);
    await expect(cards.locator('.stat-label')).toHaveText(['Total Screened', 'Open Cases', 'In Treatment', 'Converted']);
    const [vb, lb] = [await cards.first().locator('.stat-value').boundingBox(), await cards.first().locator('.stat-label').boundingBox()];
    expect(vb.y, 'number above label').toBeLessThan(lb.y);
    const amber = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--amber-text)';
      document.querySelector('.app-shell').appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    });
    expect(await cards.nth(1).locator('.stat-value').evaluate(el => getComputedStyle(el).color)).toBe(amber);
    // Not clickable, as before.
    await expect(page.locator('.mlist-stats a, .mlist-stats button, .mlist-stats [role="button"]')).toHaveCount(0);

    // Search: labelled, 44px.
    const search = page.getByLabel('Search screenings');
    await expect(search).toHaveAttribute('id', 'ctc-search');
    expect(px((await search.boundingBox()).height)).toBeGreaterThanOrEqual(44);

    // Chips: one group, one line, 40px, aria-pressed.
    const group = page.getByRole('group', { name: 'Filter by status' });
    const chips = group.getByRole('button');
    await expect(chips).toHaveText(['All Status', 'Screened', 'Follow-up needed', 'In treatment', 'Converted', 'Closed']);
    const chipBoxes = await chips.evaluateAll(els => els.map(el => el.getBoundingClientRect()).map(r => ({ top: Math.round(r.top), h: r.height })));
    expect(new Set(chipBoxes.map(b => b.top)).size, 'chips share one line').toBe(1);
    for (const b of chipBoxes) expect(px(b.h)).toBeGreaterThanOrEqual(40);
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'false');

    // At least six whole rows above the fold.
    const bottoms = await rows(page).evaluateAll(els => els.map(el => el.getBoundingClientRect().bottom));
    expect(bottoms.filter(b => b <= 844).length, 'rows in the first screen').toBeGreaterThanOrEqual(6);

    await expect(rows(page).getByRole('button', { name: /View/ }).filter({ visible: true })).toHaveCount(0);
    await expect(page.getByText('View →').filter({ visible: true })).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test('rows: initials, name, muted detail line, a cases line only when there is one, chip and chevron', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubCtc(page);
    await openList(page);

    // The plain one-word row: one initial, exact name, 64–72px.
    const first = rows(page).first();
    await expect(first.locator('.mlist-avatar')).toHaveText('L');
    expect(await first.locator('td.cell-stack > div').first().textContent()).toBe('Lakshmi');
    await expect(first.locator('.mlist-sub')).toHaveText('Female · 45 yrs · 9000085202', { useInnerText: true });
    const h = (await first.boundingBox()).height;
    expect(h, 'plain row height').toBeGreaterThanOrEqual(64);
    expect(h, 'plain row height').toBeLessThanOrEqual(72);

    // No "null", "undefined" or empty initials anywhere.
    for (const row of await rows(page).all()) {
      const text = await row.innerText();
      expect(text).not.toMatch(/null|undefined/);
      await expect(row.locator('.mlist-avatar')).toHaveText(/^[A-Z]{1,2}$/);
      await expect(row.locator('.mlist-chevron')).toBeVisible();
    }
    // Missing parts are skipped; an empty last name gives one initial; a DOB is labelled.
    await expect(rows(page).nth(4).locator('.mlist-avatar')).toHaveText('S');
    await expect(rows(page).nth(4).locator('.mlist-sub')).toHaveText('DOB 01 Feb 1980 · 9000011111', { useInnerText: true });
    // The camp is on the muted line when the record has one.
    await expect(rows(page).nth(2).locator('.mlist-sub')).toHaveText('Female · 45 yrs · 9000085202 · Kakkanad Camp', { useInnerText: true });

    // Rows with a wide "Follow-up needed" chip still show the phone number:
    // the long detail line wraps to two lines at most, with the full text in a title.
    for (const i of [1, 2]) {
      await expect(rows(page).nth(i).locator('.mlist-c-status .badge')).toHaveText('Follow-up needed', { useInnerText: true });
      const sub = rows(page).nth(i).locator('.mlist-sub');
      expect(await sub.evaluate(shows, '9000085202'), `row ${i + 1}: phone number visible`).toBe(true);
    }
    const wrapped = rows(page).nth(1).locator('.mlist-sub');
    expect(await wrapped.evaluate(linesOf), 'long detail line wraps to two lines').toBe(2);
    await expect(wrapped.locator('span').filter({ visible: true })).toHaveAttribute('title',
      'Female · 45 yrs · 9000085202 · Government Higher Secondary School Camp, Kakkanad');
    expect(await rows(page).nth(2).locator('.mlist-sub').evaluate(linesOf), 'detail line is one line above a cases line').toBe(1);
    // Every row stays under 80px.
    for (const [i, rh] of (await rows(page).evaluateAll(els => els.map(el => el.getBoundingClientRect().height))).entries()) {
      expect(rh, `row ${i + 1} height`).toBeLessThan(80);
    }

    // The long name stays on one line with an ellipsis.
    const longName = rows(page).nth(1).locator('.mlist-name');
    expect(await longName.evaluate(clipped)).toBe(true);
    const lineHeight = await longName.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
    expect((await longName.boundingBox()).height).toBeLessThan(lineHeight * 1.5);

    // Cases line: result, open flags, then treatment flags — only where there are any.
    const cases = rows(page).locator('.ctc-mlist-cases');
    await expect(cases).toHaveCount(2);
    await expect(rows(page).nth(2).locator('.ctc-mlist-cases')).toHaveText('Suspicious · Oral open · CBE open');
    const tx = rows(page).nth(3).locator('.ctc-mlist-cases');
    await expect(tx).toHaveText('Positive · PAP open · Oral in treatment');
    await expect(tx).toHaveAttribute('title', 'Positive · PAP open · Oral in treatment');
    for (const i of [0, 1, 4, 5]) await expect(rows(page).nth(i).locator('.ctc-mlist-cases')).toHaveCount(0);
    for (const el of await cases.all()) {
      const lh = await el.evaluate(n => parseFloat(getComputedStyle(n).lineHeight));
      expect((await el.boundingBox()).height, 'cases line is one line').toBeLessThan(lh * 1.5);
    }

    // Sentence-case chip on the right of every row.
    await expect(rows(page).locator('.mlist-c-status .badge')).toHaveText(
      ['Screened', 'Follow-up needed', 'Follow-up needed', 'In treatment', 'Screened', 'Converted', 'Closed', 'Screened', 'Screened', 'Screened'],
      { useInnerText: true },
    );
    // District and Camp Date stay hidden on phones, as before.
    await expect(rows(page).getByText('Ernakulam').filter({ visible: true })).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test('tapping a row opens /ctc-screenings/:id', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const seen = await stubCtc(page);
    await openList(page);

    const links = page.getByTestId('ctc-row-link');
    await expect(links).toHaveCount(SCREENINGS.length);
    const row = rows(page).nth(2);
    const [rb, lb] = [await row.boundingBox(), await links.nth(2).boundingBox()];
    expect(px(lb.height)).toBeGreaterThanOrEqual(44);
    expect(Math.round(lb.width)).toBe(Math.round(rb.width));
    // inset: 0 covers the padding box, so the 1px bottom border is outside it
    // (less than 1.5: the boxes are sub-pixel).
    expect(rb.height - lb.height).toBeLessThan(1.5);
    await expect(links.nth(2)).toHaveAccessibleName('Open Meera Krishnan');
    await expect(links.first()).toHaveAccessibleName('Open Lakshmi');

    await links.nth(2).focus();
    expect(await links.nth(2).evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');

    await row.tap();
    await expect(page).toHaveURL(/\/ctc-screenings\/e2e-ctc-m3$/);
    await expect.poll(() => seen.some(u => /\/ctc-screenings\/e2e-ctc-m3$/.test(u)), { message: 'record request' }).toBe(true);
  });

  test('"⋯" menu by keyboard: opens on Enter, Escape closes it and returns focus', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubCtc(page);
    await openList(page);

    const more = page.getByRole('button', { name: 'More screening actions' });
    await more.focus();
    await page.keyboard.press('Enter');
    const item = page.getByRole('menuitem', { name: 'Import Screenings' });
    await expect(item).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(more).toBeFocused();
    await expect(page).toHaveURL(/\/ctc-screenings$/);
  });

  test('chips are disabled while a search is active; pagination is ‹ current › with keyboard access', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const seen = await stubCtc(page);
    await openList(page);

    // Pagination: three 44px targets, Enter on "Next" moves to page 2.
    const pager = page.locator('.mlist-footer .page-btn').filter({ visible: true });
    await expect(pager).toHaveText(['‹', '1', '›']);
    for (const b of await pager.all()) {
      const box = await b.boundingBox();
      expect(px(box.height)).toBeGreaterThanOrEqual(44);
      expect(px(box.width)).toBeGreaterThanOrEqual(44);
    }
    await expect(page.getByRole('button', { name: 'Previous page' })).toHaveAttribute('aria-disabled', 'true');
    const next = page.getByRole('button', { name: 'Next page' });
    await next.focus();
    expect(await next.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(pager).toHaveText(['‹', '2', '›']);
    await expect(pager.nth(1)).toHaveAttribute('aria-current', 'page');
    await expect.poll(() => seen.some(u => /\/ctc-screenings\?.*page=1/.test(u)), { message: 'page 2 request' }).toBe(true);

    // A search disables every chip and none reads as pressed.
    await page.getByLabel('Search screenings').fill('Lak');
    const chips = page.getByRole('group', { name: 'Filter by status' }).getByRole('button');
    for (const chip of await chips.all()) {
      await expect(chip).toBeDisabled();
      await expect(chip).toHaveAttribute('aria-pressed', 'false');
    }
    await expect.poll(() => seen.some(u => /\/ctc-screenings\/search/.test(u)), { message: 'search request' }).toBe(true);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    test(`${theme.toLowerCase()} theme: row backgrounds and text contrast`, async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      await stubCtc(page, { theme });
      await openList(page, theme);

      const texts = page.locator([
        '.ctc-mlist .mlist-name', '.ctc-mlist .mlist-sub', '.ctc-mlist .ctc-mlist-cases', '.ctc-mlist .mlist-c-status .badge',
        '.ctc-mlist .mlist-avatar', '.mlist-count', '.mlist-stats .stat-value', '.mlist-stats .stat-label',
      ].join(', ')).filter({ visible: true });
      expect(await texts.count()).toBeGreaterThan(SCREENINGS.length * 4);
      for (const el of await texts.all()) {
        const { ratio, bgLum } = await el.evaluate(contrastOf);
        const label = `${theme} "${(await el.innerText()).trim().slice(0, 30)}"`;
        expect(ratio, `${label} contrast`).toBeGreaterThanOrEqual(4.5);
        if (theme === 'DARK') expect(bgLum, `${label} background is dark`).toBeLessThan(0.2);
        else expect(bgLum, `${label} background is light`).toBeGreaterThan(0.5);
      }
    });
  }
});

test.describe('CTC Screenings list — desktop layout unchanged', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('at 1280px the table keeps its columns, raw values, buttons and "View →"', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubCtc(page);
    await openList(page);

    await expect(page.locator('.ctc-mlist thead th')).toHaveText(
      ['Name', 'Age / DOB', 'Phone', 'District', 'Camp Date', 'Overall Result', 'Case Flags', 'Status', 'Actions'],
    );
    for (const row of await rows(page).all()) {
      expect(await row.evaluate(el => getComputedStyle(el).display)).toBe('table-row');
      await expect(row.locator('td').filter({ visible: true })).toHaveCount(9);
    }

    // Header and toolbar as before: subtitle, both buttons, no "⋯", plain chips.
    await expect(page.locator('.page-subtitle')).toBeVisible();
    await expect(page.getByRole('button', { name: /Import Screenings/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '+ Add Screening' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More screening actions' })).toBeHidden();
    await expect(page.locator('.mlist-count')).toBeHidden();
    expect(await page.locator('.mlist-chips').evaluate(el => getComputedStyle(el).display)).toBe('contents');

    // Raw values and uppercase chips, no phone-only pieces.
    await expect(rows(page).first().locator('.mlist-sub')).toHaveText('FEMALE', { useInnerText: true });
    await expect(rows(page).nth(4).locator('.mlist-sub')).toHaveText('Gender not recorded', { useInnerText: true });
    expect(await rows(page).first().locator('.badge').evaluate(el => getComputedStyle(el).textTransform)).toBe('uppercase');
    expect(await rows(page).first().locator('.mlist-name').evaluate(el => getComputedStyle(el).fontWeight)).toBe('700');
    await expect(page.locator('.ctc-mlist .mlist-avatar, .ctc-mlist .ctc-mlist-cases, .ctc-mlist .mlist-chevron').filter({ visible: true })).toHaveCount(0);
    await expect(page.getByTestId('ctc-row-link').filter({ visible: true })).toHaveCount(0);
    await expect(page.locator('.mlist-footer .page-btn').filter({ visible: true })).toHaveText(['‹', '1', '2', '3', '4', '›']);

    // "View →" is on every row and still opens the record.
    const views = rows(page).getByRole('button', { name: 'View →' });
    await expect(views).toHaveCount(SCREENINGS.length);
    await views.nth(2).click();
    await expect(page).toHaveURL(/\/ctc-screenings\/e2e-ctc-m3$/);
  });
});
