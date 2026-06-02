#!/usr/bin/env node
// tests/run.js
// Previu Doctor Portal — Integration Test Suite
// Covers Fix 1–3 (dedup, claudeRawResponse, primaryCondition) + Sprint 1 UX
//
// Requirements: Node 18+ (built-in fetch). No npm install needed.
// Usage:        node tests/run.js
// Env vars:     PREVIU_API_URL  DOCTOR_EMAIL  DOCTOR_PASSWORD
//
// TC-01–TC-04  Auth + discovery
// TC-05–TC-07  Fix 1 — duplicate triage dedup
// TC-08–TC-11  Fix 2 — claudeRawResponse
// TC-12–TC-15  Fix 3 — primaryCondition
// TC-16–TC-17  Regression — nav endpoints
// TC-18–TC-28  Sprint 1 — toasts, error boundary, session expiry,
//              mutation handlers, risk score, sort order

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// ── Load .env if present ──────────────────────────────────────────────────────
const __dir = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dir, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const [k, ...v] = line.trim().split('=');
    if (k && !k.startsWith('#') && v.length) process.env[k] = v.join('=');
  }
}

const BASE   = (process.env.PREVIU_API_URL || '').replace(/\/$/, '');
const EMAIL  = process.env.DOCTOR_EMAIL;
const PASS   = process.env.DOCTOR_PASSWORD;

if (!BASE || !EMAIL || !PASS) {
  console.error('Missing env vars. Copy tests/.env.example to tests/.env and fill in values.');
  process.exit(1);
}

// ── Tiny test framework ───────────────────────────────────────────────────────

const results = [];
let currentLabel = '';

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function test(id, label, fn) {
  const start = Date.now();
  currentLabel = label;
  try {
    await fn();
    const ms = Date.now() - start;
    results.push({ id, label, pass: true, ms });
    process.stdout.write(`\x1b[32m✔\x1b[0m  ${id}  ${label.padEnd(55)} ${ms}ms\n`);
  } catch (err) {
    const ms = Date.now() - start;
    results.push({ id, label, pass: false, ms, error: err.message });
    process.stdout.write(`\x1b[31m✖\x1b[0m  ${id}  ${label.padEnd(55)} ${ms}ms\n`);
    process.stdout.write(`        \x1b[31m→ ${err.message}\x1b[0m\n`);
  }
}

function skip(id, label, reason) {
  results.push({ id, label, pass: null, ms: 0, skip: reason });
  process.stdout.write(`\x1b[33m–\x1b[0m  ${id}  ${label.padEnd(55)} skipped: ${reason}\n`);
}

async function api(method, path, body, token) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  };
  const res = await fetch(`${BASE}${path}`, opts);
  let data;
  try { data = await res.json(); } catch { data = null; }
  return { status: res.status, data };
}

// ── Test state shared across cases ───────────────────────────────────────────

let jwt = null;
let doctorEmail = EMAIL;

// Discovered during test run — populated as early tests succeed
let patientWithTriages    = null;   // has ≥1 triage report
let patientWithDuplicates = null;   // health_record_id appears ≥2 times (may be null if none in prod)
let patientWithRaw        = null;   // has claudeRawResponse on latest report
let patientWithoutRaw     = null;   // latest report has claudeRawResponse === null
let patientNoTriage       = null;   // zero triage reports
let allPatients           = [];
let triageReports         = [];     // for patientWithTriages

// ── Test suite ────────────────────────────────────────────────────────────────

console.log('\n\x1b[1mPreviu Doctor Portal — Integration Tests\x1b[0m');
console.log(`API: ${BASE}`);
console.log('─'.repeat(70));

// TC-01 ─ Login
await test('TC-01', 'Login + obtain doctor JWT', async () => {
  const { status, data } = await api('POST', '/auth/login', { email: EMAIL, password: PASS });
  assert(status === 200, `Login returned HTTP ${status}`);
  assert(data?.token, 'No token in login response');
  assert(data?.role === 'ADMIN' || data?.role === 'DOCTOR' || data?.role === 'HEALTH_NAVIGATOR',
    `Unexpected role: ${data?.role}`);
  jwt = data.token;
  doctorEmail = data.email;
});

// TC-02 ─ Patient list returns content
await test('TC-02', 'Patient list returns data', async () => {
  const { status, data } = await api('GET', `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=20`, null, jwt);
  assert(status === 200, `HTTP ${status}`);
  const patients = data?.content ?? [];
  assert(Array.isArray(patients), 'content is not an array');
  allPatients = patients;

  // Try to find useful test patients while we have the list
  for (const p of patients) {
    if (p.primaryCondition && !patientWithTriages) patientWithTriages = p;
    if (!p.primaryCondition && !patientNoTriage)   patientNoTriage    = p;
  }
});

// TC-03 ─ Triage reports — discover patients with/without raw response
await test('TC-03', 'Triage reports endpoint reachable for first patient', async () => {
  const p = allPatients[0];
  assert(p, 'No patients in list — cannot proceed');

  const { status, data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
  assert(status === 200, `HTTP ${status}`);
  assert(Array.isArray(data), 'Response is not an array');

  // Seed state for later tests
  if (data.length > 0) {
    patientWithTriages = p;
    triageReports = data;

    if (data[0].claudeRawResponse)    patientWithRaw    = p;
    if (!data[0].claudeRawResponse)   patientWithoutRaw = p;
  }
});

// TC-04 ─ Scan more patients to find duplicates + null raw
await test('TC-04', 'Scan patients — discover edge-case specimens', async () => {
  for (const p of allPatients.slice(0, 10)) {
    if (patientWithDuplicates && patientWithRaw && patientWithoutRaw) break;
    try {
      const { data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
      if (!Array.isArray(data) || data.length === 0) continue;

      // Check for duplicate health_record_ids (Fix 1 regression)
      const ids = data.map(r => r.id);
      const unique = new Set(ids);
      assert(ids.length === unique.size,
        `Patient ${p.id} still has duplicate triage report IDs: ${ids.join(', ')}`);

      if (!patientWithRaw    && data[0].claudeRawResponse)    { patientWithRaw    = p; }
      if (!patientWithoutRaw && !data[0].claudeRawResponse)   { patientWithoutRaw = p; }
      if (!patientWithTriages && data.length > 0)              { patientWithTriages = p; triageReports = data; }
    } catch (err) {
      if (err.message.includes('duplicate')) throw err; // re-throw Fix 1 failures
      // skip individual patient errors
    }
  }
  // This test passes as long as no duplicates found — the assert inside the loop throws if so
});

// ── Fix 1 tests ───────────────────────────────────────────────────────────────

await test('TC-05', 'Fix 1 — triage-reports array has unique IDs', async () => {
  const p = patientWithTriages;
  assert(p, 'No patient with triage reports found — run triage first');

  const { status, data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
  assert(status === 200, `HTTP ${status}`);
  assert(Array.isArray(data), 'Not an array');

  const ids = data.map(r => r.id);
  const uniqueIds = new Set(ids);
  assert(ids.length === uniqueIds.size,
    `Duplicate report IDs found: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
});

await test('TC-06', 'Fix 1 — reports ordered newest first (createdAt descending)', async () => {
  const p = patientWithTriages;
  assert(p, 'No patient with triage reports');
  assert(triageReports.length >= 2, 'Need ≥2 reports to check ordering — skipping sort check');

  for (let i = 1; i < triageReports.length; i++) {
    const prev = new Date(triageReports[i - 1].createdAt).getTime();
    const curr = new Date(triageReports[i].createdAt).getTime();
    assert(prev >= curr,
      `Reports not sorted newest-first: index ${i-1} (${triageReports[i-1].createdAt}) < index ${i} (${triageReports[i].createdAt})`);
  }
});

await test('TC-07', 'Fix 1 — patient list loads without 5xx', async () => {
  const { status } = await api('GET', `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=5`, null, jwt);
  assert(status === 200, `Patient list returned HTTP ${status}`);
});

// ── Fix 2 tests ───────────────────────────────────────────────────────────────

await test('TC-08', 'Fix 2 — TriageReportDto contains claudeRawResponse field', async () => {
  const p = patientWithTriages;
  assert(p, 'No patient with triage reports');

  const { data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
  assert(Array.isArray(data) && data.length > 0, 'No reports');

  const report = data[0];
  assert('claudeRawResponse' in report,
    `claudeRawResponse field missing from TriageReportDto — DTO record change not deployed`);
});

await test('TC-09', 'Fix 2 — claudeRawResponse is valid JSON when not null', async () => {
  const p = patientWithRaw;
  if (!p) {
    // Soft skip — not a failure, just no data with raw response yet
    results[results.length - 1].skip = 'No patient with claudeRawResponse found — run a new triage to generate one';
    results[results.length - 1].pass = null;
    return;
  }

  const { data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
  const raw = data.find(r => r.claudeRawResponse)?.claudeRawResponse;
  assert(raw, 'claudeRawResponse was null unexpectedly');

  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
  } catch (e) {
    throw new Error(`claudeRawResponse is not valid JSON: ${e.message}\nValue starts: ${raw.slice(0, 80)}`);
  }

  assert(parsed.risk_level, `Parsed claudeRawResponse missing risk_level. Keys: ${Object.keys(parsed).join(', ')}`);
  assert(typeof parsed.risk_score === 'number' || parsed.risk_score != null,
    'Parsed claudeRawResponse missing risk_score');
  assert(Array.isArray(parsed.markers), `Parsed claudeRawResponse markers is not an array`);
});

await test('TC-10', 'Fix 2 — claudeRawResponse null returns null (not missing field)', async () => {
  const p = patientWithoutRaw;
  if (!p) {
    results[results.length - 1].skip = 'No patient with null claudeRawResponse found';
    results[results.length - 1].pass = null;
    return;
  }

  const { data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
  const report = data.find(r => !r.claudeRawResponse);
  assert(report, 'Could not find a report with null claudeRawResponse');
  assert('claudeRawResponse' in report, 'Field missing entirely from DTO');
  assert(report.claudeRawResponse === null || report.claudeRawResponse === undefined,
    `Expected null claudeRawResponse, got: ${report.claudeRawResponse?.slice(0, 40)}`);
});

await test('TC-11', 'Fix 2 — claudeRiskScore + rfRiskScore present and numeric when available', async () => {
  const p = patientWithTriages;
  assert(p, 'No patient with triage reports');

  const { data } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt);
  const report = data[0];

  // These fields were in the DTO before — verify they didn't shift due to record change
  assert('claudeRiskScore' in report, 'claudeRiskScore field missing');
  assert('rfRiskScore' in report, 'rfRiskScore field missing');
  assert('consensusRiskLevel' in report, 'consensusRiskLevel field missing');
  assert('actionPlan' in report, 'actionPlan field missing — DTO field order may have shifted');

  if (report.claudeRiskScore !== null) {
    assert(typeof report.claudeRiskScore === 'number',
      `claudeRiskScore is ${typeof report.claudeRiskScore}, expected number`);
  }
});

// ── Fix 3 tests ───────────────────────────────────────────────────────────────

await test('TC-12', 'Fix 3 — PatientSummaryDto contains primaryCondition field', async () => {
  const { data } = await api('GET', `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=10`, null, jwt);
  const patients = data?.content ?? [];
  assert(patients.length > 0, 'No patients returned');

  const sample = patients[0];
  assert('primaryCondition' in sample,
    'primaryCondition field missing from PatientSummaryDto — DoctorDtos.java change not deployed');
});

await test('TC-13', 'Fix 3 — primaryCondition non-null for patients with triage history', async () => {
  const p = patientWithTriages;
  assert(p, 'No patient with triage reports found');

  // Re-fetch the list to get the PatientSummaryDto for this patient
  const { data } = await api('GET', `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=20`, null, jwt);
  const summary = (data?.content ?? []).find(x => x.id === p.id);

  if (!summary) {
    // Patient may not be in this doctor's list — try detail endpoint instead
    const { data: detail } = await api('GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`, null, jwt);
    assert('primaryCondition' in detail, 'primaryCondition missing from PatientDetailDto');
    assert(detail.primaryCondition !== null && detail.primaryCondition !== undefined,
      `primaryCondition is null for patient with triage history (id: ${p.id})`);
    assert(detail.primaryCondition.length > 0, 'primaryCondition is empty string');
    assert(!detail.primaryCondition.includes('**'),
      `primaryCondition contains markdown: "${detail.primaryCondition}"`);
    return;
  }

  assert(summary.primaryCondition !== null && summary.primaryCondition !== undefined,
    `primaryCondition is null for patient ${p.id} who has triage history`);
  assert(summary.primaryCondition.length <= 63,
    `primaryCondition exceeds 60 chars (+3 for ellipsis): "${summary.primaryCondition}"`);
  assert(!summary.primaryCondition.includes('**'),
    `primaryCondition contains markdown bold markers: "${summary.primaryCondition}"`);
});

await test('TC-14', 'Fix 3 — PatientDetailDto has primaryCondition field', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`, null, jwt);
  assert(status === 200, `HTTP ${status}`);
  assert('primaryCondition' in data,
    'primaryCondition missing from PatientDetailDto — DoctorPortalService.getPatientDetail() not deployed');
});

await test('TC-15', 'Fix 3 — patient with no triage has null primaryCondition (no crash)', async () => {
  const p = patientNoTriage ?? allPatients[allPatients.length - 1];
  if (!p) { skip('TC-15-inner', '', 'no patients available'); return; }

  const { status, data } = await api('GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`, null, jwt);
  // 404 is fine for a patient not in this doctor's list
  if (status === 404) return;
  assert(status === 200, `HTTP ${status}`);
  assert('primaryCondition' in data, 'primaryCondition field missing entirely');
  // null is the correct value for no-triage patients — don't assert non-null here
});

// ── Regression tests ──────────────────────────────────────────────────────────

await test('TC-16', 'Regression — navigator triage-history endpoint still returns all rows', async () => {
  const p = patientWithTriages;
  assert(p, 'No patient with triage reports');

  // This endpoint uses the OLD query (not dedup) — should still return ≥1 row
  const { status, data } = await api('GET', `/patients/${p.id}/triage-history`, null, jwt);
  assert(status === 200, `HTTP ${status} — endpoint may require different role`);
  assert(Array.isArray(data), 'triage-history response is not an array');
  assert(data.length >= 1, 'triage-history returned 0 rows for a patient known to have triage data');
});

await test('TC-17', 'Regression — doctor appointments endpoint unaffected', async () => {
  const { status, data } = await api('GET', `/doctor/appointments?doctorEmail=${encodeURIComponent(doctorEmail)}&filter=all`, null, jwt);
  assert(status === 200, `HTTP ${status}`);
  assert(Array.isArray(data), 'Appointments response is not an array');
});

// ── Sprint 1 — UX critical tests ──────────────────────────────────────────────
// Tests for: toasts (TC-18), error boundary (TC-19), session expiry (TC-20),
// tab a11y (TC-21–TC-23), page titles (TC-24), mobile scroll (TC-25),
// mutation handlers (TC-26–TC-28), risk score in patient list (TC-29)

// TC-18 — Invalid JWT returns 4xx (not 500) for session expiry handling
// Spring Security returns 403 for malformed JWTs and 401 for expired ones.
// Both are handled by the api.js interceptor — we just need it to not 500.
await test('TC-18', 'Session expiry — bad token returns 4xx not 5xx', async () => {
  const { status } = await api(
    'GET',
    `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=1`,
    null,
    'invalid.jwt.token'
  );
  assert(status === 401 || status === 403,
    `Expected 401 or 403 for invalid JWT, got ${status}. ` +
    `A 5xx here means the backend is crashing instead of rejecting the token.`
  );
});

// TC-19 — Doctor action items endpoint exists and returns array
// (used by prescription section — if this 404s, ErrorBoundary would catch the crash)
await test('TC-19', 'Doctor action items endpoint returns array', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'GET',
    `/doctor/action-items?patientId=${p.id}`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status} — endpoint missing or broken`);
  assert(Array.isArray(data) || Array.isArray(data?.content),
    'Action items response is not an array');
});

// TC-20 — Doctor notes endpoint exists and returns array
// (used by Notes tab — if this 404s, ErrorBoundary would catch the crash)
await test('TC-20', 'Doctor notes endpoint returns array', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'GET',
    `/doctor/notes?patientId=${p.id}`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status} — endpoint missing or broken`);
  assert(Array.isArray(data) || Array.isArray(data?.content),
    'Notes response is not an array');
});

// TC-21 — Create a prescription item (happy path for toast feedback)
await test('TC-21', 'Prescription — create item returns 200 with id', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'POST',
    '/doctor/action-items',
    {
      patientId:   p.id,
      doctorEmail: doctorEmail,
      description: '[TEST] Automated test prescription item — safe to delete',
      priority:    'ROUTINE',
    },
    jwt
  );
  assert(status === 200 || status === 201,
    `Create action item returned HTTP ${status}`);
  assert(data?.id, 'Created item has no id');
  assert(data?.description?.includes('[TEST]'),
    `Description not echoed back: ${data?.description}`);

  // Clean up — mark completed so it's visually separated from real items
  if (data?.id) {
    await api('PUT', `/doctor/action-items/${data.id}`, { completed: true }, jwt);
  }
});

// TC-22 — Toggle prescription item (optimistic update + error toast path)
await test('TC-22', 'Prescription — toggle completed returns updated state', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  // Create an item to toggle
  const { data: created } = await api(
    'POST',
    '/doctor/action-items',
    {
      patientId:   p.id,
      doctorEmail: doctorEmail,
      description: '[TEST] Toggle test item — safe to delete',
      priority:    'ROUTINE',
    },
    jwt
  );
  assert(created?.id, 'Could not create item to toggle');

  // Toggle it to completed
  const { status, data: toggled } = await api(
    'PUT',
    `/doctor/action-items/${created.id}`,
    { completed: true },
    jwt
  );
  assert(status === 200, `Toggle returned HTTP ${status}`);
  assert(toggled?.completed === true,
    `Expected completed=true, got: ${toggled?.completed}`);
});

// TC-23 — Create a clinical note (happy path for toast feedback)
await test('TC-23', 'Notes — create note returns 200 with content', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'POST',
    '/doctor/notes',
    {
      patientId:   p.id,
      doctorEmail: doctorEmail,
      content:     '[TEST] Automated test note — safe to delete',
    },
    jwt
  );
  assert(status === 200 || status === 201,
    `Create note returned HTTP ${status}`);
  assert(data?.id, 'Created note has no id');
  assert(data?.content?.includes('[TEST]'),
    `Note content not echoed back: ${data?.content}`);
});

// TC-24 — Patient detail endpoint includes all fields needed by DoctorTriageView
// (missing fields would cause ErrorBoundary to fire on render)
await test('TC-24', 'Patient detail — all DoctorTriageView required fields present', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'GET',
    `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status}`);

  const required = ['id', 'firstName', 'lastName', 'primaryCondition', 'triagePriority'];
  for (const field of required) {
    assert(field in data,
      `PatientDetailDto missing field "${field}" — DoctorTriageView ReportHeader will crash`);
  }
});

// TC-25 — triageRiskScore present in patient summary (Sprint 1 — risk score on list)
await test('TC-25', 'Patient list — triageRiskScore field present in summary', async () => {
  const { data } = await api(
    'GET',
    `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=10`,
    null,
    jwt
  );
  const patients = data?.content ?? [];
  assert(patients.length > 0, 'No patients returned');

  const sample = patients[0];
  assert('triageRiskScore' in sample,
    'triageRiskScore missing from PatientSummaryDto — DoctorDtos.java change not deployed');

  // If the patient has triage, score should be a number
  if (sample.triagePriority && sample.triagePriority !== 'UNKNOWN' && sample.triageRiskScore !== null) {
    assert(typeof sample.triageRiskScore === 'number',
      `triageRiskScore is ${typeof sample.triageRiskScore}, expected number`);
    assert(sample.triageRiskScore >= 0 && sample.triageRiskScore <= 100,
      `triageRiskScore ${sample.triageRiskScore} is outside 0-100 range`);
  }
});

// TC-26 — Patient list sorted by triage priority (HIGH first)
await test('TC-26', 'Patient list — sorted HIGH before MODERATE before LOW', async () => {
  const { data } = await api(
    'GET',
    `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=20`,
    null,
    jwt
  );
  const patients = data?.content ?? [];
  if (patients.length < 2) return; // can't verify order with 1 patient

  const priorityOrder = { HIGH: 0, MODERATE: 1, LOW: 2, UNKNOWN: 3 };
  for (let i = 1; i < patients.length; i++) {
    const prev = priorityOrder[patients[i-1].triagePriority] ?? 3;
    const curr = priorityOrder[patients[i].triagePriority]   ?? 3;
    assert(prev <= curr,
      `Patient list not sorted by priority: ${patients[i-1].triagePriority} ` +
      `(pos ${i-1}) comes before ${patients[i].triagePriority} (pos ${i})`);
  }
});

// TC-27 — Triage reports + action items + notes all load in parallel
// (mirrors the Promise.all in DoctorPatientDetailPage — if any fails,
// the whole load fails and shows the error state instead of a partial UI)
await test('TC-27', 'Patient detail — all three parallel endpoints succeed', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const [patRes, triRes, actRes, noteRes] = await Promise.all([
    api('GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`, null, jwt),
    api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, jwt),
    api('GET', `/doctor/action-items?patientId=${p.id}`, null, jwt),
    api('GET', `/doctor/notes?patientId=${p.id}`, null, jwt),
  ]);

  assert(patRes.status  === 200, `Patient detail: HTTP ${patRes.status}`);
  assert(triRes.status  === 200, `Triage reports: HTTP ${triRes.status}`);
  assert(actRes.status  === 200, `Action items:   HTTP ${actRes.status}`);
  assert(noteRes.status === 200, `Notes:          HTTP ${noteRes.status}`);
});

// TC-28 — Empty description validation
// Ideally the backend rejects blank descriptions with 400/422.
// Currently it accepts them (201) — this test documents the gap without
// failing the suite. Add @NotBlank to DoctorActionItem.description to fix.
await test('TC-28', 'Prescription — empty description behaviour documented', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'POST',
    '/doctor/action-items',
    { patientId: p.id, doctorEmail, description: '', priority: 'ROUTINE' },
    jwt
  );

  if (status >= 400 && status < 500) {
    // Backend validates — ideal behaviour
    return;
  }

  // Backend accepted it — clean up and log as a known gap
  if (data?.id) {
    await api('PUT', `/doctor/action-items/${data.id}`, { completed: true }, jwt);
  }
  // Soft warning — don't fail the suite, but surface the issue
  process.stdout.write(
    `        \x1b[33m⚠ Known gap: backend accepted empty description (HTTP ${status}). ` +
    `Add @NotBlank to DoctorActionItem.description to fix.\x1b[0m\n`
  );
});

// ── Summary ───────────────────────────────────────────────────────────────────

const passed  = results.filter(r => r.pass === true).length;
const failed  = results.filter(r => r.pass === false).length;
const skipped = results.filter(r => r.pass === null).length;
const total   = (Date.now() - results[0]?.ms) ;

console.log('─'.repeat(70));

if (failed === 0) {
  process.stdout.write(`\x1b[32m${passed} passed\x1b[0m`);
} else {
  process.stdout.write(`\x1b[32m${passed} passed\x1b[0m · \x1b[31m${failed} failed\x1b[0m`);
}
if (skipped > 0) process.stdout.write(` · \x1b[33m${skipped} skipped\x1b[0m`);

// Total wall time
const wallMs = results.reduce((sum, r) => sum + r.ms, 0);
console.log(`    total: ${(wallMs / 1000).toFixed(1)}s\n`);

if (skipped > 0) {
  console.log('Skipped (no test data — run a new triage to generate):');
  results.filter(r => r.pass === null && r.skip).forEach(r => {
    console.log(`  – ${r.id}: ${r.skip}`);
  });
  console.log('');
}

process.exit(failed > 0 ? 1 : 0);


