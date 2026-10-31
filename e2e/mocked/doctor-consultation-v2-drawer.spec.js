// Doctor appointment page v2 — TIER 3: the context drawer (Attention · Report · History · Documents), desktop behaviour.
// (The bottom-sheet behaviour at phone / tablet width is in doctor-consultation-v2-responsive.spec.js.)
const { test, expect, shot } = require('./test');
const F = require('./fixtures');
const {
  APPT, PATIENT, openConsult, L, gotoStep, RAW_AUTO,
} = require('./consult-helpers');

test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 } });

const tab = (page, name) => L.drawer(page).getByRole('tab', { name });
const openAttention = async (page) => { await L.tile(page, 'attention').click(); await expect(L.drawer(page)).toBeVisible(); };
const toastText = (page, text) => page.getByRole('alert').filter({ hasText: text });
const DRAWER_KEY = 'previu.consult.drawer';
const stored = (page) => page.evaluate((k) => sessionStorage.getItem(k), DRAWER_KEY);

/** Everywhere raw backend text could hide: visible text, DOM text, attribute values. */
async function rawLeaks(page) {
  return page.evaluate(() => {
    const re = /\[auto\]|triage:/i;
    const hits = [];
    if (re.test(document.body.innerText)) hits.push('innerText');
    if (re.test(document.body.textContent)) hits.push('textContent');
    document.querySelectorAll('*').forEach((el) => {
      for (const a of el.attributes) if (re.test(a.value)) hits.push(`${el.tagName}[${a.name}]=${a.value.slice(0, 60)}`);
    });
    return hits;
  });
}

test.describe('opening and closing', () => {
  test('closed by default: no drawer, the main column is full width, the Context button says collapsed', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await expect(L.drawer(page)).toHaveCount(0);
    await expect(L.header(page).getByRole('button', { name: 'Context' })).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.consult--drawer')).toHaveCount(0);
    // Nothing of the drawer is fetched-and-shown: the raw backend text is not on the page at all.
    expect(await rawLeaks(page)).toEqual([]);
  });

  test('opens from the Needs-attention tile and from the Context button, as a complementary region beside the work', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await L.header(page).getByRole('button', { name: 'Context' }).click();
    await expect(L.drawer(page)).toBeVisible();
    await expect(L.header(page).getByRole('button', { name: 'Context' })).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('complementary', { name: 'Patient context' })).toBeVisible();
    await expect(L.drawer(page)).not.toHaveAttribute('aria-modal', 'true'); // desktop: beside the work, not modal
    const d = await L.drawer(page).boundingBox();
    const main = await page.locator('.consult-main').boundingBox();
    expect(d.x, 'drawer is to the right of the work').toBeGreaterThanOrEqual(main.x + main.width - 1);
    expect(d.x + d.width).toBeLessThanOrEqual(1281);
    await shot(page, 'v2-drawer-open-desktop');
    // The Context button toggles it closed again.
    await L.header(page).getByRole('button', { name: 'Context' }).click();
    await expect(L.drawer(page)).toHaveCount(0);
    await openAttention(page);
    await expect(tab(page, /Attention/)).toHaveAttribute('aria-selected', 'true');
  });

  test('its four tabs are Attention, Report, History, Documents; the Attention tab carries the urgent count', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    expect(await L.drawer(page).getByRole('tab').allTextContents()).toEqual(['Attention2 urgent', 'Report', 'History', 'Documents']);
    await expect(L.drawer(page).getByRole('tablist', { name: 'Context sections' })).toBeVisible();
    await expect(L.drawer(page).getByRole('heading', { level: 2, name: 'Patient context' })).toBeVisible();
  });

  test('Esc closes it and focus returns to the control that opened it (tile, then the Context button)', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await L.tile(page, 'attention').focus();
    await page.keyboard.press('Enter');
    await expect(L.drawer(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(L.drawer(page)).toHaveCount(0);
    await expect(L.tile(page, 'attention')).toBeFocused();
    const ctx = L.header(page).getByRole('button', { name: 'Context' });
    await ctx.focus();
    await page.keyboard.press('Enter');
    await expect(L.drawer(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(L.drawer(page)).toHaveCount(0);
    await expect(ctx).toBeFocused();
  });

  test('the close button closes it', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await L.drawer(page).getByRole('button', { name: 'Close context' }).click();
    await expect(L.drawer(page)).toHaveCount(0);
  });

  test('Esc closes only the dialog on top when one is open over the drawer', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await L.menuBtn(page).click();
    await page.getByRole('menuitem', { name: 'Appointment details' }).click();
    await expect(page.getByRole('dialog', { name: 'Appointment details' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Appointment details' })).toHaveCount(0);
    await expect(L.drawer(page)).toBeVisible();
  });

  test('it stays open while moving between steps', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    for (const s of ['Prescription', 'Orders', 'Review', 'Assessment']) {
      await gotoStep(page, s);
      await expect(L.drawer(page)).toBeVisible();
    }
  });

  test('the drawer tabs are operable by keyboard: arrows, Home/End, one tab stop, the panel is labelled by its tab', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await expect(tab(page, /Attention/)).toBeFocused(); // focus moves in when it opens
    await expect(tab(page, /Attention/)).toHaveAttribute('tabindex', '0');
    await expect(tab(page, 'Report')).toHaveAttribute('tabindex', '-1');
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'Report')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Report')).toBeFocused();
    await expect(L.drawer(page).getByRole('tabpanel')).toHaveAccessibleName('Report');
    await page.keyboard.press('End');
    await expect(tab(page, 'Documents')).toBeFocused();
    await page.keyboard.press('ArrowRight'); // wraps
    await expect(tab(page, /Attention/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowLeft'); // wraps back
    await expect(tab(page, 'Documents')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(tab(page, /Attention/)).toBeFocused();
    expect(await L.drawer(page).locator('[role=tab][aria-selected=true]').count()).toBe(1);
    // Tab leaves the tablist into the panel (a single tab stop), Enter on a focused tab selects it too.
    await page.keyboard.press('Tab');
    expect(await L.drawer(page).getByRole('tablist').evaluate((t) => t.contains(document.activeElement))).toBe(false);
    await tab(page, 'History').focus();
    await page.keyboard.press('Enter');
    await expect(tab(page, 'History')).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('attention tab', () => {
  test('the raw backend format never appears anywhere: no "[AUTO]" and no "triage:" in text or attributes, on any tab', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    expect(RAW_AUTO).toContain('[AUTO] triage:7b686028');
    await openAttention(page);
    await L.drawer(page).getByRole('button', { name: 'Show' }).click(); // reveal the routine group too
    expect(await rawLeaks(page), 'attention tab').toEqual([]);
    for (const t of ['Report', 'History', 'Documents']) {
      await tab(page, t).click();
      expect(await rawLeaks(page), t).toEqual([]);
    }
    for (const s of ['Prescription', 'Orders', 'Review']) { await gotoStep(page, s); expect(await rawLeaks(page), s).toEqual([]); }
    // And what the clinician reads is the clean sentence.
    await tab(page, /Attention/).click();
    await expect(L.drawer(page)).toContainText('Overall high risk — HbA1c 7.3 %, TG/HDL 4.00. Immediate navigator review required.');
    await shot(page, 'v2-drawer-attention');
  });

  test('"Needs action now" comes before "Routine"; only open items; acute first; routine collapsed until "Show"', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    const now = L.drawer(page).getByRole('heading', { level: 3, name: 'Needs action now · 2' });
    const routine = L.drawer(page).getByRole('heading', { level: 3, name: /^Routine · 2/ });
    await expect(now).toBeVisible();
    await expect(routine).toBeVisible();
    expect((await now.boundingBox()).y).toBeLessThan((await routine.boundingBox()).y);
    const titles = () => L.drawer(page).locator('.consult-item__title').allTextContents();
    expect(await titles()).toEqual([
      'Overall high risk — HbA1c 7.3 %, TG/HDL 4.00. Immediate navigator review required.',
      'Renal organ threat — eGFR 41.',
    ]);
    await expect(L.drawer(page).locator('.consult-item', { hasText: 'Overall high risk' }).locator('.badge')).toHaveText('Acute alert');
    await expect(L.drawer(page).locator('.consult-item', { hasText: 'Renal organ threat' })).toContainText(/due \d{1,2} \w{3}/);
    await expect(L.drawer(page)).not.toContainText('Already done item'); // completed items are not "open"
    const show = L.drawer(page).getByRole('button', { name: 'Show' });
    await expect(show).toHaveAttribute('aria-expanded', 'false');
    await show.click();
    await expect(L.drawer(page).getByRole('button', { name: 'Hide' })).toHaveAttribute('aria-expanded', 'true');
    expect(await titles()).toEqual([
      'Overall high risk — HbA1c 7.3 %, TG/HDL 4.00. Immediate navigator review required.',
      'Renal organ threat — eGFR 41.',
      'Schedule a 90-day re-panel',
      'UACR testing',
    ]);
    await expect(L.drawer(page)).not.toContainText('LAB.UACR');
    await expect(L.drawer(page)).not.toContainText('ORG.EGFR');
    await L.drawer(page).getByRole('button', { name: 'Hide' }).click();
    expect(await titles()).toHaveLength(2);
  });

  test('every item has a named checkbox that says what it marks done', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await expect(L.drawer(page).getByRole('checkbox', { name: 'Mark done: Renal organ threat — eGFR 41.' })).toBeVisible();
    await expect(L.drawer(page).getByRole('checkbox')).toHaveCount(2);
  });

  test('ticking an item calls the action-item update API and the counts change live (tile, tab badge, group heading)', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await expect(L.tile(page, 'attention')).toContainText('2 urgent open items');
    await L.drawer(page).getByRole('checkbox', { name: /Mark done: Overall high risk/ }).click();
    const put = await api.waitForCall('PUT', /^\/doctor\/action-items\/a1$/);
    expect(put.body).toEqual({ completed: true });
    await expect(L.tile(page, 'attention')).toContainText('1 urgent open item');
    await expect(L.tile(page, 'attention')).not.toContainText('items');
    await expect(L.drawer(page).getByRole('heading', { level: 3, name: 'Needs action now · 1' })).toBeVisible();
    await expect(tab(page, /Attention/)).toContainText('1 urgent');
    await expect(L.drawer(page).getByRole('checkbox')).toHaveCount(1);
    await L.drawer(page).getByRole('checkbox', { name: /Mark done: Renal/ }).click();
    await api.waitForCall('PUT', /^\/doctor\/action-items\/a2$/);
    await expect(L.tile(page, 'attention')).toContainText('Nothing urgent');
    await expect(L.tile(page, 'attention')).not.toHaveClass(/consult-tile--bad/);
    await expect(L.drawer(page).getByText('Nothing urgent is open.')).toBeVisible();
    await expect(tab(page, /Attention/).locator('.consult-dtab__n')).toHaveCount(0);
    await shot(page, 'v2-drawer-attention-cleared');
  });

  test('ticking a routine item leaves the urgent count alone but reduces the routine count', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await L.drawer(page).getByRole('button', { name: 'Show' }).click();
    await L.drawer(page).getByRole('checkbox', { name: /Mark done: UACR testing/ }).click();
    await api.waitForCall('PUT', /^\/doctor\/action-items\/a4$/);
    await expect(L.drawer(page).getByRole('heading', { level: 3, name: /^Routine · 1/ })).toBeVisible();
    await expect(L.tile(page, 'attention')).toContainText('2 urgent open items');
  });

  test('a failed update says so and changes nothing', async ({ page, api }) => {
    api.override('PUT', /^\/doctor\/action-items\/[^/]+$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await L.drawer(page).getByRole('checkbox', { name: /Mark done: Renal/ }).click();
    await expect(toastText(page, "Couldn't update that item")).toBeVisible();
    await expect(L.tile(page, 'attention')).toContainText('2 urgent open items');
    await expect(L.drawer(page).getByRole('checkbox')).toHaveCount(2);
  });

  test('empty and failed states', async ({ page, api }) => {
    await openConsult(page, api); // no items at all
    await openAttention(page);
    await expect(L.drawer(page).getByText('Nothing urgent is open.')).toBeVisible();
    await expect(L.drawer(page).getByText('Nothing outstanding.')).toBeVisible();
    await expect(L.drawer(page).getByRole('button', { name: 'Show' })).toHaveCount(0);
  });

  test('when the context cannot be loaded the drawer says so instead of "Nothing urgent"', async ({ page, api }) => {
    api.override('GET', /^\/doctor\/(triage-reports|action-items)$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api);
    await openAttention(page);
    await expect(L.drawer(page).getByText('Couldn’t load open items.')).toBeVisible();
    await expect(L.drawer(page)).not.toContainText('Nothing urgent is open');
  });
});

test.describe('report tab', () => {
  test('shows risk score, level, date, change since the previous report, key findings and the recommendation', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await tab(page, 'Report').click();
    const panel = L.drawer(page).getByRole('tabpanel');
    await expect(panel.getByRole('heading', { level: 3, name: 'Before the visit' })).toBeVisible();
    await expect(panel.locator('.stat-value')).toHaveText('65');
    await expect(panel.locator('.badge')).toHaveText('HIGH');
    await expect(panel).toContainText(/Report \d{1,2} \w{3} \d{4}/);
    await expect(panel).toContainText('▲ 7 since previous');
    await expect(panel.locator('.field-group', { hasText: 'Key findings' })).toContainText('HbA1c 7.3 % · TG/HDL ratio 4.00');
    await expect(panel.locator('.field-group', { hasText: 'Recommendation' })).toContainText('Repeat HbA1c and lipid profile in 3 months');
    await expect(panel.getByRole('button', { name: 'Open full record →' })).toBeVisible();
    await shot(page, 'v2-drawer-report');
  });

  test('plain-text findings, a falling score, no change, and long text is clipped', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    api.state.triageReports = [
      { id: 't1', consensusRiskScore: 40, consensusRiskLevel: 'moderate', drawDate: F.localDate(2), claudeKeyFindings: `Plain text finding ${'x'.repeat(400)}`, claudeRecommendation: 'Review.' },
      { id: 't0', consensusRiskScore: 52, consensusRiskLevel: 'HIGH', drawDate: F.localDate(90) },
    ];
    await page.reload();
    await expect(L.tile(page, 'attention')).toContainText('Report risk 40 MODERATE');
    await openAttention(page);
    await tab(page, 'Report').click();
    const panel = L.drawer(page).getByRole('tabpanel');
    await expect(panel.locator('.badge')).toHaveText('MODERATE');
    await expect(panel).toContainText('▼ 12 since previous');
    await expect(panel.locator('.field-group', { hasText: 'Key findings' })).toContainText(/Plain text finding x+…$/);
    api.state.triageReports = [{ id: 't1', consensusRiskScore: 40, consensusRiskLevel: 'LOW', drawDate: F.localDate(2) }, { id: 't0', consensusRiskScore: 40, consensusRiskLevel: 'LOW', drawDate: F.localDate(30) }];
    await page.reload();
    await openAttention(page);
    await tab(page, 'Report').click();
    await expect(L.drawer(page).getByRole('tabpanel')).toContainText('no change since previous');
  });

  test('no report: says there is nothing to brief on, and the record is still one click away', async ({ page, api }) => {
    await openConsult(page, api);
    await openAttention(page);
    await tab(page, 'Report').click();
    await expect(L.drawer(page)).toContainText('No triage report yet — nothing to brief on.');
    await expect(L.drawer(page).getByRole('button', { name: 'Open full record →' })).toBeVisible();
  });

  test('"Open full record" goes to the patient record', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await tab(page, 'Report').click();
    await L.drawer(page).getByRole('button', { name: 'Open full record →' }).click();
    await expect(page).toHaveURL(new RegExp(`/doctor/patients/${PATIENT}$`));
  });
});

test.describe('history tab', () => {
  test('lists the last visits (not this one) and the signed prescriptions with their medicines', async ({ page, api }) => {
    await openConsult(page, api, { context: true, visit: {} });
    api.state.patientVisitsStaff.unshift(F.visit({ id: 'vPre', appointmentId: APPT, status: 'DRAFT', diagnosisText: 'THIS visit' }), F.visit({ id: 'v-draft', appointmentId: 'x', status: 'DRAFT', diagnosisText: null }));
    await openAttention(page);
    await tab(page, 'History').click();
    const panel = L.drawer(page).getByRole('tabpanel');
    await expect(panel.getByRole('heading', { level: 3, name: 'Last visits' })).toBeVisible();
    await expect(panel).toContainText('Type 2 diabetes — review');
    await expect(panel).toContainText('Seasonal allergic rhinitis');
    await expect(panel).toContainText('No diagnosis recorded');
    await expect(panel).not.toContainText('THIS visit');
    await expect(panel.locator('.consult-item', { hasText: 'Type 2 diabetes' }).locator('.badge')).toHaveText('Signed');
    await expect(panel.locator('.consult-item', { hasText: 'No diagnosis recorded' }).locator('.badge')).toHaveText('Draft');
    await expect(panel.locator('.consult-item', { hasText: 'Type 2 diabetes' })).toContainText('Dr. Priya Nair');
    await expect(panel.getByRole('heading', { level: 3, name: 'Signed prescriptions' })).toBeVisible();
    const rx = panel.getByTestId('prev-rx');
    await expect(rx).toHaveCount(1);
    await expect(rx).toContainText('RX-2026-000031');
    await expect(rx).toContainText('Metformin 500 mg — 1 tablet, 1-0-1 (Morning and night) for 30 days');
    await expect(rx).toContainText('Paracetamol 500 mg — 1 tablet, 1-0-1');
    await shot(page, 'v2-drawer-history');
  });

  test('at most 5 recent visits are listed', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    api.state.patientVisitsStaff = Array.from({ length: 8 }, (_, i) => F.visit({ id: `h${i}`, appointmentId: `h${i}`, status: 'SIGNED', diagnosisText: `Dx ${i}`, signedAt: F.localDateTime(60 * 24 * (i + 1)) }));
    await openAttention(page);
    await tab(page, 'History').click();
    await expect(L.drawer(page).getByRole('tabpanel').locator('.consult-item').filter({ hasText: /^Dx / })).toHaveCount(5);
  });

  test('empty history says so; a failing history load offers Retry', async ({ page, api }) => {
    let fail = true;
    api.override('GET', /^\/doctor\/patients\/[^/]+\/visits$/, () => (fail ? { status: 500, json: { message: 'x' } } : undefined));
    await openConsult(page, api);
    await openAttention(page);
    await tab(page, 'History').click();
    await expect(L.drawer(page).getByText('Couldn’t load earlier visits.')).toBeVisible();
    fail = false;
    await L.drawer(page).getByRole('button', { name: 'Retry' }).click();
    await expect(L.drawer(page).getByText('No earlier visits on record.')).toBeVisible();
    await expect(L.drawer(page).getByText('No previous prescriptions.')).toBeVisible();
  });

  const EXISTING = [{ drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '2 tablets', frequency: '0-0-1', durationDays: 3, instructions: 'keep me' }];
  const copyBtn = (page) => L.drawer(page).getByRole('button', { name: 'Copy medicines into this prescription' });

  test('"Copy medicines" adds only the missing drugs, never overwrites an existing row, and a second click adds nothing', async ({ page, api }) => {
    await openConsult(page, api, { context: true, rx: EXISTING });
    await openAttention(page);
    await tab(page, 'History').click();
    await copyBtn(page).click();
    await expect(page.getByText('Added 1 medicine to this prescription (1 already there)')).toBeVisible();
    await gotoStep(page, 'Prescription');
    const b = L.builder(page);
    await expect(b.locator('tbody tr')).toHaveCount(2);
    // The existing Paracetamol row is exactly as the doctor left it.
    await expect(b.getByLabel('Medicine 1 name')).toHaveValue('Paracetamol');
    await expect(b.getByLabel('Medicine 1 dose')).toHaveValue('2 tablets');
    await expect(b.getByLabel('Medicine 1 duration in days')).toHaveValue('3');
    await expect(b.getByLabel('Medicine 1 instructions')).toHaveValue('keep me');
    await expect(b.getByRole('group', { name: 'Medicine 1 frequency' }).getByRole('button', { name: '0-0-1', exact: true })).toHaveAttribute('aria-pressed', 'true');
    // The new row carries the source prescription's values.
    await expect(b.getByLabel('Medicine 2 name')).toHaveValue('Metformin');
    await expect(b.getByLabel('Medicine 2 dose')).toHaveValue('1 tablet');
    await expect(b.getByLabel('Medicine 2 duration in days')).toHaveValue('30');
    await expect(L.step(page, /^Prescription/)).toContainText('2 medicines');
    // Second click: 0 added, the toast says so, nothing changes.
    await expect(L.drawer(page)).toBeVisible();
    await copyBtn(page).click();
    await expect(page.getByText('Nothing added — those medicines are already in this prescription')).toBeVisible();
    await expect(b.locator('tbody tr')).toHaveCount(2);
    // What is saved is what the builder shows.
    await b.getByRole('button', { name: 'Save draft' }).click();
    const put = await api.waitForCall('PUT', /^\/doctor\/prescriptions\/rxPre$/);
    expect(put.body.items.map((i) => i.drugName)).toEqual(['Paracetamol', 'Metformin']);
    expect(put.body.items[0]).toMatchObject({ dose: '2 tablets', frequency: '0-0-1', durationDays: 3, instructions: 'keep me' });
    await shot(page, 'v2-drawer-history-copied');
  });

  test('copying into an empty prescription adds everything', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await tab(page, 'History').click();
    await copyBtn(page).click();
    await expect(page.getByText('Added 2 medicines to this prescription')).toBeVisible();
    await gotoStep(page, 'Prescription');
    await expect(L.builder(page).locator('tbody tr')).toHaveCount(2);
    await expect(L.step(page, /^Prescription/)).toHaveAccessibleName('Prescription (complete)');
  });

  test('on a signed visit the copy button is disabled', async ({ page, api }) => {
    api.state.visits.vSigned = F.visit({ id: 'vSigned', appointmentId: APPT, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Viral fever', signedAt: F.localDateTime(60) });
    await openConsult(page, api, { context: true, status: 'COMPLETED', wait: false });
    await page.getByRole('button', { name: 'Open visit summary' }).click();
    await expect(L.panel(page)).toBeVisible();
    await openAttention(page);
    await tab(page, 'History').click();
    await expect(copyBtn(page)).toBeDisabled();
  });
});

test.describe('documents tab', () => {
  test('renders the patient documents with a filter; empty and error states', async ({ page, api }) => {
    api.override('GET', /^\/patients\/[^/]+\/health-records$/, () => ({
      status: 200, json: { content: [
        { id: 'd1', fileName: 'cbc-oct.pdf', recordType: 'BLOOD_TEST', uploadedAt: F.localDateTime(60 * 24 * 3), uploadedByName: 'Nina Navigator', fileSizeBytes: 204800 },
        { id: 'd2', fileName: 'xray.png', recordType: 'SCAN', uploadedAt: F.localDateTime(60 * 24 * 10) },
      ], totalElements: 2, totalPages: 1 },
    }));
    await openConsult(page, api);
    await openAttention(page);
    await tab(page, 'Documents').click();
    const panel = L.drawer(page).getByRole('tabpanel');
    await expect(panel.getByRole('heading', { level: 3, name: 'Uploaded documents' })).toBeVisible();
    await expect(panel).toContainText('cbc-oct.pdf');
    await expect(panel).toContainText('xray.png');
    await expect(panel.getByRole('button', { name: /^All \(2\)/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'View' })).toHaveCount(2);
    await expect(panel.getByRole('button', { name: 'Open full record' })).toBeVisible();
    await shot(page, 'v2-drawer-documents');
  });

  test('no documents / failed load', async ({ page, api }) => {
    await openConsult(page, api);
    await openAttention(page);
    await tab(page, 'Documents').click();
    await expect(L.drawer(page)).toContainText('No documents uploaded yet.');
    api.override('GET', /^\/patients\/[^/]+\/health-records$/, () => ({ status: 500, json: { message: 'x' } }));
    await tab(page, 'Report').click();
    await tab(page, 'Documents').click();
    await expect(L.drawer(page)).toContainText('Could not load documents for this patient.');
  });
});

test.describe('remembering the drawer (sessionStorage)', () => {
  test('open + tab are remembered across a reload on a wide screen', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await tab(page, 'History').click();
    expect(JSON.parse(await stored(page))).toEqual({ open: true, tab: 'history' });
    await page.reload();
    await expect(L.panel(page)).toBeVisible();
    await expect(L.drawer(page)).toBeVisible();
    await expect(tab(page, 'History')).toHaveAttribute('aria-selected', 'true');
  });

  test('closing is remembered too, and the last tab is where the Context button reopens it (the tile always means Attention)', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await openAttention(page);
    await tab(page, 'Report').click();
    await page.keyboard.press('Escape');
    expect(JSON.parse(await stored(page))).toEqual({ open: false, tab: 'report' });
    await page.reload();
    await expect(L.panel(page)).toBeVisible();
    await expect(L.drawer(page)).toHaveCount(0);
    await L.header(page).getByRole('button', { name: 'Context' }).click();
    await expect(tab(page, 'Report')).toHaveAttribute('aria-selected', 'true');
    await L.header(page).getByRole('button', { name: 'Context' }).click();
    await L.tile(page, 'attention').click();
    await expect(tab(page, /Attention/)).toHaveAttribute('aria-selected', 'true');
  });

  test('a corrupt stored value is ignored (drawer closed on Attention)', async ({ page, api }) => {
    await page.addInitScript((k) => { try { sessionStorage.setItem(k, '{not json'); } catch { /* */ } }, DRAWER_KEY);
    await openConsult(page, api, { context: true });
    await expect(L.drawer(page)).toHaveCount(0);
    await openAttention(page);
    await expect(tab(page, /Attention/)).toHaveAttribute('aria-selected', 'true');
  });

  test('an unknown stored tab falls back to Attention', async ({ page, api }) => {
    await page.addInitScript((k) => { try { sessionStorage.setItem(k, JSON.stringify({ open: true, tab: 'bogus' })); } catch { /* */ } }, DRAWER_KEY);
    await openConsult(page, api, { context: true });
    await expect(L.drawer(page)).toBeVisible();
    await expect(tab(page, /Attention/)).toHaveAttribute('aria-selected', 'true');
  });
});
