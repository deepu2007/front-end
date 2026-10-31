// Doctor's patient record: Tier 1 safety strip (allergies · active medicines · latest vitals).
// Boundaries, honest empty / loading / failed states, staleness, flags that never rely on colour.
// Data + helpers: patient-record-helpers.js.
const { test, expect } = require('./test');
const F = require('./fixtures');
const {
  openRecord, L, PATIENT, FIXED_NOW, ROUTES, signedRx, rxMap, failUntilFixed, holdRoute, atDaysAgo, seedPatientRecord,
} = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

test.describe('allergies tile: the four honest states', () => {
  for (const [label, value, text] of [
    ['null', null, 'No allergies recorded'],
    ['empty string', '', 'No allergies recorded'],
    ['whitespace only', '   \n ', 'No allergies recorded'],
  ]) {
    test(`${label} reads "No allergies recorded", not amber, not "not available"`, async ({ page, api }) => {
      await openRecord(page, api, { allergies: value });
      await expect(L.allergies(page)).toContainText(text);
      await expect(L.allergies(page)).not.toHaveClass(/consult-tile--warn/);
      await expect(L.allergies(page)).not.toContainText('not available');
      await expect(L.allergies(page)).not.toContainText('Recorded by patient');
    });
  }

  test('text is trimmed, amber and attributed to the patient', async ({ page, api }) => {
    await openRecord(page, api, { allergies: '  Penicillin, latex  ' });
    const t = L.allergies(page);
    await expect(t.locator('.consult-tile__v')).toHaveText('Penicillin, latex');
    await expect(t).toHaveClass(/consult-tile--warn/);
    await expect(t).toContainText('Recorded by patient');
    await expect(t).toHaveAttribute('role', 'note');
  });

  test('field absent: "not available — check the patient record", amber, never "none"', async ({ page, api }) => {
    await openRecord(page, api, { allergies: 'omit' });
    const t = L.allergies(page);
    await expect(t).toContainText('Allergies not available — check the patient record');
    await expect(t).toHaveClass(/consult-tile--warn/);
    await expect(t).not.toContainText('No allergies recorded');
    await expect(t).not.toContainText('Recorded by patient');
  });

  test('a failed patient lookup (500) shows the page error and never "No allergies recorded" anywhere', async ({ page, api }) => {
    // The allergies travel with the patient detail, so a failed lookup is the whole page failing: no strip at all.
    api.override('GET', ROUTES.detail, () => ({ status: 500, json: { message: 'boom' } }));
    seedPatientRecord(api);
    await page.goto(`/doctor/patients/${PATIENT}`);
    await expect(page.getByText('Could not load patient data. Please try again.')).toBeVisible();
    await expect(L.strip(page)).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('No allergies recorded');
    await expect(page.getByRole('button', { name: 'Back to patients' })).toBeVisible();
  });
});

test.describe('active medicines tile: boundaries (signed prescriptions only, local calendar days)', () => {
  const OPTS = { now: FIXED_NOW, visits: 'none' };
  const tileFor = async (page, api, rx, extra = {}) => {
    await openRecord(page, api, { ...OPTS, prescriptions: rxMap(...rx), ...extra });
    return L.meds(page);
  };

  test('a course that ends today is still active; one that ended yesterday is completed', async ({ page, api }) => {
    const t = await tileFor(page, api, [
      signedRx('rx-today', { signedDaysAgo: 5, items: [{ drugName: 'EndsToday', durationDays: 5 }] }),
      signedRx('rx-yday', { signedDaysAgo: 6, items: [{ drugName: 'EndedYesterday', durationDays: 5 }] }),
    ]);
    await expect(t).toContainText('Active medicines · 1');
    await expect(t).toContainText('EndsToday');
    await expect(t).not.toContainText('EndedYesterday');
    await expect(t).toContainText('Earliest course ends 31 Oct');
  });

  test('a missing or zero duration is unknown: never active', async ({ page, api }) => {
    const t = await tileFor(page, api, [
      signedRx('rx-nodur', { items: [{ drugName: 'NoDuration', durationDays: null }, { drugName: 'ZeroDays', durationDays: 0 }] }),
    ]);
    await expect(t).toContainText('No active medicines from Previu prescriptions');
    await expect(t).not.toContainText('NoDuration');
  });

  test('a signed prescription without signedAt cannot be dated, so it is not active', async ({ page, api }) => {
    const t = await tileFor(page, api, [signedRx('rx-nosign', { signedDaysAgo: null, items: [{ drugName: 'Undated', durationDays: 30 }] })]);
    await expect(t).toContainText('No active medicines');
  });

  test('DRAFT prescriptions never count', async ({ page, api }) => {
    const t = await tileFor(page, api, [signedRx('rx-draft', { status: 'DRAFT', items: [{ drugName: 'DraftDrug', durationDays: 30 }] })]);
    await expect(t).toContainText('No active medicines');
    await expect(t).not.toContainText('DraftDrug');
  });

  test('the same drug on two prescriptions is listed once (case-insensitive), keeping the later end', async ({ page, api }) => {
    const t = await tileFor(page, api, [
      signedRx('rx-a', { signedDaysAgo: 2, items: [{ drugName: 'Metformin', strength: '500 mg', durationDays: 10 }] }), // ends in 8 days
      signedRx('rx-b', { signedDaysAgo: 1, items: [{ drugName: 'metformin', strength: '500 mg', durationDays: 3 }] }), // ends in 2 days
    ]);
    await expect(t).toContainText('Active medicines · 1');
    await expect(t.locator('.consult-tile__v')).toHaveText('Metformin 500 mg');
    await expect(t).toContainText('Earliest course ends 8 Nov'); // the longer course wins, so 31 Oct + 8
  });

  test('at most three names then "+n"; soonest-ending first; count is the full number', async ({ page, api }) => {
    const items = ['Aa', 'Bb', 'Cc', 'Dd', 'Ee'].map((n, i) => ({ drugName: n, durationDays: 6 + i })); // signed 5 days ago: ends in 1..5 days
    const t = await tileFor(page, api, [signedRx('rx-many', { signedDaysAgo: 5, items })]);
    await expect(t).toContainText('Active medicines · 5');
    await expect(t.locator('.consult-tile__v')).toHaveText('Aa · Bb · Cc · +2');
    await expect(t).toContainText('Earliest course ends 1 Nov');
  });

  test('the empty state names what it does not know, and History still opens the Visits tab', async ({ page, api }) => {
    await openRecord(page, api, { ...OPTS, prescriptions: 'none' });
    await expect(L.meds(page)).toContainText('Only prescriptions signed in Previu are counted');
    await L.meds(page).getByRole('button', { name: 'History' }).click();
    await expect(L.visitsPanel(page)).toBeVisible();
  });

  test('loading shows a skeleton (never "No active medicines"); the answer then replaces it', async ({ page, api }) => {
    const hold = holdRoute(api, 'prescriptions', (s) => Object.values(s.prescriptions));
    await openRecord(page, api);
    await expect(L.meds(page).locator('.skeleton')).toBeVisible();
    await expect(L.meds(page)).not.toContainText('No active medicines');
    hold.release();
    await expect(L.meds(page)).toContainText('Paracetamol');
    await expect(L.meds(page).locator('.skeleton')).toHaveCount(0);
  });

  test('a failed prescriptions call is "Couldn’t load", never "none"; Retry recovers just this tile', async ({ page, api }) => {
    const f = failUntilFixed(api, 'prescriptions');
    await openRecord(page, api);
    await expect(L.meds(page)).toContainText('Couldn’t load prescriptions');
    await expect(L.meds(page)).not.toContainText('No active medicines');
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
    f.fix();
    await L.meds(page).getByRole('button', { name: 'Retry' }).click();
    await expect(L.meds(page)).toContainText('Paracetamol');
  });
});

test.describe('latest vitals tile', () => {
  const reading = (daysAgo, over = {}) => F.vitalsReading({ systolic: 120, diastolic: 80, pulse: 72, measuredAt: atDaysAgo(daysAgo, '09:15'), source: 'CLINIC', ...over });

  for (const [days, kind] of [[0, 'recent'], [29, 'recent'], [30, 'recent'], [31, 'stale']]) {
    test(`a ${days}-day-old reading is "${kind === 'recent' ? 'Latest vitals' : 'Last recorded'}"`, async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW, vitalsList: [reading(days)] });
      const t = L.vitals(page);
      if (kind === 'recent') {
        await expect(t.locator('.consult-tile__k')).toHaveText(/^Latest vitals · \d{1,2} \w{3}, 09:15$/);
        await expect(t).not.toContainText('Last recorded');
      } else {
        await expect(t.locator('.consult-tile__k')).toHaveText(/^Last recorded · \d{1,2} \w{3,4} 2026$/);
        await expect(t).not.toContainText('Latest vitals');
      }
      // The values are shown either way: a stale reading is labelled, not hidden.
      await expect(t).toContainText('BP 120/80');
    });
  }

  test('only the newest reading counts, whatever order the API answers in', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW, vitalsList: [reading(40, { systolic: 101, diastolic: 61 }), reading(2, { systolic: 133, diastolic: 83 }), reading(10, { systolic: 111, diastolic: 71 })] });
    await expect(L.vitals(page)).toContainText('BP 133/83');
    await expect(L.vitals(page)).not.toContainText('BP 101/61');
  });

  test('flag chips carry an arrow AND words, so colour is never the only signal', async ({ page, api }) => {
    const v = F.vitalsReading({ systolic: 152, diastolic: 96, pulse: 104, spo2: 91, temperatureC: 38.6, weightKg: 70, heightCm: 170, measuredAt: atDaysAgo(0, '08:00'), source: 'CLINIC' });
    await openRecord(page, api, { now: FIXED_NOW, vitalsList: [v] });
    const chips = L.vitals(page).locator('.consult-chip--flag');
    await expect(chips).toHaveCount(4);
    const want = { 'BP 152/96': ['↑', 'BP high'], 'Temp 38.6': ['↑', 'Fever'], 'Pulse 104': ['↑', 'Fast pulse'], 'SpO₂ 91%': ['↓', 'SpO₂ low'] };
    for (const [text, [arrow, words]] of Object.entries(want)) {
      const chip = chips.filter({ hasText: text });
      await expect(chip).toContainText(arrow);
      await expect(chip.locator('.sr-only')).toHaveText(` (${words})`);
      await expect(chip, 'tooltip repeats the words').toHaveAttribute('title', words);
    }
    // Unflagged measurements are plain chips: no arrow, no flag class.
    await expect(L.vitals(page).locator('.consult-chip', { hasText: /70 kg/ })).not.toHaveClass(/consult-chip--flag/);
  });

  test('a low BP is a down arrow; a normal reading has no flagged chip', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW, vitalsList: [reading(0, { systolic: 85, diastolic: 55 })] });
    await expect(L.vitals(page).locator('.consult-chip--flag')).toContainText('↓');
    await expect(L.vitals(page).locator('.consult-chip--flag .sr-only')).toHaveText(' (BP low)');
  });

  test('a normal reading has no flagged chip at all', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW, vitalsList: [reading(0)] });
    await expect(L.vitals(page).locator('.consult-chip--flag')).toHaveCount(0);
    expect((await L.vitals(page).locator('.consult-chip').allInnerTexts()).join(' ')).not.toMatch(/[↑↓]/);
  });

  test('a flag the UI does not know is still shown as text', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW, vitalsList: [{ ...reading(0), flags: ['ARRHYTHMIA_SUSPECTED'] }] });
    await expect(L.vitals(page).locator('.consult-chip--flag')).toHaveText('ARRHYTHMIA_SUSPECTED');
  });

  for (const [source, phrase] of [['CLINIC', 'Recorded at the clinic'], ['NAVIGATOR', 'Recorded by navigator'], ['PATIENT', 'Self-reported']]) {
    test(`source ${source} reads "${phrase}"`, async ({ page, api }) => {
      await openRecord(page, api, { now: FIXED_NOW, vitalsList: [reading(0, { source })] });
      await expect(L.vitals(page)).toContainText(phrase);
    });
  }

  test('an unknown source adds no source phrase (and no "undefined")', async ({ page, api }) => {
    await openRecord(page, api, { now: FIXED_NOW, vitalsList: [reading(0, { source: 'MYSTERY' })] });
    await expect(L.vitals(page)).not.toContainText('Recorded');
    await expect(L.vitals(page)).not.toContainText('undefined');
    await expect(L.vitals(page).getByRole('button', { name: /Trends/ })).toBeVisible();
  });

  test('loading: skeleton, a neutral heading, and never "No vitals recorded yet"', async ({ page, api }) => {
    const hold = holdRoute(api, 'vitals', (s) => s.vitals[PATIENT] || []);
    await openRecord(page, api);
    await expect(L.vitals(page).locator('.skeleton')).toBeVisible();
    await expect(L.vitals(page).locator('.consult-tile__k')).toHaveText('Latest vitals');
    await expect(L.vitals(page)).not.toContainText('No vitals recorded yet');
    hold.release();
    await expect(L.vitals(page)).toContainText('BP 150/95');
  });

  test('failed: "Couldn’t load vitals" with Retry, never "No vitals recorded yet"; Retry recovers', async ({ page, api }) => {
    const f = failUntilFixed(api, 'vitals');
    await openRecord(page, api);
    await expect(L.vitals(page)).toContainText('Couldn’t load vitals');
    await expect(L.vitals(page)).not.toContainText('No vitals recorded yet');
    f.fix();
    await L.vitals(page).getByRole('button', { name: 'Retry' }).click();
    await expect(L.vitals(page)).toContainText('BP 150/95');
  });

  test('empty: "No vitals recorded yet" (and no Trends link to nothing)', async ({ page, api }) => {
    await openRecord(page, api, { vitals: 'none' });
    await expect(L.vitals(page)).toContainText('No vitals recorded yet');
    await expect(L.vitals(page).getByRole('button', { name: /Trends/ })).toHaveCount(0);
  });
});

test.describe('the strip is on every tab', () => {
  test('Overview, Visits, Vitals, Health Records and an open report all keep it, with the same content', async ({ page, api }) => {
    await openRecord(page, api);
    await expect(L.meds(page)).toContainText('Paracetamol'); // all three tiles loaded before the text is taken
    await expect(L.vitals(page)).toContainText('BP 150/95');
    const before = await L.strip(page).innerText();
    for (const tab of ['Visits', 'Vitals', 'Health Records', 'Overview']) {
      await L.tab(page, tab).click();
      await expect(L.strip(page)).toBeVisible();
      expect(await L.strip(page).innerText(), `strip text on ${tab}`).toBe(before);
    }
    await L.tab(page, 'Health Records').click();
    await page.locator('.card-row[role=button]').first().click();
    await expect(page.getByRole('button', { name: /← Health Records/ })).toBeVisible();
    await expect(L.strip(page)).toBeVisible();
    await expect(L.allergies(page)).toContainText('Sulfa drugs');
  });

  test('the strip sits directly under the hero and above the orientation tiles', async ({ page, api }) => {
    await openRecord(page, api);
    const hero = await page.locator('.patient-hero').boundingBox();
    const strip = await L.strip(page).boundingBox();
    const snap = await L.snapshot(page).boundingBox();
    expect(strip.y).toBeGreaterThanOrEqual(hero.y + hero.height - 1);
    expect(snap.y).toBeGreaterThanOrEqual(strip.y + strip.height - 1);
  });
});
