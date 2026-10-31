// e2e/mocked/patient-record-helpers.js
//
// Seeding + locators for the doctor's patient record (/doctor/patients/:id):
// safety strip, orientation tiles, Overview / Visits / Vitals / Health Records.
// Not a spec file — imported by doctor-patient-record*.spec.js.
//
// The seeded story (all dates relative to "now", so active/completed medicines
// are stable whenever the suite runs):
//   - 3 signed visits (1, 80, 210 days ago) + 1 DRAFT visit that must never show
//   - signed prescription for the latest visit: Paracetamol + Pantoprazole (5 days, active),
//     one for the 80-day visit (30-day Metformin, completed)
//   - 3 vitals readings (BP 150/95 fever, 138/88, 152/96), each tied to its visit
//   - 6 open items: 1 urgent "[AUTO] … ACUTE ALERT" + 5 routine
//   - one triage report with flagged markers; one upcoming appointment (next visit)

const { expect } = require('./test');
const F = require('./fixtures');

const PATIENT = F.IDS.patientChitra;
/** The instant the browser clock is pinned to when a spec passes `now` (so day arithmetic is stable on any date). */
const FIXED_NOW = new Date('2026-10-31T12:00:00+05:30');
let NOW = null; // set per seedPatientRecord call
const day = (n) => F.localDateTime(60 * 24 * n, NOW || new Date());
const dateOnly = (n) => F.localDate(n, NOW || new Date());
const RAW_URGENT = '[AUTO] triage:7b686028 | ACUTE ALERT | HIGH | Overall high risk — HbA1c 7.3 %. Immediate navigator review required.';

const IDS = {
  vNew: 'visit-new', vMid: 'visit-mid', vOld: 'visit-old', vDraft: 'visit-draft',
  aNew: 'appt-new', aMid: 'appt-mid', aOld: 'appt-old', aNext: 'appt-next',
  rxNew: 'rx-new', rxMid: 'rx-mid',
};

function seedPatientRecord(api, o = {}) {
  NOW = o.now || null;
  const s = api.state;
  s.queue = [];
  if (o.allergies === 'omit') s.omitAllergiesField = true;
  else if (o.allergies !== undefined) s.patients[PATIENT].allergies = o.allergies;
  s.patientDetail = { navigatorName: 'Deepu Nair', visitCount: 3, age: 36, gender: 'MALE', ...(o.detail || {}) };

  const withVisits = o.visits !== 'none';
  s.patientVisitsStaff = withVisits ? [
    F.visit({ id: IDS.vNew, appointmentId: IDS.aNew, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Viral fever with mild throat infection',
      adviceForPatient: 'Rest and drink plenty of fluids. Return if fever lasts more than 3 days.', followUpWeeks: 4,
      nextSteps: [{ id: 'n1', description: 'HbA1c, UACR', priority: 'MEDIUM', dueDate: dateOnly(-27) }, { id: 'n2', description: 'Come back in two weeks if the fever persists', priority: 'LOW' }],
      signedAt: day(1), createdAt: day(1) }),
    F.visit({ id: IDS.vMid, appointmentId: IDS.aMid, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Type 2 diabetes — review',
      adviceForPatient: 'Walk 30 minutes daily.', signedAt: day(80), createdAt: day(80) }),
    F.visit({ id: IDS.vOld, appointmentId: IDS.aOld, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Hypertension, newly diagnosed',
      signedAt: day(210), createdAt: day(210) }),
    F.visit({ id: IDS.vDraft, appointmentId: 'appt-draft', patientId: PATIENT, status: 'DRAFT', diagnosisText: 'DRAFT-ONLY-DIAGNOSIS', createdAt: day(0) }),
  ] : [];

  s.prescriptions = o.prescriptions === 'none' ? {} : (o.prescriptions && typeof o.prescriptions === 'object') ? o.prescriptions : {
    [IDS.rxNew]: F.prescription({
      id: IDS.rxNew, visitId: IDS.vNew, patientId: PATIENT, status: 'SIGNED', rxNumber: 'RX-2026-000123', signedAt: day(1),
      items: [
        { id: 'p1', position: 0, drugName: 'Paracetamol', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 5, plainTiming: 'Morning and night' },
        { id: 'p2', position: 1, drugName: 'Pantoprazole', strength: '40 mg', dose: '1 tablet', frequency: '0.5-0-1', durationDays: 5 },
      ],
    }),
    [IDS.rxMid]: F.prescription({
      id: IDS.rxMid, visitId: IDS.vMid, patientId: PATIENT, status: 'SIGNED', rxNumber: 'RX-2026-000031', signedAt: day(80),
      items: [{ id: 'p3', position: 0, drugName: 'Metformin', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 30 }],
    }),
    ...(o.extraPrescriptions || {}),
  };

  const base = { heightCm: 170 };
  s.vitals[PATIENT] = o.vitals === 'none' ? [] : (o.vitalsList || [
    F.vitalsReading({ ...base, systolic: 150, diastolic: 95, pulse: 104, spo2: 97, temperatureC: 38.4, weightKg: 70, measuredAt: day(1), source: 'CLINIC', recordedByName: 'Nina N.', visitId: IDS.vNew }),
    F.vitalsReading({ ...base, systolic: 138, diastolic: 88, pulse: 82, spo2: 98, temperatureC: 36.7, weightKg: 76, measuredAt: day(80), source: 'CLINIC', recordedByName: 'Nina N.', visitId: IDS.vMid }),
    F.vitalsReading({ ...base, systolic: 152, diastolic: 96, pulse: 78, spo2: 98, temperatureC: 36.6, weightKg: 84, measuredAt: day(210), source: 'NAVIGATOR', recordedByName: 'Dr. Nair', appointmentId: IDS.aOld }),
  ]);

  s.triageReports = o.reports === 'none' ? [] : [
    { id: 't1', patientId: PATIENT, consensusRiskScore: 22, consensusRiskLevel: 'LOW', drawDate: dateOnly(11), createdAt: day(11),
      claudeKeyFindings: JSON.stringify(['Most markers are within normal limits for the patient’s age and profile.']),
      claudeRecommendation: 'Continue current routine; repeat labs in 6 months.',
      claudeRawResponse: JSON.stringify({ risk_level: 'low', markers: [
        { name: 'hs-CRP', status: 'elevated', value: 4 }, { name: 'Alanine Transaminase (SGPT / ALT)', status: 'elevated', value: 60 }, { name: 'HbA1c', status: 'normal', value: 5.4 },
      ] }) },
    { id: 't0', patientId: PATIENT, consensusRiskScore: 43, consensusRiskLevel: 'HIGH', drawDate: dateOnly(200), createdAt: day(200) },
  ];
  s.actionItems = o.items === 'none' ? [] : Array.isArray(o.items) ? o.items : [
    { id: 'i1', patientId: PATIENT, priority: 'URGENT', completed: false, dueDate: null, description: RAW_URGENT },
    { id: 'i2', patientId: PATIENT, priority: 'ROUTINE', completed: false, description: '[AUTO] triage:2a4c01ca | RE-PANEL | Schedule a 90-day re-panel' },
    { id: 'i3', patientId: PATIENT, priority: 'ROUTINE', completed: false, description: 'LAB.UACR — UACR testing (triage 2a4c01ca)' },
    { id: 'i4', patientId: PATIENT, priority: 'ROUTINE', completed: false, description: 'Review diet plan' },
    { id: 'i5', patientId: PATIENT, priority: 'ROUTINE', completed: false, description: 'Check foot exam' },
    { id: 'i6', patientId: PATIENT, priority: 'ROUTINE', completed: false, description: 'Eye screening referral' },
  ];
  s.doctorAppointments = [
    { id: IDS.aNew, patient: { id: PATIENT }, appointmentDate: dateOnly(1), appointmentTime: '10:30:00', status: 'COMPLETED', appointmentType: 'CONSULTATION' },
    { id: IDS.aMid, patient: { id: PATIENT }, appointmentDate: dateOnly(80), appointmentTime: '09:40:00', status: 'COMPLETED', appointmentType: 'FOLLOW_UP' },
    { id: IDS.aOld, patient: { id: PATIENT }, appointmentDate: dateOnly(210), appointmentTime: '11:05:00', status: 'COMPLETED', appointmentType: 'NEW_CONSULTATION' },
    { id: IDS.aNext, patient: { id: PATIENT }, appointmentDate: dateOnly(-26), appointmentTime: '10:30:00', status: 'CONFIRMED', appointmentType: 'FOLLOW_UP' },
  ];
}

/** Seed + open the record; waits for the hero and the safety strip. */
async function openRecord(page, api, o = {}, tweak) {
  seedPatientRecord(api, o);
  if (tweak) tweak(api.state);
  if (o.now) await page.clock.setFixedTime(o.now);
  await page.goto(`/doctor/patients/${PATIENT}`);
  await expect(page.getByTestId('safety-strip')).toBeVisible();
}

const L = {
  strip: (p) => p.getByTestId('safety-strip'),
  allergies: (p) => p.getByTestId('tile-allergies'),
  meds: (p) => p.getByTestId('tile-active-medicines'),
  vitals: (p) => p.getByTestId('tile-latest-vitals'),
  tab: (p, name) => p.locator('.tabs-bar .tab-btn', { hasText: name }),
  visitsPanel: (p) => p.getByTestId('visits-panel'),
  rows: (p) => p.getByTestId('visit-row'),
  vitalsPanel: (p) => p.getByTestId('vitals-panel'),
  readings: (p) => p.getByTestId('readings-table'),
  snapshot: (p) => p.locator('.stats-row.patient-snapshot'),
};

// ── more seeding / failure helpers (QA pass) ───────────────────────────────
const ROUTES = {
  detail: /^\/doctor\/patients\/[^/]+$/,
  visits: /^\/doctor\/patients\/[^/]+\/visits$/,
  prescriptions: /^\/doctor\/patients\/[^/]+\/prescriptions$/,
  vitals: /^\/clinic\/patients\/[^/]+\/vitals$/,
  items: /^\/doctor\/action-items$/,
};

/** A prescription with items {drugName, durationDays?, strength?}; `signedDaysAgo` is relative to FIXED_NOW, so open the record with `now: FIXED_NOW`. */
function signedRx(id, { visitId = null, signedDaysAgo = 1, items, status = 'SIGNED', rxNumber } = {}) {
  return F.prescription({
    id, visitId, patientId: PATIENT, status, rxNumber: rxNumber || (status === 'SIGNED' ? `RX-T-${id}` : null),
    signedAt: status === 'SIGNED' && signedDaysAgo != null ? F.localDateTime(60 * 24 * signedDaysAgo, FIXED_NOW) : null,
    items: items.map((it, i) => ({ id: `${id}-${i}`, position: i, dose: '1 tablet', frequency: '1-0-1', durationDays: 5, ...it })),
  });
}
const rxMap = (...list) => Object.fromEntries(list.map((r) => [r.id, r]));

/** Make a section fail until `.fix()` is called (status 500 by default); the stateful handler answers afterwards. */
function failUntilFixed(api, key, status = 500) {
  let failing = true;
  api.override('GET', ROUTES[key], () => (failing ? { status, json: { status, message: 'boom' } } : undefined));
  return { fix: () => { failing = false; }, break: () => { failing = true; } };
}

/** Delay a section's answer by `ms`, then answer with its stateful body. */
function slowRoute(api, key, ms, body) {
  api.override('GET', ROUTES[key], ({ state }) => ({ delay: ms, status: 200, json: body(state) }));
}

/**
 * Hold a section's answer until `.release()` (deterministic "loading" state: no timing guess, so a slow CI box cannot
 * finish the load before the assertion looks). `body(state)` is the answer once released.
 */
function holdRoute(api, key, body) {
  let release;
  const gate = new Promise((r) => { release = r; });
  api.override('GET', ROUTES[key], async ({ state }) => { await gate; return { status: 200, json: body(state) }; });
  return { release };
}

/** Collects uncaught page errors (a crashed section would throw here). */
function watchPageErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** `YYYY-MM-DDTHH:MM:00` n calendar days before the pinned FIXED_NOW. */
const atDaysAgo = (n, hhmm = '09:00') => `${F.localDate(n, FIXED_NOW)}T${hhmm}:00`;

/** Text → [r,g,b,a] etc. helpers evaluated in the page: WCAG contrast of a control against the card behind it (bg or border, whichever is stronger). */
const controlContrast = (page, selector) => page.evaluate((sel) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const behind = (el) => { for (let e = el.parentElement; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  return Array.from(document.querySelectorAll(sel)).slice(0, 4).map((el) => {
    const cs = getComputedStyle(el); const bg = parse(cs.backgroundColor); const bd = parse(cs.borderTopColor); const under = behind(el);
    const bgR = bg && bg.a > 0.5 ? ratio(bg, under) : 1;
    const bdR = bd && bd.a > 0.5 && parseFloat(cs.borderTopWidth) > 0 ? ratio(bd, under) : 1;
    return { text: el.textContent.trim().slice(0, 24), bg: Math.round(bgR * 100) / 100, border: Math.round(bdR * 100) / 100 };
  });
}, selector);

module.exports = {
  PATIENT, IDS, RAW_URGENT, FIXED_NOW, ROUTES, seedPatientRecord, openRecord, L,
  signedRx, rxMap, failUntilFixed, slowRoute, holdRoute, watchPageErrors, atDaysAgo, controlContrast,
};
