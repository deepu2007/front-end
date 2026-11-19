// Doctor's patient record: the Vitals tab — four SVG trend cards (role=img + spoken summary), the BP reference band,
// the "All readings" table with who recorded it, and "Visit →" into the Visits tab.
const { test, expect } = require('./test');
const F = require('./fixtures');
const {
  openRecord, L, FIXED_NOW, holdRoute, atDaysAgo,
} = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

const openVitals = async (page, api, o = {}, tweak) => {
  await openRecord(page, api, { now: FIXED_NOW, ...o }, tweak);
  await L.tab(page, 'Vitals').click();
  await expect(L.vitalsPanel(page)).toBeVisible();
};
const card = (page, name) => page.getByTestId(`chart-${name}`);
const reading = (daysAgo, over = {}) => F.vitalsReading({ heightCm: 170, measuredAt: atDaysAgo(daysAgo, '09:15'), source: 'CLINIC', recordedByName: 'Nina N.', ...over });
const headerCells = (page) => L.readings(page).getByRole('columnheader');

test.describe('trend cards', () => {
  test('four cards: BP, weight (+BMI), pulse, SpO₂ · Temp — each with a heading and a role=img with a spoken summary', async ({ page, api }) => {
    await openVitals(page, api);
    const titles = await page.locator('.prec-chart__title').allInnerTexts();
    expect(titles.map((t) => t.toLowerCase())).toEqual(['blood pressure', 'weight', 'pulse', 'spo₂ · temp']);
    const imgs = L.vitalsPanel(page).getByRole('img');
    await expect(imgs).toHaveCount(5); // BP, weight, pulse, SpO₂, temperature
    const labels = await imgs.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    for (const l of labels) expect(l && l.length, `aria-label "${l}"`).toBeGreaterThan(25);
    expect(labels[0]).toMatch(/^Blood pressure over 3 readings: .*152\/96.*138\/88.*150\/95\. Latest 150\/95, above 140\/90\.$/);
    expect(labels[1]).toMatch(/^Weight over 3 readings: .*84 kg.*76 kg.*70 kg\.$/);
    expect(labels[2]).toMatch(/^Pulse over 3 readings: .*104 bpm/);
    expect(labels[3]).toMatch(/^SpO₂ and temperature\. SpO₂: .*97%.*Temperature: .*38\.4 °C/);
    // The SVG itself is an image, not a list of readable shapes.
    await expect(card(page, 'bp').locator('svg').first()).toHaveAttribute('role', 'img');
    await expect(card(page, 'bp').locator('svg g').first()).toHaveAttribute('aria-hidden', 'true');
  });

  test('BP: delta since the previous reading, and the ≥140/≥90 band drawn with a dashed 90 reference and flagged points', async ({ page, api }) => {
    await openVitals(page, api);
    const bp = card(page, 'bp');
    await expect(bp.locator('.prec-chart__sum')).toContainText('150/95');
    await expect(bp.locator('.prec-chart__sum')).toContainText('+12/+7 since');
    await expect(bp.locator('.prec-chart__sum')).toContainText('↑');
    await expect(bp.locator('.prec-chart__sum .sr-only')).toHaveText(' (BP high)');
    await expect(bp.locator('.prec-chart__sum')).toHaveClass(/prec-flag/);
    await expect(bp.locator('svg rect'), 'the "high" band').toHaveCount(1);
    await expect(bp.locator('svg line'), 'the 90 diastolic reference').toHaveCount(1);
    await expect(bp.locator('svg circle[stroke="var(--red)"]'), 'sys 150/152 and dia 95/96 are above the band').toHaveCount(4);
    await expect(bp).toContainText('Shaded: above 140 / 90 is high');
    await expect(bp.locator('.prec-legend__box')).toHaveAttribute('aria-hidden', 'true');
    for (const other of ['weight', 'pulse', 'spo2-temp']) await expect(card(page, other).locator('svg rect'), `${other} has no band`).toHaveCount(0);
  });

  test('a falling BP: negative delta with a real minus sign, not red, label without "above 140/90"', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [reading(1, { systolic: 128, diastolic: 82 }), reading(30, { systolic: 150, diastolic: 95 })] });
    const bp = card(page, 'bp');
    await expect(bp.locator('.prec-chart__sum')).toContainText('−22/−13 since');
    await expect(bp.locator('.prec-chart__sum')).not.toHaveClass(/prec-flag/);
    await expect(bp.locator('.prec-chart__sum')).not.toContainText('↑');
    expect(await bp.getByRole('img').getAttribute('aria-label')).not.toContain('above 140/90');
    await expect(bp.locator('svg circle[stroke="var(--red)"]'), 'the earlier 150/95 point is still marked').toHaveCount(2);
  });

  test('weight shows BMI and the change; pulse and SpO₂/Temp show flags as an arrow plus hidden words', async ({ page, api }) => {
    await openVitals(page, api);
    await expect(card(page, 'weight').locator('.prec-chart__sum')).toContainText('70 kg · BMI 24.2 · −6 kg since');
    await expect(card(page, 'pulse').locator('.prec-chart__sum')).toContainText('104 bpm ↑');
    await expect(card(page, 'pulse').locator('.prec-chart__sum')).toContainText('+22 bpm since');
    await expect(card(page, 'pulse').locator('.prec-chart__sum .sr-only')).toHaveText(' (Fast pulse)');
    await expect(card(page, 'spo2-temp').locator('.prec-chart__sum')).toContainText('97% · 38.4 °C ↑');
    await expect(card(page, 'spo2-temp').locator('.prec-chart__sum .sr-only')).toHaveText(' (Fever)');
    await expect(card(page, 'spo2-temp').locator('svg'), 'two scales, two charts').toHaveCount(2);
  });

  test('a low SpO₂ is a down arrow with words', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [reading(1, { spo2: 90 }), reading(9, { spo2: 97 })] });
    await expect(card(page, 'spo2-temp').locator('.prec-chart__sum')).toContainText('90% ↓');
    await expect(card(page, 'spo2-temp').locator('.prec-chart__sum .sr-only')).toContainText('SpO₂ low');
  });

  test('one reading: no chart is drawn, each card says "Not enough readings to show a trend"', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [reading(3, { systolic: 120, diastolic: 80, pulse: 70, weightKg: 70, spo2: 98, temperatureC: 36.8 })] });
    for (const name of ['bp', 'weight', 'pulse', 'spo2-temp']) await expect(card(page, name)).toContainText('Not enough readings to show a trend');
    // One reading is a value, not a trend (VitalsTab): no line, no dot, no chart image, no date axis.
    for (const name of ['bp', 'weight', 'pulse', 'spo2-temp']) {
      await expect(card(page, name).locator('svg polyline, svg circle')).toHaveCount(0);
      await expect(card(page, name).getByRole('img')).toHaveCount(0);
      await expect(card(page, name).locator('.prec-chart__axis')).toHaveCount(0);
    }
    await expect(card(page, 'bp').locator('.prec-chart__sum')).not.toContainText('since');
  });

  test('two readings are enough for a line and no "not enough" note', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [reading(1, { weightKg: 70 }), reading(20, { weightKg: 72 })] });
    await expect(card(page, 'weight')).not.toContainText('Not enough readings');
    await expect(card(page, 'weight').locator('svg polyline')).toHaveCount(1);
  });

  test('a measurement the patient never had says so instead of drawing nothing', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [F.vitalsReading({ weightKg: 70, measuredAt: atDaysAgo(2), source: 'CLINIC' })] });
    await expect(card(page, 'bp')).toContainText('No blood pressure recorded.');
    await expect(card(page, 'pulse')).toContainText('Nothing recorded.');
    await expect(card(page, 'spo2-temp')).toContainText('Nothing recorded.');
    await expect(card(page, 'weight')).toContainText('70 kg');
    // The one reading has a single weight, and a single reading draws no chart, so there is no image at all.
    await expect(L.vitalsPanel(page).getByRole('img'), 'a single reading is not drawn as a chart').toHaveCount(0);
  });

  test('at most 12 points are plotted, while the table lists all readings', async ({ page, api }) => {
    const many = Array.from({ length: 15 }, (_, i) => reading(i * 2 + 1, { systolic: 120 + i, diastolic: 80, pulse: 70 + i, weightKg: 70 }));
    await openVitals(page, api, { vitalsList: many });
    expect(await card(page, 'bp').getByRole('img').getAttribute('aria-label')).toMatch(/^Blood pressure over 12 readings/);
    await expect(card(page, 'bp').locator('svg circle')).toHaveCount(24); // 12 systolic + 12 diastolic
    await expect(L.readings(page).getByRole('row')).toHaveCount(16); // header + 15
  });

  test('loading shows labelled skeletons, never "No vitals recorded yet"', async ({ page, api }) => {
    const hold = holdRoute(api, 'vitals', (s) => s.vitals[F.IDS.patientChitra] || []);
    await openRecord(page, api);
    await L.tab(page, 'Vitals').click();
    const busy = page.getByLabel('Loading vitals');
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('.prec-skeleton-chart')).toHaveCount(4);
    await expect(page.locator('body')).not.toContainText('No vitals recorded yet');
    hold.release();
    await expect(L.vitalsPanel(page)).toBeVisible();
  });

  test('no vitals at all: one empty state (no empty charts, no table)', async ({ page, api }) => {
    await openRecord(page, api, { vitals: 'none' });
    await L.tab(page, 'Vitals').click();
    await expect(page.locator('.prec-empty .empty-title')).toHaveText('No vitals recorded yet');
    await expect(L.vitalsPanel(page)).toHaveCount(0);
    await expect(L.readings(page)).toHaveCount(0);
  });
});

test.describe('"All readings" table', () => {
  test('a real table: labelled columns, newest first even if the API answers oldest first', async ({ page, api }) => {
    const list = [reading(60, { systolic: 111, diastolic: 71 }), reading(2, { systolic: 133, diastolic: 83 }), reading(20, { systolic: 122, diastolic: 78 })];
    await openVitals(page, api, { vitalsList: list });
    await expect(headerCells(page)).toHaveText(['Date', 'BP', 'Pulse', 'SpO₂', 'Temp', 'Weight · BMI', 'Flags', 'By', 'Visit']);
    const bps = await L.readings(page).getByRole('row').evaluateAll((rows) => rows.slice(1).map((r) => r.querySelector('[data-label=BP]').textContent.replace(/\s+/g, ' ').trim()));
    expect(bps).toEqual(['133/83', '122/78', '111/71']);
    await expect(L.readings(page).getByRole('heading', { name: 'All readings' })).toBeVisible();
  });

  test('every cell carries what the doctor needs: date + time, flags in words, weight and BMI, who measured', async ({ page, api }) => {
    await openVitals(page, api);
    const r1 = L.readings(page).getByRole('row').nth(1);
    await expect(r1.locator('[data-label=Date]')).toContainText(/30 Oct 2026\s*12:00/);
    await expect(r1.locator('[data-label=BP]')).toContainText('150/95');
    await expect(r1.locator('[data-label=BP]')).toContainText('↑');
    await expect(r1.locator('[data-label=BP] .sr-only')).toHaveText(' (BP high)');
    await expect(r1.locator('[data-label=Pulse] .sr-only')).toHaveText(' (Fast pulse)');
    await expect(r1.locator('[data-label=Temp] .sr-only')).toHaveText(' (Fever)');
    await expect(r1.locator('[data-label="SpO₂"]')).toHaveText('97%');
    await expect(r1.locator('[data-label="Weight · BMI"]')).toHaveText('70 kg · 24.2');
    await expect(r1.locator('[data-label=Flags] .consult-chip--flag')).toHaveText(['BP high', 'Fever', 'Fast pulse']);
    await expect(r1.locator('[data-label=By]')).toHaveText('Clinic · Nina N.');
    const r2 = L.readings(page).getByRole('row').nth(2);
    await expect(r2.locator('[data-label=Flags]')).toHaveText('—'); // 138/88 is not flagged
    await expect(r2.locator('[data-label=Temp] .sr-only')).toHaveCount(0);
  });

  test('flagged cells are red AND carry an arrow and words (colour is never the only cue)', async ({ page, api }) => {
    await openVitals(page, api);
    const flagged = L.readings(page).locator('td.prec-flag');
    expect(await flagged.count()).toBeGreaterThan(0);
    for (const td of await flagged.all()) {
      const text = await td.textContent();
      expect(text, `flagged cell "${text}"`).toMatch(/[↑↓]/);
      expect(await td.locator('.sr-only').count(), `words in "${text}"`).toBe(1);
    }
  });

  test('"By" reads source + recorder; self-reported and unknown sources are explicit', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [
      reading(1, { source: 'PATIENT', recordedByName: null }),
      reading(2, { source: 'NAVIGATOR', recordedByName: 'Dr. Nair' }),
      reading(3, { source: 'MYSTERY', recordedByName: null }),
      reading(4, { source: 'CLINIC', recordedByName: 'Nina N.' }),
    ] });
    const by = await L.readings(page).getByRole('row').evaluateAll((rows) => rows.slice(1).map((r) => r.querySelector('[data-label=By]').textContent.trim()));
    expect(by).toEqual(['Self-reported', 'Navigator · Dr. Nair', '—', 'Clinic · Nina N.']);
  });

  test('a flag the UI does not know is shown as raw text in the Flags column', async ({ page, api }) => {
    await openVitals(page, api, { vitalsList: [{ ...reading(1), flags: ['ARRHYTHMIA_SUSPECTED'] }] });
    await expect(L.readings(page).locator('[data-label=Flags]')).toContainText('ARRHYTHMIA_SUSPECTED');
  });
});

test.describe('"Visit →"', () => {
  const visitLinks = (page) => L.readings(page).getByRole('button', { name: 'Visit →' });
  const expandedRows = (page) => L.rows(page).filter({ has: page.locator('button[aria-expanded="true"]') });

  test('a reading tied to a visit (by visitId, or by appointmentId) has the link; others do not', async ({ page, api }) => {
    await openVitals(page, api, {}, (s) => {
      s.vitals[F.IDS.patientChitra].push(F.vitalsReading({ systolic: 118, diastolic: 76, measuredAt: atDaysAgo(300), source: 'PATIENT' })); // belongs to no visit
    });
    await expect(visitLinks(page)).toHaveCount(3);
    const rows = L.readings(page).getByRole('row');
    await expect(rows.nth(4).getByRole('button')).toHaveCount(0);
  });

  for (const [index, name, text] of [[0, 'visitId', 'Viral fever'], [1, 'visitId', 'Type 2 diabetes'], [2, 'appointmentId only', 'Hypertension']]) {
    test(`reading ${index + 1} (${name}) opens "${text}" expanded, alone, and focuses its title`, async ({ page, api }) => {
      await openVitals(page, api);
      await visitLinks(page).nth(index).click();
      await expect(L.tab(page, 'Visits')).toHaveClass(/active/);
      await expect(expandedRows(page)).toHaveCount(1);
      const target = expandedRows(page).first();
      await expect(target).toContainText(text);
      await expect(target.getByRole('button', { name: /Collapse/ })).toHaveAttribute('aria-expanded', 'true');
      await expect(target).toContainText('Advice given');
      await expect(target.locator('h3')).toBeFocused();
      await expect(L.strip(page)).toBeVisible();
    });
  }

  test('DOCUMENTED: expansion is not remembered across tab switches; each link opens exactly its own visit', async ({ page, api }) => {
    await openVitals(page, api);
    await visitLinks(page).nth(0).click();
    await expect(expandedRows(page)).toHaveCount(1);
    await L.tab(page, 'Vitals').click();
    await visitLinks(page).nth(1).click();
    await expect(expandedRows(page)).toHaveCount(1);
    await expect(expandedRows(page).first()).toContainText('Type 2 diabetes');
  });

  test('the link clears a search that would hide its visit', async ({ page, api }) => {
    await openVitals(page, api);
    await L.tab(page, 'Visits').click();
    await page.getByLabel('Search diagnosis or medicine').fill('hypertension');
    await expect(L.rows(page)).toHaveCount(1);
    await L.tab(page, 'Vitals').click();
    await visitLinks(page).nth(0).click(); // Viral fever, which the old search hid
    await expect(page.getByLabel('Search diagnosis or medicine')).toHaveValue('');
    await expect(expandedRows(page).first()).toContainText('Viral fever');
  });

  test('when visits cannot be loaded there are no dead "Visit →" links', async ({ page, api }) => {
    api.override('GET', /^\/doctor\/patients\/[^/]+\/visits$/, () => ({ status: 500, json: { message: 'boom' } }));
    await openVitals(page, api);
    await expect(L.readings(page)).toBeVisible();
    await expect(visitLinks(page)).toHaveCount(0);
  });

  test('the table link is a button with an accessible name per row', async ({ page, api }) => {
    await openVitals(page, api);
    const names = await visitLinks(page).evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.textContent).trim()));
    expect(names.every((n) => n.length > 0)).toBe(true);
  });
});
