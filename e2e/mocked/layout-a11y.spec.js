// Layout (1280px / 390px), keyboard + accessible-name checks and dark theme for the
// new clinic-visit screens. Every state also writes a screenshot (qa-*.png).
const { test, expect, shot, noHorizontalScroll } = require('./test');
const F = require('./fixtures');
const {
  PATIENT, openConsult, L, unnamedControls, todayVisitTag,
} = require('./consult-helpers');

const APPT = F.IDS.apptWaiting;
const WIDTHS = [1280, 390];

/** Press Tab up to `max` times, returning the focused names; stops early once `done(seen)` is true (each press is a round trip). */
async function tabbedNames(page, max, done = () => false) {
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => {
      const a = document.activeElement;
      return a ? (a.getAttribute('aria-label') || a.labels?.[0]?.textContent || a.textContent || a.id || a.tagName).trim().slice(0, 60) : '';
    }));
    if (done(seen)) break;
  }
  return seen;
}

test.describe('navigator queue', () => {
  test.use({ role: 'HEALTH_NAVIGATOR' });

  for (const w of WIDTHS) {
    test(`board at ${w}px: no horizontal scroll; dialogs fit`, async ({ page, api }) => {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await page.goto('/clinic/queue');
      await expect(page.getByTestId('queue-card').first()).toBeVisible();
      expect(await noHorizontalScroll(page), 'board').toBe(true);
      await shot(page, `queue-board-${w}`);

      await page.getByRole('button', { name: 'Record vitals for Chitra Rao' }).click();
      const dlg = page.getByRole('dialog', { name: 'Record vitals' });
      await expect(dlg).toBeVisible();
      expect(await noHorizontalScroll(page), 'vitals dialog').toBe(true);
      const box = await dlg.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(w + 1);
      await shot(page, `queue-vitals-dialog-${w}`);
      // The Save button is reachable (the dialog scrolls inside the viewport).
      await dlg.getByRole('button', { name: 'Save vitals' }).scrollIntoViewIfNeeded();
      await expect(dlg.getByRole('button', { name: 'Save vitals' })).toBeInViewport();
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Walk-in' }).click();
      await expect(page.getByRole('dialog', { name: 'Walk-in: find the patient' })).toBeVisible();
      expect(await noHorizontalScroll(page), 'picker').toBe(true);
      await shot(page, `queue-walkin-picker-${w}`);
    });
  }

  test('keyboard: Walk-in, filters, check-in and record-vitals buttons are reachable in Tab order', async ({ page }) => {
    await page.goto('/clinic/queue');
    await expect(page.getByTestId('queue-card').first()).toBeVisible();
    const wants = ['Walk-in', 'Check in Asha Menon', 'Check in Bharat Kulkarni', 'Record vitals for Chitra Rao', 'Record again, vitals for Dev Malhotra'];
    const names = await tabbedNames(page, 80, (seen) => wants.every((w) => seen.some((n) => n.includes(w))));
    for (const want of wants) {
      expect(names.some((n) => n.startsWith(want) || n.includes(want)), `${want} in tab order:\n${names.join('\n')}`).toBe(true);
    }
    // Walk-in comes before the cards, check-in before record-vitals (visual order).
    expect(names.findIndex((n) => n.startsWith('Walk-in'))).toBeLessThan(names.findIndex((n) => n.includes('Check in Asha Menon')));
  });

  test('keyboard: Enter on a focused Check in button works', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await page.getByRole('button', { name: 'Check in Asha Menon' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: 'Asha Menon checked in' })).toBeVisible();
  });

  test('vitals dialog traps focus, closes on Esc and returns focus to its opener', async ({ page }) => {
    await page.goto('/clinic/queue');
    const opener = page.getByRole('button', { name: 'Record vitals for Chitra Rao' });
    await opener.focus();
    await page.keyboard.press('Enter');
    const dlg = page.getByRole('dialog', { name: 'Record vitals' });
    await expect(dlg).toBeVisible();
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `Tab ${i}`).toBe(true);
    }
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `Shift+Tab ${i}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test('walk-in picker and walk-in dialog trap focus and close on Esc', async ({ page }) => {
    await page.goto('/clinic/queue');
    await page.getByRole('button', { name: 'Walk-in' }).click();
    const picker = page.getByRole('dialog', { name: 'Walk-in: find the patient' });
    await expect(picker).toBeVisible();
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      expect(await picker.evaluate((d) => d.contains(document.activeElement)), `picker Tab ${i}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(picker).toHaveCount(0);

    await page.getByRole('button', { name: 'Walk-in' }).click();
    await page.getByLabel('Search patients').fill('Ela');
    await page.getByRole('button', { name: /Ela Thomas/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Walk-in' });
    await expect(dlg).toBeVisible();
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement)), `walk-in Tab ${i}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
  });

  test('every form control on the board and in the vitals dialog has an accessible name', async ({ page }) => {
    await page.goto('/clinic/queue');
    await expect(page.getByTestId('queue-card').first()).toBeVisible();
    expect(await unnamedControls(page, '.app-shell, body')).toEqual([]);
    await page.getByRole('button', { name: 'Record vitals for Chitra Rao' }).click();
    await expect(page.getByRole('dialog', { name: 'Record vitals' })).toBeVisible();
    expect(await unnamedControls(page, '[role=dialog]')).toEqual([]);
  });
});

test.describe('doctor consultation', () => {
  test.use({ role: 'DOCTOR' });

  /** Open the page, add two medicines, a diagnosis and one instruction; end on `finish` step. */
  async function seed(page, api, { withRx = true, status = 'IN_CONSULTATION', finish = 'assessment' } = {}) {
    await openConsult(page, api, {
      status,
      notes: [{ id: 'n1', patientId: PATIENT, content: `${todayVisitTag()}: Anxious about results`, authorName: 'Dr. Priya Nair', createdAt: F.localDateTime(10) }],
    });
    if (withRx) {
      await L.step(page, /Prescription/).click();
      for (const [q, n] of [['para', /Paracetamol 500 mg/], ['panto', /Pantoprazole/]]) {
        await L.rxSearch(page).fill(q);
        await page.getByRole('option', { name: n }).click();
      }
      await page.getByLabel('Medicine 1 instructions').fill('after food, with a full glass of water');
      await page.getByLabel('Medicine 2 custom frequency').fill('0.5-0-1');
    }
    await L.step(page, /Orders/).click();
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    await page.getByLabel('Instruction 1', { exact: true }).fill('Repeat CBC in two weeks if the fever persists');
    await L.step(page, /Assessment/).click();
    await L.dx(page).fill('Viral fever with mild throat infection');
    if (finish !== 'assessment') await L.step(page, new RegExp(finish)).click();
  }

  for (const w of WIDTHS) {
    test(`consultation page at ${w}px: no horizontal page scroll on any step; medicine rows and instruction rows usable`, async ({ page, api }) => {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await seed(page, api);
      await page.waitForTimeout(1300); // let the autosave settle so the screenshot is stable
      expect(await noHorizontalScroll(page), 'assessment').toBe(true);
      await shot(page, `consult-${w}`);

      await L.step(page, /Prescription/).click();
      const b = L.builder(page);
      await expect(b).toBeVisible();
      expect(await noHorizontalScroll(page), 'prescription').toBe(true);
      await shot(page, `consult-rx-${w}`);
      for (const label of ['Medicine 1 name', 'Medicine 1 dose', 'Medicine 1 duration in days', 'Medicine 1 instructions', 'Remove medicine 1']) {
        const el = b.getByLabel(label, { exact: true });
        await el.scrollIntoViewIfNeeded();
        await expect(el, label).toBeInViewport();
        const bx = await el.boundingBox();
        expect(bx.x + bx.width, label).toBeLessThanOrEqual(w + 1);
      }

      await L.step(page, /Orders/).click();
      expect(await noHorizontalScroll(page), 'orders').toBe(true);
      for (const label of ['Instruction 1', 'Priority for instruction 1', 'Due date for instruction 1', 'Remove instruction 1']) {
        const el = page.getByLabel(label, { exact: true });
        await el.scrollIntoViewIfNeeded();
        const bx = await el.boundingBox();
        expect(bx.x + bx.width, label).toBeLessThanOrEqual(w + 1);
        expect(bx.x, label).toBeGreaterThanOrEqual(0);
      }
      await shot(page, `consult-nextsteps-${w}`);

      await L.step(page, /Review/).click();
      expect(await noHorizontalScroll(page), 'review').toBe(true);
      await shot(page, `consult-review-${w}`);
    });
  }

  test('sign dialog at 390px fits and is operable', async ({ page, api }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, api, { withRx: false });
    await L.signHeader(page).click();
    const dlg = L.signDialog(page);
    await expect(dlg).toBeVisible();
    const box = await dlg.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(dlg.getByRole('button', { name: 'Sign & complete' })).toBeInViewport();
    await shot(page, 'sign-dialog-390');
  });

  test('every form control on every step of the consultation page has an accessible name', async ({ page, api }) => {
    await seed(page, api);
    for (const step of ['Assessment', 'Prescription', 'Orders', 'Review']) {
      await L.step(page, new RegExp(step)).click();
      expect(await unnamedControls(page, '[data-testid=consultation-panel]'), step).toEqual([]);
    }
  });

  test('keyboard: the header Sign button, diagnosis, search box and Save draft are in the Tab order', async ({ page, api }) => {
    await seed(page, api, { finish: 'Prescription' });
    await page.evaluate(() => document.activeElement?.blur());
    const wants = ['Sign & complete', 'Add a medicine', 'Save draft', 'Print / PDF'];
    // 140 presses at ~100 ms each under load ran into the 30 s test timeout; stop as soon as everything has been seen.
    const names = await tabbedNames(page, 140, (seen) => wants.every((w) => seen.some((n) => n.includes(w))));
    for (const want of wants) {
      expect(names.some((n) => n.includes(want)), `${want} reachable by Tab:\n${names.join('\n')}`).toBe(true);
    }
    await L.step(page, /Assessment/).click();
    await page.evaluate(() => document.activeElement?.blur());
    const names2 = await tabbedNames(page, 60, (seen) => seen.some((n) => n.includes('Diagnosis')));
    expect(names2.some((n) => n.includes('Diagnosis')), 'diagnosis reachable by Tab').toBe(true);
  });

  test('stacked states at 1280px: the drug-search popup on the Prescription step', async ({ page, api }) => {
    await seed(page, api, { finish: 'Prescription' });
    await L.rxSearch(page).fill('para');
    await expect(L.builder(page).getByRole('listbox')).toBeVisible();
    await L.builder(page).scrollIntoViewIfNeeded();
    await shot(page, 'consult-drug-popup-1280');
  });

  test('doctor home with next patient at 1280 and 390', async ({ page, api }) => {
    api.state.queue = F.standardQueue();
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto('/doctor/home');
      await expect(page.getByTestId('next-patient-card').getByText('Dev Malhotra').first()).toBeVisible();
      expect(await noHorizontalScroll(page), `doctor home ${w}`).toBe(true);
      await shot(page, `doctor-home-${w}`);
    }
  });

  test('signed, read-only consultation at 1280 and 390', async ({ page, api }) => {
    await seed(page, api);
    await L.signHeader(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      expect(await noHorizontalScroll(page), `signed ${w}`).toBe(true);
      await shot(page, `consult-signed-${w}`);
    }
  });
});

test.describe('patient pages', () => {
  test.use({ role: 'PATIENT' });
  for (const w of WIDTHS) {
    test(`visits list and summary at ${w}px`, async ({ page, api }) => {
      api.state.patientVisits = [{ visitId: F.IDS.visit1, date: F.localDate(1), doctorName: 'Dr. Priya Nair', diagnosisHeadline: 'Viral fever' }];
      api.state.visitSummaries[F.IDS.visit1] = F.visitSummary();
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await page.goto('/patient/visits');
      await expect(page.locator('button.card-row')).toHaveCount(1);
      expect(await noHorizontalScroll(page), 'list').toBe(true);
      await shot(page, `patient-visits-${w}`);
      await page.goto('/patient/today'); // before opening the visit: opening marks it seen and hides the card
      await expect(page.getByRole('button', { name: /Your visit summary from/ })).toBeVisible();
      expect(await noHorizontalScroll(page), 'today').toBe(true);
      await shot(page, `patient-today-${w}`);
      await page.goto(`/patient/visits/${F.IDS.visit1}`);
      await expect(page.getByText('Visit with Dr. Priya Nair')).toBeVisible();
      expect(await noHorizontalScroll(page), 'summary').toBe(true);
      await shot(page, `patient-summary-${w}`);
    });
  }
});

test.describe('dark theme', () => {
  test.use({ role: 'HEALTH_NAVIGATOR', seed: { theme: 'DARK' } });

  /** WCAG contrast of an element's text against its effective background. */
  async function contrast(page, selector) {
    return page.evaluate((sel) => {
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
      const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
      return Array.from(document.querySelectorAll(sel)).slice(0, 6).map((el) => {
        const fg = parse(getComputedStyle(el).color); const bg = bgOf(el);
        const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
        return { text: el.textContent.trim().slice(0, 24), ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
      });
    }, selector);
  }

  test('queue board in dark theme: readable text and tokens, screenshots', async ({ page }) => {
    await page.goto('/clinic/queue');
    await expect(page.getByTestId('queue-card').first()).toBeVisible();
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');
    await shot(page, 'queue-board-dark');
    for (const sel of ['.queue-card-name', '.queue-card-meta', '.queue-card-wait', '.queue-col-head', '.queue-token', '.queue-card .btn', '.queue-summary .badge', '.page-subtitle']) {
      const rows = await contrast(page, sel);
      console.log(`[dark] ${sel}`, JSON.stringify(rows.map((r) => r.ratio)));
      for (const r of rows) expect(r.ratio, `${sel} "${r.text}"`).toBeGreaterThanOrEqual(3);
    }
    await page.getByRole('button', { name: 'Record vitals for Chitra Rao' }).click();
    await expect(page.getByRole('dialog', { name: 'Record vitals' })).toBeVisible();
    await page.getByLabel('Systolic BP (mmHg)').fill('150');
    await page.getByLabel('Diastolic BP (mmHg)').fill('95');
    await page.getByLabel('Pulse (bpm)').fill('900');
    await page.getByLabel('Pulse (bpm)').blur();
    await shot(page, 'queue-vitals-dialog-dark');
    for (const sel of ['.dialog .form-label', '.dialog .form-error', '.dialog .alert-warning', '.dialog .vitals-prev', '.dialog .form-hint']) {
      const rows = await contrast(page, sel);
      console.log(`[dark] ${sel}`, JSON.stringify(rows.map((r) => r.ratio)));
      for (const r of rows) expect(r.ratio, `${sel} "${r.text}"`).toBeGreaterThanOrEqual(3);
    }
  });

  test('consultation page in dark theme: header, tiles, steps, review and drawer', async ({ page, api }) => {
    // The consultation is a doctor screen; use the doctor session but the dark profile.
    await page.context().addInitScript(({ s }) => {
      localStorage.setItem('previu_token', s.token); localStorage.setItem('previu_user', JSON.stringify(s.user));
    }, { s: F.SESSIONS.DOCTOR });
    api.state.role = 'DOCTOR';
    await openConsult(page, api, { context: true });
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');
    await L.dx(page).fill('Viral fever');
    await L.step(page, /Prescription/).click();
    await L.rxSearch(page).fill('para');
    await page.getByRole('option', { name: /Paracetamol 500 mg/ }).click();
    await L.builder(page).getByLabel('Medicine 1 custom frequency').fill('abc');
    await L.builder(page).getByRole('button', { name: 'Save draft' }).click();
    await page.waitForTimeout(1300);
    await shot(page, 'consult-dark');
    const check = async (sels, min = 4.5) => {
      for (const sel of sels) {
        const rows = await contrast(page, sel);
        console.log(`[dark] ${sel}`, JSON.stringify(rows.map((r) => r.ratio)));
        for (const r of rows) expect(r.ratio, `${sel} "${r.text}"`).toBeGreaterThanOrEqual(min);
      }
    };
    await check(['[data-testid=consult-header] .consult-header__name', '[data-testid=consult-header] .consult-header__sub', '[data-testid=status-badge]',
      '.consult-save', '.consult-signhint', '.consult-tile__k', '.consult-tile__v', '.consult-tile__m', '.consult-chip', '.consult-step__sub',
      '.consult-step__full', '[data-testid=prescription-builder] th', '[data-testid=prescription-builder] .form-hint', '.consult-tag', '.consult-work__why']);
    await L.step(page, /Review/).click();
    await shot(page, 'consult-review-dark');
    await check(['.consult-check__title', '.consult-check__sum', '.consult-check__icon', '.consult-tag', '.consult-link']);
    await page.getByTestId('tile-attention').click();
    await expect(L.drawer(page)).toBeVisible();
    await shot(page, 'consult-drawer-dark');
    await check(['.consult-drawer__title', '.consult-dtab', '.consult-dsec__h', '.consult-item__title', '.consult-item__meta', '.consult-dtab__n']);
  });
});
