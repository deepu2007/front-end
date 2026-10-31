// Doctor appointment page v2 — TIER 2, step 4: Review & sign (checklist, Edit jumps, "Check before signing",
// the two entry points to ONE confirm dialog / ONE sign sequence, partial failure, read-only after success).
const { test, expect, shot } = require('./test');
const F = require('./fixtures');
const {
  APPT, openConsult, L, gotoStep, openSignDialog,
} = require('./consult-helpers');

test.use({ role: 'DOCTOR' });

const heading = (page, name) => page.getByRole('heading', { level: 2, name, exact: true });
const RX = [
  { drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, instructions: 'After food' },
  { drugName: 'Pantoprazole', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-0', durationDays: 7 },
];
const FULL = {
  visit: {
    diagnosisText: 'Viral fever with mild throat infection', diagnosisCodes: ['J06.9'], adviceForPatient: 'Rest and drink plenty of fluids.', followUpWeeks: 4,
    nextSteps: [{ description: 'Lab tests suggested: HbA1c, UACR. Repeat in 4 weeks.', priority: 'MEDIUM', dueDate: F.localDate(-28) }, { description: 'Walk daily', priority: 'LOW' }],
  },
  rx: RX,
};
const row = (page, key) => page.getByTestId(`review-${key}`);
const icon = (page, key) => row(page, key).locator('.consult-check__icon');

/** The mutating calls of the sign flow, in order, with consecutive duplicates (autosave PUTs) collapsed. */
const signSequence = (api) => {
  const seq = api.calls
    .filter((c) => c.method !== 'GET' && !(c.method === 'POST' && c.path === '/doctor/visits') && !/prescriptions\/check$/.test(c.path) && !/\/doctor\/notes/.test(c.path))
    .map((c) => `${c.method} ${c.path.replace(/\/[^/]+(?=\/sign$)/, '/:id').replace(/^(\/doctor\/(?:visits|prescriptions))\/[^/]+$/, '$1/:id')}`);
  return seq.filter((s, i) => s !== seq[i - 1]);
};

test.describe('review checklist', () => {
  test('a complete visit: every row is ✓ with the right summary; the right rows are tagged "Patient sees"', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, step: 'review' });
    await expect(heading(page, 'Review & sign')).toBeVisible();
    for (const k of ['diagnosis', 'advice', 'prescription', 'orders']) await expect(icon(page, k), k).toHaveText('✓');
    await expect(row(page, 'diagnosis')).toContainText('Viral fever with mild throat infection · J06.9');
    await expect(row(page, 'advice')).toContainText('Rest and drink plenty of fluids.');
    await expect(row(page, 'prescription')).toContainText('Prescription · 2 medicines');
    await expect(row(page, 'prescription')).toContainText('Paracetamol 500 mg — 1 tablet, 1-0-1 (Morning and night) for 5 days');
    await expect(row(page, 'prescription')).toContainText('Pantoprazole 40 mg');
    await expect(row(page, 'orders')).toContainText('HbA1c, UACR · 1 instruction · follow-up in 4 weeks');
    for (const k of ['diagnosis', 'advice', 'prescription', 'orders']) await expect(row(page, k).getByText('Patient sees'), k).toBeVisible();
    // Statuses are also words for assistive tech, not only glyphs.
    await expect(row(page, 'diagnosis').locator('.sr-only')).toHaveText('Complete: ');
    await expect(page.getByText('On sign: the visit summary and any prescription are sent to Chitra’s app')).toBeVisible();
    await shot(page, 'v2-review-complete');
  });

  test('an empty visit: diagnosis and prescription are "!" (todo), advice and orders are "–" (optional) and untagged where nothing is sent', async ({ page, api }) => {
    await openConsult(page, api, { step: 'review' });
    await expect(icon(page, 'diagnosis')).toHaveText('!');
    await expect(row(page, 'diagnosis')).toContainText('Required — add a diagnosis to enable signing');
    await expect(row(page, 'diagnosis').locator('.sr-only')).toHaveText('Needs attention: ');
    await expect(icon(page, 'advice')).toHaveText('–');
    await expect(row(page, 'advice')).toContainText('No advice written — optional');
    await expect(row(page, 'advice').locator('.sr-only')).toHaveText('Optional: ');
    await expect(icon(page, 'prescription')).toHaveText('!');
    await expect(row(page, 'prescription')).toContainText('Not done — add medicines or mark "No medicines needed"');
    await expect(row(page, 'prescription').getByText('Patient sees')).toHaveCount(0);
    await expect(icon(page, 'orders')).toHaveText('–');
    await expect(row(page, 'orders')).toContainText('Nothing added — optional');
    await expect(row(page, 'orders').getByText('Patient sees')).toHaveCount(0);
    await expect(L.signReview(page)).toBeDisabled();
    await expect(L.signReview(page)).toHaveAccessibleDescription('Add a diagnosis to enable signing.');
    await shot(page, 'v2-review-empty');
  });

  test('"No medicines needed" shows as ✓ "No medicines needed" on the Prescription row (not patient-visible)', async ({ page, api }) => {
    await openConsult(page, api, { step: 'prescription', visit: { diagnosisText: 'Cold' } });
    await page.getByRole('checkbox', { name: 'No medicines needed for this visit' }).check();
    await gotoStep(page, 'Review');
    await expect(icon(page, 'prescription')).toHaveText('✓');
    await expect(row(page, 'prescription')).toContainText('No medicines needed');
    await expect(row(page, 'prescription').getByText('Patient sees')).toHaveCount(0);
  });

  test('the checklist follows live edits made on the other steps', async ({ page, api }) => {
    await openConsult(page, api, { step: 'review' });
    await gotoStep(page, 'Assessment');
    await L.dx(page).fill('Migraine');
    await L.codes(page).fill('G43.9, R51');
    await gotoStep(page, 'Review');
    await expect(row(page, 'diagnosis')).toContainText('Migraine · G43.9, R51');
    await expect(icon(page, 'diagnosis')).toHaveText('✓');
    await expect(L.signReview(page)).toBeEnabled();
  });

  test('"Edit" on each row jumps to the step that owns it (and moves focus to its heading)', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, step: 'review' });
    for (const [rowKey, target] of [['diagnosis', 'Assessment'], ['advice', 'Assessment'], ['prescription', 'Prescription'], ['orders', 'Orders & follow-up']]) {
      await gotoStep(page, 'Review');
      await row(page, rowKey).getByRole('button', { name: /^Edit / }).click();
      await expect(heading(page, target), rowKey).toBeVisible();
      await expect(L.step(page, new RegExp(`^${target.split(' ')[0]}`))).toHaveAttribute('aria-current', 'step');
      await expect(page).toHaveURL(new RegExp(`step=${target.split(' ')[0].toLowerCase()}`));
      await expect(page.locator('#consult-step-title')).toBeFocused();
    }
    await gotoStep(page, 'Review');
    await expect(row(page, 'diagnosis').getByRole('button', { name: 'Edit Diagnosis' })).toBeVisible();
  });
});

test.describe('check before signing', () => {
  test('absent when allergies are known and no urgent item is open', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, step: 'review' });
    await expect(row(page, 'check')).toHaveCount(0);
    await expect(page.getByText('Check before signing')).toHaveCount(0);
  });

  test('present when allergies are unavailable; says so; has no Edit; disappears once the lookup works', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, allergies: 'omit', step: 'review' });
    const check = row(page, 'check');
    await expect(check).toContainText('Check before signing');
    await expect(check).toContainText('Allergies are not available — check the patient record before prescribing.');
    await expect(icon(page, 'check')).toHaveText('!');
    await expect(check.getByRole('button', { name: /^Edit/ })).toHaveCount(0);
    await shot(page, 'v2-review-check-allergies');
    api.state.omitAllergiesField = false;
    await page.reload();
    await expect(heading(page, 'Review & sign')).toBeVisible();
    await expect(row(page, 'check')).toHaveCount(0);
  });

  test('present while urgent items are unchecked (counted), and disappears when they are ticked off in the drawer', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, context: true, step: 'review' });
    const check = row(page, 'check');
    await expect(check).toContainText('2 urgent open items still unchecked.');
    await expect(check).not.toContainText('Allergies are not available');
    await check.getByRole('button', { name: 'View open items in the context panel' }).click();
    await expect(L.drawer(page)).toBeVisible();
    await expect(L.drawer(page).getByRole('tab', { name: /Attention/ })).toHaveAttribute('aria-selected', 'true');
    const boxes = L.drawer(page).getByRole('checkbox');
    await boxes.first().click();
    await expect(check).toContainText('1 urgent open item still unchecked.');
    await expect(check).not.toContainText('items');
    await L.drawer(page).getByRole('checkbox').first().click();
    await expect(row(page, 'check')).toHaveCount(0);
    expect(api.callsTo('PUT', /^\/doctor\/action-items\/[^/]+$/).map((c) => c.body)).toEqual([{ completed: true }, { completed: true }]);
  });

  test('both reasons together read as one row', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, context: true, allergies: 'omit', step: 'review' });
    await expect(row(page, 'check')).toContainText('Allergies are not available');
    await expect(row(page, 'check')).toContainText('2 urgent open items still unchecked.');
    await expect(page.locator('[data-testid^=review-check]')).toHaveCount(1);
  });

  test('it is advice, not a gate: signing still works with it showing', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, context: true, allergies: 'omit', step: 'review' });
    await L.signReview(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
  });
});

test.describe('sign from Review and from the header', () => {
  const EXPECTED = ['PUT /doctor/visits/:id', 'POST /doctor/prescriptions', 'POST /doctor/prescriptions/:id/sign', 'POST /doctor/visits/:id/sign'];

  for (const via of ['header', 'review']) {
    test(`via the ${via} button: the confirm dialog opens and runs PUT visit -> POST prescription -> sign prescription -> sign visit`, async ({ page, api }) => {
      await openConsult(page, api, { step: 'review' });
      await gotoStep(page, 'Assessment');
      await L.dx(page).fill('Viral fever');
      await gotoStep(page, 'Prescription');
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      await L.rxSearch(page).fill('para');
      await page.getByRole('option', { name: /Paracetamol 500 mg/ }).click();
      await gotoStep(page, 'Review');
      const button = via === 'header' ? L.signHeader(page) : L.signReview(page);
      await expect(button).toBeEnabled();
      await button.click();
      const dlg = L.signDialog(page);
      await expect(dlg).toBeVisible();
      await expect(dlg).toContainText('Signing locks the diagnosis, advice, next steps and any prescription.');
      await expect(dlg.locator('.field-text')).toHaveText('Viral fever');
      await expect(dlg.getByRole('button', { name: 'Sign & complete' })).toBeFocused();
      await dlg.getByRole('button', { name: 'Sign & complete' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
      expect(signSequence(api)).toEqual(EXPECTED);
      expect(Object.values(api.state.visits)[0].status).toBe('SIGNED');
      expect(Object.values(api.state.prescriptions)).toHaveLength(1);
      expect(Object.values(api.state.prescriptions)[0].status).toBe('SIGNED');
    });
  }

  test('Esc on the dialog returns focus to the Review button that opened it', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, step: 'review' });
    await L.signReview(page).click();
    await expect(L.signDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(L.signDialog(page)).toHaveCount(0);
    await expect(L.signReview(page)).toBeFocused();
    expect(api.callsTo('POST', /sign$/)).toHaveLength(0);
  });

  test('partial failure from Review: the dialog explains it, the message stays on the Review step, retry completes without a second prescription', async ({ page, api }) => {
    let fail = true;
    api.override('POST', /^\/doctor\/visits\/[^/]+\/sign$/, () => (fail ? { status: 500, json: { message: 'x' } } : undefined));
    await openConsult(page, api, { ...FULL, step: 'review' });
    await L.signReview(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    const inDialog = L.signDialog(page).getByRole('alert');
    await expect(inDialog).toContainText('1 prescription was signed. The visit could not be signed.');
    await expect(L.signDialog(page).getByRole('button', { name: 'Try again' })).toBeEnabled();
    await L.signDialog(page).getByRole('button', { name: 'Keep editing' }).click();
    // The failure is not lost when the dialog is closed.
    await expect(page.getByRole('alert').filter({ hasText: 'The visit could not be signed.' })).toBeVisible();
    await shot(page, 'v2-review-partial-failure');
    fail = false;
    await L.signReview(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    expect(Object.values(api.state.prescriptions)).toHaveLength(1);
    expect(api.callsTo('POST', /^\/doctor\/prescriptions\/[^/]+\/sign$/).length).toBeLessThanOrEqual(2);
    expect(Object.values(api.state.visits)[0].status).toBe('SIGNED');
  });

  test('prescription sign failure: visit is not signed; the Review step still offers Sign', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/prescriptions\/[^/]+\/sign$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api, { ...FULL, step: 'review' });
    await L.signReview(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(L.signDialog(page).getByRole('alert')).toContainText('A prescription could not be signed, so the visit was not signed.');
    expect(api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)).toHaveLength(0);
    await L.signDialog(page).getByRole('button', { name: 'Keep editing' }).click();
    await expect(L.signReview(page)).toBeEnabled();
  });

  test('after success the Review step is read-only: no Sign button, no stale hint, "Signed", edits disabled everywhere', async ({ page, api }) => {
    await openConsult(page, api, { ...FULL, step: 'review' });
    await L.signReview(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
    await expect(L.panel(page).getByText(/This visit is now read-only/)).toBeVisible();
    await expect(L.signReview(page)).toHaveCount(0);
    await expect(L.signHeader(page)).toHaveCount(0);
    await expect(page.getByText('Add a diagnosis to enable signing')).toHaveCount(0);
    await expect(page.getByText('On sign: the visit summary')).toHaveCount(0);
    await expect(row(page, 'diagnosis')).toContainText('Viral fever with mild throat infection');
    await expect(L.step(page, /^Review/)).toHaveAccessibleName('Review & sign (complete)');
    await expect(L.badge(page)).toContainText('Completed');
    await shot(page, 'v2-review-signed');
    // Edit still navigates, to read-only fields.
    await row(page, 'diagnosis').getByRole('button', { name: /^Edit/ }).click();
    await expect(L.dx(page)).toBeDisabled();
    await expect(L.codes(page)).toBeDisabled();
    await expect(L.advice(page)).toBeDisabled();
    await gotoStep(page, 'Orders');
    await expect(page.getByRole('button', { name: '+ Add instruction' })).toHaveCount(0);
    await expect(page.getByLabel('Search lab tests')).toHaveCount(0);
    await expect(page.getByLabel('Instruction 1', { exact: true })).toBeDisabled();
    await expect(page.getByLabel('Repeat in')).toBeDisabled();
    await expect(page.getByRole('radio', { name: '4 wks', exact: true })).toBeDisabled();
    await expect(page.getByRole('radio', { name: '4 wks', exact: true })).toHaveAttribute('aria-checked', 'true');
    await gotoStep(page, 'Prescription');
    await expect(L.builder(page)).toContainText('RX-2026-000001');
    await expect(L.builder(page).getByRole('textbox')).toHaveCount(0);
    // Reloading shows the same state (the visit is SIGNED on the server).
    await page.reload();
    await expect(page.getByRole('button', { name: 'Open visit summary' })).toBeVisible();
  });

  test('a visit signed elsewhere: the PUT answers 409 and the page says so', async ({ page, api }) => {
    await openConsult(page, api);
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, () => ({ status: 409, json: { message: 'Visit already signed' } }));
    await L.dx(page).fill('Viral fever');
    await expect(page.getByRole('alert').filter({ hasText: 'This visit was already signed elsewhere — reload the page' })).toBeVisible();
    await expect(L.save(page)).toContainText('Not saved');
  });
});
