// e2e/navigator/authed/lab-orders-mobile.spec.js
//
// Covers the navigator Lab Tests list (LabTestListPage.js, the "Lab Tests
// list — phone layout" block at the end of index.css).
//
// The patient ID: a row shows the patientCode the API returns, and nothing
// when there is none. No system ID is ever shown or built — not the patient's
// UUID, and not the "PRV-" + UUID value older orders stored as their own
// patientCode (utils/patientCode.js drops it). Checked over every text node,
// title, aria label and placeholder on the page, at both widths.
//
// Below 768px each order is a compact row of one bordered card: name and a
// sentence-case status chip, then "patient code · phone", then plan · order ID
// · date, and a chevron; the whole row opens the order. "Patient →" and
// "Sync to Thyrocare" move into the row's "⋯" menu. Above 768px the table is
// unchanged, and the last test pins that.
//
// The list (which carries the stats) and the order detail request are stubbed
// with page.route, unknown GETs get an empty list, and every write is aborted.
// Nothing here clicks Sync to Thyrocare or any other write.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard-lists-mobile.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const OLD = '2026-09-01T10:00:00Z'; // well past the 5-minute "Thyrocare is processing" lock
const LONG_NAME = 'Venkataraghavan Subramaniam Chandrasekharan-Iyer Ramakrishnan';

// Real-shaped values: UUID patient ids, and the "PRV-<8>-<6>" refOrderNo as
// testCode — neither may appear anywhere on the page.
const order = (n, over) => ({
  id: `0b7c2f9e-41d3-4c8a-9e1f-00000000000${n}`,
  patientId: `5f0e6a12-9c3b-4d7e-8a21-00000000000${n}`,
  testCode: `PRV-0000000${n}-12345${n}`,
  partnerOrderId: `VL88${n}2041`,
  patientPhone: `+91 98765 4321${n}`,
  planDisplayName: 'Previu Essential Panel',
  planName: 'AAROGYAM 1.1',
  noOfTests: 64,
  price: 1499,
  currency: 'INR',
  status: 'ORDERED',
  createdAt: OLD,
  ...over,
});

const ORDERS = [
  order(1, { patientName: 'Aarav Stub', patientCode: 'PRV-7K3M9Q' }),
  // Absent code: null, and the "PRV-" + UUID copy an older order stored.
  order(2, { patientName: 'Diya Stub', patientCode: null }),
  order(3, { patientName: 'Meera Stub', patientCode: 'PRV-5f0e6a12-9c3b-4d7e-8a21-000000000003', status: 'COMPLETED' }),
  order(4, { patientName: LONG_NAME, patientCode: 'PRV-2Q8W4E', planDisplayName: 'Previu Comprehensive Wellness Panel with Vitamins', status: 'COLLECTED' }),
  // No Thyrocare order yet: nothing to open, Sync to Thyrocare in the menu.
  order(5, { patientName: 'Kabir Stub', patientCode: 'PRV-9T6Y1U', partnerOrderId: null }),
  order(6, { patientName: 'Ishaan Stub', patientCode: 'PRV-3R5T7Y', status: 'CANCELLED' }),
  order(7, { patientName: 'Anaya Stub', patientCode: '', patientPhone: '' }),
  order(8, { patientName: 'Rohan Stub', patientCode: 'PRV-4H6J8K' }),
];
const STATS = { total: 42, ordered: 5, completed: 30, createdToday: 2 };

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const BUILT_ID_RE = /PRV-\S{9,}/i;

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the list of GET paths seen, so a test can assert a request was made.
async function stubLabTests(page, { theme = 'LIGHT' } = {}) {
  const seen = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') return route.abort();
    const path = new URL(req.url()).pathname;
    seen.push(path);
    if (/\/lab-test-orders$/.test(path)) return json(route, { items: ORDERS, total: ORDERS.length, stats: STATS });
    const one = path.match(/\/labtest\/orders\/([^/]+)$/);
    if (one) return json(route, { orderId: decodeURIComponent(one[1]), status: 'YET TO ASSIGN' });
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return json(route, []);
  });
  return seen;
}

const rows = page => page.locator('.lab-mlist tbody tr.lab-mlist-row');

async function openList(page, theme = 'LIGHT') {
  await page.goto('/lab-tests');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  await expect(rows(page)).toHaveCount(ORDERS.length);
  // Let the fade-in-up entrances finish, so boxes measured one call apart
  // are from the same frame.
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter(a => a.effect?.getComputedTiming().iterations !== Infinity)
    .map(a => a.finished)));
}

// Every text node, title, aria label/description, placeholder and alt on the
// page, hidden ones included.
async function expectNoSystemIds(page) {
  const strings = await page.evaluate(() => {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement.closest('script, style')) continue;
      if (n.nodeValue.trim()) out.push(n.nodeValue.trim());
    }
    for (const el of document.querySelectorAll('[title], [aria-label], [aria-description], [placeholder], [alt]')) {
      for (const a of ['title', 'aria-label', 'aria-description', 'placeholder', 'alt']) {
        const v = el.getAttribute(a);
        if (v) out.push(`${a}=${v}`);
      }
    }
    return out;
  });
  expect(strings.length).toBeGreaterThan(ORDERS.length * 3);
  for (const s of strings) {
    expect(s, 'no UUID on the page').not.toMatch(UUID_RE);
    expect(s, 'no "PRV-" + more than 8 characters on the page').not.toMatch(BUILT_ID_RE);
  }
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
// are translucent tokens). Same as dashboard-lists-mobile.spec.js.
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

test.describe('Lab Tests list — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('patient code shown as returned, nothing when absent, and no system ID anywhere', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLabTests(page);
    await openList(page);

    const sub = i => rows(page).nth(i).locator('.lab-mlist-sub');
    // The partner order ID sits in this line too, in a desktop-only span: useInnerText compares what a phone shows.
    const seenText = { useInnerText: true };
    await expect(sub(0)).toHaveText('PRV-7K3M9Q · +91 98765 43211', seenText);
    await expect(sub(1)).toHaveText('+91 98765 43212', seenText); // null code
    await expect(sub(2)).toHaveText('+91 98765 43213', seenText); // stored "PRV-" + UUID dropped
    await expect(sub(6)).toBeHidden();                            // no code, no phone: no blank line (its order ID is desktop-only)
    // Not repeated in a title or aria attribute.
    await expect(page.locator('[title*="PRV-7K3M9Q"], [aria-label*="PRV-7K3M9Q"]')).toHaveCount(0);

    await expectNoSystemIds(page);
    // The row menus are portalled only when opened: check one too.
    await rows(page).nth(0).getByRole('button', { name: 'More actions for Aarav Stub' }).tap();
    await expect(page.getByRole('menu')).toBeVisible();
    await expectNoSystemIds(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('rows: one card, 64-80px, name on one line, six in the first screen, no sideways scroll', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLabTests(page);
    await openList(page);

    // ONE rendered table, one bordered card.
    await expect(page.locator('.lab-mlist table')).toHaveCount(1);
    const card = page.locator('.table-wrap.lab-mlist');
    expect(await card.evaluate(el => getComputedStyle(el).borderTopStyle)).toBe('solid');

    // Formatted by the browser, as the page does.
    const date = await page.evaluate(d => new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), OLD);
    const vh = page.viewportSize().height;
    let onFirstScreen = 0;
    for (const [i, o] of ORDERS.entries()) {
      const row = rows(page).nth(i);
      const rb = await row.boundingBox();
      expect(rb.height, `row ${i + 1} height`).toBeGreaterThanOrEqual(64);
      expect(rb.height, `row ${i + 1} height`).toBeLessThanOrEqual(80);
      expect(rb.height, `row ${i + 1}: a plain row is 64-72px`).toBeLessThanOrEqual(72);
      if (rb.y + rb.height <= vh) onFirstScreen += 1;

      const name = row.locator('.lab-mlist-name');
      await expect(name).toHaveText(o.patientName);
      const { height, lineHeight, fontSize, fontWeight } = await name.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { height: el.getBoundingClientRect().height, lineHeight: parseFloat(cs.lineHeight), fontSize: cs.fontSize, fontWeight: cs.fontWeight };
      });
      expect(height, `row ${i + 1}: name is one line`).toBeLessThan(lineHeight * 1.5);
      expect(fontSize).toBe('15px');
      expect(fontWeight).toBe('600');

      // Chip on line 1, to the right of the name; sentence case.
      const chip = row.locator('.badge');
      await expect(chip).toHaveText(o.status.charAt(0) + o.status.slice(1).toLowerCase(), { useInnerText: true });
      const [nb, cb] = [await name.boundingBox(), await chip.boundingBox()];
      expect(cb.x, `row ${i + 1}: chip right of name`).toBeGreaterThanOrEqual(nb.x + nb.width);
      expect(Math.abs((cb.y + cb.height / 2) - (nb.y + nb.height / 2)), `row ${i + 1}: chip on the name line`).toBeLessThan(6);

      // Line 3: plan · order ID · date, under line 2 on the same left edge.
      const meta = row.locator('.lab-mlist-meta');
      await expect(meta).toHaveText([o.planDisplayName, o.partnerOrderId, date].filter(Boolean).join(' · '));
      const mb = await meta.boundingBox();
      expect(mb.y, `row ${i + 1}: meta under name`).toBeGreaterThan(nb.y);
      expect(Math.round(mb.x), `row ${i + 1}: meta left edge`).toBe(Math.round(nb.x));
      // The plan clips first; the order ID and date are never cut off.
      const tail = row.locator('.lab-mlist-meta-tail');
      expect(await tail.evaluate(el => el.scrollWidth <= el.clientWidth), `row ${i + 1}: order ID and date whole`).toBe(true);
      expect((await tail.boundingBox()).x + (await tail.boundingBox()).width, `row ${i + 1}: date inside the row`)
        .toBeLessThanOrEqual(rb.x + rb.width);

      // Desktop buttons are not shown on phones.
      await expect(row.getByRole('button', { name: /View order|Patient →|Sync to Thyrocare/ })).toHaveCount(0);
    }
    expect(onFirstScreen, 'rows fully inside the first 844px').toBeGreaterThanOrEqual(6);

    // The long name clips with an ellipsis instead of wrapping.
    const clipped = el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis';
    expect(await rows(page).nth(3).locator('.lab-mlist-name').evaluate(clipped)).toBe(true);
    expect(await rows(page).nth(3).locator('.lab-mlist-meta-plan').evaluate(clipped)).toBe(true);
    await expectNoSidewaysScroll(page);
  });

  test('tapping a row opens the order; patient and sync move into the "⋯" menu', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const seen = await stubLabTests(page);
    await openList(page);

    // One link per order that has a Thyrocare order to open.
    const links = page.getByTestId('lab-order-row-link');
    await expect(links).toHaveCount(ORDERS.filter(o => o.partnerOrderId).length);
    const row = rows(page).nth(1);
    const link = row.getByTestId('lab-order-row-link');
    const [rb, lb] = [await row.boundingBox(), await link.boundingBox()];
    expect(Math.round(lb.width)).toBe(Math.round(rb.width));
    expect(rb.height - lb.height).toBeLessThanOrEqual(1); // inset: 0 stops at the bottom border
    await expect(link).toHaveAccessibleName('Open lab order for Diya Stub');
    await expect(rows(page).nth(4).getByTestId('lab-order-row-link')).toHaveCount(0);

    // Visible focus ring for keyboard users.
    await link.focus();
    expect(await link.evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');

    // 44px "⋯" buttons with a label; menu items are 44px too.
    const more = row.getByRole('button', { name: 'More actions for Diya Stub' });
    const bb = await more.boundingBox();
    expect(bb.width).toBeGreaterThanOrEqual(44);
    expect(bb.height).toBeGreaterThanOrEqual(44);
    await more.tap();
    const item = page.getByRole('menuitem', { name: 'View patient' });
    await expect(item).toBeVisible();
    expect((await item.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await page.keyboard.press('Escape');

    // The unsynced order offers Sync in its menu — not clicked, it writes.
    await rows(page).nth(4).getByRole('button', { name: 'More actions for Kabir Stub' }).tap();
    await expect(page.getByRole('menuitem', { name: 'Sync to Thyrocare' })).toBeEnabled();
    await expect(page.getByRole('menuitem', { name: 'View patient' })).toBeVisible();
    await page.keyboard.press('Escape');

    await row.tap();
    await expect(page).toHaveURL(/\/lab-tests\/orders\/VL8822041$/);
    await expect.poll(() => seen.some(p => /\/labtest\/orders\/VL8822041$/.test(p)), { message: 'order detail request' }).toBe(true);
  });

  test('header, stats, search and chips', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const seen = await stubLabTests(page);
    await openList(page);

    const create = page.getByRole('button', { name: 'Create lab test' });
    expect((await create.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('.mlist-stats .stat-card')).toHaveCount(4);

    const search = page.getByRole('textbox', { name: 'Search lab tests' });
    await expect(search).toHaveAttribute('id', 'lab-test-search');
    await expect(search).toHaveAttribute('placeholder', 'Search by patient, plan, test code, order ID, patient code or phone…');
    expect((await search.boundingBox()).height).toBe(44);

    const group = page.getByRole('group', { name: 'Filter by status' });
    const chips = group.getByRole('button');
    // The counts are part of the chip text (All, Ordered and Completed carry one).
    await expect(chips).toHaveText([/^All\d*$/, /^Ordered\d*$/, 'Collected', /^Completed\d*$/, 'Cancelled']);
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'true');
    const tops = new Set();
    for (const chip of await chips.all()) {
      const b = await chip.boundingBox();
      expect(b.height).toBe(40);
      tops.add(Math.round(b.y));
    }
    expect(tops.size, 'chips on one line').toBe(1);
    expect(await group.evaluate(el => getComputedStyle(el).overflowX)).toBe('auto');

    // A chip still filters the request, as before.
    await chips.nth(2).tap();
    await expect(chips.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(chips.first()).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource')
      .some(e => /lab-test-orders\?.*status=COLLECTED/.test(e.name)))).toBe(true);
    expect(seen.length).toBeGreaterThan(0);
    await expectNoSidewaysScroll(page);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    test(`${theme.toLowerCase()} theme: text contrast`, async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      await stubLabTests(page, { theme });
      await openList(page, theme);

      const texts = page.locator([
        '.lab-mlist-name', '.lab-mlist-sub', '.lab-mlist-meta', '.lab-mlist-row .badge',
        '.mlist-stats .stat-value', '.mlist-stats .stat-label', '.mlist-chip', '.mlist-count',
      ].join(', ')).filter({ visible: true });
      expect(await texts.count()).toBeGreaterThan(ORDERS.length * 3);
      for (const el of await texts.all()) {
        const { ratio, bgLum } = await el.evaluate(contrastOf);
        const label = `${theme} "${(await el.innerText()).trim().slice(0, 30)}"`;
        expect(ratio, `${label} contrast`).toBeGreaterThanOrEqual(4.5);
        // The selected chip is a filled pill in either theme.
        if (await el.getAttribute('aria-pressed') === 'true') continue;
        if (theme === 'DARK') expect(bgLum, `${label} background is dark`).toBeLessThan(0.2);
        else expect(bgLum, `${label} background is light`).toBeGreaterThan(0.5);
      }
    });
  }
});

test.describe('Lab Tests list — desktop layout unchanged', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('at 1280px the table keeps its columns, styles and buttons; no system ID', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLabTests(page);
    await openList(page);

    await expect(page.locator('.lab-mlist thead th')).toHaveText(
      // The partner order ID lives in the patient cell now (below), not in a column of its own.
      ['Patient', 'Plan', 'Tests', 'Created', 'Price', 'Status', 'Actions'],
    );
    for (const row of await rows(page).all()) {
      expect(await row.evaluate(el => getComputedStyle(el).display)).toBe('table-row');
    }
    // Patient cell: bold name over an 11px muted line; the ID text is the only change.
    const first = rows(page).first();
    expect(await first.locator('.lab-mlist-name').evaluate(el => getComputedStyle(el).fontWeight)).toBe('700');
    expect(await first.locator('.lab-mlist-sub').evaluate(el => getComputedStyle(el).fontSize)).toBe('11px');
    // On desktop the line starts with the partner order ID (when the order has one), then the code and phone.
    await expect(first.locator('.lab-mlist-sub')).toHaveText(/(^|· )PRV-7K3M9Q · \+91 98765 43211$/);
    await expect(rows(page).nth(1).locator('.lab-mlist-sub')).toHaveText(/(^|· )\+91 98765 43212$/);
    // Raw, uppercase status, as before.
    await expect(first.locator('.badge')).toHaveText('ORDERED', { useInnerText: true });

    // Phone-only pieces hidden; the desktop buttons are there.
    await expect(page.getByTestId('lab-order-row-link').filter({ visible: true })).toHaveCount(0);
    // (Desktop has its own, smaller "⋯ → View patient" menu; only the phone one must be hidden.)
    await expect(page.locator('.lab-mlist .mlist-menu-wrap.mlist-phone-only').filter({ visible: true })).toHaveCount(0);
    await expect(page.locator('.lab-mlist-meta').filter({ visible: true })).toHaveCount(0);
    // Desktop actions: an icon button that opens the order (one per synced order) and a "⋯ → View patient" menu per row.
    await expect(page.getByRole('button', { name: /^Open lab order for / })).toHaveCount(ORDERS.filter(o => o.partnerOrderId).length);
    await expect(page.getByRole('button', { name: /^More actions for / })).toHaveCount(ORDERS.filter(o => o.patientId).length);
    await expect(page.getByRole('button', { name: 'Sync to Thyrocare' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'New lab test' })).toBeVisible();
    await expectNoSystemIds(page);

    // The open button still opens the order (a GET, stubbed).
    await page.getByRole('button', { name: /^Open lab order for / }).first().click();
    await expect(page).toHaveURL(/\/lab-tests\/orders\/VL8812041$/);
  });
});
