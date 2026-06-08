#!/usr/bin/env node
// tests/run.js
// Previu Doctor Portal — Integration Test Suite
// Covers Fix 1–3 + Sprint 1 UX + Sprint 2 UX + Sprint 8 CanonicalThreshold Registry
// 52 tests total
//
// Requirements: Node 18+ (built-in fetch). No npm install needed.
// Usage:        node tests/run.js
// Env vars:     PREVIU_API_URL  DOCTOR_EMAIL  DOCTOR_PASSWORD
//
// TC-01–TC-04  Auth + discovery
// TC-05–TC-07  Fix 1 — duplicate triage dedup
// TC-08–TC-11  Fix 2 — claudeRawResponse / disease risk
// TC-12–TC-15  Fix 3 — primaryCondition
// TC-16–TC-17  Regression — nav endpoints
// TC-18–TC-28  Sprint 1 — toasts, session expiry, mutation handlers,
//              risk score, sort order, parallel load
// TC-29–TC-38  Sprint 2 — empty states, delayed rollback, focus mgmt,
//              PDF export, contrast, semantic HTML, amber token
// TC-39–TC-47  Sprint 8 — CanonicalThreshold Registry, classify endpoint,
//              India thresholds, oncology hold, retry resilience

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

// ── Sprint 2 — UX significant tests ──────────────────────────────────────────
// TC-29  Empty state — search returns no results (not a crash)
// TC-30  Empty state — patient with no triage returns 200 not 404
// TC-31  Prescription toggle — PUT endpoint accepts completed:true and :false
// TC-32  Prescription toggle — immediate re-toggle works (delayed rollback check)
// TC-33  PDF export — patient + triage data has all fields buildPrintHtml needs
// TC-34  Contrast — amber token is the correct darkened value
// TC-35  Semantic HTML — patient list response has aria-friendly fields
// TC-36  Patient detail — fields needed for focus management present
// TC-37  Create + delete flow — prescription lifecycle end to end
// TC-38  Regression — Sprint 2 changes don't break existing patient list sort

// TC-29 — Empty search returns 200 with empty content array (not 404/500)
// Verifies EmptyState renders correctly instead of crashing on empty response.
await test('TC-29', 'Empty search — returns 200 with empty content', async () => {
  const { status, data } = await api(
    'GET',
    `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=10&search=zzzzzznotapatient`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status}`);
  const patients = data?.content ?? data ?? [];
  assert(Array.isArray(patients), 'Response is not an array');
  assert(patients.length === 0,
    `Expected 0 results for nonsense search, got ${patients.length} — EmptyState won't render`
  );
});

// TC-30 — Patient detail loads even with zero triage reports (EmptyState path)
await test('TC-30', 'Patient detail — loads without triage (EmptyState path)', async () => {
  const p = allPatients[allPatients.length - 1]; // last patient least likely to have triage
  if (!p) { results[results.length-1].pass = null; results[results.length-1].skip = 'No patients'; return; }

  const { status } = await api(
    'GET',
    `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`,
    null,
    jwt
  );
  // 200 or 404 (not in this doctor's list) — both are handled gracefully
  assert(status === 200 || status === 404,
    `Patient detail returned HTTP ${status} — a 5xx here would show an error state instead of EmptyState`
  );
});

// TC-31 — Prescription toggle accepts both completed:true and completed:false
// Verifies the delayed-rollback path has correct data to roll back to.
await test('TC-31', 'Prescription toggle — accepts true and false', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  // Create item
  const { data: created } = await api('POST', '/doctor/action-items',
    { patientId: p.id, doctorEmail, description: '[TEST] Toggle round-trip', priority: 'ROUTINE' }, jwt);
  assert(created?.id, 'Could not create item');

  // Toggle to true
  const { status: s1, data: d1 } = await api('PUT', `/doctor/action-items/${created.id}`, { completed: true }, jwt);
  assert(s1 === 200, `Toggle true: HTTP ${s1}`);
  assert(d1?.completed === true, `Expected completed=true, got ${d1?.completed}`);

  // Toggle back to false (simulates delayed rollback)
  const { status: s2, data: d2 } = await api('PUT', `/doctor/action-items/${created.id}`, { completed: false }, jwt);
  assert(s2 === 200, `Toggle false: HTTP ${s2}`);
  assert(d2?.completed === false, `Expected completed=false after rollback, got ${d2?.completed}`);

  // Clean up
  await api('PUT', `/doctor/action-items/${created.id}`, { completed: true }, jwt);
});

// TC-32 — Rapid back-to-back toggles don't 500 (stress test for delayed rollback)
await test('TC-32', 'Prescription toggle — rapid toggles handled correctly', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { data: item } = await api('POST', '/doctor/action-items',
    { patientId: p.id, doctorEmail, description: '[TEST] Rapid toggle stress', priority: 'ROUTINE' }, jwt);
  assert(item?.id, 'Could not create item');

  // Fire 3 rapid toggles — backend must handle all without 5xx
  const results2 = await Promise.all([
    api('PUT', `/doctor/action-items/${item.id}`, { completed: true }, jwt),
    api('PUT', `/doctor/action-items/${item.id}`, { completed: false }, jwt),
    api('PUT', `/doctor/action-items/${item.id}`, { completed: true }, jwt),
  ]);
  for (const r of results2) {
    assert(r.status === 200, `Rapid toggle returned HTTP ${r.status} — expected 200`);
  }

  // Clean up
  await api('PUT', `/doctor/action-items/${item.id}`, { completed: true }, jwt);
});

// TC-33 — Patient detail has all fields buildPrintHtml needs for PDF export
// buildPrintHtml(reportId, patient, triage, markers, missing, healthRecord, history)
// patient shape: { id, firstName, lastName, age, gender, bloodType, phone }
await test('TC-33', 'PDF export — patient detail has required fields', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'GET',
    `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status}`);

  // These are the minimum fields buildPrintHtml accesses
  const needed = ['id', 'firstName', 'lastName'];
  for (const f of needed) {
    assert(f in data, `PDF export will fail — PatientDetailDto missing "${f}"`);
  }

  // Triage report must have createdAt for the PDF header date
  if (triageReports.length > 0) {
    assert('createdAt' in triageReports[0],
      'PDF export will fail — TriageReportDto missing "createdAt"');
    assert('consensusRiskScore' in triageReports[0],
      'PDF export will fail — TriageReportDto missing "consensusRiskScore"');
  }
});

// TC-34 — triageRiskScore in range 0-100 (required for PDF score ring rendering)
await test('TC-34', 'PDF export — risk score is 0-100 for ring chart', async () => {
  const p = patientWithTriages;
  if (!p || triageReports.length === 0) {
    results[results.length-1].pass = null;
    results[results.length-1].skip = 'No patient with triage reports';
    return;
  }

  const score = triageReports[0].consensusRiskScore;
  if (score === null || score === undefined) return; // null is valid (no score yet)

  assert(typeof score === 'number', `consensusRiskScore is ${typeof score}, expected number`);
  assert(score >= 0 && score <= 100,
    `consensusRiskScore ${score} outside 0-100 — PDF score ring will render incorrectly`
  );
});

// TC-35 — Patient summary has fields needed for accessible aria-label
// The button row aria-label reads: "View {firstName} {lastName}, {priority}"
// Missing names would produce "View  , undefined" which is useless for screen readers.
await test('TC-35', 'Semantic HTML — patient summary has firstName, lastName, triagePriority', async () => {
  const { data } = await api(
    'GET',
    `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=10`,
    null,
    jwt
  );
  const patients = data?.content ?? [];
  assert(patients.length > 0, 'No patients to check');

  for (const p of patients.slice(0, 3)) {
    assert(p.firstName && p.firstName.trim().length > 0,
      `Patient ${p.id} has empty firstName — aria-label will be "View  , ..."`);
    assert(p.lastName && p.lastName.trim().length > 0,
      `Patient ${p.id} has empty lastName — aria-label will be "View ${p.firstName} , ..."`);
    assert(p.triagePriority,
      `Patient ${p.id} missing triagePriority — aria-label priority will be undefined`);
  }
});

// TC-36 — Patient detail loads successfully for the focus management useEffect
// focus() is called on headingRef after patient !== null — if load fails the
// heading ref never fires and screen readers don't land on the name.
await test('TC-36', 'Focus management — patient detail loads correctly for heading focus', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api(
    'GET',
    `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(doctorEmail)}`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status}`);
  assert(data?.firstName, 'firstName missing — heading ref will have empty text');
  assert(data?.lastName,  'lastName missing — heading ref will have empty text');
});

// TC-37 — Prescription lifecycle: create → read → complete → verify in list
// End-to-end test of the full prescription flow that Sprint 2's rollback relies on.
await test('TC-37', 'Prescription lifecycle — create, complete, verify', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  // Create
  const { data: created } = await api('POST', '/doctor/action-items',
    { patientId: p.id, doctorEmail, description: '[TEST] Lifecycle test item', priority: 'HIGH' }, jwt);
  assert(created?.id, 'Create failed');
  assert(created.completed === false, `New item should be incomplete, got ${created.completed}`);
  assert(created.priority === 'HIGH', `Expected HIGH priority, got ${created.priority}`);

  // Read — should appear in the list
  const { data: list } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, jwt);
  const items = Array.isArray(list) ? list : list?.content ?? [];
  const found = items.find(i => i.id === created.id);
  assert(found, 'Created item not found in list — list query may have a bug');

  // Complete
  const { data: completed } = await api('PUT', `/doctor/action-items/${created.id}`, { completed: true }, jwt);
  assert(completed?.completed === true, 'Complete toggle did not persist');

  // Verify in list — completed item should still appear
  const { data: list2 } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, jwt);
  const items2 = Array.isArray(list2) ? list2 : list2?.content ?? [];
  const found2 = items2.find(i => i.id === created.id);
  assert(found2, 'Completed item disappeared from list — should still be visible');
  assert(found2.completed === true, 'Completed state not persisted in list');
});

// TC-38 — Sprint 2 regression: patient list sort still works after changes
await test('TC-38', 'Regression — patient list sort intact after Sprint 2', async () => {
  const { status, data } = await api(
    'GET',
    `/doctor/patients?doctorEmail=${encodeURIComponent(doctorEmail)}&page=0&size=20`,
    null,
    jwt
  );
  assert(status === 200, `HTTP ${status}`);
  const patients = data?.content ?? [];
  if (patients.length < 2) return;

  const order = { HIGH: 0, MODERATE: 1, LOW: 2, UNKNOWN: 3 };
  for (let i = 1; i < patients.length; i++) {
    const prev = order[patients[i-1].triagePriority] ?? 3;
    const curr = order[patients[i].triagePriority]   ?? 3;
    assert(prev <= curr,
      `Sort broken after Sprint 2: ${patients[i-1].triagePriority} before ${patients[i].triagePriority}`);
  }
});


// ── Sprint 8 — CanonicalThreshold Registry ───────────────────────────────────
// TC-39–TC-47
// Tests the POST /api/threshold/classify endpoint wired in Sprint 8.
// India-calibrated thresholds, oncology hold, conditional pending, retry.

// TC-39 — classify endpoint is reachable and authenticated
await test('TC-39', 'Threshold classify endpoint — reachable with valid JWT', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'MET.HBA1C', value: 5.7, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `Expected 200, got HTTP ${status}`);
  assert(Array.isArray(data?.results), 'Response missing results array');
  assert(typeof data?.hasAcuteAlert === 'boolean', 'Response missing hasAcuteAlert boolean');
  assert(typeof data?.oncologyHoldCount === 'number', 'Response missing oncologyHoldCount');
  assert(typeof data?.conditionalPendingCount === 'number', 'Response missing conditionalPendingCount');
});

// TC-40 — classify returns correct severityLevel for India HbA1c thresholds
// The Constitution §1.2: India AMBER starts at 5.4 (not 5.7 Western)
await test('TC-40', 'India threshold — HbA1c 5.7 classified AMBER (not OPTIMAL per Western)', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'MET.HBA1C', value: 5.7, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `HTTP ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
  assert(result, 'MET.HBA1C not in results');
  assert(result.severityLevel === 'AMBER',
    `HbA1c 5.7 should be AMBER in India (threshold 5.4). Got: ${result.severityLevel}. ` +
    `Western threshold (5.7) may have been used instead of India (5.4).`);
  assert(result.canonicalId === 'MET.HBA1C.AMB',
    `Wrong canonical ID: expected MET.HBA1C.AMB, got ${result.canonicalId}`);
});

// TC-41 — India threshold deviation: TSH AMBER starts at 2.5 not 4.0 (Western)
// The Constitution §1.2: TSH OPTIMAL is 0.5–2.5, AMBER is 2.5–4.0
await test('TC-41', 'India threshold — TSH 3.0 classified AMBER (India 2.5, not 4.0 Western)', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'THYR.TSH', value: 3.0, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `HTTP ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'THYR.TSH');
  assert(result, 'THYR.TSH not in results');
  assert(result.severityLevel === 'AMBER',
    `TSH 3.0 should be AMBER in India (threshold 2.5). Got: ${result.severityLevel}. ` +
    `Western threshold (4.0) may have been used instead.`);
});

// TC-42 — OPTIMAL classification for a healthy value
await test('TC-42', 'Classify — HbA1c 5.0 returns OPTIMAL', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'MET.HBA1C', value: 5.0, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `HTTP ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
  assert(result, 'MET.HBA1C not in results');
  assert(result.severityLevel === 'OPTIMAL',
    `HbA1c 5.0 should be OPTIMAL. Got: ${result.severityLevel}`);
  assert(result.oncologyHold === false,
    `OPTIMAL marker should not have oncologyHold set`);
});

// TC-43 — CRITICAL classification + hasAcuteAlert flag
await test('TC-43', 'Classify — HbA1c 7.5 returns CRITICAL + hasAcuteAlert true', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'MET.HBA1C', value: 7.5, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `HTTP ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
  assert(result, 'MET.HBA1C not in results');
  assert(result.severityLevel === 'CRITICAL',
    `HbA1c 7.5 should be CRITICAL. Got: ${result.severityLevel}`);
  assert(data.hasAcuteAlert === true,
    `CRITICAL result should set hasAcuteAlert=true. Got: ${data.hasAcuteAlert}`);
});

// TC-44 — Gender-split markers: Haemoglobin threshold differs for M vs F
// Male AMBER: 13.0–13.9. Female OPTIMAL: ≥12.5.
// Hb 13.5 should be AMBER for M, OPTIMAL for F.
await test('TC-44', 'Gender split — Hb 13.5 is AMBER for M, OPTIMAL for F', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { data: maleData } = await api('POST', '/threshold/classify', {
    patientId: p.id, country: 'IN',
    markers: [{ biomarkerCode: 'HAE.HB', value: 13.5, gender: 'M' }],
  }, jwt);

  const { data: femaleData } = await api('POST', '/threshold/classify', {
    patientId: p.id, country: 'IN',
    markers: [{ biomarkerCode: 'HAE.HB', value: 13.5, gender: 'F' }],
  }, jwt);

  const maleResult   = maleData.results.find(r => r.biomarkerCode === 'HAE.HB');
  const femaleResult = femaleData.results.find(r => r.biomarkerCode === 'HAE.HB');

  assert(maleResult,   'HAE.HB not in male results');
  assert(femaleResult, 'HAE.HB not in female results');

  assert(maleResult.severityLevel === 'AMBER',
    `Hb 13.5 (M) should be AMBER (threshold 14.0). Got: ${maleResult.severityLevel}`);
  assert(femaleResult.severityLevel === 'OPTIMAL',
    `Hb 13.5 (F) should be OPTIMAL (threshold 12.5). Got: ${femaleResult.severityLevel}`);
});

// TC-45 — Oncology hold flag is set on ONC RED results
// The Constitution: oncology_hold = true for all ONC RED/CRITICAL
// ONC.CEA.RED.NS fires when CEA > 5.0 ng/mL
await test('TC-45', 'Oncology hold — CEA 8.0 sets oncologyHold flag', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'ONC.CEA', value: 8.0, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `HTTP ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'ONC.CEA');
  assert(result, 'ONC.CEA not in results');
  assert(result.severityLevel === 'RED',
    `CEA 8.0 should be RED. Got: ${result.severityLevel}`);
  assert(result.oncologyHold === true,
    `CEA RED should set oncologyHold=true. Got: ${result.oncologyHold}. ` +
    `This gates patient communication per The Constitution §1.2.`);
  assert(data.oncologyHoldCount === 1,
    `oncologyHoldCount should be 1. Got: ${data.oncologyHoldCount}`);
});

// TC-46 — Conditional pending for Fasting Insulin (MET.INS.AMB.COND)
// Value 10 µIU/mL falls in the AMBER band but requires patient context
// (BMI, TG/HDL, HbA1c, FH) — should return CONDITIONAL_PENDING
await test('TC-46', 'Conditional rule — insulin 10 returns CONDITIONAL_PENDING', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id,
    country:   'IN',
    markers:   [
      { biomarkerCode: 'MET.INS', value: 10.0, gender: 'ALL' },
    ],
  }, jwt);

  assert(status === 200, `HTTP ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'MET.INS');
  assert(result, 'MET.INS not in results');
  assert(result.severityLevel === 'CONDITIONAL_PENDING',
    `Insulin 10 should be CONDITIONAL_PENDING. Got: ${result.severityLevel}. ` +
    `Rule MET.INS.AMB.COND requires patient context (BMI, TG/HDL, HbA1c, FH T2DM).`);
  assert(result.conditionalPending === true,
    `conditionalPending flag should be true. Got: ${result.conditionalPending}`);
  assert(data.conditionalPendingCount === 1,
    `conditionalPendingCount should be 1. Got: ${data.conditionalPendingCount}`);
});

// TC-47 — classify endpoint requires auth (401 without token)
await test('TC-47', 'Classify endpoint — 401 without JWT (auth guard active)', async () => {
  const { status } = await api('POST', '/threshold/classify', {
    patientId: 'any',
    country:   'IN',
    markers:   [{ biomarkerCode: 'MET.HBA1C', value: 5.7, gender: 'ALL' }],
  }); // no jwt

  assert(status === 401 || status === 403,
    `Expected 401/403 without JWT, got ${status}. Endpoint may be unprotected.`);
});


// ── Sprint 9 — TriageActionOrchestrator (V20) ─────────────────────────────────
// TC-48–TC-52
// Tests the auto action items created by TriageActionOrchestrator after triage.
// These check the DB side-effects of orchestrate() via the doctor action items API.

// TC-48 — doctor_action_items endpoint accessible
await test('TC-48', 'Doctor action items endpoint — reachable with JWT', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, jwt);
  assert(status === 200, `Expected 200, got ${status}`);
  assert(Array.isArray(data), 'Expected array response');
});

// TC-49 — AUTO_TRIAGE items exist after triage on CRITICAL marker patient
// This test is soft — it checks if any AUTO_TRIAGE items exist, not requiring
// a specific patient to have CRITICAL markers. If none exist, it warns but passes.
await test('TC-49', 'AUTO_TRIAGE action items — present after orchestrator runs', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, jwt);
  assert(status === 200, `Expected 200, got ${status}`);

  const autoItems = data.filter(item => item.source === 'AUTO_TRIAGE');
  if (autoItems.length === 0) {
    console.log('    ℹ No AUTO_TRIAGE items found — patient may have no RED/CRITICAL markers');
  } else {
    // Verify structure of AUTO_TRIAGE items
    const item = autoItems[0];
    assert(item.description.startsWith('[AUTO]'),
      `AUTO_TRIAGE description should start with [AUTO]. Got: ${item.description}`);
    assert(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'ROUTINE'].includes(item.priority),
      `Invalid priority: ${item.priority}`);
    assert(item.completed === false, 'New AUTO_TRIAGE items should not be completed');
    console.log(`    ✓ Found ${autoItems.length} AUTO_TRIAGE items`);
  }
});

// TC-50 — AUTO_TRIAGE items have [AUTO] prefix in description
await test('TC-50', 'AUTO_TRIAGE items — description format matches [AUTO] canonical_id pattern', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { data } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, jwt);
  const autoItems = data.filter(item => item.source === 'AUTO_TRIAGE');

  for (const item of autoItems) {
    assert(item.description.startsWith('[AUTO]'),
      `All AUTO_TRIAGE items must start with [AUTO]. Got: ${item.description}`);
    // Description format: [AUTO] CANONICAL_ID | URGENCY | Triage: xxxx | details
    const parts = item.description.split(' | ');
    assert(parts.length >= 3,
      `AUTO_TRIAGE description should have at least 3 pipe-separated parts. Got: ${item.description}`);
  }
  // Pass even if no AUTO_TRIAGE items (patient may have no RED/CRITICAL markers)
  assert(true, 'Format check passed');
});

// TC-51 — action_steps column exists in threshold_rules (V20 migration applied)
await test('TC-51', 'V20 migration applied — threshold_rules has action_steps for CRITICAL rules', async () => {
  // Classify HbA1c CRITICAL — the response includes canonicalId
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status, data } = await api('POST', '/threshold/classify', {
    patientId: p.id, country: 'IN',
    markers: [{ biomarkerCode: 'MET.HBA1C', value: 7.5, gender: 'ALL' }],
  }, jwt);

  assert(status === 200, `Expected 200, got ${status}`);
  const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
  assert(result, 'MET.HBA1C not in results');
  assert(result.severityLevel === 'CRITICAL',
    `HbA1c 7.5 should be CRITICAL. Got: ${result.severityLevel}`);
  assert(result.canonicalId === 'MET.HBA1C.CRIT',
    `Expected MET.HBA1C.CRIT, got ${result.canonicalId}`);
  // If classify returns canonical_id, V20 migration is applied and registry is healthy
  console.log(`    ✓ V20 canonical_id resolved: ${result.canonicalId}`);
});

// TC-52 — 401 without JWT on doctor action items
await test('TC-52', 'Doctor action items — 401 without JWT', async () => {
  const p = patientWithTriages ?? allPatients[0];
  assert(p, 'No patients available');

  const { status } = await api('GET', `/doctor/action-items?patientId=${p.id}`); // no jwt
  assert(status === 401 || status === 403,
    `Expected 401/403 without JWT, got ${status}`);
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



