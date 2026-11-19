// e2e/navigator/authed/escalation-notes-mobile.spec.js
//
// Covers the phone layout of the Notes tab on Recommendation and Escalations
// (NavigatorEscalationsPage.jsx + OpenNotesList.jsx, the "Open-notes rows —
// phone layout" block in index.css). Below 768px each note is a bordered card:
// patient name with the sentence-case priority chip on line 1, the free-text
// note clamped to three lines under it, the due date on a muted line, and a
// chevron in its own column. The page subtitle and the card's inner "Notes"
// heading are hidden; the tab keeps its "Notes (N)" count. The whole row is
// the button that opens the patient (not the note). Above 768px the row is the
// plain desktop card row, and the last test pins that.
//
// The open-notes request and every other request the page (and the patient
// detail page a tap lands on) makes are stubbed with page.route, unknown GETs
// get an empty list, and every write is aborted, so this changes nothing and
// does not depend on real data. Nothing here clicks anything that writes.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard-lists-mobile.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const LONG_NOTE =
  'Patient reported intermittent chest tightness after climbing stairs over the last two weeks — '
  + 'resolves with rest within five minutes (no radiation to the arm or jaw). Review the last ECG and '
  + 'lipid panel, confirm whether the cardiology referral from August was ever booked, and call the '
  + 'patient back to arrange a stress test at the earliest available slot this week.';

const NOTES = [
  { id: 'e2e-note-1', patientId: 'e2e-np-1', patientName: 'Venkataraghavan Subramaniam Chandrasekharan-Iyer', description: LONG_NOTE, priority: 'URGENT', dueDate: null },
  { id: 'e2e-note-2', patientId: 'e2e-np-2', patientName: 'Aarav Stub', description: 'Call back about fasting sugar.', priority: 'ROUTINE', dueDate: '2026-10-12' },
  { id: 'e2e-note-3', patientId: 'e2e-np-3', patientName: null, description: 'Check the home BP log (morning readings) and adjust the dose if still high.', priority: 'MEDIUM', dueDate: null },
  { id: 'e2e-note-4', patientId: 'e2e-np-4', patientName: 'Diya Stub', description: 'Book the annual eye exam.', priority: 'LOW', dueDate: null },
  { id: 'e2e-note-5', patientId: 'e2e-np-5', patientName: 'Meera Stub', description: 'Share the dietitian’s plan with the patient and confirm she has received it.', priority: 'HIGH', dueDate: null },
];
const CHIPS = ['Urgent', 'Routine', 'Medium', 'Low', 'High'];

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the list of GET paths seen, so a test can assert a request was made.
async function stubPage(page, { theme = 'LIGHT' } = {}) {
  const seen = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') return route.abort();
    const path = new URL(req.url()).pathname;
    seen.push(path);
    if (/\/doctor\/action-items\/open$/.test(path)) return json(route, NOTES);
    const one = path.match(/\/patients\/(e2e-np-\d+)$/);
    if (one) {
      const n = NOTES.find(x => x.patientId === one[1]);
      return json(route, { id: one[1], firstName: n?.patientName || 'Stub', lastName: 'Patient', status: 'ACTIVE' });
    }
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return json(route, []);
  });
  return seen;
}

const rows = page => page.getByTestId('note-row-link');

async function openNotes(page, theme = 'LIGHT') {
  await page.goto('/escalations');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await expect(page).toHaveTitle('Recommendation and Escalations — Previu');
  const tablist = page.getByRole('tablist', { name: 'Recommendation and Escalations' });
  await tablist.getByRole('tab', { name: /^Notes/ }).click();
  await expect(rows(page)).toHaveCount(NOTES.length, { timeout: 15_000 });
  await expect(tablist.getByRole('tab', { name: `Notes (${NOTES.length})` })).toBeVisible();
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

// Every visible text-bearing element in a row: its box, and whether it sits
// inside the row's box.
function rowLayout(row) {
  const r = row.getBoundingClientRect();
  const parts = [...row.querySelectorAll('div, span, svg')]
    .filter(el => getComputedStyle(el).display !== 'contents' && getComputedStyle(el).display !== 'none')
    .map((el) => {
      const b = el.getBoundingClientRect();
      return {
        cls: el.getAttribute('class'),
        inside: b.left >= r.left - 0.5 && b.right <= r.right + 0.5 && b.top >= r.top - 0.5 && b.bottom <= r.bottom + 0.5,
      };
    });
  return { height: r.height, width: r.width, parts };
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

test.describe('Recommendation and Escalations, Notes tab — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('each note: name and chip on one line, the note in at most 3 lines, one left edge', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubPage(page);
    await openNotes(page);

    for (const [i, n] of NOTES.entries()) {
      const row = rows(page).nth(i);
      const name = row.locator('.note-row-name');
      const text = row.locator('.note-row-text');
      const chip = row.locator('.note-row-chip');

      await expect(name).toHaveText(n.patientName || 'Patient');
      await expect(text).toHaveText(n.description);
      await expect(text).toHaveAttribute('title', n.description);
      await expect(chip).toHaveText(CHIPS[i], { useInnerText: true });

      const [rb, nb, tb, cb] = await Promise.all([row, name, text, chip].map(l => l.boundingBox()));
      const lh = await text.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
      const nameLh = await name.evaluate(el => parseFloat(getComputedStyle(el).lineHeight) || el.getBoundingClientRect().height);

      // Name: one line. Chip: on the same line, to the right of the name.
      expect(nb.height, `note ${i + 1}: name is one line`).toBeLessThan(nameLh * 1.5);
      const nameMid = nb.y + nb.height / 2;
      expect(nameMid, `note ${i + 1}: chip on the name's line`).toBeGreaterThan(cb.y);
      expect(nameMid, `note ${i + 1}: chip on the name's line`).toBeLessThan(cb.y + cb.height);
      expect(cb.x, `note ${i + 1}: chip right of the name`).toBeGreaterThanOrEqual(nb.x + nb.width - 0.5);

      // Note text: under the name, at most three lines, at least 60% of the card.
      expect(tb.y, `note ${i + 1}: text under the name`).toBeGreaterThanOrEqual(nb.y + nb.height - 0.5);
      expect(tb.height, `note ${i + 1}: at most 3 lines`).toBeLessThanOrEqual(lh * 3 + 1);
      expect(tb.width / rb.width, `note ${i + 1}: text width share`).toBeGreaterThanOrEqual(0.6);
      expect(await text.evaluate(el => getComputedStyle(el).fontWeight)).toBe('400');

      // One left edge for the name, the note and the due date.
      expect(Math.round(tb.x), `note ${i + 1}: text left edge`).toBe(Math.round(nb.x));
      if (n.dueDate) {
        const db = await row.locator('.note-row-due').boundingBox();
        expect(Math.round(db.x), `note ${i + 1}: due date left edge`).toBe(Math.round(nb.x));
        expect(db.y, `note ${i + 1}: due date under the text`).toBeGreaterThanOrEqual(tb.y + tb.height - 0.5);
      }

      const layout = await row.evaluate(rowLayout);
      expect(layout.height, `note ${i + 1} height`).toBeGreaterThanOrEqual(64);
      for (const part of layout.parts) expect(part.inside, `note ${i + 1}: ${part.cls} stays inside the card`).toBe(true);
    }

    // The long note is clamped with an ellipsis, not cut mid-card; the long name too.
    const first = rows(page).first();
    expect(await first.locator('.note-row-text').evaluate(el => el.scrollHeight > el.clientHeight + 1)).toBe(true);
    expect(await first.locator('.note-row-name').evaluate(
      el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis',
    )).toBe(true);

    // The due date is kept, sentence case, on its own muted line.
    await expect(rows(page).nth(1).locator('.note-row-due')).toHaveText('Due 12 Oct 2026', { useInnerText: true });
    await expect(rows(page).nth(1).locator('.note-row-due-inline')).toBeHidden();

    await expectNoSidewaysScroll(page);
  });

  test('at least four notes on the first screen; subtitle and inner heading hidden', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubPage(page);
    await openNotes(page);

    await expect(page.locator('.page-title')).toHaveText('Recommendation and Escalations');
    await expect(page.locator('.page-subtitle')).toBeHidden();
    await expect(page.locator('.notes-panel > .card-title')).toBeHidden();

    // The bottom of the first screen: the viewport, or the top of anything
    // fixed to the bottom of it (a bottom tab bar).
    const fold = await page.evaluate(() => {
      let y = window.innerHeight;
      for (const el of document.querySelectorAll('body *')) {
        const s = getComputedStyle(el);
        if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden') continue;
        const b = el.getBoundingClientRect();
        if (b.height > 0 && b.top > window.innerHeight / 2 && b.top < y) y = b.top;
      }
      return y;
    });
    const fourth = await rows(page).nth(3).boundingBox();
    expect(fourth.y + fourth.height, 'fourth note ends above the fold').toBeLessThanOrEqual(fold);
    await expectNoSidewaysScroll(page);

    // The Escalations tab keeps its subtitle.
    await page.getByRole('tab', { name: 'Escalations' }).click();
    await expect(page.locator('.page-subtitle')).toBeVisible();
  });

  test('a tap on a row opens /patients/:id; 44px target, focus ring, Enter works', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const seen = await stubPage(page);
    await openNotes(page);

    const row = rows(page).nth(1);
    const rb = await row.boundingBox();
    expect(rb.height).toBeGreaterThanOrEqual(44);
    expect(await row.evaluate(el => el.tagName)).toBe('BUTTON');

    // Visible focus ring for keyboard users, and Enter opens the patient.
    await row.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(row).toBeFocused();
    expect(await row.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/patients\/e2e-np-2$/);

    await page.goBack();
    await page.getByRole('tab', { name: /^Notes/ }).click();
    await expect(rows(page)).toHaveCount(NOTES.length);
    await rows(page).nth(2).tap();
    await expect(page).toHaveURL(/\/patients\/e2e-np-3$/);
    // The URL changes before the page has sent its requests, so poll rather than check once.
    await expect.poll(() => seen.some(p => /\/patients\/e2e-np-3$/.test(p)), { message: 'patient detail request' }).toBe(true);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    test(`${theme.toLowerCase()} theme: text and chip contrast`, async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      await stubPage(page, { theme });
      await openNotes(page, theme);

      const texts = page.locator('.note-row-name, .note-row-text, .note-row-due, .note-row-chip').filter({ visible: true });
      expect(await texts.count()).toBe(NOTES.length * 3 + NOTES.filter(n => n.dueDate).length);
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

test.describe('Recommendation and Escalations, Notes tab — desktop layout unchanged', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('at 1280px rows are the plain card row: note, then name · due date, uppercase chip', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubPage(page);
    await openNotes(page);

    await expect(page.locator('.page-subtitle')).toBeVisible();
    await expect(page.locator('.notes-panel > .card-title')).toBeVisible();
    for (const row of await rows(page).all()) {
      expect(await row.evaluate(el => getComputedStyle(el).display)).toBe('flex');
      expect(await row.locator('.card-row-meta').evaluate(el => getComputedStyle(el).display)).toBe('block');
      expect(await row.locator('.note-row-text').evaluate(el => getComputedStyle(el).fontWeight)).toBe('700');
    }
    await expect(rows(page).nth(1).locator('.card-row-meta')).toHaveText('Aarav Stub · due 12 Oct 2026', { useInnerText: true });
    await expect(rows(page).nth(2).locator('.card-row-meta')).toHaveText('Patient', { useInnerText: true });
    await expect(rows(page).locator('.note-row-chip')).toHaveText(CHIPS.map(c => c.toUpperCase()), { useInnerText: true });
    await expect(rows(page).locator('.note-row-due')).toBeHidden();

    await rows(page).nth(3).click();
    await expect(page).toHaveURL(/\/patients\/e2e-np-4$/);
  });
});
