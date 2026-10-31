// Doctor's patient record: keyboard, accessible names / descriptions, heading order, reduced motion, and contrast in the
// light AND dark themes (chips, tiles, badges, buttons against the card, the chart band and lines).
const { test, expect, shot } = require('./test');
const { textContrast, unnamedControls } = require('./consult-helpers');
const { openRecord, L, FIXED_NOW, controlContrast } = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

const TABS = ['Overview', 'Visits', 'Vitals', 'Health Records'];

async function goTab(page, tab) {
  await L.tab(page, tab).click();
  if (tab === 'Visits') { await expect(L.rows(page).first()).toBeVisible(); await L.rows(page).first().getByRole('button', { name: /Details/ }).click(); }
  if (tab === 'Vitals') await expect(L.readings(page)).toBeVisible();
}

const focusedName = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return a ? (a.getAttribute('aria-label') || a.labels?.[0]?.textContent || a.textContent || a.id || a.tagName).replace(/\s+/g, ' ').trim().slice(0, 60) : '';
});

test.describe('keyboard', () => {
  test('Tab order follows the design: hero → safety strip → tiles → tab bar → the tab’s content', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW });
    await L.tab(page, 'Visits').click();
    await expect(L.rows(page).first()).toBeVisible();
    await page.locator('.patient-hero h2').focus(); // the heading takes focus when the record opens
    const seen = [];
    for (let i = 0; i < 16; i++) { await page.keyboard.press('Tab'); seen.push(await focusedName(page)); }
    const at = (re) => { const i = seen.findIndex((n) => re.test(n)); expect(i, `${re} in tab order:\n${seen.join('\n')}`).toBeGreaterThanOrEqual(0); return i; };
    const order = [at(/^Chat$/), at(/^Open documents$/), at(/^Open clinical notes$/), at(/^History$/), at(/^Trends/), at(/^View reports/),
      at(/^Open items:/), at(/^Open →$/), at(/^\d{1,2} \w{3,4} 20\d\d$/), at(/^Overview/), at(/^Visits/), at(/^Vitals/), at(/^Health Records/), at(/^Search diagnosis or medicine$/)];
    expect(order, seen.join('\n')).toEqual([...order].sort((a, b) => a - b));
  });

  test('tab buttons: exactly one aria-current="page", moving with the selection; Enter and Space activate and keep focus', async ({ page, api }) => {
    await openRecord(page, api);
    const current = () => page.locator('.tabs-bar [aria-current="page"]').allInnerTexts();
    expect(await current()).toEqual(['Overview']);
    await L.tab(page, 'Vitals').focus();
    await page.keyboard.press('Enter');
    await expect(L.vitalsPanel(page)).toBeVisible();
    expect(await current()).toEqual(['Vitals']);
    await expect(L.tab(page, 'Vitals')).toBeFocused();
    await L.tab(page, 'Visits').focus();
    await page.keyboard.press('Space');
    await expect(L.visitsPanel(page)).toBeVisible();
    expect((await current())[0]).toMatch(/^Visits/);
    expect(await current()).toHaveLength(1);
    await expect(L.tab(page, 'Visits')).toBeFocused();
    for (const t of TABS) await expect(L.tab(page, t)).toHaveJSProperty('tagName', 'BUTTON');
  });

  test('Details / Collapse: toggled with Enter or Space, aria-expanded follows, focus stays, and the name is described by the visit', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    const b = L.rows(page).first().getByRole('button', { name: /^(Details|Collapse)/ }); // its name flips with its state
    await b.focus();
    await page.keyboard.press('Enter');
    await expect(b).toHaveAttribute('aria-expanded', 'true');
    await expect(b).toBeFocused();
    await page.keyboard.press('Space');
    await expect(b).toHaveAttribute('aria-expanded', 'false');
    await expect(b).toHaveAccessibleDescription('Viral fever with mild throat infection');
    await expect(L.rows(page).first().getByRole('button', { name: 'Prescription PDF' })).toHaveAccessibleDescription('Viral fever with mild throat infection');
  });

  test('the readings table’s "Visit →" is described by its reading’s date, so three identical names are tellable apart', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW });
    await L.tab(page, 'Vitals').click();
    const links = L.readings(page).getByRole('button', { name: 'Visit →' });
    await expect(links).toHaveCount(3);
    await expect(links.nth(0)).toHaveAccessibleDescription(/30 Oct 2026/);
    await expect(links.nth(1)).toHaveAccessibleDescription(/12 Aug 2026/);
  });

  test('Escape closes the Open items drawer; Tab cannot leave it', async ({ page, api }) => {
    await openRecord(page, api);
    await L.snapshot(page).getByRole('button', { name: /^Open items:/ }).click();
    const d = page.getByRole('dialog', { name: 'Open items' });
    await expect(d).toBeVisible();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await d.evaluate((el) => el.contains(document.activeElement)), `Tab #${i + 1} stays in the drawer`).toBe(true);
    }
    await page.keyboard.press('Shift+Tab');
    expect(await d.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(d).toHaveCount(0);
  });
});

test.describe('names, structure and headings', () => {
  for (const tab of TABS) {
    test(`${tab}: every control has an accessible name; headings never skip a level`, async ({ page, api }) => {
      await openRecord(page, api);
      await goTab(page, tab);
      expect(await unnamedControls(page, '.main-content'), `unnamed controls on ${tab}`).toEqual([]);
      const levels = await page.evaluate(() => Array.from(document.querySelectorAll('.main-content h1, .main-content h2, .main-content h3, .main-content h4, .main-content h5, .main-content h6'))
        .filter((h) => h.getClientRects().length > 0).map((h) => ({ l: Number(h.tagName[1]), t: h.textContent.trim().slice(0, 30) })));
      expect(levels.length, 'has headings').toBeGreaterThan(0);
      for (let i = 1; i < levels.length; i++) {
        expect(levels[i].l - levels[i - 1].l, `"${levels[i - 1].t}" (h${levels[i - 1].l}) → "${levels[i].t}" (h${levels[i].l}) on ${tab}`).toBeLessThanOrEqual(1);
      }
      expect(levels[0].l, `first heading on ${tab}`).toBeLessThanOrEqual(2);
    });
  }

  test('the strip and the tile groups are landmarks with names; the Overview side card too', async ({ page, api }) => {
    await openRecord(page, api);
    await expect(page.getByRole('region', { name: 'Safety summary' })).toBeVisible();
    await expect(page.getByRole('complementary', { name: 'Patient details' })).toBeVisible();
    await expect(L.allergies(page)).toHaveAttribute('role', 'note');
  });

  test('charts: role=img with a spoken summary, decorative internals hidden, and the table is the alternative', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Vitals').click();
    const svgs = L.vitalsPanel(page).locator('svg.prec-chart__svg');
    expect(await svgs.count()).toBe(5);
    for (const svg of await svgs.all()) {
      await expect(svg).toHaveAttribute('role', 'img');
      await expect(svg).toHaveAttribute('focusable', 'false');
      expect((await svg.getAttribute('aria-label')).length).toBeGreaterThan(25);
      expect(await svg.locator('g:not([aria-hidden=true]) circle').count(), 'point markers are hidden from AT').toBe(0);
    }
    await expect(L.readings(page).getByRole('table')).toBeVisible();
  });
});

test.describe('reduced motion', () => {
  test('entrance and loading animations are on by default and off when the user asks for less motion', async ({ page, api }) => {
    await openRecord(page, api);
    const anim = () => page.evaluate(() => ({
      fade: getComputedStyle(document.querySelector('.fade-in-up')).animationName,
    }));
    expect((await anim()).fade).not.toBe('none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect((await anim()).fade).toBe('none');
  });

  test('with reduced motion the loading skeleton does not pulse', async ({ page, api }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { holdRoute } = require('./patient-record-helpers');
    holdRoute(api, 'vitals', () => []);
    await openRecord(page, api);
    await expect(L.vitals(page).locator('.skeleton')).toHaveCSS('animation-name', 'none');
  });
});

for (const theme of ['LIGHT', 'DARK']) {
  test.describe(`contrast: ${theme.toLowerCase()} theme`, () => {
    test.use({ seed: { theme } });

    const check = async (page, selectors, min = 4.5) => {
      for (const sel of selectors) {
        const rows = await textContrast(page, sel);
        expect(rows.length, `${sel} exists`).toBeGreaterThan(0);
        for (const r of rows) expect(r.ratio, `[${theme}] ${sel} "${r.text}"`).toBeGreaterThanOrEqual(min);
      }
    };

    test('Overview: strip, chips, tiles, tab bar, side card', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme === 'DARK' ? 'dark' : 'light');
      await check(page, ['.consult-tile__k', '.consult-tile__v', '.consult-tile__m', '.consult-tile--warn .consult-tile__v', '.consult-chip', '.consult-chip--flag',
        '.consult-tile .consult-link', '.stat-label', '.stat-value', '.stat-change', '.prec-tile--urgent .stat-label', '.tab-btn:not(.active)', '.tab-count',
        '.prec-kv__k', '.prec-kv__v', '.prec-side__h']);
      // The ACTIVE tab (white on the amber accent) is the shared .tab-btn style of every portal: record its ratio, hold it to
      // the 3:1 that large/bold UI text needs, and leave the 4.5:1 question to the design tokens (reported in the PR notes).
      const [active] = await textContrast(page, '.tabs-bar .tab-btn.active');
      test.info().annotations.push({ type: 'active-tab-contrast', description: `${theme}: ${active.ratio}:1` });
      expect(active.ratio).toBeGreaterThanOrEqual(3);
      await shot(page, `contrast-overview-${theme.toLowerCase()}`, 'qa3');
    });

    test('Visits: row text, chips, badges (ACTIVE / Completed), tags, buttons', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Visits');
      await L.rows(page).nth(1).getByRole('button', { name: /Details/ }).click();
      await check(page, ['.prec-note', '.prec-visit__date strong', '.prec-visit__date small', '.prec-visit__title', '.prec-visit .consult-chip', '.prec-visit .consult-chip--flag',
        '.prec-vx__head', '.prec-vx__sub', '.prec-vx__text', '.prec-table th', '.prec-table td', '.prec-table .badge', '.consult-tag--patient',
        '.prec-visit__actions .btn-secondary', '.prec-visit__actions .btn-ghost']);
      await shot(page, `contrast-visits-${theme.toLowerCase()}`, 'qa3');
    });

    test('Vitals: card titles, summaries, flagged text, axes, legend, table', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Vitals');
      await check(page, ['.prec-chart__title', '.prec-chart__sum', '.prec-chart__sum.prec-flag', '.prec-chart__axis', '.prec-legend',
        '.prec-readings__title', '.prec-readings .prec-note', '.prec-table th', '.prec-table td', 'td.prec-flag', '.prec-table .consult-chip--flag', '.card-link']);
      await shot(page, `contrast-vitals-${theme.toLowerCase()}`, 'qa3');
    });

    test('chart graphics: lines and flagged points stand out from the card (3:1); the band is visibly bounded', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Vitals');
      const g = await page.evaluate(() => {
        const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
        const blend = (fg, bg, a) => ({ r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) });
        const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
        const cardBg = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) return c; } return { r: 255, g: 255, b: 255 }; };
        const bpCard = document.querySelector('[data-testid=chart-bp]');
        const bg = cardBg(bpCard.querySelector('svg'));
        const lines = Array.from(bpCard.querySelectorAll('polyline')).map((p) => ratio(parse(getComputedStyle(p).stroke), bg));
        const flagged = Array.from(bpCard.querySelectorAll('circle[stroke="var(--red)"]')).map((c) => ratio(parse(getComputedStyle(c).stroke), bg));
        const rect = bpCard.querySelector('svg rect');
        const rs = getComputedStyle(rect);
        const op = parseFloat(rs.strokeOpacity);
        const bandStroke = ratio(blend(parse(rs.stroke), bg, op), bg);
        const bandFill = ratio(parse(rs.fill) ? blend(parse(rs.fill), bg, parse(rs.fill).a) : bg, bg);
        const refLine = ratio(parse(getComputedStyle(bpCard.querySelector('svg line')).stroke), bg);
        return { lines, flagged, bandStroke, bandFill, refLine };
      });
      console.log(`[${theme}] chart graphics`, JSON.stringify(g));
      for (const r of g.lines) expect(r, 'series line vs card').toBeGreaterThanOrEqual(3);
      for (const r of g.flagged) expect(r, 'flagged point outline vs card').toBeGreaterThanOrEqual(3);
      // The "high" zone is also named in the legend and by the flagged points' arrow + words, so its border only has to be seen.
      expect(Math.max(g.bandStroke, g.bandFill), 'band edge or fill vs card').toBeGreaterThanOrEqual(1.5);
      expect(g.refLine, 'dashed 90 reference').toBeGreaterThanOrEqual(1.5);
    });

    test('buttons are distinguishable from the card they sit on (fill or border at least 3:1)', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Visits');
      for (const sel of ['.prec-visit__actions .btn-secondary']) {
        for (const c of await controlContrast(page, sel)) expect(Math.max(c.bg, c.border), `[${theme}] ${sel} "${c.text}" bg ${c.bg} border ${c.border}`).toBeGreaterThanOrEqual(3);
      }
    });

    test('a primary Retry button (error state) is distinguishable from its card', async ({ page, api }) => {
      api.override('GET', /^\/doctor\/patients\/[^/]+\/visits$/, () => ({ status: 500, json: { message: 'x' } }));
      await openRecord(page, api);
      await L.tab(page, 'Visits').click();
      await expect(L.visitsPanel(page)).toContainText('Couldn’t load visits');
      for (const c of await controlContrast(page, '.empty-state .btn-primary')) expect(Math.max(c.bg, c.border), `[${theme}] primary "${c.text}" bg ${c.bg} border ${c.border}`).toBeGreaterThanOrEqual(3);
      await check(page, ['.empty-state .empty-title', '.empty-state .empty-desc', '.empty-state .btn-primary']);
    });
  });
}
