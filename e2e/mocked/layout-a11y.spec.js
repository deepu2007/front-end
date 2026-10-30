// Layout (1280px / 390px), keyboard + accessible-name checks and dark theme for the
// new clinic-visit screens. Every state also writes a screenshot (qa-*.png).
const { test, expect, shot, noHorizontalScroll } = require('./test');
const F = require('./fixtures');

const APPT = F.IDS.apptWaiting;
const PATIENT = F.IDS.patientChitra;
const WIDTHS = [1280, 390];

/** Controls without an accessible name inside `root` (aria-label / labelledby / label / text / title). */
async function unnamedControls(page, rootSelector = 'body') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const out = [];
    const nameOf = (el) => {
      if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
      const by = el.getAttribute('aria-labelledby');
      if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
      if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return l.textContent.trim(); }
      const wrap = el.closest('label'); if (wrap) return wrap.textContent.trim();
      if (el.tagName === 'BUTTON' || el.getAttribute('role') === 'option') return (el.textContent || '').trim() || el.getAttribute('title') || '';
      return el.getAttribute('title') || '';
    };
    root.querySelectorAll('input:not([type=hidden]), select, textarea, button, [role=combobox]').forEach((el) => {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return; // not rendered
      if (!nameOf(el)) out.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''}`);
    });
    return out;
  }, rootSelector);
}

async function tabbedNames(page, max) {
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(() => {
      const a = document.activeElement;
      return a ? (a.getAttribute('aria-label') || a.labels?.[0]?.textContent || a.textContent || a.id || a.tagName).trim().slice(0, 60) : '';
    }));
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
    const names = await tabbedNames(page, 80);
    for (const want of ['Walk-in', 'Check in Asha Menon', 'Check in Bharat Kulkarni', 'Record vitals for Chitra Rao', 'Record again, vitals for Dev Malhotra']) {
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

  async function seed(page, api, { withRx = true, status = 'IN_CONSULTATION' } = {}) {
    api.state.queue = [F.queueEntry({ appointmentId: APPT, patientId: PATIENT, patientName: 'Chitra Rao', status, token: 'A02', arrivedAt: F.localDateTime(25), consultationStartedAt: F.localDateTime(2), reason: 'Fever since two days' })];
    api.state.appointments[APPT] = F.appointment({ status });
    api.state.vitals[PATIENT] = [F.vitalsReading({ systolic: 150, diastolic: 95, pulse: 104, temperatureC: 38.4, spo2: 97, weightKg: 70, heightCm: 170 })];
    api.state.notes = [{ id: 'n1', patientId: PATIENT, content: `Visit ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}: Anxious about results`, authorName: 'Dr. Priya Nair', createdAt: F.localDateTime(10) }];
    await page.goto(`/doctor/appointments/${APPT}`);
    await expect(page.getByTestId('consultation-panel')).toBeVisible();
    if (withRx) {
      const b = page.getByTestId('prescription-builder');
      for (const [q, n] of [['para', /Paracetamol 500 mg/], ['panto', /Pantoprazole/]]) {
        await b.getByRole('combobox', { name: 'Add a medicine' }).fill(q);
        await b.getByRole('option', { name: n }).click();
      }
      await b.getByLabel('Medicine 1 instructions').fill('after food, with a full glass of water');
      await b.getByLabel('Medicine 2 custom frequency').fill('0.5-0-1');
    }
    await page.getByLabel('Diagnosis (required to sign)').fill('Viral fever with mild throat infection');
    await page.getByRole('button', { name: '+ Add next step' }).click();
    await page.getByLabel('Next step 1', { exact: true }).fill('Repeat CBC in two weeks if the fever persists');
  }

  for (const w of WIDTHS) {
    test(`consultation page at ${w}px: no horizontal page scroll; medicine rows and next-step rows usable`, async ({ page, api }) => {
      await page.setViewportSize({ width: w, height: w === 390 ? 844 : 900 });
      await seed(page, api);
      await page.waitForTimeout(1300); // let the autosave settle so the screenshot is stable
      expect(await noHorizontalScroll(page), 'page').toBe(true);
      await shot(page, `consult-${w}`);

      const b = page.getByTestId('prescription-builder');
      await b.scrollIntoViewIfNeeded();
      await shot(page, `consult-rx-${w}`);
      // Every medicine field can be reached: either visible, or via the table's own horizontal scroll.
      const wrapper = b.locator('table').locator('xpath=..');
      const { scrollW, clientW } = await wrapper.evaluate((e) => ({ scrollW: e.scrollWidth, clientW: e.clientWidth }));
      console.log(`[${w}px] medicine table scrollWidth=${scrollW} clientWidth=${clientW}`);
      for (const label of ['Medicine 1 name', 'Medicine 1 dose', 'Medicine 1 duration in days', 'Medicine 1 instructions', 'Remove medicine 1']) {
        const el = b.getByLabel(label, { exact: true });
        await el.scrollIntoViewIfNeeded();
        await expect(el, label).toBeInViewport();
      }
      // Next-step row: input, priority, due date and Remove all fit the viewport width (they wrap).
      const row = page.getByLabel('Next step 1', { exact: true }).locator('xpath=ancestor::div[contains(@class,"form-group")][1]');
      const rb = await row.boundingBox();
      expect(rb.x + rb.width).toBeLessThanOrEqual(w + 1);
      for (const label of ['Priority for step 1', 'Due date for step 1', 'Remove next step 1']) {
        const bx = await page.getByLabel(label, { exact: true }).boundingBox();
        expect(bx.x + bx.width, label).toBeLessThanOrEqual(w + 1);
        expect(bx.x, label).toBeGreaterThanOrEqual(0);
      }
      await shot(page, `consult-nextsteps-${w}`);
    });
  }

  test('sign dialog at 390px fits and is operable', async ({ page, api }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page, api, { withRx: false });
    await page.getByRole('button', { name: 'Sign & complete visit' }).click();
    const dlg = page.getByRole('dialog', { name: 'Sign & complete this visit?' });
    await expect(dlg).toBeVisible();
    const box = await dlg.boundingBox();
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    expect(await noHorizontalScroll(page)).toBe(true);
    await expect(dlg.getByRole('button', { name: 'Sign & complete' })).toBeInViewport();
    await shot(page, 'sign-dialog-390');
  });

  test('every form control in the consultation panel has an accessible name', async ({ page, api }) => {
    await seed(page, api);
    expect(await unnamedControls(page, '[data-testid=consultation-panel]')).toEqual([]);
  });

  test('keyboard: the Sign button, diagnosis, search box and Save draft are in the Tab order', async ({ page, api }) => {
    await seed(page, api);
    await page.locator('.page-actions').focus().catch(() => {});
    await page.evaluate(() => document.activeElement?.blur());
    const names = await tabbedNames(page, 140);
    for (const want of ['Diagnosis (required to sign)', 'Add a medicine', 'Save draft', 'Print / Download PDF', 'Sign & complete visit']) {
      expect(names.some((n) => n.includes(want)), `${want} reachable by Tab`).toBe(true);
    }
  });

  test('stacked states at 1280px: NextPatientCard, signed visit, drug-search popup', async ({ page, api }) => {
    await seed(page, api);
    const b = page.getByTestId('prescription-builder');
    await b.getByRole('combobox', { name: 'Add a medicine' }).fill('para');
    await expect(b.getByRole('listbox')).toBeVisible();
    await b.scrollIntoViewIfNeeded();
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
    await page.getByRole('button', { name: 'Sign & complete visit' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sign & complete' }).click();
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

  test('consultation panel in dark theme', async ({ page, api }) => {
    api.state.role = 'HEALTH_NAVIGATOR';
    // The consultation is a doctor screen; use the doctor session but the dark profile.
    await page.context().addInitScript(({ s }) => {
      localStorage.setItem('previu_token', s.token); localStorage.setItem('previu_user', JSON.stringify(s.user));
    }, { s: F.SESSIONS.DOCTOR });
    api.state.role = 'DOCTOR';
    api.state.queue = [F.queueEntry({ appointmentId: APPT, patientId: PATIENT, patientName: 'Chitra Rao', status: 'IN_CONSULTATION', token: 'A02', arrivedAt: F.localDateTime(25), consultationStartedAt: F.localDateTime(2) })];
    api.state.appointments[APPT] = F.appointment({ status: 'IN_CONSULTATION' });
    api.state.vitals[PATIENT] = [F.vitalsReading({ systolic: 150, diastolic: 95, pulse: 104, temperatureC: 38.4 })];
    await page.goto(`/doctor/appointments/${APPT}`);
    const panel = page.getByTestId('consultation-panel');
    await expect(panel).toBeVisible();
    await page.getByLabel('Diagnosis (required to sign)').fill('Viral fever');
    const b = page.getByTestId('prescription-builder');
    await b.getByRole('combobox', { name: 'Add a medicine' }).fill('para');
    await b.getByRole('option', { name: /Paracetamol 500 mg/ }).click();
    await b.getByLabel('Medicine 1 custom frequency').fill('abc');
    await b.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');
    await page.waitForTimeout(1300);
    await shot(page, 'consult-dark');
    for (const sel of ['[data-testid=consultation-panel] .form-label', '[data-testid=consultation-panel] .field-text', '[data-testid=consultation-panel] .card-row-meta', '[data-testid=consultation-panel] .alert-warning', '[data-testid=prescription-builder] th', '[data-testid=prescription-builder] .form-hint', '[data-testid=consultation-panel] .badge']) {
      const rows = await contrast(page, sel);
      console.log(`[dark] ${sel}`, JSON.stringify(rows.map((r) => r.ratio)));
      for (const r of rows) expect(r.ratio, `${sel} "${r.text}"`).toBeGreaterThanOrEqual(3);
    }
  });
});
