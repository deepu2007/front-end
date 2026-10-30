// VitalsIntakeForm (components/VitalsIntakeForm.jsx) opened from a Waiting card.
const { test, expect, shot } = require('./test');
const F = require('./fixtures');

test.use({ role: 'HEALTH_NAVIGATOR' });

const toast = (page, text) => page.getByRole('alert').filter({ hasText: text });

async function openForm(page, name = 'Chitra Rao') {
  await page.goto('/clinic/queue');
  await page.getByRole('button', { name: `Record vitals for ${name}` }).click();
  const dlg = page.getByRole('dialog', { name: 'Record vitals' });
  await expect(dlg).toBeVisible();
  return dlg;
}

const LABELS = {
  systolic: 'Systolic BP (mmHg)', diastolic: 'Diastolic BP (mmHg)', pulse: 'Pulse (bpm)', spo2: 'SpO₂ (%)',
  temperatureC: 'Temperature (°C)', weightKg: 'Weight (kg)', heightCm: 'Height (cm)',
};

test.describe('vitals form', () => {
  test('opens focused on systolic with every field labelled, and no previous reading', async ({ page }) => {
    const dlg = await openForm(page);
    await expect(dlg.getByLabel(LABELS.systolic)).toBeFocused();
    for (const label of Object.values(LABELS)) await expect(dlg.getByLabel(label)).toBeVisible();
    await expect(dlg.getByLabel('Chief complaint')).toBeVisible();
    await expect(dlg.getByLabel('Current medicines and allergies')).toBeVisible();
    await expect(dlg).toContainText('No previous reading on file.');
    await expect(dlg).toContainText('Chitra Rao');
    await shot(page, 'nav-vitals-empty');
  });

  test('shows the previous reading from GET vitals?limit=1', async ({ page, api }) => {
    api.state.vitals[F.IDS.patientChitra] = [F.vitalsReading({ systolic: 132, diastolic: 84, pulse: 80, spo2: 98, temperatureC: 36.8, weightKg: 70, heightCm: 170, measuredAt: F.localDateTime(60 * 24 * 30) })];
    const dlg = await openForm(page);
    await expect(dlg.locator('.vitals-prev')).toContainText('Previous reading');
    await expect(dlg.locator('.vitals-prev')).toContainText('BP 132/84 · pulse 80 · SpO₂ 98% · 36.8 °C · 70 kg · 170 cm · BMI 24.2');
    const req = api.callsTo('GET', /vitals$/)[0];
    expect(req.path).toBe(`/clinic/patients/${F.IDS.patientChitra}/vitals`);
    expect(req.query.limit).toBe('1');
    await shot(page, 'nav-vitals-previous');
  });

  test('the previous-reading line degrades when the lookup fails', async ({ page, api }) => {
    api.override('GET', /^\/clinic\/patients\/[^/]+\/vitals$/, () => ({ status: 500, json: { message: 'x' } }));
    const dlg = await openForm(page);
    await expect(dlg).toContainText('Previous reading unavailable.');
    await expect(dlg.getByRole('button', { name: 'Save vitals' })).toBeEnabled();
  });

  // Contract ranges (docs/visit-workflow-contract.md, BE-2). Bounds inclusive.
  const RANGES = [
    ['systolic', 50, 260, 'Systolic BP', 'mmHg'], ['diastolic', 30, 160, 'Diastolic BP', 'mmHg'], ['pulse', 20, 250, 'Pulse', 'bpm'],
    ['spo2', 50, 100, 'SpO₂', '%'], ['temperatureC', 30, 45, 'Temperature', '°C'], ['weightKg', 1, 400, 'Weight', 'kg'], ['heightCm', 30, 250, 'Height', 'cm'],
  ];
  for (const [key, min, max, label, unit] of RANGES) {
    test(`range validation: ${key} ${min}-${max}`, async ({ page }) => {
      const dlg = await openForm(page);
      const input = dlg.getByLabel(LABELS[key]);
      const other = key === 'systolic' ? 'diastolic' : key === 'diastolic' ? 'systolic' : null;
      // BP fields need their partner to isolate the range message; give a valid, ordered partner.
      if (other) await dlg.getByLabel(LABELS[other]).fill(key === 'systolic' ? '80' : '120');
      for (const bad of [min - 1, max + 1, max * 3]) {
        await input.fill(String(bad));
        await input.blur();
        await expect(dlg.getByRole('alert').filter({ hasText: `${label} must be between ${min} and ${max} ${unit}` }), `${key}=${bad}`).toBeVisible();
        await expect(input).toHaveAttribute('aria-invalid', 'true');
      }
      for (const good of [min, max]) {
        if (key === 'systolic' && good === 50) continue; // 50 is not > the partner's 80; covered by the ordering test
        await input.fill(String(good));
        await input.blur();
        await expect(dlg.getByRole('alert').filter({ hasText: 'must be between' }), `${key}=${good} accepted`).toHaveCount(0);
      }
    });
  }

  test('systolic and diastolic go together; systolic must exceed diastolic', async ({ page, api }) => {
    const dlg = await openForm(page);
    await dlg.getByLabel(LABELS.diastolic).fill('80');
    await dlg.getByLabel(LABELS.diastolic).blur();
    await expect(dlg.getByRole('alert').filter({ hasText: 'Enter systolic BP too' })).toBeVisible();
    await dlg.getByLabel(LABELS.diastolic).fill('');
    await dlg.getByLabel(LABELS.systolic).fill('120');
    await dlg.getByLabel(LABELS.systolic).blur();
    await dlg.getByLabel(LABELS.diastolic).focus();
    await dlg.getByLabel(LABELS.diastolic).blur();
    await expect(dlg.getByRole('alert').filter({ hasText: 'Enter diastolic BP too' })).toBeVisible();
    await dlg.getByLabel(LABELS.diastolic).fill('130');
    await dlg.getByLabel(LABELS.diastolic).blur();
    await expect(dlg.getByRole('alert').filter({ hasText: 'Systolic should be higher than diastolic' })).toBeVisible();

    // Submit is blocked client-side — nothing is sent.
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg).toBeVisible();
    expect(api.callsTo('POST', /vitals$/)).toHaveLength(0);
    await shot(page, 'nav-vitals-validation');
  });

  test('every out-of-range field is reported at once on submit and nothing is posted', async ({ page, api }) => {
    const dlg = await openForm(page);
    const bad = { systolic: '300', diastolic: '10', pulse: '5', spo2: '120', temperatureC: '50', weightKg: '0', heightCm: '500' };
    for (const [k, v] of Object.entries(bad)) await dlg.getByLabel(LABELS[k]).fill(v);
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg.getByRole('alert').filter({ hasText: 'must be between' })).toHaveCount(7);
    expect(api.callsTo('POST', /vitals$/)).toHaveLength(0);
    expect(api.callsTo('PUT', /intake$/)).toHaveLength(0);
  });

  test('an empty form cannot be saved', async ({ page, api }) => {
    const dlg = await openForm(page);
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg.getByRole('alert')).toHaveText('Enter at least one vital sign or a chief complaint.');
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  test('BMI is computed live and a high BP hint appears (and a low one)', async ({ page }) => {
    const dlg = await openForm(page);
    const bmi = dlg.locator('.vitals-bmi');
    await expect(bmi).toContainText('BMI: —');
    await expect(bmi).toContainText('needs weight and height');
    await dlg.getByLabel(LABELS.weightKg).fill('70');
    await expect(bmi).toContainText('—');
    await dlg.getByLabel(LABELS.heightCm).fill('170');
    await expect(bmi).toContainText('24.2');
    await dlg.getByLabel(LABELS.weightKg).fill('95.5');
    await expect(bmi).toContainText('33');

    await expect(dlg.getByText(/Blood pressure is in the/)).toHaveCount(0);
    await dlg.getByLabel(LABELS.systolic).fill('150');
    await dlg.getByLabel(LABELS.diastolic).fill('95');
    await expect(dlg.getByRole('status').filter({ hasText: 'Blood pressure is in the high range' })).toBeVisible();
    await dlg.getByLabel(LABELS.systolic).fill('85');
    await dlg.getByLabel(LABELS.diastolic).fill('55');
    await expect(dlg.getByRole('status').filter({ hasText: 'low range' })).toBeVisible();
    await dlg.getByLabel(LABELS.systolic).fill('120');
    await dlg.getByLabel(LABELS.diastolic).fill('80');
    await expect(dlg.getByText(/Blood pressure is in the/)).toHaveCount(0);
    await dlg.getByLabel(LABELS.systolic).fill('150');
    await dlg.getByLabel(LABELS.diastolic).fill('95');
    await shot(page, 'nav-vitals-bp-high');
  });

  test('submit calls POST vitals then PUT intake with the contract bodies, then updates the board', async ({ page, api }) => {
    const dlg = await openForm(page);
    const vals = { systolic: '128', diastolic: '82', pulse: '76', spo2: '98', temperatureC: '37.2', weightKg: '70', heightCm: '170' };
    for (const [k, v] of Object.entries(vals)) await dlg.getByLabel(LABELS[k]).fill(v);
    await dlg.getByLabel('Chief complaint').fill('  Fever and sore throat  ');
    await dlg.getByLabel('Current medicines and allergies').fill('Metformin 500 mg; allergic to penicillin');
    await shot(page, 'nav-vitals-filled');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();

    const post = await api.waitForCall('POST', /vitals$/);
    expect(post.path).toBe(`/clinic/patients/${F.IDS.patientChitra}/vitals`);
    expect(post.body).toEqual({
      appointmentId: F.IDS.apptWaiting, systolic: 128, diastolic: 82, pulse: 76, spo2: 98, temperatureC: 37.2, weightKg: 70, heightCm: 170,
    });
    const put = await api.waitForCall('PUT', /intake$/);
    expect(put.path).toBe(`/clinic/visits/by-appointment/${F.IDS.apptWaiting}/intake`);
    expect(put.body).toEqual({ chiefComplaint: 'Fever and sore throat', currentMedicines: 'Metformin 500 mg; allergic to penicillin' });
    expect(post.at).toBeLessThanOrEqual(put.at);

    await expect(toast(page, 'Vitals recorded for Chitra Rao')).toBeVisible();
    await expect(dlg).toHaveCount(0);
    // The board re-reads the queue: the mock now reports vitalsRecorded for that appointment.
    const c = page.getByTestId('queue-card').filter({ hasText: 'Chitra Rao' });
    await expect(c.locator('.badge', { hasText: 'Vitals recorded' })).toBeVisible();
    await expect(c.getByRole('button', { name: /vitals for/ })).toHaveText('Record again');
    // And the BMI/flags the server computed are what a later reading shows.
    expect(api.state.vitals[F.IDS.patientChitra][0].bmi).toBe(24.2);
  });

  test('vitals only (no intake text) posts vitals and does NOT call intake', async ({ page, api }) => {
    const dlg = await openForm(page);
    await dlg.getByLabel(LABELS.pulse).fill('72');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(toast(page, 'Vitals recorded')).toBeVisible();
    expect(api.callsTo('POST', /vitals$/)[0].body).toEqual({ appointmentId: F.IDS.apptWaiting, pulse: 72 });
    expect(api.callsTo('PUT', /intake$/)).toHaveLength(0);
  });

  test('chief complaint only skips the vitals POST and just saves the intake', async ({ page, api }) => {
    const dlg = await openForm(page);
    await dlg.getByLabel('Chief complaint').fill('Headache');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(toast(page, 'Vitals recorded')).toBeVisible();
    expect(api.callsTo('POST', /vitals$/)).toHaveLength(0);
    expect(api.callsTo('PUT', /intake$/)[0].body).toEqual({ chiefComplaint: 'Headache' });
  });

  test('intake failure after vitals success warns and never re-posts the vitals', async ({ page, api }) => {
    api.override('PUT', /intake$/, () => ({ status: 500, json: { message: 'Intake store down' } }));
    const dlg = await openForm(page);
    await dlg.getByLabel(LABELS.pulse).fill('88');
    await dlg.getByLabel('Chief complaint').fill('Cough');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();

    await expect(toast(page, 'Vitals saved, but the chief complaint / medicines note could not be saved')).toBeVisible();
    await expect(dlg).toHaveCount(0);
    expect(api.callsTo('POST', /vitals$/)).toHaveLength(1);
    expect(api.callsTo('PUT', /intake$/)).toHaveLength(1);
    // The saved vitals are still reflected on the board.
    await expect(page.getByTestId('queue-card').filter({ hasText: 'Chitra Rao' }).locator('.badge', { hasText: 'Vitals recorded' })).toBeVisible();
    await shot(page, 'nav-vitals-intake-warning');
  });

  test('intake-only save that fails keeps the form open (nothing was saved, so no "vitals saved" claim)', async ({ page, api }) => {
    let fail = true;
    api.override('PUT', /intake$/, () => (fail ? { status: 409, json: { message: 'Visit already signed' } } : undefined));
    const dlg = await openForm(page);
    await dlg.getByLabel('Chief complaint').fill('Headache');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg.getByRole('alert').filter({ hasText: 'Visit already signed' })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Vitals saved' })).toHaveCount(0);
    expect(api.callsTo('POST', /vitals$/)).toHaveLength(0);
    fail = false;
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg).toHaveCount(0);
  });

  test('a failed vitals POST keeps the form open with the server message; retry succeeds', async ({ page, api }) => {
    let fail = true;
    api.override('POST', /vitals$/, () => (fail ? { status: 400, json: { message: 'pulse out of range' } } : undefined));
    const dlg = await openForm(page);
    await dlg.getByLabel(LABELS.pulse).fill('72');
    await dlg.getByLabel('Chief complaint').fill('Cough');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg.getByRole('alert').filter({ hasText: 'pulse out of range' })).toBeVisible();
    expect(api.callsTo('PUT', /intake$/)).toHaveLength(0); // intake is not attempted after a vitals failure
    await expect(dlg.getByRole('button', { name: 'Save vitals' })).toBeEnabled();
    fail = false;
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg).toHaveCount(0);
    expect(api.callsTo('POST', /vitals$/)).toHaveLength(2);
  });

  test('a 403 on vitals is "not allowed", not a session expiry', async ({ page, api }) => {
    api.override('POST', /vitals$/, () => ({ status: 403, json: { message: 'Not allowed to record vitals' } }));
    const dlg = await openForm(page);
    await dlg.getByLabel(LABELS.pulse).fill('72');
    await dlg.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dlg.getByRole('alert').filter({ hasText: 'Not allowed to record vitals' })).toBeVisible();
    await page.waitForTimeout(1600); // handleSessionExpired redirects after 1.2s
    expect(new URL(page.url()).pathname).toBe('/clinic/queue');
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  });

  test('Cancel closes without posting', async ({ page, api }) => {
    const dlg = await openForm(page);
    await dlg.getByLabel(LABELS.pulse).fill('72');
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg).toHaveCount(0);
    expect(api.calls.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });
});
