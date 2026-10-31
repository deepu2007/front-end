// Doctor's patient record: failure isolation. Vitals, visits and prescriptions are three independent sections:
// any of them failing (500 / 403 / never answering) shows a per-section error with Retry, never breaks the rest of the
// page, and never logs the doctor out.
const { test, expect } = require('./test');
const {
  openRecord, L, PATIENT, ROUTES, failUntilFixed, holdRoute, watchPageErrors,
} = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

// The Retry of the Visits list itself (the tab can also carry small Retry notes for prescriptions / vitals).
const visitsRetry = (page) => L.visitsPanel(page).locator('.empty-state').getByRole('button', { name: 'Retry' });

const ERR_TEXT = {
  500: 'The server had a problem loading this.',
  403: 'You do not have access to this patient’s records here.',
};

// Where each section shows its error, and how the doctor retries it from there.
const SECTIONS = {
  vitals: {
    tile: (p) => L.vitals(p), tileText: 'Couldn’t load vitals',
    tab: 'Vitals', panelText: 'Couldn’t load vitals',
    recovered: async (p) => { await expect(L.vitals(p)).toContainText('BP 150/95'); },
  },
  prescriptions: {
    tile: (p) => L.meds(p), tileText: 'Couldn’t load prescriptions',
    tab: 'Visits', noteText: 'Couldn’t load prescriptions',
    recovered: async (p) => { await expect(L.meds(p)).toContainText('Paracetamol'); },
  },
  visits: {
    tab: 'Visits', panelText: 'Couldn’t load visits',
    recovered: async (p) => { await L.tab(p, 'Visits').click(); await expect(L.rows(p)).toHaveCount(3); },
  },
};

const MATRIX = [
  ['visits 500', { visits: 500 }],
  ['visits 403', { visits: 403 }],
  ['prescriptions 500', { prescriptions: 500 }],
  ['prescriptions 403', { prescriptions: 403 }],
  ['vitals 500', { vitals: 500 }],
  ['vitals 403', { vitals: 403 }],
  ['vitals + prescriptions 403', { vitals: 403, prescriptions: 403 }],
  ['all three 500', { visits: 500, prescriptions: 500, vitals: 500 }],
  ['all three 403', { visits: 403, prescriptions: 403, vitals: 403 }],
];

test.describe('failure matrix: error shown in place, rest of the page intact, Retry works, session untouched', () => {
  for (const [name, spec] of MATRIX) {
    test(name, async ({ page, api }) => {
      const pageErrors = watchPageErrors(page);
      const fixes = Object.entries(spec).map(([key, status]) => [key, failUntilFixed(api, key, status)]);
      await openRecord(page, api);
      const sessionBefore = await page.evaluate(() => [localStorage.getItem('previu_token'), localStorage.getItem('previu_user')]);
      const url = page.url();

      // The rest of the record is intact: hero, allergies, tiles, tab bar, Overview.
      await expect(page.locator('.patient-hero')).toContainText('Chitra Rao');
      await expect(L.allergies(page)).toContainText('Sulfa drugs');
      await expect(L.snapshot(page).getByRole('button', { name: /Open items: 1 urgent · 5 routine/ })).toBeVisible();
      await expect(L.snapshot(page).locator('.risk-card')).toContainText('22');
      await expect(L.tab(page, 'Overview')).toHaveClass(/active/);
      await expect(page.getByLabel('Patient details')).toContainText('Deepu Nair');

      // Each failed section says so where it lives; the healthy ones carry on.
      for (const [key, status] of Object.entries(spec)) {
        const s = SECTIONS[key];
        if (s.tile) {
          await expect(s.tile(page)).toContainText(s.tileText);
          await expect(s.tile(page).getByRole('button', { name: 'Retry' })).toBeVisible();
        }
      }
      if (!spec.prescriptions) await expect(L.meds(page)).toContainText('Paracetamol');
      if (!spec.vitals) await expect(L.vitals(page)).toContainText('BP 150/95');

      await L.tab(page, 'Vitals').click();
      if (spec.vitals) {
        const p = page.locator('.prec-empty[role=alert]');
        await expect(p).toContainText('Couldn’t load vitals');
        await expect(p).toContainText(ERR_TEXT[spec.vitals]);
        await expect(p.getByRole('button', { name: 'Retry' })).toBeVisible();
        await expect(L.vitalsPanel(page)).toHaveCount(0);
      } else {
        await expect(L.readings(page)).toBeVisible();
      }

      await L.tab(page, 'Visits').click();
      if (spec.visits) {
        await expect(L.visitsPanel(page)).toContainText('Couldn’t load visits');
        await expect(L.visitsPanel(page)).toContainText(ERR_TEXT[spec.visits]);
        await expect(L.visitsPanel(page)).toContainText('The rest of this patient’s record is unaffected.');
        await expect(visitsRetry(page)).toBeVisible();
        await expect(L.tab(page, 'Visits'), 'no count while the list is unknown').toHaveText('Visits');
      } else {
        await expect(L.rows(page)).toHaveCount(3);
        if (spec.prescriptions) await expect(L.visitsPanel(page).getByRole('alert').filter({ hasText: 'Couldn’t load prescriptions' })).toBeVisible();
        if (spec.vitals) await expect(L.visitsPanel(page).getByRole('alert').filter({ hasText: 'Couldn’t load vitals' })).toBeVisible();
      }

      await L.tab(page, 'Health Records').click();
      await expect(page.locator('.card-row[role=button]').first()).toBeVisible();
      await expect(L.strip(page), 'the strip is still there').toBeVisible();

      // Not logged out, not redirected, no page error.
      expect(page.url()).toBe(url);
      expect(await page.evaluate(() => [localStorage.getItem('previu_token'), localStorage.getItem('previu_user')])).toEqual(sessionBefore);
      expect(sessionBefore[0]).toBeTruthy();
      expect(api.calls.filter((c) => /logout|login|auth/.test(c.path))).toEqual([]);
      expect(pageErrors).toEqual([]);

      // Retry puts each section right, from where the doctor sees the problem.
      fixes.forEach(([, f]) => f.fix());
      if (spec.vitals) { await L.vitals(page).getByRole('button', { name: 'Retry' }).click(); }
      if (spec.prescriptions) { await L.meds(page).getByRole('button', { name: 'Retry' }).click(); }
      if (spec.visits) {
        await L.tab(page, 'Visits').click();
        await visitsRetry(page).click();
      }
      await L.tab(page, 'Overview').click();
      for (const key of Object.keys(spec)) await SECTIONS[key].recovered(page);
      await L.tab(page, 'Visits').click();
      await expect(L.rows(page)).toHaveCount(3);
      await expect(L.visitsPanel(page).getByRole('alert')).toHaveCount(0);
      await L.tab(page, 'Vitals').click();
      await expect(L.readings(page)).toBeVisible();
      expect(pageErrors).toEqual([]);
    });
  }

  test('Retry in the Vitals tab (not just the tile) recovers vitals everywhere', async ({ page, api }) => {
    const f = failUntilFixed(api, 'vitals');
    await openRecord(page, api);
    await L.tab(page, 'Vitals').click();
    f.fix();
    await page.locator('.prec-empty[role=alert]').getByRole('button', { name: 'Retry' }).click();
    await expect(L.readings(page)).toBeVisible();
    await expect(L.vitals(page)).toContainText('BP 150/95');
  });

  test('Retry in the Visits tab prescriptions note recovers the strip tile too (one source of truth)', async ({ page, api }) => {
    const f = failUntilFixed(api, 'prescriptions');
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    f.fix();
    await L.visitsPanel(page).getByRole('alert').filter({ hasText: 'Couldn’t load prescriptions' }).getByRole('button', { name: 'Retry' }).click();
    await expect(L.meds(page)).toContainText('Paracetamol');
    await expect(L.rows(page).first()).toContainText('2 medicines');
  });

  test('a section that fails again after Retry shows the error again (no stuck spinner)', async ({ page, api }) => {
    failUntilFixed(api, 'visits');
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    await visitsRetry(page).click();
    await expect(visitsRetry(page)).toBeVisible();
    await expect(L.visitsPanel(page)).toContainText('Couldn’t load visits');
    expect(api.callsTo('GET', ROUTES.visits)).toHaveLength(2);
  });
});

test.describe('slow and hanging responses', () => {
  test('slow visits: the other tabs and tiles are usable meanwhile; the Visits tab shows a skeleton, then the rows', async ({ page, api }) => {
    const hold = holdRoute(api, 'visits', (s) => s.patientVisitsStaff);
    await openRecord(page, api);
    await expect(L.meds(page)).toContainText('Paracetamol');
    await L.tab(page, 'Vitals').click();
    await expect(L.readings(page)).toBeVisible();
    await L.tab(page, 'Visits').click();
    await expect(L.visitsPanel(page).getByLabel('Loading visits')).toBeVisible();
    await expect(L.tab(page, 'Visits'), 'no count while loading').toHaveText('Visits');
    await L.tab(page, 'Overview').click();
    await expect(page.getByLabel('Patient details')).toBeVisible();
    hold.release();
    await expect(L.tab(page, 'Visits')).toContainText(/Visits\s*3$/);
    await L.tab(page, 'Visits').click();
    await expect(L.rows(page)).toHaveCount(3);
  });

  test('slow prescriptions and vitals together: both tiles show skeletons while allergies and tiles are already readable', async ({ page, api }) => {
    const h1 = holdRoute(api, 'prescriptions', (s) => Object.values(s.prescriptions));
    const h2 = holdRoute(api, 'vitals', (s) => s.vitals[PATIENT]);
    await openRecord(page, api);
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
    await expect(L.meds(page).locator('.skeleton')).toBeVisible();
    await expect(L.vitals(page).locator('.skeleton')).toBeVisible();
    await expect(L.snapshot(page)).toBeVisible();
    h1.release();
    await expect(L.meds(page)).toContainText('Paracetamol');
    await expect(L.vitals(page).locator('.skeleton')).toBeVisible(); // still waiting, independently
    h2.release();
    await expect(L.vitals(page)).toContainText('BP 150/95');
  });

  test('a request that never answers ends in a per-section error with Retry (axios timeout), not an endless skeleton', async ({ page, api }) => {
    test.setTimeout(75_000);
    let hang = true;
    for (const key of ['visits', 'vitals', 'prescriptions']) {
      api.override('GET', ROUTES[key], () => (hang ? new Promise(() => {}) : undefined));
    }
    await openRecord(page, api);
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
    await expect(L.meds(page).locator('.skeleton')).toBeVisible();
    await expect(L.vitals(page).locator('.skeleton')).toBeVisible();
    // The doctor is never left on a skeleton for ever: after the load timeout each section reports it.
    await expect(L.vitals(page)).toContainText('Couldn’t load vitals', { timeout: 25_000 });
    await expect(L.meds(page)).toContainText('Couldn’t load prescriptions', { timeout: 25_000 });
    await L.tab(page, 'Visits').click();
    await expect(L.visitsPanel(page)).toContainText('Couldn’t load visits', { timeout: 25_000 });
    await expect(L.visitsPanel(page)).toContainText('This took too long to load.');
    hang = false;
    await visitsRetry(page).click();
    await expect(L.rows(page)).toHaveCount(3);
  });
});

test.describe('other background calls failing', () => {
  test('notes failing: a notice with Retry above the hero; the clinic sections are untouched', async ({ page, api }) => {
    let fail = true;
    api.override('GET', /^\/doctor\/notes$/, () => (fail ? { status: 500, json: { message: 'boom' } } : undefined));
    await openRecord(page, api);
    const notice = page.getByRole('alert').filter({ hasText: /Could not load notes/ });
    await expect(notice).toBeVisible();
    await expect(L.meds(page)).toContainText('Paracetamol');
    await L.tab(page, 'Visits').click();
    await expect(L.rows(page)).toHaveCount(3);
    fail = false;
    await notice.getByRole('button', { name: 'Retry' }).click();
    await expect(notice).toHaveCount(0);
  });

  test('appointments failing: Last / Next visit fall back, Visits rows still list (undated by appointment, dated from the signature)', async ({ page, api }) => {
    api.override('GET', /^\/doctor\/appointments$/, () => ({ status: 500, json: { message: 'boom' } }));
    await openRecord(page, api);
    await expect(page.getByRole('alert').filter({ hasText: /Could not load appointments/ })).toBeVisible();
    await expect(L.snapshot(page).locator('.stat-card', { hasText: 'Last visit' })).toContainText('Viral fever with mild throat infection');
    await expect(L.snapshot(page).locator('.stat-card', { hasText: 'Next visit' })).toContainText('Nothing scheduled');
    await L.tab(page, 'Visits').click();
    await expect(L.rows(page)).toHaveCount(3);
    await expect(L.rows(page).first().locator('.prec-visit__date strong')).toHaveText(/\d{1,2} \w{3,4} 20\d\d/);
  });
});
