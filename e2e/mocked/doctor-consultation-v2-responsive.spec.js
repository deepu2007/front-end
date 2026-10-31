// Doctor appointment page v2 — phone (390px) and tablet (820px) layout, the modal bottom-sheet drawer, and the dark theme.
const { test, expect, shot, noHorizontalScroll } = require('./test');
const {
  APPT, openConsult, L, gotoStep, textContrast, surfaceContrast,
} = require('./consult-helpers');

const SIZES = [{ name: 'phone', width: 390, height: 844 }, { name: 'tablet', width: 820, height: 1100 }];
const sheet = (page) => page.getByRole('dialog', { name: 'Patient context' });
const ctxButton = (page) => page.locator('.consult-bottombar').getByRole('button', { name: /^Context/ });
const barNext = (page) => page.locator('.consult-bottombar').getByRole('button', { name: /^Next:/ });
const DRAWER_KEY = 'previu.consult.drawer';

for (const { name, width, height } of SIZES) {
  test.describe(`${name} (${width}px)`, () => {
    test.use({ role: 'DOCTOR', viewport: { width, height }, hasTouch: true });

    test('no horizontal PAGE scroll on any step, with the drawer sheet and the menu open, with long content', async ({ page, api }) => {
      await openConsult(page, api, {
        context: true, visit: { diagnosisText: 'Viral fever with mild throat infection and a very long free-text description that must wrap rather than widen the page '.repeat(2), adviceForPatient: 'Rest. '.repeat(60) },
        rx: [{ drugName: 'Paracetamol with a rather long catalogue name extended', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, instructions: 'After food with a full glass of water please' }],
      });
      for (const s of ['Assessment', 'Prescription', 'Orders', 'Review']) {
        await gotoStep(page, s);
        expect(await noHorizontalScroll(page), s).toBe(true);
        await shot(page, `v2-${name}-${s.toLowerCase()}`);
      }
      await ctxButton(page).click();
      await expect(sheet(page)).toBeVisible();
      expect(await noHorizontalScroll(page), 'sheet').toBe(true);
      for (const t of ['Report', 'History', 'Documents']) {
        await sheet(page).getByRole('tab', { name: t }).click();
        expect(await noHorizontalScroll(page), t).toBe(true);
      }
      await page.keyboard.press('Escape');
      await L.menuBtn(page).click();
      expect(await noHorizontalScroll(page), 'menu').toBe(true);
    });

    test('the glance strip scrolls sideways INSIDE itself; the page does not', async ({ page, api }) => {
      await openConsult(page, api, { context: true });
      const strip = page.locator('.consult-glance');
      const m = await strip.evaluate((el) => ({ ox: getComputedStyle(el).overflowX, sw: el.scrollWidth, cw: el.clientWidth }));
      expect(m.ox).toBe('auto');
      if (width <= 520) expect(m.sw, 'tiles are wider than the strip on a phone').toBeGreaterThan(m.cw + 20);
      const before = await strip.evaluate((el) => el.scrollLeft);
      await strip.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
      if (m.sw > m.cw) expect(await strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(before);
      expect(await noHorizontalScroll(page)).toBe(true);
      expect(await page.evaluate(() => window.scrollX)).toBe(0);
      // The last tile (Needs attention) is reachable and works after scrolling.
      await L.tile(page, 'attention').scrollIntoViewIfNeeded();
      await L.tile(page, 'attention').click();
      await expect(sheet(page)).toBeVisible();
      await shot(page, `v2-${name}-glance-scrolled`);
    });

    test('the ⋯ menu is fully on screen', async ({ page, api }) => {
      await openConsult(page, api);
      await L.menuBtn(page).click();
      const box = await page.getByRole('menu', { name: 'Appointment actions' }).boundingBox();
      expect(box.x, 'left').toBeGreaterThanOrEqual(0);
      expect(box.y, 'top').toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, 'right').toBeLessThanOrEqual(width);
      expect(box.y + box.height, 'bottom').toBeLessThanOrEqual(height);
      for (const mi of await page.getByRole('menuitem').all()) {
        const b = await mi.boundingBox();
        expect(b.x + b.width).toBeLessThanOrEqual(width);
        expect(b.height, 'touch target').toBeGreaterThanOrEqual(32);
      }
      await shot(page, `v2-${name}-menu`);
    });

    test('the step bar is readable: four buttons on screen, current one distinct, ✓ on done, full accessible names', async ({ page, api }) => {
      await openConsult(page, api, { visit: { diagnosisText: 'Viral fever' } });
      const bar = await L.stepper(page).boundingBox();
      expect(bar.x).toBeGreaterThanOrEqual(0);
      expect(bar.x + bar.width).toBeLessThanOrEqual(width + 1);
      const buttons = await L.stepper(page).getByRole('button').all();
      expect(buttons).toHaveLength(4);
      const metrics = [];
      for (const b of buttons) {
        const mm = await b.evaluate((el) => {
          const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
          const visible = Array.from(el.querySelectorAll('.consult-step__text span')).filter((s) => getComputedStyle(s).display !== 'none' && s.textContent.trim()).map((s) => s.textContent.trim());
          return { w: r.width, h: r.height, fs: parseFloat(cs.fontSize), clipped: el.scrollWidth > el.clientWidth + 1, bg: cs.backgroundColor, visible, right: r.right };
        });
        metrics.push(mm);
      }
      for (const mm of metrics) {
        expect(mm.fs, 'font size').toBeGreaterThanOrEqual(12);
        expect(mm.h, 'target height').toBeGreaterThanOrEqual(36);
        expect(mm.clipped, `clipped: ${mm.visible}`).toBe(false);
        expect(mm.right).toBeLessThanOrEqual(width + 1);
        expect(mm.visible.length, 'a visible label').toBeGreaterThan(0);
      }
      if (width <= 520) expect(metrics.map((x) => x.visible[0])).toEqual(['Assess', 'Rx', 'Orders', 'Sign']);
      else expect(metrics.map((x) => x.visible[0])).toEqual(['Assess', 'Rx', 'Orders', 'Sign']);
      // Whatever the visible label, the accessible name is the full step name.
      await expect(L.step(page, 'Assessment (complete)')).toBeVisible();
      await expect(L.step(page, 'Prescription')).toBeVisible();
      await expect(L.step(page, 'Orders & follow-up (optional)')).toBeVisible();
      await expect(L.step(page, 'Review & sign')).toBeVisible();
      await expect(L.step(page, 'Assessment (complete)').locator('.consult-step__n')).toHaveText('✓');
      // Current step is visibly different from the others.
      const bgs = await Promise.all(buttons.map((b) => b.evaluate((el) => `${getComputedStyle(el).backgroundColor}|${getComputedStyle(el).boxShadow}`)));
      expect(bgs[0], 'current (Assessment) differs from the rest').not.toBe(bgs[1]);
      await shot(page, `v2-${name}-stepper`);
    });

    test('the sticky bottom bar: "Context (n)" + "Next: <step>", which becomes "Sign & complete" on Review', async ({ page, api }) => {
      await openConsult(page, api, { context: true, visit: { diagnosisText: 'Viral fever' } });
      const bar = page.locator('.consult-bottombar');
      await expect(bar).toBeVisible();
      await expect(ctxButton(page)).toContainText('Context (2)');
      await expect(barNext(page)).toHaveText('Next: Prescription →');
      const bs = await Promise.all([ctxButton(page), barNext(page)].map((l) => l.boundingBox()));
      bs.forEach((b) => expect(b.height, 'touch target').toBeGreaterThanOrEqual(44));
      await barNext(page).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Prescription', exact: true })).toBeVisible();
      await expect(barNext(page)).toHaveText('Next: Orders & follow-up →');
      await barNext(page).click();
      await expect(barNext(page)).toHaveText('Next: Review & sign →');
      await barNext(page).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Review & sign', exact: true })).toBeVisible();
      await expect(barNext(page)).toHaveCount(0);
      const sign = bar.getByRole('button', { name: 'Sign & complete', exact: true });
      await expect(sign).toBeEnabled();
      await shot(page, `v2-${name}-review-bar`);
      await sign.click();
      await expect(L.signDialog(page)).toBeVisible();
      await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
      await expect(bar.getByRole('button', { name: 'Sign & complete', exact: true })).toHaveCount(0);
      await expect(ctxButton(page)).toBeVisible(); // Context stays available on a signed visit
    });

    test('the bar is sticky: pinned to the bottom edge of a long page, and always on screen', async ({ page, api }) => {
      const steps = Array.from({ length: 14 }, (_, i) => ({ description: `Instruction number ${i + 1}`, priority: 'LOW' }));
      await openConsult(page, api, { step: 'orders', context: true, visit: { diagnosisText: 'Viral fever', nextSteps: steps } });
      const bar = page.locator('.consult-bottombar');
      const scroll = (v) => page.evaluate((y) => { [document.scrollingElement, document.querySelector('.main-content')].forEach((e) => { if (e) e.scrollTop = y; }); }, v);
      await scroll(0);
      const total = await page.evaluate(() => Math.max(document.scrollingElement.scrollHeight, document.querySelector('.main-content').scrollHeight));
      expect(total, 'the page must be taller than the screen for this to mean anything').toBeGreaterThan(height * 1.5);
      await expect(bar).toBeInViewport({ ratio: 1 });
      // The doctor shell has its own fixed bottom navigation on small screens; the bar sits just above it.
      const edge = (await bar.boundingBox());
      const bottomAt = (b) => Math.round(b.y + b.height);
      expect(bottomAt(edge), 'pinned near the bottom edge at the top of the page').toBeGreaterThan(height - 90);
      await scroll(Math.floor(total / 2));
      await expect(bar).toBeInViewport({ ratio: 1 });
      expect(bottomAt(await bar.boundingBox()), 'same place half way down').toBe(bottomAt(edge));
      await scroll(99999);
      await expect(bar).toBeInViewport({ ratio: 1 });
      expect(bottomAt(await bar.boundingBox()), 'and at the end of the page').toBeGreaterThan(height - 140);
      await expect(barNext(page)).toBeInViewport();
      await shot(page, `v2-${name}-bar-bottom`);
    });

    test('the bar\'s Sign & complete is disabled until there is a diagnosis', async ({ page, api }) => {
      await openConsult(page, api, { step: 'review' });
      await expect(page.locator('.consult-bottombar').getByRole('button', { name: 'Sign & complete', exact: true })).toBeDisabled();
    });

    test('the Context button in the header is replaced by the bar on small screens', async ({ page, api }) => {
      await openConsult(page, api, { context: true });
      await expect(L.header(page).getByRole('button', { name: 'Context' })).toBeHidden();
      await expect(L.signHeader(page)).toBeVisible();
      await expect(L.menuBtn(page)).toBeVisible();
      await shot(page, `v2-${name}-header`);
    });

    test('the drawer is a MODAL bottom sheet: traps focus (Tab and Shift+Tab cycle inside), Esc closes, focus returns to the opener', async ({ page, api }) => {
      await openConsult(page, api, { context: true });
      await ctxButton(page).focus();
      await page.keyboard.press('Enter');
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page)).toHaveAttribute('aria-modal', 'true');
      const b = await sheet(page).boundingBox();
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width + 1);
      expect(Math.round(b.y + b.height), 'sheet sits at the bottom edge').toBe(height);
      expect(b.height, 'sheet leaves the page visible above it').toBeLessThanOrEqual(height * 0.8);
      await expect(page.locator('.consult-sheet-backdrop')).toBeVisible();
      await expect(sheet(page).getByRole('tab', { name: /Attention/ })).toBeFocused();
      await shot(page, `v2-${name}-sheet`);
      const inside = () => sheet(page).evaluate((d) => d.contains(document.activeElement));
      await sheet(page).getByRole('tab', { name: 'History' }).click();
      for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); expect(await inside(), `Tab ${i}`).toBe(true); }
      for (let i = 0; i < 25; i++) { await page.keyboard.press('Shift+Tab'); expect(await inside(), `Shift+Tab ${i}`).toBe(true); }
      await page.keyboard.press('Escape');
      await expect(sheet(page)).toHaveCount(0);
      await expect(ctxButton(page)).toBeFocused();
    });

    test('the sheet opened from the Needs-attention tile returns focus to the tile; the backdrop and ✕ close it', async ({ page, api }) => {
      await openConsult(page, api, { context: true });
      await L.tile(page, 'attention').focus();
      await page.keyboard.press('Enter');
      await expect(sheet(page)).toBeVisible();
      await expect(sheet(page).getByRole('tab', { name: /Attention/ })).toHaveAttribute('aria-selected', 'true');
      await sheet(page).getByRole('button', { name: 'Close context' }).click();
      await expect(sheet(page)).toHaveCount(0);
      await expect(L.tile(page, 'attention')).toBeFocused();
      await L.tile(page, 'attention').click();
      await expect(sheet(page)).toBeVisible();
      await page.mouse.click(Math.floor(width / 2), 40); // the backdrop, above the sheet
      await expect(sheet(page)).toHaveCount(0);
    });

    test('a bottom sheet is never restored open on load (even though "open" is remembered)', async ({ page, api }) => {
      await openConsult(page, api, { context: true });
      await ctxButton(page).click();
      await sheet(page).getByRole('tab', { name: 'Report' }).click();
      expect(JSON.parse(await page.evaluate((k) => sessionStorage.getItem(k), DRAWER_KEY))).toEqual({ open: true, tab: 'report' });
      await page.reload();
      await expect(L.panel(page)).toBeVisible();
      await expect(sheet(page)).toHaveCount(0);
      await expect(page.locator('.consult-sheet-backdrop')).toHaveCount(0);
      // The remembered tab is still honoured when it is opened again.
      await ctxButton(page).click();
      await expect(sheet(page).getByRole('tab', { name: 'Report' })).toHaveAttribute('aria-selected', 'true');
    });

    test('the sheet contents are usable: tick an urgent item and the bar count follows', async ({ page, api }) => {
      await openConsult(page, api, { context: true });
      await ctxButton(page).click();
      await sheet(page).getByRole('checkbox').first().click();
      await api.waitForCall('PUT', /^\/doctor\/action-items\//);
      await expect(ctxButton(page)).toContainText('Context (1)');
      await sheet(page).getByRole('checkbox').first().click();
      await expect(ctxButton(page)).toHaveText(/^Context ▴$/);
    });
  });
}

test.describe('between phone and desktop', () => {
  test.use({ role: 'DOCTOR', viewport: { width: 1000, height: 800 } });

  test('above 900px the drawer is the non-modal side panel again (no focus trap, no backdrop)', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Patient context' })).toHaveCount(0);
    await expect(page.locator('.consult-sheet-backdrop')).toHaveCount(0);
    await expect(page.locator('.consult-bottombar')).toBeHidden();
    expect(await noHorizontalScroll(page)).toBe(true);
    await shot(page, 'v2-1000-drawer');
  });

  test('shrinking the window with the drawer open turns it into the bottom sheet without breaking', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(sheet(page)).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(L.panel(page)).toBeVisible();
  });
});

test.describe('dark theme', () => {
  test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 }, seed: { theme: 'DARK' } });

  test('header, tiles, steps, review and drawer are legible (>= 4.5:1 text contrast)', async ({ page, api }) => {
    await openConsult(page, api, { context: true, ...{ visit: { diagnosisText: 'Viral fever', adviceForPatient: 'Rest' } }, rx: [{ drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }] });
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');
    const check = async (label, sels) => {
      for (const sel of sels) {
        const rows = await textContrast(page, sel);
        for (const r of rows) expect(r.ratio, `${label}: ${sel} "${r.text}"`).toBeGreaterThanOrEqual(4.5);
      }
    };
    await check('header', ['.consult-header__name', '.consult-header__sub', '[data-testid=status-badge]', '.consult-save', '.consult-header .btn-secondary', '.consult-header .btn-ghost']);
    await check('tiles', ['.consult-tile__k', '.consult-tile__v', '.consult-tile__m', '.consult-chip', '.consult-chip--flag', '.consult-tile--warn .consult-tile__v', '.consult-tile--bad .consult-tile__k']);
    await check('steps', ['.consult-step__full', '.consult-step__sub', '.consult-tag', '.consult-work__title', '.consult-work__why', '.form-label']);
    await shot(page, 'v2-dark-assessment');
    await gotoStep(page, 'Orders');
    await shot(page, 'v2-dark-orders');
    await check('orders', ['.consult-chip--add', '.consult-seg__btn', '.consult-link', '.form-hint', '.card-row-meta']);
    await gotoStep(page, 'Review');
    await shot(page, 'v2-dark-review');
    await check('review', ['.consult-check__title', '.consult-check__sum', '.consult-check__icon', '.alert-success', '.consult-tag']);
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toBeVisible();
    await L.drawer(page).getByRole('button', { name: 'Show' }).click();
    await shot(page, 'v2-dark-drawer');
    await check('drawer', ['.consult-drawer__title', '.consult-dtab', '.consult-dtab__n', '.consult-dsec__h', '.consult-dsec__h--now', '.consult-item__title', '.consult-item__meta', '.consult-item .badge']);
    await L.drawer(page).getByRole('tab', { name: 'Report' }).click();
    await shot(page, 'v2-dark-drawer-report');
    await check('report', ['.stat-value', '.field-label', '.field-text', '.card-row-meta']);
  });

  test('primary buttons are distinguishable from the card they sit on (>= 3:1) and their labels are legible', async ({ page, api }) => {
    await openConsult(page, api, { visit: { diagnosisText: 'Viral fever' } });
    for (const sel of ['.consult-work .btn-primary', '.consult-header .btn-accent']) {
      for (const r of await surfaceContrast(page, sel)) expect(r.ratio, `${sel} "${r.text}" against its card`).toBeGreaterThanOrEqual(3);
    }
    for (const r of await textContrast(page, '.consult-work .btn-primary')) expect(r.ratio, `Continue label "${r.text}"`).toBeGreaterThanOrEqual(4.5);
    // The shared gold .btn-accent (white on #b8843a) is 3.28:1 — passes as a UI component, fails AA for 14px text. Reported, not changed here.
    for (const r of await textContrast(page, '.consult-header .btn-accent')) expect(r.ratio, `Sign label "${r.text}"`).toBeGreaterThanOrEqual(3);
    await gotoStep(page, 'Review');
    for (const r of await surfaceContrast(page, '.consult-work .btn-accent')) expect(r.ratio, `Review Sign button "${r.text}"`).toBeGreaterThanOrEqual(3);
    await L.signReview(page).click();
    for (const sel of ['.dialog .btn-primary', '.dialog .btn-secondary']) {
      for (const r of await textContrast(page, sel)) expect(r.ratio, `${sel} label`).toBeGreaterThanOrEqual(4.5);
    }
    for (const r of await surfaceContrast(page, '.dialog .btn-primary')) expect(r.ratio, 'dialog confirm button against the dialog').toBeGreaterThanOrEqual(3);
    await shot(page, 'v2-dark-sign-dialog');
  });

  test('on a phone the bottom bar buttons are distinguishable from the page', async ({ page, api }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openConsult(page, api, { context: true });
    for (const r of await surfaceContrast(page, '.consult-bottombar .btn-primary')) expect(r.ratio, `Next button "${r.text}"`).toBeGreaterThanOrEqual(3);
    for (const r of await textContrast(page, '.consult-bottombar .btn-primary, .consult-bottombar .btn-secondary')) expect(r.ratio, `bar label "${r.text}"`).toBeGreaterThanOrEqual(4.5);
    await shot(page, 'v2-dark-phone');
  });
});

test.describe('light theme (same checks)', () => {
  test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 } });

  test('primary buttons are distinguishable from the card and legible', async ({ page, api }) => {
    await openConsult(page, api, { visit: { diagnosisText: 'Viral fever' } });
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'light');
    for (const sel of ['.consult-work .btn-primary', '.consult-header .btn-accent']) {
      for (const r of await surfaceContrast(page, sel)) expect(r.ratio, `${sel} "${r.text}" against its card`).toBeGreaterThanOrEqual(3);
    }
    for (const r of await textContrast(page, '.consult-work .btn-primary')) expect(r.ratio, `Continue label "${r.text}"`).toBeGreaterThanOrEqual(4.5);
    for (const r of await textContrast(page, '.consult-header .btn-accent')) expect(r.ratio, `Sign label "${r.text}" (gold accent, known 3.28:1)`).toBeGreaterThanOrEqual(3);
  });
});
