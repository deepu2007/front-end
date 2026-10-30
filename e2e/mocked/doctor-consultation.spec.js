// Doctor appointment page: ConsultationPanel (components/doctor/ConsultationPanel.jsx).
const { test, expect, shot } = require('./test');
const F = require('./fixtures');

test.use({ role: 'DOCTOR' });

const APPT = F.IDS.apptWaiting;
const PATIENT = F.IDS.patientChitra;

/** Seed the world for one appointment and open its page. */
async function openAppointment(page, api, { status = 'IN_CONSULTATION', vitals = true, notes } = {}) {
  api.state.queue = [F.queueEntry({
    appointmentId: APPT, patientId: PATIENT, patientName: 'Chitra Rao', status, token: 'A02', arrivedAt: F.localDateTime(25),
    consultationStartedAt: status === 'IN_CONSULTATION' ? F.localDateTime(2) : null, reason: 'Fever since two days',
  })];
  api.state.appointments[APPT] = F.appointment({ status });
  if (vitals) api.state.vitals[PATIENT] = [F.vitalsReading({ systolic: 150, diastolic: 95, pulse: 104, temperatureC: 38.4, spo2: 97, weightKg: 70, heightCm: 170, measuredAt: F.localDateTime(20) })];
  if (notes) api.state.notes = notes;
  await page.goto(`/doctor/appointments/${APPT}`);
}
const panel = (page) => page.getByTestId('consultation-panel');
const dx = (page) => page.getByLabel('Diagnosis (required to sign)');
const saveStatus = (page) => panel(page).getByRole('status').filter({ hasText: /Saved|Saving|Unsaved|Not saved/ });
const visitPuts = (api) => api.callsTo('PUT', /^\/doctor\/visits\/[^/]+$/);

test.describe('opening the consultation', () => {
  test('an IN_CONSULTATION appointment opens straight into the panel with intake, vitals and allergies', async ({ page, api }) => {
    await openAppointment(page, api);
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).getByText('Chief complaint')).toBeVisible();
    await expect(panel(page).locator('.field-text', { hasText: 'Fever since two days' })).toBeVisible();
    await expect(panel(page)).toContainText('BP 150/95 mmHg');
    await expect(panel(page).locator('.badge', { hasText: 'BP high' })).toBeVisible();
    await expect(panel(page).locator('.badge', { hasText: 'Fever' })).toBeVisible();
    // Allergies come from the top-level `allergies` of GET /doctor/patients/{id}.
    await expect(panel(page).getByRole('note').first()).toContainText('Allergies: Sulfa drugs');
    await expect(panel(page).locator('.badge', { hasText: 'Draft' }).first()).toBeVisible();
    expect(api.callsTo('POST', /^\/doctor\/visits$/)[0].body).toEqual({ appointmentId: APPT });
    await shot(page, 'doc-consult-open');
  });

  test('an ARRIVED appointment shows "Call in & start consultation", which starts then opens the visit', async ({ page, api }) => {
    await openAppointment(page, api, { status: 'ARRIVED' });
    const gate = page.getByTestId('consultation-gate');
    await expect(gate).toContainText('This patient has checked in and is waiting.');
    await shot(page, 'doc-consult-arrived-gate');
    await gate.getByRole('button', { name: 'Call in & start consultation' }).click();
    await expect(panel(page)).toBeVisible();
    const start = await api.waitForCall('POST', /start-consultation$/);
    const ensure = await api.waitForCall('POST', /^\/doctor\/visits$/);
    expect(start.at).toBeLessThanOrEqual(ensure.at);
    await expect(page.locator('.page-actions .badge')).toHaveText('In consultation');
  });

  test('a COMPLETED appointment shows "Open visit summary" and opens the signed visit read-only', async ({ page, api }) => {
    api.state.visits.vSigned = F.visit({ id: 'vSigned', appointmentId: APPT, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Viral fever', adviceForPatient: 'Rest', signedAt: F.localDateTime(60) });
    api.state.prescriptions.rxSigned = F.prescription({ id: 'rxSigned', visitId: 'vSigned', status: 'SIGNED', rxNumber: 'RX-2026-000077', signedAt: F.localDateTime(60), items: [{ id: 'i1', position: 0, drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }] });
    await openAppointment(page, api, { status: 'COMPLETED' });
    const gate = page.getByTestId('consultation-gate');
    await expect(gate).toContainText('This visit is completed.');
    await gate.getByRole('button', { name: 'Open visit summary' }).click();
    await expect(panel(page).locator('.alert-success')).toContainText('This visit is now read-only');
    await expect(dx(page)).toBeDisabled();
    await expect(dx(page)).toHaveValue('Viral fever');
    await expect(panel(page).getByRole('button', { name: /Sign & complete visit/ })).toHaveCount(0);
    await expect(panel(page)).toContainText('RX-2026-000077');
    await shot(page, 'doc-consult-completed-readonly');
  });

  test('a CANCELLED or NO_SHOW appointment offers no consultation', async ({ page, api }) => {
    await openAppointment(page, api, { status: 'NO_SHOW' });
    await expect(page.locator('.page-title')).toBeVisible();
    await expect(page.getByTestId('consultation-gate')).toHaveCount(0);
    await expect(panel(page)).toHaveCount(0);
  });

  test('a 403 opening the visit (someone else\'s appointment) says so, offers Retry and does not log the doctor out', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/visits$/, () => ({ status: 403, json: { message: 'forbidden' } }));
    await openAppointment(page, api);
    await expect(page.getByText('This appointment belongs to another doctor.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await page.waitForTimeout(1600);
    expect(new URL(page.url()).pathname).toBe(`/doctor/appointments/${APPT}`);
  });
});

test.describe('draft autosave', () => {
  test('typing debounces to ONE PUT with the edited body, then shows Saved', async ({ page, api }) => {
    await openAppointment(page, api);
    await expect(saveStatus(page)).toHaveText('Saved');
    await dx(page).pressSequentially('Viral fever', { delay: 60 });
    await expect(saveStatus(page)).toHaveText('Unsaved changes');
    const put = await api.waitForCall('PUT', /^\/doctor\/visits\/[^/]+$/);
    expect(put.body).toEqual({ diagnosisText: 'Viral fever', diagnosisCodes: [], adviceForPatient: '', followUpWeeks: null, nextSteps: [] });
    await expect(saveStatus(page)).toHaveText(/^Saved \d{1,2}:\d{2}/);
    expect(visitPuts(api)).toHaveLength(1); // 11 keystrokes, one request
    // What was PUT is what the server now holds.
    expect(Object.values(api.state.visits)[0].diagnosisText).toBe('Viral fever');
    await shot(page, 'doc-consult-saved');
  });

  test('all fields travel: codes, advice, follow-up, steps', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Type 2 diabetes');
    await page.getByLabel('Diagnosis codes (optional)').fill('E11.9, I10, e11.9');
    await page.getByLabel(/Advice for the patient/).fill('Walk 30 minutes daily');
    await page.getByLabel('Follow-up').selectOption('4');
    await page.getByRole('button', { name: '+ Add next step' }).click();
    await page.getByLabel('Next step 1', { exact: true }).fill('Start a food diary');
    await page.getByLabel('Priority for step 1').selectOption('ROUTINE');
    await page.getByLabel('Due date for step 1').fill('2026-11-20');
    await expect(saveStatus(page)).toHaveText(/^Saved \d/);
    expect(visitPuts(api).at(-1).body).toEqual({
      diagnosisText: 'Type 2 diabetes', diagnosisCodes: ['E11.9', 'I10'], adviceForPatient: 'Walk 30 minutes daily', followUpWeeks: 4,
      nextSteps: [{ description: 'Start a food diary', priority: 'ROUTINE', dueDate: '2026-11-20' }],
    });
  });

  test('a failed save shows "Not saved" + Retry; Retry saves the same edit', async ({ page, api }) => {
    await openAppointment(page, api);
    let fail = true;
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, () => (fail ? { status: 500, json: { message: 'db down' } } : undefined));
    await dx(page).fill('Migraine');
    await expect(panel(page).locator('.badge', { hasText: 'Not saved' })).toBeVisible();
    await expect(panel(page).getByRole('button', { name: 'Retry' })).toBeVisible();
    await shot(page, 'doc-consult-not-saved');
    fail = false;
    await panel(page).getByRole('button', { name: 'Retry' }).click();
    await expect(saveStatus(page)).toHaveText(/^Saved \d/);
    expect(visitPuts(api).at(-1).body.diagnosisText).toBe('Migraine');
    expect(Object.values(api.state.visits)[0].diagnosisText).toBe('Migraine');
  });
});

test.describe('next steps, advice and notes', () => {
  test('next-step priority is limited to MEDIUM / LOW / ROUTINE', async ({ page, api }) => {
    await openAppointment(page, api);
    await page.getByRole('button', { name: '+ Add next step' }).click();
    const sel = page.getByLabel('Priority for step 1');
    expect(await sel.locator('option').evaluateAll((o) => o.map((x) => [x.value, x.textContent]))).toEqual([['MEDIUM', 'Medium'], ['LOW', 'Low'], ['ROUTINE', 'Routine']]);
    await expect(sel).toHaveValue('MEDIUM');
  });

  test('lab-suggestion picker adds a step with the "Lab tests suggested:" prefix', async ({ page, api }) => {
    await openAppointment(page, api);
    await page.getByRole('button', { name: /HbA1c · Retest/ }).click();
    await page.getByRole('button', { name: 'Suggest tests' }).click();
    const step = page.getByLabel('Next step 1', { exact: true });
    await expect(step).toHaveValue(/^Lab tests suggested: HbA1c\./);
    await expect(panel(page)).toContainText('Lab-test suggestion — the patient gets a one-tap order link.');
    await expect(page.getByLabel('Priority for step 1')).toHaveValue('MEDIUM');
    await expect(saveStatus(page)).toHaveText(/^Saved \d/);
    const sent = visitPuts(api).at(-1).body.nextSteps[0];
    expect(sent.description.startsWith('Lab tests suggested:')).toBe(true);
    expect(sent.priority).toBe('MEDIUM');
    expect(sent.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await shot(page, 'doc-consult-lab-suggestion');
  });

  test('"Suggest tests" stays disabled until a marker or panel is chosen', async ({ page, api }) => {
    await openAppointment(page, api);
    await expect(page.getByRole('button', { name: 'Suggest tests' })).toBeDisabled();
    await page.getByRole('button', { name: /LDL cholesterol/ }).click();
    await expect(page.getByRole('button', { name: 'Suggest tests' })).toBeEnabled();
  });

  test('advice and next steps are labelled "Visible to patient"; private notes "Never shown to the patient"', async ({ page, api }) => {
    await openAppointment(page, api);
    await expect(page.getByLabel(/Advice for the patient/)).toBeVisible();
    await expect(page.locator('label[for="visit-advice"] .badge')).toHaveText('Visible to patient');
    await expect(panel(page).locator('.card-title', { hasText: 'Next steps' }).locator('.badge')).toHaveText('Visible to patient');
    await expect(panel(page).locator('.card-title', { hasText: 'Private notes' }).locator('.badge')).toHaveText('Never shown to the patient');
  });

  test('a private note posts to /doctor/notes and is never part of the visit PUT', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await expect(saveStatus(page)).toHaveText(/^Saved \d/);
    await page.getByLabel('Add a private note').fill('Patient seemed anxious; consider thyroid panel');
    await page.getByRole('button', { name: 'Save note' }).click();
    const post = await api.waitForCall('POST', /^\/doctor\/notes$/);
    expect(post.body.patientId).toBe(PATIENT);
    expect(post.body.doctorEmail).toBe('priya.nair@previu.test');
    expect(post.body.content).toMatch(/^Visit \d{1,2} \w{3} \d{4}: Patient seemed anxious; consider thyroid panel$/);
    await expect(page.getByRole('alert').filter({ hasText: 'Private note saved' })).toBeVisible();
    await expect(panel(page).locator('.field-text', { hasText: 'Patient seemed anxious; consider thyroid panel' })).toBeVisible();
    await expect(page.getByLabel('Add a private note')).toHaveValue('');
    // Nothing the visit endpoint ever received mentions the note.
    for (const c of api.calls.filter((x) => /\/doctor\/(visits|prescriptions)/.test(x.path))) {
      expect(JSON.stringify(c.body || {})).not.toContain('anxious');
    }
    await page.waitForTimeout(1300);
    expect(visitPuts(api).every((c) => !JSON.stringify(c.body).includes('anxious'))).toBe(true);
  });

  test('Save note is disabled while the note is blank', async ({ page, api }) => {
    await openAppointment(page, api);
    await expect(page.getByRole('button', { name: 'Save note' })).toBeDisabled();
  });
});

test.describe('sign & complete', () => {
  const addMed = async (page, search = 'para', pick = /Paracetamol 500 mg/) => {
    await page.getByRole('combobox', { name: 'Add a medicine' }).fill(search);
    await page.getByRole('option', { name: pick }).click();
  };
  const signButton = (page) => page.getByRole('button', { name: 'Sign & complete visit' });
  const dialog = (page) => page.getByRole('dialog', { name: 'Sign & complete this visit?' });

  test('without a diagnosis: warning toast, hint, no dialog', async ({ page, api }) => {
    await openAppointment(page, api);
    await expect(panel(page)).toContainText('Add a diagnosis to enable signing.');
    await signButton(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Add a diagnosis before signing' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
  });

  test('confirmation dialog: focus on confirm, Tab is trapped, Esc keeps editing', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await signButton(page).click();
    const dlg = dialog(page);
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Viral fever');
    await expect(dlg).toContainText('Your private notes stay private.');
    await expect(dlg.getByRole('button', { name: 'Sign & complete' })).toBeFocused();
    await shot(page, 'doc-sign-dialog');
    // Focus stays inside for many Tabs, both directions.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Shift+Tab');
      expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(signButton(page)).toBeFocused(); // focus returns to what opened it
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
    // "Keep editing" also closes it.
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test('call order: save draft -> save prescription -> sign prescription -> sign visit; then everything is read-only', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await page.getByLabel(/Advice for the patient/).fill('Rest and fluids');
    await addMed(page);
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Sign & complete' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    const seq = api.calls
      .filter((c) => c.method !== 'GET' && !/\/doctor\/notes/.test(c.path))
      .map((c) => `${c.method} ${c.path.replace(/\/(visit|rx)-\d+/g, '/$1').replace(/\/[0-9a-f-]{36}/g, '/:id')}`);
    const iPutVisit = seq.lastIndexOf('PUT /doctor/visits/visit');
    const iCreateRx = seq.indexOf('POST /doctor/prescriptions');
    const iSignRx = seq.indexOf('POST /doctor/prescriptions/rx/sign');
    const iSignVisit = seq.indexOf('POST /doctor/visits/visit/sign');
    expect([iPutVisit, iCreateRx, iSignRx, iSignVisit].every((i) => i >= 0), seq.join('\n')).toBe(true);
    expect(iPutVisit).toBeLessThan(iCreateRx);
    expect(iCreateRx).toBeLessThan(iSignRx);
    expect(iSignRx).toBeLessThan(iSignVisit);
    expect(seq.filter((s) => /\/sign$/.test(s))).toHaveLength(2);

    // The final draft PUT is what got signed.
    const v = Object.values(api.state.visits)[0];
    expect(v.status).toBe('SIGNED');
    expect(v.diagnosisText).toBe('Viral fever');
    const rx = Object.values(api.state.prescriptions)[0];
    expect(rx.status).toBe('SIGNED');
    expect(rx.advice).toBe('Rest and fluids');
    expect(rx.diagnosisText).toBe('Viral fever');

    // Read-only after success.
    await expect(panel(page).locator('.badge', { hasText: 'Signed' }).first()).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(dx(page)).toBeDisabled();
    await expect(page.getByLabel(/Advice for the patient/)).toBeDisabled();
    await expect(page.getByLabel('Follow-up')).toBeDisabled();
    await expect(signButton(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: '+ Add next step' })).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Add a medicine' })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Medicine 1 name' })).toHaveCount(0);
    await expect(page.getByTestId('prescription-builder')).toContainText('RX-2026-000001');
    await expect(page.getByTestId('prescription-builder').getByRole('button', { name: 'Save draft' })).toHaveCount(0);
    await expect(page.locator('.page-actions .badge')).toHaveText('Completed');
    await expect(panel(page).getByText(/This visit is now read-only/)).toBeVisible();
    await shot(page, 'doc-consult-signed');
  });

  test('a visit without a prescription can be signed (visit sign only)', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Common cold');
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    expect(api.callsTo('POST', /prescriptions/)).toHaveLength(0);
    expect(api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)).toHaveLength(1);
  });

  test('partial failure: prescription signed, visit sign fails -> clear message, retry completes', async ({ page, api }) => {
    let fail = true;
    api.override('POST', /^\/doctor\/visits\/[^/]+\/sign$/, () => (fail ? { status: 500, json: { message: 'sign failed' } } : undefined));
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await addMed(page);
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Sign & complete' }).click();

    const alert = dialog(page).getByRole('alert');
    await expect(alert).toContainText('1 prescription was signed. The visit could not be signed.');
    await expect(alert).toContainText('The signed prescription(s) are final; try signing again.');
    await expect(dialog(page).getByRole('button', { name: 'Try again' })).toBeEnabled();
    await shot(page, 'doc-sign-partial-failure');
    expect(Object.values(api.state.visits)[0].status).toBe('DRAFT');
    expect(Object.values(api.state.prescriptions)[0].status).toBe('SIGNED');

    fail = false;
    await dialog(page).getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    expect(Object.values(api.state.visits)[0].status).toBe('SIGNED');
    expect(Object.values(api.state.prescriptions)).toHaveLength(1); // no second prescription was created
  });

  test('prescription sign failure: the visit is NOT signed and the message says so', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/[^/]+\/sign$/, () => ({ status: 500, json: { message: 'rx sign failed' } }));
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await addMed(page);
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(dialog(page).getByRole('alert')).toContainText('A prescription could not be signed, so the visit was not signed.');
    expect(api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)).toHaveLength(0);
    expect(Object.values(api.state.visits)[0].status).toBe('DRAFT');
    await expect(dx(page)).toBeEnabled();
  });

  test('a failed draft save blocks signing with an explanation and signs nothing', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await expect(saveStatus(page)).toHaveText(/^Saved \d/);
    await dx(page).fill('Viral fever with cough');
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, () => ({ status: 500, json: { message: 'db down' } }));
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(dialog(page).getByRole('alert')).toContainText('Your latest edits could not be saved, so nothing was signed.');
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
  });

  test('an invalid medicine row blocks signing before any call is made', async ({ page, api }) => {
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await addMed(page);
    await page.getByLabel('Medicine 1 custom frequency').fill('abc');
    await signButton(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Fix the highlighted medicine rows' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
  });

  test('an allergy / duplicate warning does not block signing', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/check$/, () => ({ status: 200, json: { allergyConflicts: [{ drug: 'Paracetamol', allergy: 'Sulfa drugs' }], duplicates: [] } }));
    await openAppointment(page, api);
    await dx(page).fill('Viral fever');
    await addMed(page);
    await expect(page.getByRole('status').filter({ hasText: 'Check before you sign' })).toBeVisible();
    await signButton(page).click();
    await dialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
  });
});
