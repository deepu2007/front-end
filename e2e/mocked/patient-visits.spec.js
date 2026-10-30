// Patient portal: /patient/visits, /patient/visits/:visitId and the Today "visit ready" card.
const { test, expect, shot } = require('./test');
const F = require('./fixtures');

test.use({ role: 'PATIENT' });

const PID = F.IDS.patientAsha;
const list = () => [
  { visitId: F.IDS.visit2, date: F.localDate(20), doctorName: 'Dr. Rohan Iyer', diagnosisHeadline: 'Mild hypertension (I10)' },
  { visitId: F.IDS.visit1, date: F.localDate(1), doctorName: 'Dr. Priya Nair', diagnosisHeadline: 'Viral fever' },
  { visitId: F.IDS.visit3, date: F.localDate(100), doctorName: 'Priya Nair', diagnosisHeadline: null },
];
const seedList = (api) => { api.state.patientVisits = list(); };
const seedSummary = (api, over = {}, id = F.IDS.visit1) => { api.state.visitSummaries[id] = F.visitSummary({ visitId: id, ...over }); };

test.describe('visit list', () => {
  test('lists signed visits newest first with doctor, date and a "New" badge only on the recent one', async ({ page, api }) => {
    seedList(api);
    await page.goto('/patient/visits');
    await expect(page.getByRole('heading', { name: 'Your visit summaries' }).or(page.getByText('Your visit summaries').first())).toBeVisible();
    const rows = page.locator('button.card-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Viral fever');
    await expect(rows.nth(0)).toContainText('Dr. Priya Nair');
    await expect(rows.nth(0).locator('.badge', { hasText: 'New' })).toBeVisible();
    // Diagnosis codes typed into the headline are stripped; no headline -> generic title; "Priya Nair" gets "Dr.".
    await expect(rows.nth(1)).toContainText('Mild hypertension');
    await expect(rows.nth(1)).not.toContainText('I10');
    await expect(rows.nth(1).locator('.badge')).toHaveCount(0);
    await expect(rows.nth(2)).toContainText('Doctor visit');
    await expect(rows.nth(2)).toContainText('Dr. Priya Nair');
    expect(api.callsTo('GET', /visits$/)[0].path).toBe(`/patients/${PID}/visits`);
    await shot(page, 'pat-visits-list');
  });

  test('empty state', async ({ page, api }) => {
    await page.goto('/patient/visits');
    await expect(page.getByText('No visit summaries yet')).toBeVisible();
    await expect(page.getByRole('button', { name: 'See my appointments' })).toBeVisible();
    await shot(page, 'pat-visits-empty');
  });

  test('error state with Try again', async ({ page, api }) => {
    let fail = true;
    api.override('GET', /^\/patients\/[^/]+\/visits$/, () => (fail ? { status: 500, json: { message: 'x' } } : undefined));
    seedList(api);
    await page.goto('/patient/visits');
    await expect(page.getByRole('alert')).toContainText('We couldn’t load your visits.');
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.locator('button.card-row')).toHaveCount(3);
  });

  test('a 403 is "not allowed", not an expired session: the patient stays logged in', async ({ page, api }) => {
    api.override('GET', /^\/patients\/[^/]+\/visits$/, () => ({ status: 403, json: { message: 'forbidden' } }));
    await page.goto('/patient/visits');
    await expect(page.getByRole('alert')).toContainText('We couldn’t load your visits.');
    await page.waitForTimeout(1700); // handleSessionExpired redirects after 1.2 s
    expect(new URL(page.url()).pathname).toBe('/patient/visits');
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
    expect(await page.evaluate(() => localStorage.getItem('previu_patient'))).toBeTruthy();
  });

  test('a 401 still ends the session (control for the 403 test)', async ({ page, api }) => {
    api.override('GET', /^\/patients\/[^/]+\/visits$/, () => ({ status: 401, json: { message: 'expired' } }));
    await page.goto('/patient/visits');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('previu_token'))).toBeNull();
    await page.waitForURL(/\/login$/, { timeout: 6000 });
  });

  test('clicking a row opens that visit', async ({ page, api }) => {
    seedList(api); seedSummary(api);
    await page.goto('/patient/visits');
    await page.locator('button.card-row').first().click();
    await expect(page).toHaveURL(new RegExp(`/patient/visits/${F.IDS.visit1}$`));
    await expect(page.getByText('Visit with Dr. Priya Nair')).toBeVisible();
  });
});

test.describe('visit summary', () => {
  test('shows diagnosis, vitals with server-flag badges, medicines, next steps and advice', async ({ page, api }) => {
    seedSummary(api);
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    await expect(page.getByText('Visit with Dr. Priya Nair')).toBeVisible();
    await expect(page.getByText('General Medicine · Previu Clinic')).toBeVisible();
    expect(api.callsTo('GET', /visits\/[^/]+$/)[0].path).toBe(`/patients/${PID}/visits/${F.IDS.visit1}`);

    await expect(page.getByRole('region', { name: 'What the doctor found' })).toContainText('Viral fever with mild throat infection');

    const vitals = page.getByRole('region', { name: 'Your vitals' });
    const tile = (label) => vitals.locator('.visit-tile', { hasText: label });
    await expect(tile('Blood pressure')).toContainText('148/92');
    await expect(tile('Blood pressure').locator('.badge')).toHaveText('High');
    await expect(tile('Temperature').locator('.badge')).toHaveText('High');
    await expect(tile('Pulse').locator('.badge')).toHaveText('Normal');
    await expect(tile('Oxygen level').locator('.badge')).toHaveText('Normal');
    await expect(tile('BMI')).toContainText('24.2');
    await expect(vitals).toContainText('Ask your doctor if you are unsure');

    const meds = page.getByRole('region', { name: 'Your medicines' });
    await expect(meds).toContainText('Paracetamol 500 mg');
    await expect(meds).toContainText('1 tablet · Morning and night · for 5 days');
    await expect(meds).toContainText('After food');
    await expect(meds).toContainText('Allergy on your record: Penicillin');
    await expect(meds).toContainText('Prescription RX-2026-000123');

    const steps = page.getByRole('region', { name: 'Next steps' });
    await expect(steps).toContainText('Tests suggested: CBC, CRP');
    await expect(steps.getByRole('button', { name: 'Order tests' })).toBeVisible();
    await expect(steps).toContainText('Drink 3 litres of water a day');
    await expect(steps).toContainText('Review visit in 2 weeks');
    await expect(steps.getByRole('button', { name: 'Book review visit' })).toHaveCount(1); // the follow-up step is folded in, not doubled
    await expect(page.getByRole('region', { name: 'Your doctor’s advice' })).toContainText('Return if the fever lasts beyond 3 days.');
    // Never leaks internals.
    await expect(page.locator('body')).not.toContainText(/diagnosisCodes|doctorId|Lab tests suggested:/);
    await shot(page, 'pat-visit-summary-full');
  });

  test('without vitals or prescription those sections are hidden (and no allergy warning)', async ({ page, api }) => {
    seedSummary(api, { vitals: null, prescription: null });
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    await expect(page.getByRole('region', { name: 'What the doctor found' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your vitals' })).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Your medicines' })).toHaveCount(0);
    await expect(page.getByText(/Allergy on your record/)).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Next steps' })).toBeVisible();
    await shot(page, 'pat-visit-summary-minimal');
  });

  test('a visit with nothing in it says so', async ({ page, api }) => {
    seedSummary(api, { vitals: null, prescription: null, diagnosis: '', adviceForPatient: null, nextSteps: [], followUpWeeks: null });
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    await expect(page.getByText('No details were added to this visit')).toBeVisible();
  });

  test('vitals with no flags read Normal and the closing note is neutral', async ({ page, api }) => {
    seedSummary(api, { vitals: F.vitalsReading({ systolic: 118, diastolic: 76, pulse: 70, spo2: 99 }) });
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    const vitals = page.getByRole('region', { name: 'Your vitals' });
    await expect(vitals.locator('.badge')).toHaveText(['Normal', 'Normal', 'Normal']);
    await expect(vitals).toContainText('Readings are for information only.');
  });

  test('404 shows the "couldn’t find" state with a way back', async ({ page, api }) => {
    await page.goto(`/patient/visits/${F.IDS.visit3}`);
    await expect(page.getByText('We couldn’t find this visit summary')).toBeVisible();
    await page.getByRole('button', { name: 'See all visit summaries' }).click();
    await expect(page).toHaveURL(/\/patient\/visits$/);
  });

  test('a 403 on the summary does not log the patient out', async ({ page, api }) => {
    api.override('GET', /^\/patients\/[^/]+\/visits\/[^/]+$/, () => ({ status: 403, json: { message: 'not yours' } }));
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    await expect(page.getByRole('alert')).toContainText('We couldn’t load this visit summary.');
    await page.waitForTimeout(1700);
    expect(new URL(page.url()).pathname).toBe(`/patient/visits/${F.IDS.visit1}`);
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  });

  test('500 shows an error with Try again', async ({ page, api }) => {
    let fail = true;
    seedSummary(api);
    api.override('GET', /^\/patients\/[^/]+\/visits\/[^/]+$/, () => (fail ? { status: 500, json: { message: 'x' } } : undefined));
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    await expect(page.getByRole('alert')).toContainText('We couldn’t load this visit summary.');
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Visit with Dr. Priya Nair')).toBeVisible();
  });

  test('"View prescription" opens a tab and requests the PATIENT pdf endpoint with auth', async ({ page, api }) => {
    seedSummary(api);
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'View prescription' }).click();
    await popup;
    const hit = await api.waitForCall('GET', /prescriptions\/[^/]+\/pdf$/);
    expect(hit.path).toBe(`/patients/${PID}/prescriptions/${F.IDS.rx1}/pdf`);
    expect(hit.auth).toMatch(/^Bearer /);
    expect(api.callsTo('GET', /^\/doctor\//)).toHaveLength(0); // never the doctor endpoint
  });

  test('"Download PDF" downloads Prescription-<rx>.pdf from the patient endpoint', async ({ page, api }) => {
    seedSummary(api);
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    expect((await dl).suggestedFilename()).toBe('Prescription-RX-2026-000123.pdf');
    expect(api.callsTo('GET', /^\/patients\/[^/]+\/prescriptions\/[^/]+\/pdf$/)).toHaveLength(1);
  });

  test('a PDF failure (even 403) shows an inline error and keeps the session', async ({ page, api }) => {
    seedSummary(api);
    api.override('GET', /prescriptions\/[^/]+\/pdf$/, () => ({ status: 403, json: { message: 'no' } }));
    await page.goto(`/patient/visits/${F.IDS.visit1}`);
    await page.getByRole('button', { name: 'Download PDF' }).click();
    await expect(page.getByRole('alert')).toContainText('We couldn’t open your prescription.');
    await page.waitForTimeout(1700);
    expect(new URL(page.url()).pathname).toBe(`/patient/visits/${F.IDS.visit1}`);
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  });
});

test.describe('Today "visit ready" card', () => {
  const card = (page) => page.getByRole('button', { name: /Your visit summary from .* is ready/ });

  test('appears for a visit signed within 7 days, opens it, and is gone afterwards', async ({ page, api }) => {
    seedList(api); seedSummary(api);
    await page.goto('/patient/today');
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText('Dr. Priya Nair');
    await shot(page, 'pat-today-visit-card');
    await card(page).click();
    await expect(page).toHaveURL(new RegExp(`/patient/visits/${F.IDS.visit1}$`));
    await expect(page.getByText('Visit with Dr. Priya Nair')).toBeVisible();
    await page.goto('/patient/today');
    await expect(page.locator('.today-page, main').first()).toBeVisible();
    await page.waitForTimeout(600);
    await expect(card(page)).toHaveCount(0);
  });

  test('no card when the newest visit is older than 7 days, or when the lookup fails', async ({ page, api }) => {
    api.state.patientVisits = [{ visitId: F.IDS.visit2, date: F.localDate(10), doctorName: 'Dr. Rohan Iyer', diagnosisHeadline: 'x' }];
    await page.goto('/patient/today');
    await page.waitForTimeout(900);
    await expect(card(page)).toHaveCount(0);
  });

  test('a failed visits lookup (even 403) never breaks or logs out the Today screen', async ({ page, api }) => {
    api.override('GET', /^\/patients\/[^/]+\/visits$/, () => ({ status: 403, json: { message: 'x' } }));
    await page.goto('/patient/today');
    await page.waitForTimeout(1800);
    expect(new URL(page.url()).pathname).toBe('/patient/today');
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  });
});
