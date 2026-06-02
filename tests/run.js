#!/usr/bin/env node
// tests/run.js
// Previu Doctor Portal — Integration Test Suite
// Covers Fix 1 (dedup), Fix 2 (claudeRawResponse), Fix 3 (primaryCondition) + regressions
//
// Requirements: Node 18+ (built-in fetch). No npm install needed.
// Usage:        node tests/run.js
// Env vars:     PREVIU_API_URL  DOCTOR_EMAIL  DOCTOR_PASSWORD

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
