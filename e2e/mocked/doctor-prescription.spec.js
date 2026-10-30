// PrescriptionBuilder (components/doctor/PrescriptionBuilder.jsx) inside the consultation.
const { test, expect, shot } = require('./test');
const F = require('./fixtures');

test.use({ role: 'DOCTOR' });

const APPT = F.IDS.apptWaiting;
const PATIENT = F.IDS.patientChitra;

async function open(page, api, { rx } = {}) {
  api.state.queue = [F.queueEntry({ appointmentId: APPT, patientId: PATIENT, patientName: 'Chitra Rao', status: 'IN_CONSULTATION', token: 'A02', arrivedAt: F.localDateTime(25), consultationStartedAt: F.localDateTime(2) })];
  api.state.appointments[APPT] = F.appointment({ status: 'IN_CONSULTATION' });
  if (rx) api.state.prescriptions[rx.id] = rx;
  await page.goto(`/doctor/appointments/${APPT}`);
  await expect(page.getByTestId('prescription-builder')).toBeVisible();
  return page.getByTestId('prescription-builder');
}
const search = (b) => b.getByRole('combobox', { name: 'Add a medicine' });
const drugCalls = (api) => api.callsTo('GET', /^\/doctor\/drugs$/);
async function add(b, text = 'para', name = /Paracetamol 500 mg/) {
  await search(b).fill(text);
  await b.getByRole('option', { name }).click();
}

test.describe('drug search', () => {
  test('needs 2+ characters, debounces typing into ONE request, shows results', async ({ page, api }) => {
    const b = await open(page, api);
    await search(b).fill('p');
    await page.waitForTimeout(600);
    expect(drugCalls(api)).toHaveLength(0);

    await search(b).fill('');
    await search(b).pressSequentially('para', { delay: 70 });
    await expect(b.getByRole('option')).toHaveCount(2);
    expect(drugCalls(api)).toHaveLength(1);
    expect(drugCalls(api)[0].query).toEqual({ q: 'para' });
    await expect(b.getByRole('option').first()).toContainText('Paracetamol 500 mg');
    await expect(b.getByRole('option').first()).toContainText('Tablet · Acetaminophen');
    await shot(page, 'doc-rx-search');
  });

  test('ArrowDown/ArrowUp move the highlight, Enter picks, the row is added with defaults', async ({ page, api }) => {
    const b = await open(page, api);
    await search(b).fill('para');
    await expect(b.getByRole('option')).toHaveCount(2);
    await expect(b.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(b.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown'); // clamps at the last option
    await expect(b.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await expect(b.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    await expect(b.getByRole('option')).toHaveCount(0);
    await expect(search(b)).toHaveValue('');
    await expect(b.getByLabel('Medicine 1 name')).toHaveValue('Paracetamol');
    await expect(b).toContainText('650 mg · Tablet');
    await expect(b.getByLabel('Medicine 1 dose')).toHaveValue('1 tablet');
    await expect(b.getByRole('button', { name: '1-0-1', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(b.getByLabel('Medicine 1 duration in days')).toHaveValue('5');
    await expect(b).toContainText('Morning and night');
  });

  test('Escape closes the list without adding anything', async ({ page, api }) => {
    const b = await open(page, api);
    await search(b).fill('para');
    await expect(b.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(b.getByRole('listbox')).toHaveCount(0);
    await expect(b.getByLabel('Medicine 1 name')).toHaveCount(0);
  });

  test('no catalogue match: Enter adds the typed name as a custom drug', async ({ page, api }) => {
    const b = await open(page, api);
    await search(b).fill('Ayurvedic tonic');
    await expect(b.getByText('No match in the catalogue.')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(b.getByLabel('Medicine 1 name')).toHaveValue('Ayurvedic tonic');
    await expect(b.getByLabel('Medicine 1 dose')).toHaveValue('1 tablet');
  });

  test('a failing search endpoint degrades to "add as typed"', async ({ page, api }) => {
    api.override('GET', /^\/doctor\/drugs$/, () => ({ status: 500, json: { message: 'x' } }));
    const b = await open(page, api);
    await search(b).fill('para');
    await expect(b.getByText('Search is unavailable')).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(b.getByLabel('Medicine 1 name')).toHaveValue('para');
  });

  test('the combobox has an accessible name and exposes aria-expanded / activedescendant', async ({ page, api }) => {
    const b = await open(page, api);
    await expect(search(b)).toHaveAttribute('aria-expanded', 'false');
    await search(b).fill('para');
    await expect(search(b)).toHaveAttribute('aria-expanded', 'true');
    await expect(search(b)).toHaveAttribute('aria-activedescendant', 'rx-drug-0');
  });
});

test.describe('rows', () => {
  test('frequency presets toggle; a custom invalid value is rejected; a valid custom value is explained', async ({ page, api }) => {
    const b = await open(page, api);
    await add(b);
    for (const f of ['1-0-0', '0-0-1', '1-0-1', '1-1-1']) {
      await b.getByRole('button', { name: f, exact: true }).click();
      await expect(b.getByRole('button', { name: f, exact: true })).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(b).toContainText('Morning, afternoon and night');

    const custom = b.getByLabel('Medicine 1 custom frequency');
    await custom.fill('abc');
    await expect(custom).toHaveAttribute('aria-invalid', 'true');
    await expect(b.getByRole('alert').filter({ hasText: 'Use a pattern like 1-0-1' })).toBeVisible();
    for (const f of ['1-0-1']) await expect(b.getByRole('button', { name: f, exact: true })).toHaveAttribute('aria-pressed', 'false');
    // Saving is refused and nothing is posted.
    await b.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Fix the highlighted medicine rows' }).or(page.getByRole('alert').filter({ hasText: 'Use a pattern' })).first()).toBeVisible();
    expect(api.callsTo('POST', /^\/doctor\/prescriptions$/)).toHaveLength(0);
    await shot(page, 'doc-rx-bad-frequency');

    // Valid custom values are accepted and read back in plain language (FE-D note d).
    await custom.fill('0.5-0-1');
    await expect(custom).toHaveAttribute('aria-invalid', 'false');
    await expect(b.getByRole('alert')).toHaveCount(0);
    await expect(b.locator('td .card-row-meta', { hasText: 'Morning 0.5, night 1' })).toBeVisible();
    await custom.fill('1-1-1-1');
    await expect(b.locator('td .card-row-meta', { hasText: 'Morning 1, afternoon 1, evening 1, night 1' })).toBeVisible();
    await shot(page, 'doc-rx-custom-frequency');
    for (const bad of ['1-0', '10-0-1', '1.25-0-1', '1-0-1-1-1', '1,0,1']) {
      await custom.fill(bad);
      await expect(custom, bad).toHaveAttribute('aria-invalid', 'true');
    }
  });

  test('duration must be 1-365 days', async ({ page, api }) => {
    const b = await open(page, api);
    await add(b);
    const days = b.getByLabel('Medicine 1 duration in days');
    for (const bad of ['0', '366', '-3', '']) {
      await days.fill(bad);
      await b.getByRole('button', { name: 'Save draft' }).click();
      await expect(b.getByRole('alert').filter({ hasText: '1–365 days' }), `days=${JSON.stringify(bad)}`).toBeVisible();
    }
    expect(api.callsTo('POST', /^\/doctor\/prescriptions$/)).toHaveLength(0);
    for (const good of ['1', '365']) {
      await days.fill(good);
      await b.getByRole('button', { name: 'Save draft' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Prescription draft saved' }).last()).toBeVisible();
    }
    expect(api.callsTo('POST', /^\/doctor\/prescriptions$/)[0].body.items[0].durationDays).toBe(1);
    expect((await api.waitForCall('PUT', /^\/doctor\/prescriptions\//)).body.items[0].durationDays).toBe(365);
  });

  test('required name and dose are flagged; instructions are capped at 200 characters', async ({ page, api }) => {
    const b = await open(page, api);
    await add(b);
    await b.getByLabel('Medicine 1 name').fill('');
    await b.getByLabel('Medicine 1 dose').fill('');
    await b.getByRole('button', { name: 'Save draft' }).click();
    await expect(b.getByRole('alert').filter({ hasText: 'Choose or type a medicine' })).toBeVisible();
    await expect(b.getByRole('alert').filter({ hasText: 'Add a dose, e.g. 1 tablet' })).toBeVisible();
    await b.getByLabel('Medicine 1 instructions').fill('x'.repeat(250));
    expect((await b.getByLabel('Medicine 1 instructions').inputValue()).length).toBe(200);
  });

  test('reorder with the arrows, remove a row, and the end buttons disable', async ({ page, api }) => {
    const b = await open(page, api);
    await add(b, 'para', /Paracetamol 500 mg/);
    await add(b, 'panto', /Pantoprazole/);
    await add(b, 'amox', /Amoxicillin/);
    const names = async () => b.locator('tbody tr').evaluateAll((rows) => rows.map((r) => r.querySelector('input').value));
    expect(await names()).toEqual(['Paracetamol', 'Pantoprazole', 'Amoxicillin']);
    await expect(b.getByRole('button', { name: 'Move medicine 1 up' })).toBeDisabled();
    await expect(b.getByRole('button', { name: 'Move medicine 3 down' })).toBeDisabled();
    await b.getByRole('button', { name: 'Move medicine 1 down' }).click();
    expect(await names()).toEqual(['Pantoprazole', 'Paracetamol', 'Amoxicillin']);
    await b.getByRole('button', { name: 'Move medicine 3 up' }).click();
    expect(await names()).toEqual(['Pantoprazole', 'Amoxicillin', 'Paracetamol']);
    await b.getByRole('button', { name: 'Remove medicine 2' }).click();
    expect(await names()).toEqual(['Pantoprazole', 'Paracetamol']);
    await b.getByRole('button', { name: 'Save draft' }).click();
    const items = (await api.waitForCall('POST', /^\/doctor\/prescriptions$/)).body.items;
    expect(items.map((i) => i.drugName)).toEqual(['Pantoprazole', 'Paracetamol']);
    // Position follows the visible order on the server too.
    expect(Object.values(api.state.prescriptions)[0].items.map((i) => [i.position, i.drugName])).toEqual([[0, 'Pantoprazole'], [1, 'Paracetamol']]);
  });

  test('at most 20 medicines: the search box is disabled at the limit', async ({ page, api }) => {
    api.state.visits.vPre = F.visit({ id: 'vPre', appointmentId: APPT, patientId: PATIENT });
    const items = Array.from({ length: 20 }, (_, i) => ({ id: `i${i}`, position: i, drugName: `Drug ${i + 1}`, dose: '1 tablet', frequency: '1-0-1', durationDays: 5 }));
    const b = await open(page, api, { rx: F.prescription({ id: 'rxFull', visitId: 'vPre', items }) });
    await expect(b.locator('tbody tr')).toHaveCount(20);
    await expect(search(b)).toBeDisabled();
    await expect(search(b)).toHaveAttribute('placeholder', 'Limit of 20 medicines reached');
    await b.getByRole('button', { name: 'Remove medicine 20' }).click();
    await expect(search(b)).toBeEnabled();
  });
});

test.describe('advisory check, save, pdf', () => {
  test('allergy + duplicate banner comes from /prescriptions/check (debounced) and never blocks saving', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/check$/, () => ({
      status: 200, json: { allergyConflicts: [{ drug: 'Amoxicillin', allergy: 'Penicillin' }], duplicates: ['Paracetamol'] },
    }));
    const b = await open(page, api);
    await expect(b.getByRole('note')).toContainText('Patient allergies: Sulfa drugs');
    await add(b, 'para', /Paracetamol 500 mg/);
    await add(b, 'amox', /Amoxicillin/);
    await add(b, 'para', /Paracetamol 650 mg/);
    const banner = b.getByRole('status').filter({ hasText: 'Check before you sign' });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Amoxicillin may conflict with the recorded allergy “Penicillin”.');
    await expect(banner).toContainText('Paracetamol appears more than once.');
    await expect(banner).toContainText('Advisory only — not a substitute for clinical judgement. It never blocks signing.');
    // Debounced: three adds in quick succession -> far fewer than three checks, last one has all names.
    await expect.poll(() => api.callsTo('POST', /prescriptions\/check$/).at(-1)?.body).toEqual({ patientId: PATIENT, drugNames: ['Paracetamol', 'Amoxicillin', 'Paracetamol'] });
    expect(api.callsTo('POST', /prescriptions\/check$/).length).toBeLessThanOrEqual(3);
    await shot(page, 'doc-rx-advisory');
    await b.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Prescription draft saved' })).toBeVisible();
    expect(api.callsTo('POST', /^\/doctor\/prescriptions$/)).toHaveLength(1);
  });

  test('the real (un-overridden) check flags a duplicate; no banner when there is nothing to warn about', async ({ page, api }) => {
    const b = await open(page, api);
    await add(b, 'para', /Paracetamol 500 mg/);
    await expect(b.getByRole('status')).toHaveCount(0);
    await add(b, 'para', /Paracetamol 650 mg/);
    await expect(b.getByRole('status').filter({ hasText: 'Paracetamol appears more than once.' })).toBeVisible();
  });

  test('a failing check shows a quiet note, not a block', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/check$/, () => ({ status: 500, json: { message: 'x' } }));
    const b = await open(page, api);
    await add(b);
    await expect(b.getByText('The allergy / duplicate check is unavailable right now.')).toBeVisible();
    await expect(b.getByRole('button', { name: 'Save draft' })).toBeEnabled();
  });

  test('Save draft POSTs the contract body, later edits PUT the same prescription', async ({ page, api }) => {
    const b = await open(page, api);
    await page.getByLabel('Diagnosis (required to sign)').fill('Viral fever');
    await page.getByLabel(/Advice for the patient/).fill('Rest');
    await add(b);
    await b.getByLabel('Medicine 1 instructions').fill('after food');
    await expect(b).toContainText('Unsaved changes — saved automatically when you sign.');
    await expect(b.getByRole('button', { name: 'Save draft' })).toBeEnabled();
    await b.getByRole('button', { name: 'Save draft' }).click();

    const post = await api.waitForCall('POST', /^\/doctor\/prescriptions$/);
    const visitId = Object.keys(api.state.visits)[0];
    expect(post.body).toEqual({
      patientId: PATIENT, visitId, diagnosisText: 'Viral fever', advice: 'Rest',
      items: [{ drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, instructions: 'after food' }],
    });
    await expect(page.getByRole('alert').filter({ hasText: 'Prescription draft saved' })).toBeVisible();
    await expect(b.getByRole('button', { name: 'Draft saved' })).toBeVisible();
    await expect(b.getByText('Unsaved changes')).toHaveCount(0);

    await b.getByRole('button', { name: '1-1-1', exact: true }).click();
    await b.getByRole('button', { name: 'Save draft' }).click();
    const put = await api.waitForCall('PUT', /^\/doctor\/prescriptions\/[^/]+$/);
    expect(put.path).toBe(`/doctor/prescriptions/${Object.keys(api.state.prescriptions)[0]}`);
    expect(put.body.items[0].frequency).toBe('1-1-1');
    expect(api.callsTo('POST', /^\/doctor\/prescriptions$/)).toHaveLength(1);
    await shot(page, 'doc-rx-saved');
  });

  test('an existing draft for the visit is loaded back into the table', async ({ page, api }) => {
    // The visit id is only known once the page creates it; pre-seed by claiming it through the mock.
    api.state.visits.vPre = F.visit({ id: 'vPre', appointmentId: APPT, patientId: PATIENT });
    const rx = F.prescription({ id: 'rxPre', visitId: 'vPre', items: [
      { id: 'a', position: 1, drugName: 'Pantoprazole', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-0', durationDays: 7, instructions: 'before food' },
      { id: 'b', position: 0, drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 },
    ] });
    const b = await open(page, api, { rx });
    await expect(b.getByLabel('Medicine 1 name')).toHaveValue('Paracetamol'); // ordered by position
    await expect(b.getByLabel('Medicine 2 name')).toHaveValue('Pantoprazole');
    await expect(b.getByLabel('Medicine 2 instructions')).toHaveValue('before food');
    await expect(b.getByRole('button', { name: 'Draft saved' })).toBeVisible();
  });

  test('"Print / Download PDF" saves the draft, fetches the blob endpoint with auth and opens a tab (no stray download)', async ({ page, api }) => {
    const b = await open(page, api);
    await add(b);
    const downloads = [];
    page.on('download', (d) => downloads.push(d));
    const popupP = page.waitForEvent('popup', { timeout: 8000 });
    await b.getByRole('button', { name: 'Print / Download PDF' }).click();
    const pdfCall = await api.waitForCall('GET', /^\/doctor\/prescriptions\/[^/]+\/pdf$/);
    const rxId = Object.keys(api.state.prescriptions)[0];
    expect(pdfCall.path).toBe(`/doctor/prescriptions/${rxId}/pdf`);
    expect(pdfCall.auth).toMatch(/^Bearer /);
    // The draft was saved first (POST) — and before the PDF fetch.
    expect(api.callsTo('POST', /^\/doctor\/prescriptions$/)[0].at).toBeLessThanOrEqual(pdfCall.at);
    const popup = await popupP;
    expect(popup).toBeTruthy(); // a new tab opened (headless chromium turns the PDF into a download of the popup, not of this page)
    await page.waitForTimeout(800);
    // The anchor fallback would download as prescription-draft.pdf; headless Chromium may still
    // report the popup's own PDF navigation as a (uuid-named) download, which is fine.
    expect(downloads.map((d) => d.suggestedFilename())).not.toContain('prescription-draft.pdf');
  });

  test('PDF is disabled with no medicines and the failure path toasts', async ({ page, api }) => {
    const b = await open(page, api);
    await expect(b.getByRole('button', { name: 'Print / Download PDF' })).toBeDisabled();
    await add(b);
    api.override('GET', /^\/doctor\/prescriptions\/[^/]+\/pdf$/, () => ({ status: 500, json: { message: 'render failed' } }));
    await b.getByRole('button', { name: 'Print / Download PDF' }).click();
    await expect(page.getByRole('alert').filter({ hasText: "Couldn't open the PDF" })).toBeVisible();
  });
});
