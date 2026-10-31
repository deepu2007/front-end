// Doctor's patient record at 390 / 820 / 1000 / 1280 px: no horizontal PAGE scroll, safety tiles stacked on
// narrow screens, tables become labelled cards below 900px, Overview reads clinical-first, touch targets >= 24px.
// Screenshots: qa3-pr-<tab>-<width>.png in the shots dir.
const { test, expect, shot, noHorizontalScroll } = require('./test');
const F = require('./fixtures');
const { openRecord, L, PATIENT, FIXED_NOW } = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

const SIZES = [[390, 844], [820, 1100], [1000, 900], [1280, 900]];
const NARROW = (w) => w < 900;
const snap = (page, name, w) => shot(page, `pr-${name}-${w}`, 'qa3');
const box = async (loc) => (await loc.boundingBox());

/** Visible interactive controls (inside `scope`) smaller than 24 x 24 CSS px. */
const smallTargets = (page, scope) => page.evaluate((sel) => {
  const out = [];
  document.querySelectorAll(sel).forEach((root) => {
    root.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') return;
      if (cs.position === 'absolute' && r.width <= 1) return; // sr-only
      if (r.height < 24 - 0.5 || r.width < 24 - 0.5) {
        out.push(`${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).trim().split(/\s+/)[0]}` : ''} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 28)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    });
  });
  return out;
}, scope);

const TABS = ['Overview', 'Visits', 'Vitals', 'Health Records'];
async function goTab(page, tab) {
  await L.tab(page, tab).click();
  if (tab === 'Visits') {
    await expect(L.rows(page).first()).toBeVisible();
    await L.rows(page).first().getByRole('button', { name: /Details/ }).click();
  }
  if (tab === 'Vitals') await expect(L.readings(page)).toBeVisible();
}

for (const [w, h] of SIZES) {
  test.describe(`${w}px`, () => {
    test.use({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); // no entrance animation, so boxes are measured at rest

    test(`no horizontal page scroll on any tab, nothing wider than the screen`, async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      for (const tab of TABS) {
        await goTab(page, tab);
        expect(await noHorizontalScroll(page), `${tab} at ${w}px`).toBe(true);
        const wide = await page.evaluate((vw) => Array.from(document.querySelectorAll('.main-content *')).filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > vw + 1 && !el.closest('.tabs-bar') && !el.closest('[role=dialog]');
        }).slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).trim().split(/\s+/)[0]}`), w);
        expect(wide, `elements past the right edge on ${tab}`).toEqual([]);
        await snap(page, tab.toLowerCase().replace(' ', '-'), w);
      }
    });

    test(`safety tiles are ${NARROW(w) ? 'stacked, full width' : 'side by side'}`, async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      const cw = await page.locator('.main-content').evaluate((e) => e.clientWidth); // content area (the sidebar takes the rest at 820px)
      const [a, m, v] = [await box(L.allergies(page)), await box(L.meds(page)), await box(L.vitals(page))];
      if (NARROW(w)) {
        expect(Math.abs(a.x - m.x) < 1 && Math.abs(m.x - v.x) < 1, 'same left edge').toBe(true);
        expect(a.y + a.height).toBeLessThanOrEqual(m.y + 1);
        expect(m.y + m.height).toBeLessThanOrEqual(v.y + 1);
        for (const b of [a, m, v]) { expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(w); expect(b.width, 'full width of the content area').toBeGreaterThan(cw * 0.85); }
        expect(Math.abs(a.width - m.width) < 2 && Math.abs(m.width - v.width) < 2, 'equal widths').toBe(true);
      } else {
        expect(Math.abs(a.y - m.y) < 2 && Math.abs(m.y - v.y) < 2, 'one row').toBe(true);
        expect(a.x + a.width).toBeLessThanOrEqual(m.x + 1);
        expect(m.x + m.width).toBeLessThanOrEqual(v.x + 1);
        expect(a.width, 'allergies is the narrow tile').toBeLessThan(m.width);
      }
    });

    test('orientation tiles fit the screen and never overlap', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      const tiles = await L.snapshot(page).locator('> *').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; }));
      expect(tiles.length).toBe(4);
      for (const t of tiles) { expect(t.x).toBeGreaterThanOrEqual(0); expect(t.r).toBeLessThanOrEqual(w + 1); }
      for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
        const A = tiles[i]; const B = tiles[j];
        const overlap = A.x < B.r - 1 && B.x < A.r - 1 && A.y < B.b - 1 && B.y < A.b - 1;
        expect(overlap, `tile ${i} overlaps tile ${j}`).toBe(false);
      }
    });

    test('Overview: clinical content first; the side card follows (mobile) or sits to the right (desktop)', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      const cw = await page.locator('.main-content').evaluate((e) => e.clientWidth);
      const main = await box(page.locator('.prec-overview__main'));
      const side = await box(page.locator('.prec-side'));
      if (NARROW(w)) {
        expect(main.y + main.height, 'main ends before the side card starts').toBeLessThanOrEqual(side.y + 1);
        expect(Math.abs(main.x - side.x) < 1, 'same column').toBe(true);
        expect(side.width).toBeGreaterThan(cw * 0.85);
      } else {
        expect(side.x).toBeGreaterThanOrEqual(main.x + main.width - 1);
        expect(Math.abs(side.y - main.y) < 4, 'tops aligned').toBe(true);
      }
      // Whatever the width, "What this means" is reached before Contact in reading order.
      const order = await page.evaluate(() => {
        const a = Array.from(document.querySelectorAll('*')).find((e) => /^What this means$/i.test(e.textContent.trim()) && e.children.length === 0);
        const b = document.querySelector('.prec-side__h');
        return a && b ? (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? 'clinical-first' : 'contact-first') : 'missing';
      });
      expect(order).toBe('clinical-first');
    });

    test(`tables are ${NARROW(w) ? 'labelled cards' : 'real tables'}`, async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Vitals');
      const checks = async (root) => root.evaluate((table, narrow) => {
        const head = getComputedStyle(table.querySelector('thead')).display;
        const cells = Array.from(table.querySelectorAll('tbody td')).filter((td) => td.textContent.trim());
        const td = cells[0];
        const label = getComputedStyle(td, '::before').content;
        return { head, cellDisplay: getComputedStyle(td).display, label, narrow, labelled: cells.every((c) => c.dataset.label) };
      }, NARROW(w));
      const vit = await checks(L.readings(page).locator('table'));
      if (NARROW(w)) {
        expect(vit.head).toBe('none');
        expect(vit.cellDisplay).toBe('flex');
        expect(vit.label).toMatch(/Date/);
      } else {
        expect(vit.head).not.toBe('none');
        expect(vit.cellDisplay).toBe('table-cell');
      }
      expect(vit.labelled, 'every cell has a data-label').toBe(true);
      await goTab(page, 'Visits');
      const rx = await checks(L.rows(page).first().locator('table'));
      if (NARROW(w)) { expect(rx.head).toBe('none'); expect(rx.label).toMatch(/Medicine/); } else expect(rx.head).not.toBe('none');
      expect(rx.labelled).toBe(true);
    });

    test('a blood pressure in the readings table stays on one line ("150/95", never "150/" + "95")', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Vitals');
      const spans = L.readings(page).locator('td[data-label=BP] > span');
      for (const span of await spans.all()) {
        const { h, lh } = await span.evaluate((el) => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight) || 18 }));
        expect(h, `"${await span.innerText()}" height ${h} vs one line ${lh}`).toBeLessThan(lh * 1.6);
      }
    });

    test('Vitals: cards in one column on narrow screens, two on wide; charts keep their proportions', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      await goTab(page, 'Vitals');
      const bp = await box(page.getByTestId('chart-bp'));
      const wt = await box(page.getByTestId('chart-weight'));
      if (NARROW(w)) expect(Math.abs(bp.x - wt.x) < 1 && wt.y > bp.y, 'stacked').toBe(true);
      else expect(Math.abs(bp.y - wt.y) < 2 && wt.x > bp.x, 'side by side').toBe(true);
      const svg = await box(page.getByTestId('chart-bp').locator('svg'));
      expect(svg.width / svg.height).toBeGreaterThan(2);
      expect(svg.width).toBeLessThanOrEqual(bp.width);
    });

    test('touch targets: every visible button / link / input in the record is at least 24 x 24 px', async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW });
      for (const tab of TABS) {
        await goTab(page, tab);
        const small = await smallTargets(page, '.patient-hero, [data-testid=safety-strip], .patient-snapshot, .tabs-bar, [data-testid=visits-panel], [data-testid=vitals-panel], .prec-overview');
        expect(small, `${tab} at ${w}px`).toEqual([]);
      }
    });

    test('long unbroken text (diagnosis, allergies, drug, advice) wraps instead of widening the page', async ({ page, api }) => {
      const long = 'Supercalifragilisticexpialidocious'.repeat(5);
      await openRecord(page, api, { now: FIXED_NOW, allergies: long }, (s) => {
        s.patientVisitsStaff[0].diagnosisText = long;
        s.patientVisitsStaff[0].adviceForPatient = long;
        s.prescriptions['rx-new'].items[0].drugName = long;
        s.prescriptions['rx-new'].items[0].instructions = long;
        s.patientDetail.navigatorName = long;
      });
      for (const tab of TABS) {
        await goTab(page, tab);
        expect(await noHorizontalScroll(page), `${tab} at ${w}px with long text`).toBe(true);
      }
      await snap(page, 'longtext', w);
    });
  });
}

test.describe('page-level', () => {
  test('the strip and tiles also hold with a 5-medicine, 3-flag patient at 390px', async ({ page, api }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const items = ['Aa', 'Bb', 'Cc', 'Dd', 'Ee'].map((n, i) => ({ drugName: `${n} very long medicine name ${n}`, strength: '500 mg', durationDays: 6 + i }));
    const rx = F.prescription({ id: 'big', visitId: null, patientId: PATIENT, status: 'SIGNED', rxNumber: 'RX-BIG', signedAt: F.localDateTime(60 * 24 * 5, FIXED_NOW), items: items.map((it, i) => ({ id: `b${i}`, position: i, dose: '1', frequency: '1-0-1', ...it })) });
    await openRecord(page, api, { now: FIXED_NOW, prescriptions: { big: rx } });
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(L.meds(page)).toContainText('+2');
    const m = await box(L.meds(page));
    expect(m.x + m.width).toBeLessThanOrEqual(390);
  });
});
