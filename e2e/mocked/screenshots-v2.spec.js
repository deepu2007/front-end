// Screenshots of the v2 doctor consultation (components/doctor/Consult*) for visual review.
// Writes v2-impl-*.png to MOCKED_SHOT_DIR (default: the shared scratch dir) — not an assertion suite.
const fs = require('fs');
const { test, expect } = require('./test');
const F = require('./fixtures');

const DIR = process.env.MOCKED_SHOT_DIR
  || '/tmp/claude-0/-home-user/9cc80a68-522f-5d0c-b73b-24c4e6036c5b/scratchpad/shots';
const APPT = F.IDS.apptWaiting;
const PATIENT = F.IDS.patientChitra;
const VISIT = 'visit-v2';

async function snap(page, name) {
  fs.mkdirSync(DIR, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${DIR}/v2-impl-${name}.png` });
}

const labStep = { description: 'Lab tests suggested: HbA1c, UACR. Repeat in 4 weeks.', priority: 'MEDIUM', dueDate: F.localDate(-28) };

function seed(api, { status = 'IN_CONSULTATION', signed = false, noVitals = false, oldVitals = false } = {}) {
  const s = api.state;
  s.queue = [F.queueEntry({
    appointmentId: APPT, patientId: PATIENT, patientName: 'Chitra Rao', status, token: 'A02', arrivedAt: F.localDateTime(40),
    consultationStartedAt: status === 'IN_CONSULTATION' ? F.localDateTime(14) : null, reason: 'Fever since two days',
  })];
  s.appointments[APPT] = F.appointment({ status, appointmentTime: '10:30:00' });
  if (!noVitals) {
    s.vitals[PATIENT] = [F.vitalsReading({
      systolic: 150, diastolic: 95, pulse: 104, temperatureC: 38.4, spo2: 97, weightKg: 70, heightCm: 170,
      measuredAt: oldVitals ? F.localDateTime(60 * 24 * 20) : F.localDateTime(20),
    })];
  }
  s.visits[VISIT] = F.visit({
    id: VISIT, appointmentId: APPT, patientId: PATIENT, status: signed ? 'SIGNED' : 'DRAFT',
    diagnosisText: 'Viral fever with mild throat infection', diagnosisCodes: ['J06.9'],
    adviceForPatient: 'Rest and drink plenty of fluids. Take paracetamol if fever is above 38.5°C. Return if fever lasts more than 3 days.',
    followUpWeeks: 4, nextSteps: [labStep, { description: 'Come back in two weeks if the fever persists', priority: 'MEDIUM', dueDate: '' }],
    signedAt: signed ? F.localDateTime(30) : null,
  });
  s.prescriptions.rxCur = F.prescription({
    id: 'rxCur', visitId: VISIT, status: signed ? 'SIGNED' : 'DRAFT', rxNumber: signed ? 'RX-2026-000077' : null,
    items: [
      { id: 'i1', position: 0, drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, instructions: 'After food' },
      { id: 'i2', position: 1, drugName: 'Pantoprazole', strength: '40 mg', form: 'Tablet', dose: '1 tablet', frequency: '0.5-0-1', durationDays: 5, instructions: 'Before food' },
    ],
  });
  s.prescriptions.rxOld = F.prescription({
    id: 'rxOld', visitId: 'visit-old', status: 'SIGNED', rxNumber: 'RX-2026-000031', signedAt: F.localDateTime(60 * 24 * 80),
    items: [
      { id: 'o1', position: 0, drugName: 'Metformin', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 30 },
      { id: 'o2', position: 1, drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 },
    ],
  });
  s.patientVisitsStaff = [
    F.visit({ id: VISIT, appointmentId: APPT, status: 'DRAFT' }),
    F.visit({ id: 'visit-old', appointmentId: 'old', status: 'SIGNED', diagnosisText: 'Type 2 diabetes — review', signedAt: F.localDateTime(60 * 24 * 80) }),
    F.visit({ id: 'visit-old2', appointmentId: 'old2', status: 'SIGNED', diagnosisText: 'Seasonal allergic rhinitis', signedAt: F.localDateTime(60 * 24 * 200) }),
  ];
  s.triageReports = [
    { id: 't1', consensusRiskScore: 65, consensusRiskLevel: 'HIGH', drawDate: F.localDate(14), claudeKeyFindings: JSON.stringify(['HbA1c 7.3 %', 'TG/HDL ratio 4.00', 'hs-CRP 3.2 mg/L']), claudeRecommendation: 'Repeat HbA1c and lipid profile in 3 months; start lifestyle plan; physician review of combined risk.' },
    { id: 't0', consensusRiskScore: 58, consensusRiskLevel: 'MODERATE', drawDate: F.localDate(90) },
  ];
  s.actionItems = [
    { id: 'a1', priority: 'URGENT', completed: false, dueDate: null, description: '[AUTO] triage:2a4c01ca | ACUTE ALERT | HIGH | Cardiovascular organ threat — HbA1c 7.3 %, TG/HDL 4.00, hs-CRP 3.2 mg/L. Navigator review required.' },
    { id: 'a2', priority: 'HIGH', completed: false, dueDate: F.localDate(-3), description: '[AUTO] ORG.EGFR | IMMEDIATE | Triage:9f3b11aa | Renal organ threat — eGFR 41, uric acid 8.9, ApoB 152 and 4 more.' },
    { id: 'a3', priority: 'ROUTINE', completed: false, description: '[AUTO] triage:2a4c01ca | HIGH RISK | HIGH | Physician review of combined risk' },
    { id: 'a4', priority: 'MEDIUM', completed: false, dueDate: F.localDate(-60), description: '[AUTO] triage:2a4c01ca | RE-PANEL | Schedule a 90-day re-panel' },
    { id: 'a5', priority: 'LOW', completed: false, description: 'LAB.UACR — UACR testing (triage 2a4c01ca)' },
    { id: 'a6', priority: 'LOW', completed: true, description: 'Already done item' },
  ];
  s.notes = [{ id: 'n1', patientId: PATIENT, content: `Visit ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}: Patient anxious about fever; reassured.`, authorName: 'Dr. Priya Nair', createdAt: F.localDateTime(10) }];
  s.labRecommendations = [
    ...['HbA1c', 'UACR', 'LDL cholesterol', 'ApoB', 'hs-CRP', 'Vitamin D', 'Vitamin B12', 'TSH', 'eGFR', 'Uric acid', 'ALT', 'AST']
      .map((n, i) => ({ markerName: n, reason: i % 2 ? 'NEVER_TESTED' : 'STALE' })),
  ];
}

const go = async (page, step) => { await page.goto(`/doctor/appointments/${APPT}${step ? `?step=${step}` : ''}`); await page.getByTestId('consult-header').waitFor(); };

test.describe('v2 desktop 1280', () => {
  test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 } });

  test('steps and drawer', async ({ page, api }) => {
    seed(api);
    await go(page);
    await expect(page.getByRole('heading', { name: 'Assessment' })).toBeVisible();
    await snap(page, 'assessment');
    await page.getByRole('button', { name: /Prescription/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Prescription', level: 2 })).toBeVisible();
    await snap(page, 'prescription');
    await page.getByRole('button', { name: 'Show preview' }).click();
    await snap(page, 'prescription-preview');
    await page.getByRole('button', { name: /Orders/ }).first().click();
    await expect(page.getByRole('heading', { name: 'Orders & follow-up' })).toBeVisible();
    await page.getByLabel('Search lab tests').fill('hs');
    await snap(page, 'orders-search');
    await page.getByLabel('Search lab tests').fill('');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Browse all/ }).click();
    await snap(page, 'orders-browse');
    await page.getByRole('button', { name: /Hide list/ }).click();
    await page.getByTestId('tile-attention').click();
    await expect(page.getByTestId('context-drawer')).toBeVisible();
    await snap(page, 'orders-drawer-attention');
    await page.getByRole('button', { name: 'Show' }).click();
    await snap(page, 'drawer-attention-routine');
    await page.getByRole('tab', { name: 'Report' }).click();
    await snap(page, 'drawer-report');
    await page.getByRole('tab', { name: 'History' }).click();
    await expect(page.getByTestId('prev-rx')).toBeVisible();
    await snap(page, 'drawer-history');
    await page.getByRole('button', { name: 'Copy medicines into this prescription' }).click();
    await snap(page, 'drawer-history-copied');
    await page.getByRole('tab', { name: 'Documents' }).click();
    await snap(page, 'drawer-documents');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: /Review & sign/ }).first().click();
    await snap(page, 'review');
    await page.getByRole('button', { name: 'Sign & complete visit' }).click();
    await snap(page, 'sign-dialog');
  });

  test('menu and details dialog', async ({ page, api }) => {
    seed(api);
    await go(page, 'review');
    await page.getByRole('button', { name: 'More actions' }).click();
    await snap(page, 'menu');
    await page.getByRole('menuitem', { name: 'Appointment details' }).click();
    await snap(page, 'details-dialog');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: "Patient didn't show" }).click();
    await page.getByRole('button', { name: 'Mark as no-show' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'already arrived' })).toBeVisible();
    await snap(page, 'noshow-refused');
  });

  test('empty states: no vitals, old vitals, no allergies info', async ({ page, api }) => {
    seed(api, { noVitals: true });
    api.state.omitAllergiesField = true;
    await go(page);
    await snap(page, 'novitals-noallergy');
  });

  test('old vitals are labelled Last recorded', async ({ page, api }) => {
    seed(api, { oldVitals: true });
    await go(page);
    await expect(page.getByTestId('tile-vitals')).toContainText('Last recorded');
    await snap(page, 'oldvitals');
  });

  test('signed read-only', async ({ page, api }) => {
    seed(api, { status: 'COMPLETED', signed: true });
    await go(page);
    await page.getByRole('button', { name: 'Open visit summary' }).click();
    await expect(page.getByText('This visit is now read-only')).toBeVisible();
    await snap(page, 'signed');
    await page.getByRole('button', { name: /Orders/ }).first().click();
    await snap(page, 'signed-orders');
  });

  test('arrived gate', async ({ page, api }) => {
    seed(api, { status: 'ARRIVED' });
    await go(page);
    await expect(page.getByTestId('consultation-gate')).toBeVisible();
    await snap(page, 'gate');
  });
});

test.describe('v2 mobile 390', () => {
  test.use({ role: 'DOCTOR', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('mobile flow', async ({ page, api }) => {
    seed(api);
    await go(page, 'prescription');
    await snap(page, 'm-prescription');
    const overflow = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth,
      Math.max(...Array.from(document.querySelectorAll('.main-content')).map((e) => e.scrollWidth - e.clientWidth))]);
    expect(overflow[0], 'no horizontal page scroll at 390px').toBeLessThanOrEqual(overflow[1]);
    await page.goto(`/doctor/appointments/${APPT}`);
    await page.getByTestId('consult-header').waitFor();
    await snap(page, 'm-assessment');
    await page.getByRole('button', { name: /^Context/ }).click();
    await expect(page.getByTestId('context-drawer')).toBeVisible();
    await snap(page, 'm-drawer-attention');
    await page.getByRole('tab', { name: 'Report' }).click();
    await snap(page, 'm-drawer-report');
    await page.keyboard.press('Escape');
    await go(page, 'orders');
    await snap(page, 'm-orders');
    await go(page, 'review');
    await snap(page, 'm-review');
    await page.getByRole('button', { name: 'More actions' }).click();
    await snap(page, 'm-menu');
  });
});

test.describe('v2 dark', () => {
  test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 }, seed: { theme: 'DARK' } });

  test('dark theme', async ({ page, api }) => {
    seed(api);
    await go(page, 'orders');
    await snap(page, 'dark-orders');
    await page.getByTestId('tile-attention').click();
    await snap(page, 'dark-drawer');
    await page.getByRole('button', { name: /Review & sign/ }).first().click();
    await snap(page, 'dark-review');
  });
});
