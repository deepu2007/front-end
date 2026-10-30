// e2e/mocked/consult-helpers.js
//
// Shared seeding + locators for the doctor appointment page (v2: ConsultHeader, GlanceStrip,
// VisitStepper, four steps, ContextDrawer). Not a spec file — imported by doctor-consultation*.spec.js,
// doctor-prescription.spec.js and layout-a11y.spec.js.

const { expect } = require('./test');
const F = require('./fixtures');

const APPT = F.IDS.apptWaiting;
const PATIENT = F.IDS.patientChitra;
const TODAY = F.todayStr();
const pad = (n) => String(n).padStart(2, '0');
/** A zone-less API timestamp on the appointment's own date. */
const todayAt = (h, m = 0) => `${TODAY}T${pad(h)}:${pad(m)}:00`;

/** The raw backend format the drawer must never show (see utils/actionItems.js). */
const RAW_AUTO = '[AUTO] triage:7b686028 | ACUTE ALERT | HIGH | Overall high risk — HbA1c 7.3 %, TG/HDL 4.00. Immediate navigator review required.';

const todayVisitTag = () => `Visit ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;

/**
 * Seed the mock world for the appointment page.
 *  status    appointment/queue status (default IN_CONSULTATION)
 *  vitals    'today' (default) | 'old' | 'none' | partial VitalsReading overrides
 *  allergies undefined = keep the fixture ('Sulfa drugs') | string | '' (none recorded) | 'omit' (field missing => "not available")
 *  visit     overrides for a pre-created DRAFT visit (id 'vPre'); omit to let the page create one
 *  rx        items of a pre-existing draft prescription for the visit (needs `visit`)
 *  context   true => seed triage reports + action items + history + a previous signed prescription
 */
function seedConsult(api, o = {}) {
  const { status = 'IN_CONSULTATION', token = 'A02' } = o;
  const s = api.state;
  s.queue = [F.queueEntry({
    appointmentId: APPT, patientId: PATIENT, patientName: 'Chitra Rao', status, token, arrivedAt: F.localDateTime(40),
    consultationStartedAt: status === 'IN_CONSULTATION' ? F.localDateTime(o.startedMinsAgo ?? 14) : null, reason: 'Fever since two days',
  })];
  s.appointments[APPT] = F.appointment({ status, ...(o.appointment || {}) });

  const v = o.vitals ?? 'today';
  const base = { systolic: 150, diastolic: 95, pulse: 104, temperatureC: 38.4, spo2: 97, weightKg: 70, heightCm: 170 };
  if (v === 'today') s.vitals[PATIENT] = [F.vitalsReading({ ...base, measuredAt: todayAt(8, 5) })];
  else if (v === 'old') s.vitals[PATIENT] = [F.vitalsReading({ ...base, measuredAt: F.localDateTime(60 * 24 * 20) })];
  else if (v === 'none') s.vitals[PATIENT] = [];
  else s.vitals[PATIENT] = [F.vitalsReading({ measuredAt: todayAt(8, 5), ...v })];

  if (o.allergies === 'omit') s.omitAllergiesField = true;
  else if (o.allergies !== undefined) s.patients[PATIENT].allergies = o.allergies;

  if (o.visit || o.rx) {
    s.visits.vPre = F.visit({ id: 'vPre', appointmentId: APPT, patientId: PATIENT, ...(o.visit || {}) });
  }
  if (o.rx) {
    s.prescriptions.rxPre = F.prescription({
      id: 'rxPre', visitId: 'vPre',
      items: o.rx.map((it, i) => ({ id: `pi${i}`, position: i, ...it })),
    });
  }
  if (o.notes) s.notes = o.notes;
  if (o.labs) s.labRecommendations = o.labs;
  if (o.context) {
    s.triageReports = [
      { id: 't1', consensusRiskScore: 65, consensusRiskLevel: 'HIGH', drawDate: F.localDate(14), claudeKeyFindings: JSON.stringify(['HbA1c 7.3 %', 'TG/HDL ratio 4.00']), claudeRecommendation: 'Repeat HbA1c and lipid profile in 3 months; physician review of combined risk.' },
      { id: 't0', consensusRiskScore: 58, consensusRiskLevel: 'MODERATE', drawDate: F.localDate(90) },
    ];
    s.actionItems = [
      { id: 'a1', priority: 'URGENT', completed: false, dueDate: null, description: RAW_AUTO },
      { id: 'a2', priority: 'HIGH', completed: false, dueDate: F.localDate(-3), description: '[AUTO] ORG.EGFR | IMMEDIATE | Triage:9f3b11aa | Renal organ threat — eGFR 41.' },
      { id: 'a3', priority: 'MEDIUM', completed: false, dueDate: F.localDate(-60), description: '[AUTO] triage:2a4c01ca | RE-PANEL | Schedule a 90-day re-panel' },
      { id: 'a4', priority: 'LOW', completed: false, description: 'LAB.UACR — UACR testing (triage 2a4c01ca)' },
      { id: 'a5', priority: 'LOW', completed: true, description: 'Already done item' },
    ];
    s.patientVisitsStaff = [
      F.visit({ id: 'visit-old', appointmentId: 'old', status: 'SIGNED', diagnosisText: 'Type 2 diabetes — review', signedAt: F.localDateTime(60 * 24 * 80) }),
      F.visit({ id: 'visit-old2', appointmentId: 'old2', status: 'SIGNED', diagnosisText: 'Seasonal allergic rhinitis', signedAt: F.localDateTime(60 * 24 * 200) }),
    ];
    s.prescriptions.rxOld = F.prescription({
      id: 'rxOld', visitId: 'visit-old', status: 'SIGNED', rxNumber: 'RX-2026-000031', signedAt: F.localDateTime(60 * 24 * 80),
      items: [
        { id: 'o1', position: 0, drugName: 'Metformin', strength: '500 mg', dose: '1 tablet', frequency: '1-0-1', durationDays: 30 },
        { id: 'o2', position: 1, drugName: 'Paracetamol', strength: '500 mg', form: 'Tablet', dose: '1 tablet', frequency: '1-0-1', durationDays: 5 },
      ],
    });
  }
}

/** Seed + open the page; waits for the working panel unless `wait: false`. */
async function openConsult(page, api, o = {}) {
  seedConsult(api, o);
  await page.goto(`/doctor/appointments/${APPT}${o.step ? `?step=${o.step}` : ''}`);
  if (o.wait !== false) await expect(page.getByTestId('consultation-panel')).toBeVisible();
}

// ── locators ──────────────────────────────────────────────────────────────
const L = {
  panel: (p) => p.getByTestId('consultation-panel'),
  header: (p) => p.getByTestId('consult-header'),
  badge: (p) => p.getByTestId('status-badge'),
  save: (p) => p.getByTestId('consult-header').getByRole('status'),
  signHeader: (p) => p.getByTestId('consult-header').getByRole('button', { name: 'Sign & complete', exact: true }),
  signReview: (p) => p.getByRole('button', { name: 'Sign & complete visit', exact: true }),
  glance: (p) => p.getByRole('region', { name: 'Patient at a glance' }),
  tile: (p, n) => p.getByTestId(`tile-${n}`),
  stepper: (p) => p.getByRole('navigation', { name: 'Consultation steps' }),
  step: (p, name) => p.getByRole('navigation', { name: 'Consultation steps' }).getByRole('button', { name }),
  dx: (p) => p.getByLabel('Diagnosis', { exact: true }),
  codes: (p) => p.getByLabel('Diagnosis codes'),
  advice: (p) => p.getByLabel('Advice for the patient'),
  note: (p) => p.getByLabel('Private note'),
  drawer: (p) => p.getByTestId('context-drawer'),
  signDialog: (p) => p.getByRole('dialog', { name: 'Sign & complete this visit?' }),
  menuBtn: (p) => p.getByRole('button', { name: 'More actions' }),
  builder: (p) => p.getByTestId('prescription-builder'),
  rxSearch: (p) => p.getByTestId('prescription-builder').getByRole('combobox', { name: 'Add a medicine' }),
};

const visitPuts = (api) => api.callsTo('PUT', /^\/doctor\/visits\/[^/]+$/);
const lastDraft = (api) => visitPuts(api).at(-1)?.body;
const saved = (page) => expect(L.save(page)).toContainText(/Saved/);

async function addMed(page, search = 'para', pick = /Paracetamol 500 mg/) {
  await L.rxSearch(page).fill(search);
  await page.getByRole('option', { name: pick }).click();
}
/** Go to a step via the step bar. */
async function gotoStep(page, name) {
  await L.step(page, new RegExp(name)).click();
}
async function openSignDialog(page) {
  await L.signHeader(page).click();
  await expect(L.signDialog(page)).toBeVisible();
}

/** Controls without an accessible name inside `root` (aria-label / labelledby / label / text / title). */
async function unnamedControls(page, rootSelector = 'body') {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const out = [];
    const nameOf = (el) => {
      if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
      const by = el.getAttribute('aria-labelledby');
      if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
      if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return l.textContent.trim(); }
      const wrap = el.closest('label'); if (wrap) return wrap.textContent.trim();
      if (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'option' || el.getAttribute('role') === 'tab' || el.getAttribute('role') === 'menuitem') return (el.textContent || '').trim() || el.getAttribute('title') || '';
      return el.getAttribute('title') || '';
    };
    root.querySelectorAll('input:not([type=hidden]), select, textarea, button, a[href], [role=combobox], [role=tab], [role=menuitem], [role=radio]').forEach((el) => {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return; // not rendered
      if (!nameOf(el)) out.push(`${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}`);
    });
    return out;
  }, rootSelector);
}

/** The element that scrolls the page content (the shell scrolls, not the document). */
const scrollMain = (page, to) => page.evaluate((y) => {
  const el = document.querySelector('.main-content');
  el.scrollTop = y;
  return el.scrollTop;
}, to);

/** WCAG contrast of each matching element's text colour against its effective background (first 6 matches). */
const textContrast = (page, selector) => page.evaluate((sel) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  return Array.from(document.querySelectorAll(sel)).slice(0, 6).map((el) => {
    const [a, b] = [lum(parse(getComputedStyle(el).color)), lum(bgOf(el))].sort((x, y) => y - x);
    return { text: el.textContent.trim().slice(0, 24), ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
  });
}, selector);

/** Contrast of an element's own background against the surface behind it (WCAG 1.4.11 non-text, needs 3:1). */
const surfaceContrast = (page, selector) => page.evaluate((sel) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); const p = m[1].split(',').map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  return Array.from(document.querySelectorAll(sel)).slice(0, 4).map((el) => {
    const own = parse(getComputedStyle(el).backgroundColor);
    let behind = { r: 255, g: 255, b: 255, a: 1 };
    for (let e = el.parentElement; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.5) { behind = c; break; } }
    const [a, b] = [lum(own), lum(behind)].sort((x, y) => y - x);
    return { text: el.textContent.trim().slice(0, 24), ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
  });
}, selector);

module.exports = {
  textContrast, surfaceContrast,
  APPT, PATIENT, TODAY, todayAt, RAW_AUTO, todayVisitTag,
  seedConsult, openConsult, L, visitPuts, lastDraft, saved, addMed, gotoStep, openSignDialog, unnamedControls, scrollMain,
};
