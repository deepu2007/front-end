// Doctor appointment page (v2): the consultation flow end to end — opening it, autosave, advice /
// instructions / private notes, and sign & complete. Ported from the v1 single-column panel; every
// test keeps the behaviour it protected, with selectors moved to the v2 layout (header + glance
// strip + four steps). New v2-only behaviour lives in doctor-consultation-v2-*.spec.js.
const { test, expect, shot } = require('./test');
const F = require('./fixtures');
const {
  APPT, PATIENT, openConsult, L, visitPuts, saved, addMed, gotoStep, openSignDialog,
} = require('./consult-helpers');

test.use({ role: 'DOCTOR' });

test.describe('opening the consultation', () => {
  test('an IN_CONSULTATION appointment opens straight into the panel with intake, vitals and allergies', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.panel(page)).toBeVisible();
    // Intake: the chief complaint is the Reason tile, vitals + flags are a tile, allergies are a tile.
    await expect(L.tile(page, 'reason')).toContainText('Fever since two days');
    await expect(L.tile(page, 'vitals')).toContainText('Vitals today');
    await expect(L.tile(page, 'vitals')).toContainText('BP 150/95');
    await expect(L.tile(page, 'vitals')).toContainText('BP high'); // the flag in words, not just colour
    await expect(L.tile(page, 'vitals')).toContainText('Fever');
    await expect(L.tile(page, 'allergies')).toContainText('Sulfa drugs');
    await expect(L.badge(page)).toContainText('In consultation');
    await expect(L.save(page)).toContainText('Saved');
    expect(api.callsTo('POST', /^\/doctor\/visits$/)[0].body).toEqual({ appointmentId: APPT });
    await shot(page, 'doc-consult-open');
  });

  test('an ARRIVED appointment shows "Call in & start consultation", which starts then opens the visit', async ({ page, api }) => {
    await openConsult(page, api, { status: 'ARRIVED', wait: false });
    const gate = page.getByTestId('consultation-gate');
    await expect(gate).toContainText('This patient has checked in and is waiting.');
    await shot(page, 'doc-consult-arrived-gate');
    await gate.getByRole('button', { name: 'Call in & start consultation' }).click();
    await expect(L.panel(page)).toBeVisible();
    const start = await api.waitForCall('POST', /start-consultation$/);
    const ensure = await api.waitForCall('POST', /^\/doctor\/visits$/);
    expect(start.at).toBeLessThanOrEqual(ensure.at);
    await expect(L.badge(page)).toContainText('In consultation');
  });

  test('a COMPLETED appointment shows "Open visit summary" and opens the signed visit read-only', async ({ page, api }) => {
    api.state.visits.vSigned = F.visit({ id: 'vSigned', appointmentId: APPT, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Viral fever', adviceForPatient: 'Rest', signedAt: F.localDateTime(60) });
    api.state.prescriptions.rxSigned = F.prescription({ id: 'rxSigned', visitId: 'vSigned', status: 'SIGNED', rxNumber: 'RX-2026-000077', signedAt: F.localDateTime(60), items: [{ id: 'i1', position: 0, drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }] });
    await openConsult(page, api, { status: 'COMPLETED', wait: false });
    const gate = page.getByTestId('consultation-gate');
    await expect(gate).toContainText('This visit is completed.');
    await gate.getByRole('button', { name: 'Open visit summary' }).click();
    await expect(L.panel(page).locator('.alert-success')).toContainText('This visit is now read-only');
    await expect(L.dx(page)).toBeDisabled();
    await expect(L.dx(page)).toHaveValue('Viral fever');
    await expect(L.signHeader(page)).toHaveCount(0);
    await expect(L.signReview(page)).toHaveCount(0);
    await gotoStep(page, 'Prescription');
    await expect(L.builder(page)).toContainText('RX-2026-000077');
    await shot(page, 'doc-consult-completed-readonly');
  });

  for (const status of ['NO_SHOW', 'CANCELLED']) {
    test(`a ${status} appointment renders the header and a notice, and offers no consultation`, async ({ page, api }) => {
      await openConsult(page, api, { status, wait: false });
      await expect(L.header(page)).toBeVisible();
      await expect(L.badge(page)).toContainText(status === 'NO_SHOW' ? 'No show' : 'Cancelled');
      await expect(page.getByText(status === 'NO_SHOW' ? 'marked as a no-show' : 'is cancelled')).toBeVisible();
      await expect(page.getByTestId('consultation-gate')).toHaveCount(0);
      await expect(L.panel(page)).toHaveCount(0);
      expect(api.callsTo('POST', /^\/doctor\/visits$/)).toHaveLength(0);
    });
  }

  test('a 403 opening the visit (someone else\'s appointment) says so, offers Retry and does not log the doctor out', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/visits$/, () => ({ status: 403, json: { message: 'forbidden' } }));
    await openConsult(page, api, { wait: false });
    await expect(page.getByText('This appointment belongs to another doctor.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await expect(L.header(page)).toBeVisible(); // the header still says who and when
    await page.waitForTimeout(1600);
    expect(new URL(page.url()).pathname).toBe(`/doctor/appointments/${APPT}`);
  });
});

test.describe('draft autosave', () => {
  test('typing debounces to ONE PUT with the edited body, then shows Saved', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.save(page)).toHaveText(/Saved/);
    await L.dx(page).pressSequentially('Viral fever', { delay: 60 });
    await expect(L.save(page)).toHaveText('Unsaved changes');
    const put = await api.waitForCall('PUT', /^\/doctor\/visits\/[^/]+$/);
    expect(put.body).toEqual({ diagnosisText: 'Viral fever', diagnosisCodes: [], adviceForPatient: '', followUpWeeks: null, nextSteps: [] });
    await expect(L.save(page)).toHaveText(/Saved \d{1,2}:\d{2}/);
    expect(visitPuts(api)).toHaveLength(1); // 11 keystrokes, one request
    expect(Object.values(api.state.visits)[0].diagnosisText).toBe('Viral fever');
    await shot(page, 'doc-consult-saved');
  });

  test('all fields travel: codes, advice, follow-up, instruction', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Type 2 diabetes');
    await L.codes(page).fill('E11.9, I10, e11.9');
    await L.advice(page).fill('Walk 30 minutes daily');
    await gotoStep(page, 'Orders');
    await page.getByRole('radio', { name: '4 wks' }).click();
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    await page.getByLabel('Instruction 1', { exact: true }).fill('Start a food diary');
    await page.getByLabel('Priority for instruction 1').selectOption('ROUTINE');
    await page.getByLabel('Due date for instruction 1').fill('2026-11-20');
    await saved(page);
    await expect.poll(() => visitPuts(api).at(-1)?.body.nextSteps?.length).toBe(1);
    expect(visitPuts(api).at(-1).body).toEqual({
      diagnosisText: 'Type 2 diabetes', diagnosisCodes: ['E11.9', 'I10'], adviceForPatient: 'Walk 30 minutes daily', followUpWeeks: 4,
      nextSteps: [{ description: 'Start a food diary', priority: 'ROUTINE', dueDate: '2026-11-20' }],
    });
  });

  test('a failed save shows "Not saved" + Retry; Retry saves the same edit', async ({ page, api }) => {
    await openConsult(page, api);
    let fail = true;
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, () => (fail ? { status: 500, json: { message: 'db down' } } : undefined));
    await L.dx(page).fill('Migraine');
    await expect(L.save(page)).toContainText('Not saved');
    await expect(L.save(page).getByRole('button', { name: 'Retry' })).toBeVisible();
    await shot(page, 'doc-consult-not-saved');
    fail = false;
    await L.save(page).getByRole('button', { name: 'Retry' }).click();
    await expect(L.save(page)).toHaveText(/Saved \d/);
    expect(visitPuts(api).at(-1).body.diagnosisText).toBe('Migraine');
    expect(Object.values(api.state.visits)[0].diagnosisText).toBe('Migraine');
  });
});

test.describe('instructions, lab tests, advice and notes', () => {
  test('instruction priority is limited to MEDIUM / LOW / ROUTINE', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    const sel = page.getByLabel('Priority for instruction 1');
    expect(await sel.locator('option').evaluateAll((o) => o.map((x) => [x.value, x.textContent]))).toEqual([['MEDIUM', 'Medium'], ['LOW', 'Low'], ['ROUTINE', 'Routine']]);
    await expect(sel).toHaveValue('MEDIUM');
  });

  test('adding a lab test (recommended chip) creates the "Lab tests suggested:" step the patient screens rely on', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    await page.getByRole('button', { name: /^Add HbA1c, Retest/ }).click();
    await expect(page.getByRole('list', { name: 'Lab tests' }).getByText('HbA1c')).toBeVisible();
    await expect(page.getByText('The patient gets a one-tap link to order these tests.')).toBeVisible();
    await expect(page.getByLabel('Repeat in')).toHaveValue('4');
    await saved(page);
    await expect.poll(() => visitPuts(api).at(-1)?.body.nextSteps?.length).toBe(1);
    const sent = visitPuts(api).at(-1).body.nextSteps[0];
    expect(sent.description).toBe('Lab tests suggested: HbA1c. Repeat in 4 weeks.');
    expect(sent.priority).toBe('MEDIUM');
    expect(sent.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await shot(page, 'doc-consult-lab-suggestion');
  });

  test('the lab search box adds nothing until a test is chosen (no empty suggestion is sent)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    await expect(page.getByText('No lab tests added.')).toBeVisible();
    await expect(page.getByLabel('Repeat in')).toHaveCount(0);
    await page.getByLabel('Search lab tests').fill('LDL');
    await expect(page.getByRole('option', { name: /LDL cholesterol/ })).toBeVisible();
    await page.waitForTimeout(1300);
    expect(visitPuts(api)).toHaveLength(0);
  });

  test('every field carries a visibility tag: advice and instructions are patient-visible; the private note never is', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(page.locator('.consult-field', { has: page.locator('label[for="visit-advice"]') }).locator('.consult-tag')).toHaveText('Visible to patient');
    await expect(page.locator('.consult-field', { has: page.locator('label[for="consult-note"]') }).locator('.consult-tag')).toContainText(/private/i);
    await expect(page.locator('.consult-field', { has: page.locator('label[for="visit-codes"]') }).locator('.consult-tag')).toContainText('Never shown to patient');
    await gotoStep(page, 'Orders');
    await expect(page.locator('.consult-field__head:has(#instructions-label) .consult-tag')).toHaveText('Visible to patient');
  });

  test('a private note posts to /doctor/notes and is never part of the visit PUT', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await saved(page);
    await L.note(page).fill('Patient seemed anxious; consider thyroid panel');
    await page.getByRole('button', { name: 'Save note' }).click();
    const post = await api.waitForCall('POST', /^\/doctor\/notes$/);
    expect(post.body.patientId).toBe(PATIENT);
    expect(post.body.doctorEmail).toBe('priya.nair@previu.test');
    expect(post.body.content).toMatch(/^Visit \d{1,2} \w{3} \d{4}: Patient seemed anxious; consider thyroid panel$/);
    await expect(page.getByRole('alert').filter({ hasText: 'Private note saved' })).toBeVisible();
    await expect(L.panel(page).locator('.field-text', { hasText: 'Patient seemed anxious; consider thyroid panel' })).toBeVisible();
    await expect(L.note(page)).toHaveValue('');
    for (const c of api.calls.filter((x) => /\/doctor\/(visits|prescriptions)/.test(x.path))) {
      expect(JSON.stringify(c.body || {})).not.toContain('anxious');
    }
    await page.waitForTimeout(1300);
    expect(visitPuts(api).every((c) => !JSON.stringify(c.body).includes('anxious'))).toBe(true);
  });

  test('Save note is disabled while the note is blank', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(page.getByRole('button', { name: 'Save note' })).toBeDisabled();
  });
});

test.describe('sign & complete', () => {
  test('without a diagnosis: the header button is disabled and the hint is exposed; no dialog, no call', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.signHeader(page)).toBeDisabled();
    await expect(L.header(page)).toContainText('Add a diagnosis to enable signing');
    await expect(L.signHeader(page)).toHaveAccessibleDescription('Add a diagnosis to enable signing');
    await L.signHeader(page).click({ force: true });
    await expect(L.signDialog(page)).toHaveCount(0);
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
    // The Review step says the same.
    await gotoStep(page, 'Review');
    await expect(L.signReview(page)).toBeDisabled();
    await expect(page.getByText('Add a diagnosis to enable signing.')).toBeVisible();
  });

  test('confirmation dialog: focus on confirm, Tab is trapped, Esc keeps editing and returns focus', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await expect(L.signHeader(page)).toBeEnabled();
    await L.signHeader(page).click();
    const dlg = L.signDialog(page);
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Viral fever');
    await expect(dlg).toContainText('Your private notes stay private.');
    await expect(dlg.getByRole('button', { name: 'Sign & complete' })).toBeFocused();
    await shot(page, 'doc-sign-dialog');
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
    await expect(L.signHeader(page)).toBeFocused(); // focus returns to what opened it
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
    await L.signHeader(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(L.signDialog(page)).toHaveCount(0);
  });

  test('call order: save draft -> save prescription -> sign prescription -> sign visit; then everything is read-only', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await L.advice(page).fill('Rest and fluids');
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await openSignDialog(page);
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();

    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    const seq = api.calls
      .filter((c) => c.method !== 'GET' && !/\/doctor\/notes/.test(c.path) && !/prescriptions\/check/.test(c.path))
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

    const v = Object.values(api.state.visits)[0];
    expect(v.status).toBe('SIGNED');
    expect(v.diagnosisText).toBe('Viral fever');
    const rx = Object.values(api.state.prescriptions)[0];
    expect(rx.status).toBe('SIGNED');
    expect(rx.advice).toBe('Rest and fluids');
    expect(rx.diagnosisText).toBe('Viral fever');

    // Read-only after success.
    await expect(L.header(page).getByText('Signed', { exact: true })).toBeVisible();
    await expect(L.signDialog(page)).toHaveCount(0);
    await expect(L.signHeader(page)).toHaveCount(0);
    await expect(L.badge(page)).toContainText('Completed');
    await expect(L.panel(page).getByText(/This visit is now read-only/)).toBeVisible();
    await gotoStep(page, 'Assessment');
    await expect(L.dx(page)).toBeDisabled();
    await expect(L.advice(page)).toBeDisabled();
    await gotoStep(page, 'Prescription');
    await expect(page.getByRole('combobox', { name: 'Add a medicine' })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Medicine 1 name' })).toHaveCount(0);
    await expect(L.builder(page)).toContainText('RX-2026-000001');
    await expect(L.builder(page).getByRole('button', { name: 'Save draft' })).toHaveCount(0);
    await gotoStep(page, 'Orders');
    await expect(page.getByRole('button', { name: '+ Add instruction' })).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'None' })).toBeDisabled();
    await shot(page, 'doc-consult-signed');
  });

  test('a visit without a prescription can be signed (visit sign only)', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Common cold');
    await openSignDialog(page);
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    expect(api.callsTo('POST', /prescriptions$/)).toHaveLength(0);
    expect(api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)).toHaveLength(1);
  });

  test('partial failure: prescription signed, visit sign fails -> clear message, retry completes', async ({ page, api }) => {
    let fail = true;
    api.override('POST', /^\/doctor\/visits\/[^/]+\/sign$/, () => (fail ? { status: 500, json: { message: 'sign failed' } } : undefined));
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await openSignDialog(page);
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();

    const alert = L.signDialog(page).getByRole('alert');
    await expect(alert).toContainText('1 prescription was signed. The visit could not be signed.');
    await expect(alert).toContainText('The signed prescription(s) are final; try signing again.');
    await expect(L.signDialog(page).getByRole('button', { name: 'Try again' })).toBeEnabled();
    await shot(page, 'doc-sign-partial-failure');
    expect(Object.values(api.state.visits)[0].status).toBe('DRAFT');
    expect(Object.values(api.state.prescriptions)[0].status).toBe('SIGNED');

    fail = false;
    await L.signDialog(page).getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    expect(Object.values(api.state.visits)[0].status).toBe('SIGNED');
    expect(Object.values(api.state.prescriptions)).toHaveLength(1); // no second prescription was created
  });

  test('prescription sign failure: the visit is NOT signed and the message says so', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/[^/]+\/sign$/, () => ({ status: 500, json: { message: 'rx sign failed' } }));
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await openSignDialog(page);
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(L.signDialog(page).getByRole('alert')).toContainText('A prescription could not be signed, so the visit was not signed.');
    expect(api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)).toHaveLength(0);
    expect(Object.values(api.state.visits)[0].status).toBe('DRAFT');
    await L.signDialog(page).getByRole('button', { name: 'Keep editing' }).click();
    await gotoStep(page, 'Assessment');
    await expect(L.dx(page)).toBeEnabled();
  });

  test('a failed draft save blocks signing with an explanation and signs nothing', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await saved(page);
    await L.dx(page).fill('Viral fever with cough');
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, () => ({ status: 500, json: { message: 'db down' } }));
    await openSignDialog(page);
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(L.signDialog(page).getByRole('alert')).toContainText('Your latest edits could not be saved, so nothing was signed.');
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
  });

  test('an invalid medicine row blocks signing before any call is made', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await page.getByLabel('Medicine 1 custom frequency').fill('abc');
    await L.signHeader(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Fix the highlighted medicine rows' })).toBeVisible();
    await expect(L.signDialog(page)).toHaveCount(0);
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
  });

  test('an allergy / duplicate warning does not block signing', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/check$/, () => ({ status: 200, json: { allergyConflicts: [{ drug: 'Paracetamol', allergy: 'Sulfa drugs' }], duplicates: [] } }));
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await expect(page.getByRole('status').filter({ hasText: 'Check before you sign' })).toBeVisible();
    await openSignDialog(page);
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
  });
});
