// Doctor's patient record (/doctor/patients/:id) — safety strip, tabs, Visits, Vitals, isolation, mobile.
// A first spec; the QA pass deepens it. Data: patient-record-helpers.js.
const { test, expect, noHorizontalScroll } = require('./test');
const F = require('./fixtures');
const { openRecord, L, IDS, PATIENT } = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

test.describe('safety strip', () => {
  test('allergies: text in an amber tile, with who recorded it', async ({ page, api }) => {
    await openRecord(page, api);
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
    await expect(L.allergies(page)).toContainText('Recorded by patient');
    await expect(L.allergies(page)).toHaveClass(/consult-tile--warn/);
  });

  test('allergies: "No allergies recorded" when blank', async ({ page, api }) => {
    await openRecord(page, api, { allergies: '' });
    await expect(L.allergies(page)).toContainText('No allergies recorded');
    await expect(L.allergies(page)).not.toHaveClass(/consult-tile--warn/);
  });

  test('allergies: "not available" when the field is absent (never shown as none)', async ({ page, api }) => {
    await openRecord(page, api, { allergies: 'omit' });
    await expect(L.allergies(page)).toContainText('Allergies not available — check the patient record');
    await expect(L.allergies(page)).not.toContainText('No allergies recorded');
  });

  test('active medicines come from signed prescriptions only, with the earliest end date', async ({ page, api }) => {
    await openRecord(page, api);
    const t = L.meds(page);
    await expect(t).toContainText('Active medicines · 2');
    await expect(t).toContainText('Paracetamol 500 mg');
    await expect(t).toContainText('Pantoprazole 40 mg');
    await expect(t).not.toContainText('Metformin'); // 30-day course signed 80 days ago: completed
    await expect(t).toContainText(/Earliest course ends \d{1,2} \w{3}/);
    await expect(t).toContainText('signed Previu prescriptions');
  });

  test('active medicines: empty state names the limit of what it knows', async ({ page, api }) => {
    await openRecord(page, api, { prescriptions: 'none' });
    await expect(L.meds(page)).toContainText('No active medicines from Previu prescriptions');
  });

  test('"History" opens the Visits tab; "Trends →" opens Vitals', async ({ page, api }) => {
    await openRecord(page, api);
    await L.meds(page).getByRole('button', { name: 'History' }).click();
    await expect(L.visitsPanel(page)).toBeVisible();
    await L.vitals(page).getByRole('button', { name: /Trends/ }).click();
    await expect(L.vitalsPanel(page)).toBeVisible();
    await expect(L.strip(page), 'the strip stays on every tab').toBeVisible();
  });

  test('latest vitals: chips with arrows + words, date, source', async ({ page, api }) => {
    await openRecord(page, api);
    const t = L.vitals(page);
    await expect(t).toContainText(/Latest vitals · \d{1,2} \w{3}, \d{2}:\d{2}/);
    await expect(t.locator('.consult-chip--flag', { hasText: 'BP 150/95' })).toContainText('↑');
    await expect(t.locator('.consult-chip--flag', { hasText: 'BP 150/95' })).toContainText('(BP high)'); // sr-only words
    await expect(t).toContainText('Recorded at the clinic');
  });

  test('latest vitals: an old reading says "Last recorded"; none says so', async ({ page, api }) => {
    await openRecord(page, api, { vitalsList: [F.vitalsReading({ systolic: 120, diastolic: 80, measuredAt: F.localDateTime(60 * 24 * 45) })] });
    await expect(L.vitals(page)).toContainText(/Last recorded · \d{1,2} \w+ \d{4}/);
    await expect(L.vitals(page)).not.toContainText('Latest vitals');
  });

  test('latest vitals: empty state', async ({ page, api }) => {
    await openRecord(page, api, { vitals: 'none' });
    await expect(L.vitals(page)).toContainText('No vitals recorded yet');
  });
});

test.describe('orientation tiles and tabs', () => {
  test('open items read "1 urgent · 5 routine"; the drawer shows cleaned text, urgent first', async ({ page, api }) => {
    await openRecord(page, api);
    const tile = L.snapshot(page).getByRole('button', { name: /Open items: 1 urgent · 5 routine/ });
    await expect(tile).toBeVisible();
    await tile.click();
    const drawer = page.getByRole('dialog', { name: 'Open items' });
    await expect(drawer).toContainText('Needs action now');
    await expect(drawer).toContainText('Overall high risk — HbA1c 7.3 %');
    await expect(drawer).not.toContainText('[AUTO]');
    await expect(drawer).not.toContainText('triage:');
    await expect(drawer.getByRole('checkbox').first()).toHaveAccessibleName(/^Mark done: Overall high risk/);
  });

  test('last visit shows the diagnosis headline and opens that visit', async ({ page, api }) => {
    await openRecord(page, api);
    const tile = L.snapshot(page).locator('.stat-card', { hasText: 'Last visit' });
    await expect(tile).toContainText('Viral fever with mild throat infection');
    await tile.getByRole('button', { name: /Open/ }).click();
    await expect(L.visitsPanel(page)).toBeVisible();
    await expect(L.rows(page).first().getByRole('button', { name: /Collapse/ })).toBeVisible();
    await expect(L.rows(page).first()).toContainText('Advice given');
  });

  test('tab bar: Overview | Visits (count) | Vitals | Health Records; Overview is the default', async ({ page, api }) => {
    await openRecord(page, api);
    await expect(page.locator('.tabs-bar .tab-btn')).toHaveText([/Overview/, /Visits\s*3/, /Vitals/, /Health Records/]);
    await expect(L.tab(page, 'Overview')).toHaveClass(/active/);
    await expect(page.getByText('What this means', { exact: false }).first()).toBeVisible();
    await expect(page.getByLabel('Patient details')).toContainText('Deepu Nair');
    await expect(page.getByText('Patient Details')).toHaveCount(0);
  });

  test('Health Records still opens a report; "View reports" lands on it', async ({ page, api }) => {
    await openRecord(page, api);
    await L.snapshot(page).getByRole('button', { name: /View reports/ }).click();
    await expect(L.tab(page, 'Health Records')).toHaveClass(/active/);
    await expect(page.getByRole('button', { name: /← Health Records/ })).toBeVisible();
  });
});

test.describe('visits tab', () => {
  test('lists signed visits newest first, never drafts, with scope note and chips', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    await expect(L.rows(page)).toHaveCount(3);
    await expect(L.rows(page).nth(0)).toContainText('Viral fever with mild throat infection');
    await expect(L.rows(page).nth(1)).toContainText('Type 2 diabetes — review');
    await expect(L.rows(page).nth(2)).toContainText('Hypertension, newly diagnosed');
    await expect(L.visitsPanel(page)).not.toContainText('DRAFT-ONLY-DIAGNOSIS');
    await expect(page.getByTestId('visits-scope-note')).toHaveText('Showing visits you signed with this patient. Visits by other doctors aren’t included.');
    const first = L.rows(page).first();
    await expect(first).toContainText('Consultation');
    await expect(first).toContainText('BP 150/95');
    await expect(first).toContainText('2 medicines');
    await expect(first).toContainText(/Follow-up \d{1,2} \w{3}/);
  });

  test('expand: advice (Patient saw), prescription with status, next steps', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    const first = L.rows(page).first();
    await first.getByRole('button', { name: /Details/ }).click();
    await expect(first).toContainText('Rest and drink plenty of fluids');
    await expect(first).toContainText('Patient saw');
    await expect(first).toContainText('RX-2026-000123');
    const table = first.getByRole('table');
    await expect(table.getByRole('row', { name: /Paracetamol 500 mg/ })).toContainText('Morning and night');
    await expect(table.getByRole('row', { name: /Pantoprazole 40 mg/ })).toContainText('Morning 0.5, night 1');
    await expect(table.getByRole('row', { name: /Paracetamol/ })).toContainText(/ACTIVE · ends/i);
    await expect(first).toContainText('Next steps given');
    await expect(first).toContainText('HbA1c, UACR');
    await first.getByRole('button', { name: /Collapse/ }).click();
    await expect(first).not.toContainText('Advice given');
    // A completed course reads "Completed".
    await L.rows(page).nth(1).getByRole('button', { name: /Details/ }).click();
    await expect(L.rows(page).nth(1)).toContainText('Completed');
  });

  test('Prescription PDF fetches the PDF with the auth header', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    const popup = page.waitForEvent('popup').catch(() => null);
    await L.rows(page).first().getByRole('button', { name: 'Prescription PDF' }).click();
    const call = await api.waitForCall('GET', new RegExp(`^/doctor/prescriptions/${IDS.rxNew}/pdf$`));
    expect(call.auth).toMatch(/^Bearer /);
    await popup;
  });

  test('search filters by diagnosis and medicine name; empty result is explained', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Visits').click();
    const search = page.getByLabel('Search diagnosis or medicine');
    await search.fill('diabetes');
    await expect(L.rows(page)).toHaveCount(1);
    await search.fill('metformin');
    await expect(L.rows(page)).toHaveCount(1);
    await expect(L.rows(page).first()).toContainText('Type 2 diabetes');
    await search.fill('zzz');
    await expect(page.getByText('No visits match')).toBeVisible();
  });

  test('empty state: "No signed visits yet"', async ({ page, api }) => {
    await openRecord(page, api, { visits: 'none', prescriptions: 'none' });
    await L.tab(page, 'Visits').click();
    await expect(L.visitsPanel(page)).toContainText('No signed visits yet');
  });
});

test.describe('vitals tab', () => {
  test('trend cards and the readings table (accessible alternative)', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Vitals').click();
    const bp = page.getByTestId('chart-bp');
    await expect(bp.getByRole('img')).toHaveAttribute('aria-label', /Blood pressure over 3 readings.*150\/95/);
    await expect(bp).toContainText('+12/+7 since');
    await expect(bp).toContainText('above 140 / 90');
    await expect(page.getByTestId('chart-weight')).toContainText('BMI 24.2');
    await expect(page.getByTestId('chart-pulse')).toContainText('104 bpm');
    await expect(page.getByTestId('chart-spo2-temp')).toContainText('38.4');
    const rows = L.readings(page).getByRole('row');
    await expect(rows).toHaveCount(4); // header + 3
    await expect(rows.nth(1)).toContainText('150/95');
    await expect(rows.nth(1)).toContainText('BP high');
    await expect(rows.nth(1)).toContainText('Clinic · Nina N.');
    await expect(rows.nth(3)).toContainText('Navigator · Dr. Nair');
  });

  test('one reading: no chart, just "Not enough readings"', async ({ page, api }) => {
    await openRecord(page, api, { vitalsList: [F.vitalsReading({ systolic: 120, diastolic: 80, pulse: 70, weightKg: 70, measuredAt: F.localDateTime(60) })] });
    await L.tab(page, 'Vitals').click();
    await expect(page.getByTestId('chart-bp')).toContainText('Not enough readings to show a trend');
    await expect(page.getByTestId('chart-bp').locator('circle, polyline')).toHaveCount(0); // one reading draws no chart
  });

  test('"Visit →" switches to that visit in the Visits tab, expanded', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Vitals').click();
    await L.readings(page).getByRole('button', { name: 'Visit →' }).nth(1).click();
    await expect(L.visitsPanel(page)).toBeVisible();
    await expect(L.rows(page).nth(1).getByRole('button', { name: /Collapse/ })).toBeVisible();
    await expect(L.rows(page).nth(1)).toContainText('Walk 30 minutes daily');
  });

  test('empty state', async ({ page, api }) => {
    await openRecord(page, api, { vitals: 'none' });
    await L.tab(page, 'Vitals').click();
    await expect(L.vitalsPanel(page)).toHaveCount(0);
    await expect(page.getByText('No vitals recorded yet').last()).toBeVisible();
  });
});

test.describe('error isolation', () => {
  test('a failing visits call (500) breaks only the Visits tab, with Retry', async ({ page, api }) => {
    let fail = true;
    api.override('GET', /^\/doctor\/patients\/[^/]+\/visits$/, () => (fail ? { status: 500, json: { message: 'boom' } } : undefined));
    await openRecord(page, api);
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
    await expect(L.meds(page)).toContainText('Paracetamol');
    await L.tab(page, 'Vitals').click();
    await expect(L.readings(page)).toBeVisible();
    await L.tab(page, 'Overview').click();
    await expect(page.getByLabel('Patient details')).toBeVisible();
    await L.tab(page, 'Visits').click();
    await expect(L.visitsPanel(page)).toContainText('Couldn’t load visits');
    fail = false;
    await L.visitsPanel(page).getByRole('button', { name: 'Retry' }).click();
    await expect(L.rows(page)).toHaveCount(3);
  });

  test('403 on vitals / prescriptions shows section errors and does NOT log the doctor out', async ({ page, api }) => {
    api.override('GET', /^\/clinic\/patients\/[^/]+\/vitals$/, () => ({ status: 403, json: { message: 'Forbidden' } }));
    api.override('GET', /^\/doctor\/patients\/[^/]+\/prescriptions$/, () => ({ status: 403, json: { message: 'Forbidden' } }));
    await openRecord(page, api);
    await expect(L.vitals(page)).toContainText('Couldn’t load vitals');
    await expect(L.meds(page)).toContainText('Couldn’t load prescriptions');
    await expect(L.meds(page)).not.toContainText('No active medicines'); // unknown is not "none"
    await L.tab(page, 'Vitals').click();
    await expect(page.getByText('Couldn’t load vitals').last()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/doctor/patients/${PATIENT}$`));
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
  });
});

test.describe('mobile 390px', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const tab of ['Overview', 'Visits', 'Vitals']) {
    test(`${tab}: no horizontal scroll, safety strip fully visible`, async ({ page, api }) => {
      await openRecord(page, api);
      await L.tab(page, tab).click();
      if (tab === 'Visits') await L.rows(page).first().getByRole('button', { name: /Details/ }).click();
      expect(await noHorizontalScroll(page)).toBe(true);
      for (const tile of [L.allergies(page), L.meds(page), L.vitals(page)]) {
        const box = await tile.boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        expect(box.width, 'tiles use the full width').toBeGreaterThan(300);
      }
    });
  }
  test('Overview puts clinical content before the side card', async ({ page, api }) => {
    await openRecord(page, api);
    const main = await page.locator('.prec-overview__main').boundingBox();
    const side = await page.locator('.prec-side').boundingBox();
    expect(main.y).toBeLessThan(side.y);
  });
});
