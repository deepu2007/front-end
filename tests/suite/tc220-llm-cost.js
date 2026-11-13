// tests/suite/tc220-llm-cost.js
// TC-220-TC-228  Claude token usage + approximate cost, through the real Previu backend (QA)
//
// Proves that real Claude calls happen behind Previu's APIs and reports what they cost:
//   A. Blood-report upload  (3 reports, a Jan/Apr/Oct 2026 trend): extraction, code resolution, triage synthesis
//   B. Recommendations      (lifestyle points generated after each triage)
//   C. AI assistant         (doctor appointment, lab appointment, casual health chat, upload help)
//
// Source of truth is the backend's own llm_usage_metrics table, read via GET /api/admin/llm-usage
// (provider-reported tokens + list-price cost). A test fails when an expected Claude call left no row,
// or a row has zero tokens - that is how "the real API was called" is asserted.
//
// REAL MONEY: roughly 20 Claude calls per report. This suite is excluded from the default run, from
// `all` and from the nightly. Run it deliberately:  node tests/run.js llmcost   (or the "LLM cost"
// workflow). It needs a staff login (NAVIGATOR_EMAIL / DOCTOR_EMAIL as ADMIN or HEALTH_NAVIGATOR)
// and, for part C, PATIENT_PHONE + PATIENT_PASSWORD.
//
// Env (all optional):
//   LLM_COST_REPORTS      how many of the 3 fixture reports to upload          (default 3)
//   LLM_COST_MAX_USD      fail if the estimated total exceeds this             (default 5)
//   LLM_COST_TRIAGE_TIMEOUT_S  per-report wait for server-side triage          (default 600)
//   LLM_COST_SKIP_CHAT    set to 1 to skip part C
//
// Output: tests/results/llm-cost-report.md + .json (+ GitHub step summary in Actions).
//
// Fixtures: tests/fixtures/llm-cost/*.pdf|txt - three blood reports for "Manoj Sharma". They are
// uploaded to a throwaway QA patient created (and deleted) by this suite.

import { readFileSync, mkdirSync, writeFileSync, appendFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { test, skip, api, assert, staffJwtFor, BASE } from '../lib.js';
import { fetchUsage, waitForRows, waitForStable, sleep, sum, groupBy, renderReport, totalCost, inferTriagePath, readRiskModelConfig } from '../lib-cost.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(__dir, '../fixtures/llm-cost');
const RESULTS  = resolve(__dir, '../results');

const REPORTS = ['2026-01-04', '2026-04-16', '2026-10-20']
  .slice(0, Math.max(1, Math.min(3, parseInt(process.env.LLM_COST_REPORTS || '3', 10))));
const MAX_USD = parseFloat(process.env.LLM_COST_MAX_USD || '5');
const TRIAGE_WAIT_MS = parseInt(process.env.LLM_COST_TRIAGE_TIMEOUT_S || '600', 10) * 1000;
const DONE = new Set(['TRIAGED', 'FAILED', 'NEEDS_MANUAL_REVIEW', 'AWAITING_IDENTITY_CONFIRMATION']);

const PATIENT_PHONE    = process.env.PATIENT_PHONE;
const PATIENT_PASSWORD = process.env.PATIENT_PASSWORD;

// Prompts are phrased so they exercise tool/intent paths without completing a booking or payment.
const CHAT_SCENARIOS = [
  { id: 'TC-224', label: 'doctor_appt',   name: 'Doctor appointment',
    text: 'What doctor appointment slots are available this week? Just list them - do not book anything.' },
  { id: 'TC-225', label: 'lab_appt',      name: 'Lab appointment',
    text: 'Which blood test packages can I get with home collection, and roughly what do they cost? Do not place an order.' },
  { id: 'TC-226', label: 'health_qa',     name: 'Casual health chat',
    text: 'Is a 20 minute walk after dinner good for my blood sugar?' },
  { id: 'TC-227', label: 'upload_report', name: 'Upload report help',
    text: 'How do I upload my lab report here?' },
];

async function streamChat(token, patientId, text) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    const res = await fetch(`${BASE}/chat/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages: [{ role: 'user', content: text }], patient: { id: patientId } }),
      signal: controller.signal,
    });
    if (!res.ok) return { status: res.status, text: '' };
    let out = '';
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const line of dec.decode(value).split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try { const e = JSON.parse(line.slice(6)); if (e.type === 'text_delta' && e.text) out += e.text; } catch { /* partial line */ }
      }
    }
    return { status: 200, text: out };
  } finally { clearTimeout(timer); }
}

async function registerPatient(jwt) {
  const stamp = Date.now();
  const { status, data } = await api('POST', '/patients', {
    firstName: 'Manoj', lastName: 'Sharma',
    email: `llmcost+${stamp}@test.previu.health`,
    phone: '9' + String(stamp).slice(-9),
    gender: 'MALE', dateOfBirth: '1980-01-01',
  }, jwt);
  assert((status === 200 || status === 201) && data?.id, `patient create returned HTTP ${status}`);
  return data.id;
}

async function uploadReport(jwt, patientId, date) {
  const pdf  = readFileSync(resolve(FIXTURES, `${date}.pdf`));
  const text = readFileSync(resolve(FIXTURES, `${date}.txt`), 'utf8');
  const form = new FormData();
  form.append('file', new Blob([pdf], { type: 'application/pdf' }), `Blood_Test_Report_${date}.pdf`);
  form.append('recordType', 'BLOOD_TEST');
  form.append('drawDate', date);
  form.append('extractedText', text);
  // Not api(): that helper JSON-encodes bodies; multipart must set its own boundary.
  const res = await fetch(`${BASE}/patients/${patientId}/health-records`, {
    method: 'POST', headers: { Authorization: `Bearer ${jwt}` }, body: form,
  });
  const data = await res.json().catch(() => null);
  assert(res.ok && data?.id, `upload returned HTTP ${res.status} ${data?.error || ''} ${data?.message || ''}`.trim());
  return data.id;
}

async function waitForTriage(jwt, patientId, recordId) {
  const deadline = Date.now() + TRIAGE_WAIT_MS;
  let last = null;
  while (Date.now() < deadline) {
    const { status, data } = await api('GET', `/patients/${patientId}/health-records/${recordId}`, null, jwt);
    if (status === 200) {
      last = data?.processingStatus;
      if (DONE.has(last)) return last;
    }
    await sleep(10_000);
  }
  return `TIMEOUT(last=${last})`;
}

function assertRealCalls(rows, what) {
  assert(rows.length > 0, `${what}: no usage rows - no Claude call was recorded`);
  const empty = rows.filter(r => !(r.outputTokens > 0));
  assert(empty.length === 0, `${what}: ${empty.length} row(s) with zero/unknown output tokens`);
}

export async function run() {
  console.log('\n\x1b[2mClaude token usage + cost (real calls via the Previu backend)\x1b[0m');

  const jwt = await staffJwtFor('llm-cost needs an ADMIN/HEALTH_NAVIGATOR login to read /admin/llm-usage');
  if (!jwt) { skip('TC-220', 'LLM cost suite', 'no staff login'); return; }

  // Probe the usage API first: a 404 means the backend build predates it, so nothing here can run.
  const probe = await fetchUsage(jwt, {});
  if (probe.status === 404 || probe.status === 403) {
    skip('TC-220', 'LLM cost suite', `GET /admin/llm-usage returned ${probe.status} - deploy the backend usage API to this environment first`);
    return;
  }
  assert(probe.status === 200, `GET /admin/llm-usage returned HTTP ${probe.status}`);
  const t0 = probe.data.serverTime;

  const sections = [];
  const seen = new Set();
  let patientId = null;

  try {
    // ── A + B: upload -> extraction -> triage -> recommendations ──────────────────────────
    patientId = await registerPatient(jwt);
    const uploadSteps = [];
    const triageIds = [];
    let abortedAt = null;   // a report that never finished: later uploads would mix their calls with its still-running ones

    for (const [i, date] of REPORTS.entries()) {
      const id = `TC-${220 + i}`;
      if (abortedAt) { skip(id, `Upload blood report ${date}`, `not run: ${abortedAt} did not finish triage`); continue; }
      await test(id, `Upload blood report ${date} - Claude extraction + triage recorded`, async () => {
        const recordId = await uploadReport(jwt, patientId, date);
        // The upload carries the extracted text (as the browser sends it), so the record sits at EXTRACTED: the browser would now
        // run triage itself and no server sweep picks EXTRACTED up. rerun-triage is the staff endpoint that starts the same
        // server-side pipeline (Claude triage + save) and returns 202 at once; we then poll for the result.
        const start = await api('POST', `/patients/${patientId}/health-records/${recordId}/rerun-triage`, null, jwt);
        assert(start.status === 200 || start.status === 202, `rerun-triage returned HTTP ${start.status}`);
        const status = await waitForTriage(jwt, patientId, recordId);
        if (status !== 'TRIAGED') abortedAt = date;
        assert(status === 'TRIAGED', `processing ended as ${status}`);
        // Usage rows are written asynchronously, so wait until this patient's row count stops growing.
        const all = await waitForStable(jwt, { since: t0, patientId }, rs => rs.filter(r => r.feature !== 'lifestyle_recommendation').length);
        const fresh = all.filter(r => !seen.has(r.id) && r.feature !== 'lifestyle_recommendation');
        // Exact attribution: the backend stores the record id as reference_id on triage rows. Rows with no parent
        // (marker-code resolver, scan reading) belong to the report that was running. Against a backend that does
        // not store the record id yet, fall back to "everything new since the last report".
        const byRecord = fresh.filter(r => r.referenceId === recordId);
        const rows = byRecord.length ? [...byRecord, ...fresh.filter(r => !r.referenceId)] : fresh;
        if (!byRecord.length) console.log('    (backend has no record id on usage rows yet: attributing by time)');
        rows.forEach(r => seen.add(r.id));
        assertRealCalls(rows.filter(r => r.feature === 'triage'), `report ${date} triage`);
        const byFeature = groupBy(rows, r => r.feature);
        for (const [feature, fr] of byFeature) {
          const t = sum(fr);
          console.log(`    ${feature}: ${t.calls} call(s), ${t.input}+${t.output} tokens, $${t.costUsd.toFixed(4)}`);
        }
        uploadSteps.push({ name: `Report ${date}`, rows });
        triageIds.push(recordId);
      });
    }
    if (uploadSteps.length) sections.push({ title: 'A. Blood report upload (extraction + triage)', steps: uploadSteps });

    // Lifestyle recommendations are generated after triage, asynchronously.
    await test('TC-223', 'Recommendations - lifestyle generation recorded with tokens', async () => {
      const rows = (await waitForRows(jwt, { since: t0, patientId, feature: 'lifestyle_recommendation' },
        rs => rs.length >= uploadSteps.length, 180_000)).filter(r => !seen.has(r.id));
      rows.forEach(r => seen.add(r.id));
      assertRealCalls(rows, 'lifestyle recommendations');
      const steps = [...groupBy(rows, r => r.referenceId || 'n/a')].map(([, rs], i) => ({ name: `Triage #${i + 1}`, rows: rs }));
      sections.push({ title: 'B. Recommendations (lifestyle points)', steps });
    });
  } catch (e) {
    console.log(`   upload phase aborted: ${e.message}`);
  } finally {
    if (patientId) await api('DELETE', `/patients/${patientId}`, null, jwt).catch(() => {});
  }

  // ── C: AI assistant ──────────────────────────────────────────────────────────────────────
  if (process.env.LLM_COST_SKIP_CHAT === '1') {
    skip('TC-224', 'AI assistant cost', 'LLM_COST_SKIP_CHAT=1');
  } else if (!PATIENT_PHONE || !PATIENT_PASSWORD) {
    skip('TC-224', 'AI assistant cost', 'set PATIENT_PHONE + PATIENT_PASSWORD');
  } else {
    const login = await api('POST', '/patient-auth/login', { phone: PATIENT_PHONE, password: PATIENT_PASSWORD });
    const patientJwt = login.data?.token;
    const chatPatientId = login.data?.patientId || login.data?.id;
    if (login.status !== 200 || !patientJwt || !chatPatientId) {
      skip('TC-224', 'AI assistant cost', `patient login failed (HTTP ${login.status})`);
    } else {
      const chatSteps = [];
      for (const sc of CHAT_SCENARIOS) {
        await test(sc.id, `AI assistant - ${sc.name} (label ${sc.label})`, async () => {
          const since = (await fetchUsage(jwt, {})).data.serverTime;
          const { status } = await streamChat(patientJwt, chatPatientId, sc.text);
          assert(status === 200, `chat returned HTTP ${status}`);
          // No text assertion: a turn that calls a tool (slots, packages) streams no text, but still bills Claude.
          const rows = (await waitForRows(jwt, { since, patientId: chatPatientId, feature: 'ai_assistant' },
            rs => rs.some(r => !seen.has(r.id)), 30_000, 3_000)).filter(r => !seen.has(r.id));
          rows.forEach(r => seen.add(r.id));
          assertRealCalls(rows, sc.name);
          const wrong = rows.filter(r => r.callLabel !== sc.label);
          assert(wrong.length === 0, `expected call_label ${sc.label}, got ${[...new Set(wrong.map(r => r.callLabel))]}`);
          chatSteps.push({ name: sc.name, rows });
        });
      }
      if (chatSteps.length) sections.push({ title: 'C. AI assistant', steps: chatSteps });
    }
  }

  // ── Report + budget guard ────────────────────────────────────────────────────────────────
  if (sections.length) {
    const uploadRows = sections.filter(s => s.title.startsWith('A.')).flatMap(s => s.steps.flatMap(st => st.rows));
    const md = renderReport(sections, {
      api: BASE, when: new Date().toISOString(),
      triageConfig: await readRiskModelConfig(BASE, jwt),
      triagePath: uploadRows.length ? inferTriagePath(uploadRows) : null,
    });
    mkdirSync(RESULTS, { recursive: true });
    writeFileSync(resolve(RESULTS, 'llm-cost-report.md'), md);
    writeFileSync(resolve(RESULTS, 'llm-cost-report.json'), JSON.stringify(
      sections.map(s => ({ title: s.title, steps: s.steps.map(st => ({ name: st.name, totals: sum(st.rows), rows: st.rows })) })), null, 2));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
    console.log('\n' + md + '\n');

    await test('TC-228', `Estimated total stays under $${MAX_USD}`, async () => {
      const total = totalCost(sections);
      assert(total <= MAX_USD, `estimated $${total.toFixed(2)} exceeds LLM_COST_MAX_USD=$${MAX_USD}`);
    });
  }
}
