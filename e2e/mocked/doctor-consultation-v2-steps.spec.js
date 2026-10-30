// Doctor appointment page v2 — TIER 2: the step bar and the Assessment, Prescription and Orders steps.
// (Review & sign is in doctor-consultation-v2-review.spec.js.)
const { test, expect, shot } = require('./test');
const F = require('./fixtures');
const {
  APPT, PATIENT, openConsult, L, visitPuts, lastDraft, saved, addMed, gotoStep, RAW_AUTO,
} = require('./consult-helpers');

test.use({ role: 'DOCTOR' });

const LABS = ['HbA1c', 'UACR', 'LDL cholesterol', 'ApoB', 'hs-CRP', 'Vitamin D', 'Vitamin B12', 'TSH', 'eGFR', 'Uric acid', 'ALT', 'AST']
  .map((markerName, i) => ({ markerName, reason: i % 2 ? 'NEVER_TESTED' : 'STALE' }));
const heading = (page, name) => page.getByRole('heading', { level: 2, name, exact: true });
const stepNames = ['Assessment', 'Prescription', 'Orders & follow-up', 'Review & sign'];

test.describe('step bar', () => {
  test('is a labelled navigation of four buttons; Assessment is current by default (aria-current=step on exactly one)', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.stepper(page)).toBeVisible();
    await expect(L.stepper(page).getByRole('button')).toHaveCount(4);
    await expect(L.step(page, /^Assessment/)).toHaveAttribute('aria-current', 'step');
    expect(await L.stepper(page).locator('[aria-current]').count()).toBe(1);
    await expect(heading(page, 'Assessment')).toBeVisible();
    await shot(page, 'v2-stepper-default');
  });

  test('any step can be opened from any other, in any order; aria-current and the heading follow, focus lands on the heading', async ({ page, api }) => {
    await openConsult(page, api);
    for (const name of ['Review & sign', 'Assessment', 'Orders & follow-up', 'Prescription', 'Review & sign', 'Prescription', 'Assessment']) {
      await L.step(page, new RegExp(`^${name.replace(/[&]/g, '\\&')}`)).click();
      await expect(L.step(page, new RegExp(`^${name.replace(/[&]/g, '\\&')}`))).toHaveAttribute('aria-current', 'step');
      expect(await L.stepper(page).locator('[aria-current]').count(), name).toBe(1);
      await expect(heading(page, name), name).toBeVisible();
      // One id, owned by the visible step (a hidden builder must not duplicate it), and focus moves there.
      expect(await page.locator('#consult-step-title').count(), `${name}: #consult-step-title is unique`).toBe(1);
      await expect(page.locator('#consult-step-title')).toBeFocused();
    }
  });

  test('the step content is a labelled section named after its step', async ({ page, api }) => {
    await openConsult(page, api);
    for (const name of stepNames) {
      await L.step(page, new RegExp(`^${name.replace(/[&]/g, '\\&')}`)).click();
      await expect(page.getByRole('region', { name, exact: true }), name).toBeVisible();
    }
  });

  test('Continue / Back buttons walk the steps in order', async ({ page, api }) => {
    await openConsult(page, api);
    await page.getByRole('button', { name: 'Continue: Prescription →' }).click();
    await expect(heading(page, 'Prescription')).toBeVisible();
    await page.getByRole('button', { name: 'Continue: Orders & follow-up →' }).click();
    await expect(heading(page, 'Orders & follow-up')).toBeVisible();
    await page.getByRole('button', { name: 'Continue: Review & sign →' }).click();
    await expect(heading(page, 'Review & sign')).toBeVisible();
    await page.getByRole('button', { name: '← Back' }).click();
    await expect(heading(page, 'Orders & follow-up')).toBeVisible();
    await page.getByRole('button', { name: '← Back' }).click();
    await expect(heading(page, 'Prescription')).toBeVisible();
  });

  test('completion: Assessment is done iff there is a diagnosis', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.step(page, /^Assessment/)).toHaveAccessibleName('Assessment');
    await expect(L.step(page, /^Assessment/)).toContainText('Diagnosis needed');
    await L.dx(page).fill('Viral fever');
    await expect(L.step(page, /^Assessment/)).toHaveAccessibleName('Assessment (complete)');
    await expect(L.step(page, /^Assessment/)).toHaveClass(/consult-step--done/);
    await expect(L.step(page, /^Assessment/).locator('.consult-step__n')).toHaveText('✓');
    await expect(L.step(page, /^Assessment/)).toContainText('Diagnosis');
    await L.advice(page).fill('Rest');
    await expect(L.step(page, /^Assessment/)).toContainText('Diagnosis · advice');
    await L.dx(page).fill('  ');
    await expect(L.step(page, /^Assessment/)).toHaveAccessibleName('Assessment');
    await expect(L.step(page, /^Assessment/).locator('.consult-step__n')).toHaveText('1');
  });

  test('completion: Prescription is done iff >=1 medicine or "No medicines needed"', async ({ page, api }) => {
    await openConsult(page, api, { step: 'prescription' });
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription');
    await expect(L.step(page, /^Prescription/)).toContainText('Not started');
    await addMed(page);
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription (complete)');
    await expect(L.step(page, /^Prescription/)).toContainText('1 medicine');
    await page.getByRole('button', { name: 'Remove medicine 1' }).click();
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription');
    await page.getByRole('checkbox', { name: 'No medicines needed for this visit' }).check();
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription (complete)');
    await expect(L.step(page, /^Prescription/)).toContainText('No medicines');
  });

  test('completion: Orders is "optional" until something is added, then done (lab, instruction text or follow-up)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    await expect(L.step(page, /^Orders/)).toHaveAccessibleName('Orders & follow-up (optional)');
    await expect(L.step(page, /^Orders/)).toContainText('Optional');
    // An empty instruction row does not count.
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    await expect(L.step(page, /^Orders/)).toHaveAccessibleName('Orders & follow-up (optional)');
    await page.getByLabel('Instruction 1', { exact: true }).fill('Drink fluids');
    await expect(L.step(page, /^Orders/)).toHaveAccessibleName('Orders & follow-up (complete)');
    await expect(L.step(page, /^Orders/)).toContainText('1 step');
    await page.getByLabel('Instruction 1', { exact: true }).fill('');
    await expect(L.step(page, /^Orders/)).toHaveAccessibleName('Orders & follow-up (optional)');
    await page.getByRole('radio', { name: '8 wks', exact: true }).click();
    await expect(L.step(page, /^Orders/)).toHaveAccessibleName('Orders & follow-up (complete)');
    await expect(L.step(page, /^Orders/)).toContainText('8 wks');
    await page.getByRole('radio', { name: 'None', exact: true }).click();
    await page.getByRole('button', { name: /^Add HbA1c/ }).click();
    await expect(L.step(page, /^Orders/)).toHaveAccessibleName('Orders & follow-up (complete)');
  });

  test('Review is not complete until the visit is signed', async ({ page, api }) => {
    await openConsult(page, api, { step: 'review', visit: { diagnosisText: 'Viral fever' } });
    await expect(L.step(page, /^Review/)).toHaveAccessibleName('Review & sign');
  });

  test('?step= deep link selects the step on load', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    await expect(L.step(page, /^Orders/)).toHaveAttribute('aria-current', 'step');
    await expect(heading(page, 'Orders & follow-up')).toBeVisible();
    expect(new URL(page.url()).searchParams.get('step')).toBe('orders');
  });

  test('?step= is case-insensitive; an unknown value falls back to Assessment', async ({ page, api }) => {
    await openConsult(page, api, { step: 'REVIEW' });
    await expect(heading(page, 'Review & sign')).toBeVisible();
    await page.goto(`/doctor/appointments/${APPT}?step=foo`);
    await expect(L.panel(page)).toBeVisible();
    await expect(L.step(page, /^Assessment/)).toHaveAttribute('aria-current', 'step');
    await expect(heading(page, 'Assessment')).toBeVisible();
    await page.goto(`/doctor/appointments/${APPT}?step=`);
    await expect(L.step(page, /^Assessment/)).toHaveAttribute('aria-current', 'step');
  });

  test('choosing a step updates ?step= with REPLACE (history length unchanged), keeps other params, and a reload keeps the step', async ({ page, api }) => {
    await openConsult(page, api);
    await page.goto(`/doctor/appointments/${APPT}?x=1`);
    await expect(L.panel(page)).toBeVisible();
    const len0 = await page.evaluate(() => window.history.length);
    await L.step(page, /^Orders/).click();
    await expect(page).toHaveURL(/step=orders/);
    await L.step(page, /^Prescription/).click();
    await expect(page).toHaveURL(/step=prescription/);
    await L.step(page, /^Review/).click();
    await expect(page).toHaveURL(/step=review/);
    const u = new URL(page.url());
    expect(u.searchParams.get('x'), 'other params survive').toBe('1');
    expect(await page.evaluate(() => window.history.length), 'history length unchanged').toBe(len0);
    await page.reload();
    await expect(L.panel(page)).toBeVisible();
    await expect(L.step(page, /^Review/)).toHaveAttribute('aria-current', 'step');
    await expect(heading(page, 'Review & sign')).toBeVisible();
  });

  test('Back from the page returns to the previous PAGE, not the previous step', async ({ page, api }) => {
    api.state.doctorAppointments = [];
    await page.goto('/doctor/appointments');
    await openConsult(page, api);
    await L.step(page, /^Orders/).click();
    await L.step(page, /^Review/).click();
    await page.goBack();
    await expect(page).toHaveURL(/\/doctor\/appointments$/);
  });
});

test.describe('assessment step', () => {
  test('every field carries a visibility tag: diagnosis + advice = visible to patient; codes + private note = private', async ({ page, api }) => {
    await openConsult(page, api);
    const tags = async (forId) => page.locator('.consult-field', { has: page.locator(`label[for="${forId}"]`) }).locator('.consult-tag').allTextContents();
    expect(await tags('visit-dx')).toEqual(['Visible to patient', 'Required to sign']);
    expect(await tags('visit-codes')).toEqual(['Never shown to patient']);
    expect(await tags('visit-advice')).toEqual(['Visible to patient']);
    const note = await tags('consult-note');
    expect(note).toHaveLength(1);
    expect(note[0]).toMatch(/private/i);
    await shot(page, 'v2-assessment-tags');
  });

  test('advice goes to the visit PUT; the private note goes to the notes API and never into the visit PUT; codes only in the visit PUT', async ({ page, api }) => {
    await openConsult(page, api);
    await L.dx(page).fill('Viral fever');
    await L.codes(page).fill('J06.9');
    await L.advice(page).fill('Rest and plenty of fluids');
    await L.note(page).fill('SECRET-NOTE do not tell the patient');
    await page.getByRole('button', { name: 'Save note' }).click();
    await api.waitForCall('POST', /^\/doctor\/notes$/);
    await saved(page);
    await expect.poll(() => lastDraft(api)?.adviceForPatient).toBe('Rest and plenty of fluids');
    const notePost = api.callsTo('POST', /^\/doctor\/notes$/)[0];
    expect(notePost.body.content).toContain('SECRET-NOTE');
    expect(notePost.body.content.startsWith('Visit ')).toBe(true);
    // The visit PUT body carries diagnosis, codes and advice — and nothing of the private note.
    expect(lastDraft(api)).toEqual({ diagnosisText: 'Viral fever', diagnosisCodes: ['J06.9'], adviceForPatient: 'Rest and plenty of fluids', followUpWeeks: null, nextSteps: [] });
    for (const c of visitPuts(api)) expect(JSON.stringify(c.body)).not.toContain('SECRET-NOTE');
    // Advice never goes to the notes API, codes go nowhere but the visit.
    expect(notePost.body.content).not.toContain('Rest and plenty');
    expect(JSON.stringify(notePost.body)).not.toContain('J06.9');
    // Sign (with a medicine) and look at everything that was sent: the code and the note stay out of the prescription and the patient endpoints.
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await page.getByRole('button', { name: 'Sign & complete', exact: true }).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    for (const c of api.calls.filter((x) => /\/doctor\/prescriptions/.test(x.path))) {
      const body = JSON.stringify(c.body || {});
      expect(body, `${c.method} ${c.path}`).not.toContain('SECRET-NOTE');
      expect(body, `${c.method} ${c.path}`).not.toContain('J06.9');
    }
    // The patient-side endpoints are never called from the doctor's page.
    expect(api.calls.filter((c) => /^\/patients\/[^/]+\/(visits|prescriptions)/.test(c.path) && c.method !== 'GET')).toHaveLength(0);
    const patientSummary = F.visitSummary();
    expect(JSON.stringify(patientSummary)).not.toContain('J06.9');
  });

  test('a saved private note is listed under the field, stripped of the visit prefix and attributed', async ({ page, api }) => {
    const { todayVisitTag } = require('./consult-helpers');
    await openConsult(page, api, { notes: [{ id: 'n1', patientId: PATIENT, content: `${todayVisitTag()}: Anxious about results`, authorName: 'Dr. Priya Nair', createdAt: F.localDateTime(10) },
      { id: 'n2', patientId: PATIENT, content: 'Visit 1 Jan 2020: Another visit entirely', authorName: 'Dr. Priya Nair', createdAt: F.localDateTime(1000) }] });
    await expect(page.getByText('Anxious about results')).toBeVisible();
    await expect(page.getByText('Visit ', { exact: false }).filter({ hasText: 'Anxious' })).toHaveCount(0);
    await expect(page.getByText('Another visit entirely')).toHaveCount(0); // only THIS visit's notes
  });

  test('a note that fails to save shows an error toast and keeps the text', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/notes$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api);
    await L.note(page).fill('Keep me');
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(page.getByRole('alert').filter({ hasText: "Couldn't save the note" })).toBeVisible();
    await expect(L.note(page)).toHaveValue('Keep me');
  });
});

test.describe('prescription step', () => {
  test('the PrescriptionBuilder works inside the step: search, add row, preset + custom frequency', async ({ page, api }) => {
    await openConsult(page, api, { step: 'prescription' });
    await expect(heading(page, 'Prescription')).toBeVisible();
    await L.rxSearch(page).fill('para');
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.getByRole('option', { name: /Paracetamol 650 mg/ }).click();
    const b = L.builder(page);
    await expect(b.getByLabel('Medicine 1 name')).toHaveValue('Paracetamol');
    await b.getByRole('button', { name: '1-0-0', exact: true }).click();
    await expect(b.getByRole('button', { name: '1-0-0', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await b.getByLabel('Medicine 1 custom frequency').fill('0.5-0-1');
    await expect(b.getByRole('button', { name: '1-0-0', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(b.getByLabel('Medicine 1 custom frequency')).toHaveAttribute('aria-invalid', 'false');
    await b.getByRole('button', { name: 'Save draft' }).click();
    const post = await api.waitForCall('POST', /^\/doctor\/prescriptions$/);
    expect(post.body.items[0]).toMatchObject({ drugName: 'Paracetamol', strength: '650 mg', frequency: '0.5-0-1' });
    await shot(page, 'v2-prescription-step');
  });

  test('the builder is hidden on the other steps but keeps its rows when you come back', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.builder(page)).toBeHidden();
    await gotoStep(page, 'Prescription');
    await addMed(page);
    await L.builder(page).getByLabel('Medicine 1 instructions').fill('after food');
    await gotoStep(page, 'Orders');
    await expect(L.builder(page)).toBeHidden();
    await gotoStep(page, 'Prescription');
    await expect(L.builder(page).getByLabel('Medicine 1 name')).toHaveValue('Paracetamol');
    await expect(L.builder(page).getByLabel('Medicine 1 instructions')).toHaveValue('after food');
  });

  test('the allergy/duplicate advisory is shown but never blocks moving on or signing', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/check$/, () => ({ status: 200, json: { allergyConflicts: [{ drug: 'Paracetamol', allergy: 'Sulfa drugs' }], duplicates: [] } }));
    await openConsult(page, api, { step: 'prescription' });
    await addMed(page);
    const banner = L.builder(page).getByRole('status').filter({ hasText: 'Check before you sign' });
    await expect(banner).toContainText('Paracetamol may conflict with the recorded allergy “Sulfa drugs”.');
    await expect(banner).toContainText('It never blocks signing.');
    await page.getByRole('button', { name: 'Continue: Orders & follow-up →' }).click();
    await expect(heading(page, 'Orders & follow-up')).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: /allerg/i })).toHaveCount(0);
    await shot(page, 'v2-prescription-advisory');
  });

  test('the preview is collapsed until "Show preview", then lists the medicines; it toggles back', async ({ page, api }) => {
    await openConsult(page, api, { step: 'prescription', rx: [{ drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, instructions: 'After food' }] });
    const b = L.builder(page);
    await expect(b.getByRole('button', { name: 'Show preview' })).toHaveAttribute('aria-expanded', 'false');
    await expect(b.locator('#rx-preview')).toHaveCount(0);
    await b.getByRole('button', { name: 'Show preview' }).click();
    await expect(b.getByRole('button', { name: 'Hide preview' })).toHaveAttribute('aria-expanded', 'true');
    await expect(b.locator('#rx-preview')).toContainText('℞ Draft — not yet signed');
    await expect(b.locator('#rx-preview')).toContainText('Paracetamol 500 mg — 1 tablet, 1-0-1');
    await expect(b.locator('#rx-preview')).toContainText('After food');
    await b.getByRole('button', { name: 'Hide preview' }).click();
    await expect(b.locator('#rx-preview')).toHaveCount(0);
  });

  test('"No medicines needed": only offered with no rows; completes the step; the visit then signs with no prescription call', async ({ page, api }) => {
    await openConsult(page, api, { step: 'prescription' });
    const cb = page.getByRole('checkbox', { name: 'No medicines needed for this visit' });
    await expect(cb).not.toBeChecked();
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription');
    await cb.check();
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription (complete)');
    // Remembered across a reload (per visit, this browser session).
    await page.reload();
    await expect(page.getByRole('checkbox', { name: 'No medicines needed for this visit' })).toBeChecked();
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription (complete)');
    // Adding a medicine supersedes it and the checkbox goes away with the empty state; removing it leaves the flag cleared.
    await addMed(page);
    await expect(cb).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove medicine 1' }).click();
    await expect(page.getByRole('checkbox', { name: 'No medicines needed for this visit' })).not.toBeChecked();
    await page.getByRole('checkbox', { name: 'No medicines needed for this visit' }).check();
    // Sign: the diagnosis is the only thing needed, and no prescription is created or signed.
    await gotoStep(page, 'Assessment');
    await L.dx(page).fill('Common cold');
    await L.signHeader(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    expect(api.callsTo('POST', /prescriptions$/)).toHaveLength(0);
    expect(api.callsTo('POST', /prescriptions\/[^/]+\/sign$/)).toHaveLength(0);
    expect(api.callsTo('PUT', /prescriptions/)).toHaveLength(0);
    expect(api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)).toHaveLength(1);
  });
});

test.describe('orders & follow-up step', () => {
  test.use({ viewport: { width: 1280, height: 900 } });
  const search = (p) => p.getByRole('combobox', { name: 'Search lab tests' });
  const labList = (p) => p.getByRole('list', { name: 'Lab tests' });
  const nextSteps = (api) => lastDraft(api)?.nextSteps;

  test('lab search combobox: typing filters, arrow keys move the active option, Enter adds it, Esc closes the list', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: LABS });
    await expect(search(page)).toHaveAttribute('aria-expanded', 'false');
    await search(page).fill('u');
    const list = page.getByRole('listbox', { name: 'Matching lab tests' });
    await expect(list).toBeVisible();
    await expect(search(page)).toHaveAttribute('aria-expanded', 'true');
    const names = await list.getByRole('option').allTextContents();
    expect(names.length).toBeGreaterThan(1);
    await expect(list.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true');
    await expect(search(page)).toHaveAttribute('aria-activedescendant', 'lab-test-opt-0');
    await page.keyboard.press('ArrowDown');
    await expect(list.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(search(page)).toHaveAttribute('aria-activedescendant', 'lab-test-opt-1');
    await page.keyboard.press('ArrowUp');
    await expect(list.getByRole('option').nth(0)).toHaveAttribute('aria-selected', 'true');
    // Esc closes the list without adding anything or closing anything else.
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(labList(page).getByRole('listitem')).toHaveCount(0);
    await expect(search(page)).toHaveValue('u');
    // Reopen by typing; ArrowDown then Enter adds the SECOND match.
    await search(page).fill('hs');
    await expect(list.getByRole('option', { name: /hs-CRP/ })).toBeVisible();
    await search(page).fill('');
    await search(page).fill('u');
    await page.keyboard.press('ArrowDown');
    const second = (await list.getByRole('option').nth(1).locator('span').first().textContent()).trim();
    await page.keyboard.press('Enter');
    await expect(labList(page).getByRole('listitem')).toHaveCount(1);
    await expect(labList(page).getByRole('listitem').first()).toContainText(second);
    await expect(search(page)).toHaveValue('');
    await expect(list).toHaveCount(0);
    await saved(page);
    await expect.poll(() => nextSteps(api)?.length).toBe(1);
    expect(nextSteps(api)[0].description).toBe(`Lab tests suggested: ${second}. Repeat in 4 weeks.`);
    await shot(page, 'v2-orders-combobox');
  });

  test('lab search: a test that is not on the list can be added as typed, and an added test no longer appears in the results', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: LABS });
    await search(page).fill('Cystatin C');
    await expect(page.getByRole('option', { name: 'Add “Cystatin C” as typed' })).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(labList(page)).toContainText('Cystatin C');
    await search(page).fill('Cystatin');
    await expect(page.getByRole('option', { name: /as typed/ })).toBeVisible(); // a different name, so still addable
    await search(page).fill('hs-CRP');
    await page.keyboard.press('Enter');
    await search(page).fill('hs-CRP');
    await expect(page.getByRole('option', { name: /^hs-CRP/ })).toHaveCount(0);
  });

  test('at most 5 recommended chips; "Browse all N" lists the rest; adding a chip swaps in the next one', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: LABS });
    const group = page.getByRole('group', { name: 'Recommended from the latest report' });
    const chips = group.getByRole('button', { name: /^Add / });
    await expect(chips).toHaveCount(5);
    await expect(chips.first()).toHaveAccessibleName('Add HbA1c, Retest');
    await expect(chips.nth(1)).toHaveAccessibleName('Add UACR, Baseline');
    const browse = group.locator('button[aria-controls="lab-browse"]');
    await expect(browse).toHaveText('Browse all 15 →'); // 12 recommended + 3 panels
    await expect(browse).toHaveAttribute('aria-expanded', 'false');
    await browse.click();
    await expect(browse).toHaveAttribute('aria-expanded', 'true');
    const all = page.getByRole('group', { name: 'All lab tests' });
    await expect(all.getByRole('button')).toHaveCount(15);
    await expect(all).toContainText('T2 — Standard Panel');
    await shot(page, 'v2-orders-browse');
    // Adding from the full list works and removes it from both lists.
    await all.getByRole('button', { name: /AST/ }).click();
    await expect(all.getByRole('button')).toHaveCount(14);
    await expect(labList(page)).toContainText('AST');
    // Adding a chip keeps the count at 5 (the next recommendation takes its place).
    await chips.first().click();
    await expect(chips).toHaveCount(5);
    await expect(group.getByRole('button', { name: /^Add HbA1c/ })).toHaveCount(0);
    await expect(browse).toHaveText('Hide list');
    await browse.click();
    await expect(page.getByRole('group', { name: 'All lab tests' })).toHaveCount(0);
    await expect(browse).toHaveText('Browse all 15 →'); // the total does not shrink as tests are added
  });

  test('chips degrade gracefully: "Nothing is due for retest." and an unavailable-recommendations note', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: [] });
    await expect(page.getByText('Nothing is due for retest.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Browse all 3 →' })).toBeVisible(); // the three panels remain
  });

  test('recommendations failing to load still leaves search + panels', async ({ page, api }) => {
    api.override('GET', /^\/patients\/[^/]+\/effective-panel$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api, { step: 'orders' });
    await expect(page.getByText('Recommendations are unavailable right now — you can still search.')).toBeVisible();
    await search(page).fill('T1');
    await expect(page.getByRole('option', { name: /T1 — Essential Panel/ })).toBeVisible();
  });

  test('test rows: add several, remove one, remove the last (the lab step disappears from the PUT)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: LABS });
    for (const n of ['HbA1c', 'UACR', 'ApoB']) await page.getByRole('button', { name: new RegExp(`^Add ${n}`) }).click();
    await expect(labList(page).getByRole('listitem')).toHaveCount(3);
    await expect(labList(page).getByRole('listitem').first()).toContainText(/due \d{1,2} \w{3}/);
    await saved(page);
    await expect.poll(() => nextSteps(api)?.[0]?.description).toBe('Lab tests suggested: HbA1c, UACR, ApoB. Repeat in 4 weeks.');
    expect(nextSteps(api)).toHaveLength(1); // ONE merged lab step, not three
    await page.getByRole('button', { name: 'Remove UACR' }).click();
    await expect(labList(page).getByRole('listitem')).toHaveCount(2);
    await expect.poll(() => nextSteps(api)?.[0]?.description).toBe('Lab tests suggested: HbA1c, ApoB. Repeat in 4 weeks.');
    await page.getByRole('button', { name: 'Remove HbA1c' }).click();
    await page.getByRole('button', { name: 'Remove ApoB' }).click();
    await expect(page.getByText('No lab tests added.')).toBeVisible();
    await expect(page.getByLabel('Repeat in')).toHaveCount(0);
    await expect.poll(() => nextSteps(api)).toEqual([]);
    // A removed test is offered again.
    await expect(page.getByRole('button', { name: /^Add HbA1c/ })).toBeVisible();
  });

  test('"Repeat in" select: 2/4/8/12 weeks, defaults to 4, rewrites the description and the due date', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: LABS });
    await expect(page.getByLabel('Repeat in')).toHaveCount(0);
    await page.getByRole('button', { name: /^Add HbA1c/ }).click();
    const sel = page.getByLabel('Repeat in');
    expect(await sel.locator('option').evaluateAll((o) => o.map((x) => x.value))).toEqual(['2', '4', '8', '12']);
    await expect(sel).toHaveValue('4');
    await sel.selectOption('8');
    await expect(labList(page).getByRole('listitem').first()).toContainText('due');
    await saved(page);
    await expect.poll(() => nextSteps(api)?.[0]?.description).toBe('Lab tests suggested: HbA1c. Repeat in 8 weeks.');
    expect(nextSteps(api)[0].dueDate).toBe(F.localDate(-56));
    expect(nextSteps(api)[0].priority).toBe('MEDIUM');
  });

  test('instructions: priority limited to Medium/Low/Routine, optional due date, remove, blank rows are not sent', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    await expect(page.getByText('No other instructions yet.')).toBeVisible();
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    const sel = page.getByLabel('Priority for instruction 1');
    expect(await sel.locator('option').evaluateAll((o) => o.map((x) => x.textContent))).toEqual(['Medium', 'Low', 'Routine']);
    await expect(page.getByLabel('Instruction 1', { exact: true })).toHaveAttribute('maxlength', '500');
    await page.getByLabel('Instruction 1', { exact: true }).fill('Check BP daily');
    await sel.selectOption('LOW');
    await page.getByLabel('Due date for instruction 1').fill('2026-12-01');
    // Instruction 2 stays blank: it is not sent.
    await saved(page);
    await expect.poll(() => nextSteps(api)?.length).toBe(1);
    expect(nextSteps(api)).toEqual([{ description: 'Check BP daily', priority: 'LOW', dueDate: '2026-12-01' }]);
    await page.getByRole('button', { name: 'Remove instruction 2' }).click();
    await expect(page.getByLabel('Instruction 2', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove instruction 1' }).click();
    await expect.poll(() => nextSteps(api)).toEqual([]);
  });

  test('PUT draft bodies carry exactly the expected nextSteps: lab step + instruction in order, with the "Lab tests suggested:" prefix', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', labs: LABS });
    await page.getByRole('button', { name: '+ Add instruction' }).click();
    await page.getByLabel('Instruction 1', { exact: true }).fill('Walk 30 minutes daily');
    await page.getByRole('button', { name: /^Add HbA1c/ }).click();
    await page.getByRole('button', { name: /^Add UACR/ }).click();
    await page.getByRole('radio', { name: '12 wks', exact: true }).click();
    await saved(page);
    await expect.poll(() => lastDraft(api)?.followUpWeeks).toBe(12);
    expect(lastDraft(api).nextSteps).toEqual([
      { description: 'Walk 30 minutes daily', priority: 'MEDIUM' },
      { description: 'Lab tests suggested: HbA1c, UACR. Repeat in 4 weeks.', priority: 'MEDIUM', dueDate: F.localDate(-28) },
    ]);
    for (const s of lastDraft(api).nextSteps) expect(['MEDIUM', 'LOW', 'ROUTINE']).toContain(s.priority);
    expect(api.state.visits[Object.keys(api.state.visits)[0]].nextSteps).toHaveLength(2); // what the server holds
  });

  test('an existing lab step on the visit is read back into the list and edited in place', async ({ page, api }) => {
    await openConsult(page, api, {
      step: 'orders', labs: LABS,
      visit: { nextSteps: [{ description: 'Lab tests suggested: HbA1c, UACR. Repeat in 8 weeks.', priority: 'LOW', dueDate: F.localDate(-56) }, { description: 'Reduce salt', priority: 'ROUTINE' }], followUpWeeks: 4 },
    });
    await expect(labList(page).getByRole('listitem')).toHaveCount(2);
    await expect(page.getByLabel('Repeat in')).toHaveValue('8');
    await expect(page.getByLabel('Instruction 1', { exact: true })).toHaveValue('Reduce salt');
    await expect(page.getByRole('radio', { name: '4 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Remove UACR' }).click();
    await expect.poll(() => nextSteps(api)?.find((s) => s.description.startsWith('Lab'))?.description).toBe('Lab tests suggested: HbA1c. Repeat in 8 weeks.');
    // The lab step keeps its priority and its due date.
    const lab = nextSteps(api).find((s) => s.description.startsWith('Lab'));
    expect(lab.priority).toBe('LOW');
    expect(lab.dueDate).toBe(F.localDate(-56));
  });

  test('follow-up radiogroup: named, one checked, mouse and keyboard operable (Tab, Space/Enter, arrow keys)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    const group = page.getByRole('radiogroup', { name: 'Follow-up visit' });
    await expect(group.getByRole('radio')).toHaveCount(5);
    expect(await group.getByRole('radio').allTextContents()).toEqual(['None', '2 wks', '4 wks', '8 wks', '12 wks']);
    await expect(group.getByRole('radio', { name: 'None', exact: true })).toHaveAttribute('aria-checked', 'true');
    expect(await group.locator('[aria-checked="true"]').count()).toBe(1);
    await group.getByRole('radio', { name: '2 wks', exact: true }).click();
    await expect(group.getByRole('radio', { name: '2 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(group.getByRole('radio', { name: 'None', exact: true })).toHaveAttribute('aria-checked', 'false');
    // Keyboard: focus the checked radio, arrows move + select, Space/Enter on a focused radio selects it.
    await group.getByRole('radio', { name: '2 wks', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(group.getByRole('radio', { name: '4 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await expect(group.getByRole('radio', { name: '4 wks', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(group.getByRole('radio', { name: '8 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(group.getByRole('radio', { name: 'None', exact: true })).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('ArrowLeft'); // wraps
    await expect(group.getByRole('radio', { name: '12 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    // Only the checked radio is in the Tab order (roving tabindex).
    await expect(group.getByRole('radio', { name: '12 wks', exact: true })).toHaveAttribute('tabindex', '0');
    await expect(group.getByRole('radio', { name: 'None', exact: true })).toHaveAttribute('tabindex', '-1');
    await group.getByRole('radio', { name: '12 wks', exact: true }).focus();
    await page.keyboard.press('Tab'); // leaves the group
    expect(await group.evaluate((g) => g.contains(document.activeElement))).toBe(false);
    await page.keyboard.press('Shift+Tab');
    await expect(group.getByRole('radio', { name: '12 wks', exact: true })).toBeFocused();
    await page.keyboard.press('Space');
    await expect(group.getByRole('radio', { name: '12 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await saved(page);
    await expect.poll(() => lastDraft(api)?.followUpWeeks).toBe(12);
  });

  test('the follow-up explanation changes with the week count (and says nothing is added for None)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders' });
    const hint = page.locator('#followup-explain');
    await expect(hint).toContainText('No follow-up item will be added');
    await page.getByRole('radio', { name: '2 wks', exact: true }).click();
    await expect(hint).toContainText('“Book follow-up appointment (in 2 weeks)”');
    await expect(hint).toContainText("doesn't create the appointment");
    await page.getByRole('radio', { name: '12 wks', exact: true }).click();
    await expect(hint).toContainText('(in 12 weeks)');
    await expect(hint).not.toContainText('(in 2 weeks)');
    await page.getByRole('radio', { name: 'None', exact: true }).click();
    await expect(hint).toContainText('No follow-up item will be added');
    await expect(page.getByRole('radiogroup', { name: 'Follow-up visit' })).toHaveAccessibleDescription(/No follow-up item/);
    await shot(page, 'v2-orders-followup');
  });

  test('a follow-up saved as null (None) is sent as null, a number as a number', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', visit: { followUpWeeks: 8 } });
    await expect(page.getByRole('radio', { name: '8 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: 'None', exact: true }).click();
    await expect.poll(() => lastDraft(api)?.followUpWeeks).toBe(null);
  });

  test('raw backend text never leaks into a patient-visible field: orders carry only what the doctor typed', async ({ page, api }) => {
    await openConsult(page, api, { step: 'orders', context: true });
    await expect(page.locator('body')).not.toContainText('[AUTO]');
    await expect(page.locator('body')).not.toContainText(RAW_AUTO.slice(0, 20));
  });
});
