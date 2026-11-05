// tests/suite/tc214-claude-vs-deterministic.js
// TC-214–TC-218  Live Claude score vs deterministic score, through the Java API
//
// Every report in tests/fixtures/score-compare/ is synthetic (no patient data; the same
// 100 reports the backend's tools/marker-eval uses). For each sampled report this suite:
//   1. registers a throwaway patient named as the report names them (the backend answers 409 IDENTITY_MISMATCH otherwise),
//   2. uploads the report text as a health record — the backend then runs the REAL pipeline:
//      Claude extraction (Call 1a) → registry classification → Claude synthesis (Call 1b) → Java
//      priority score, and the deterministic engine on the same markers,
//   3. waits for processingStatus=TRIAGED and reads both scores from /triage-history,
//   4. deactivates the throwaway patient.
//
// A full-panel triage is ~20 Sonnet calls, so this runs only in the nightly / manual run
// (see CLAUDE_SUITES in run.js). It never runs on push or PR.
//
// Env (all optional):
//   SCORECOMPARE_SAMPLE          reports to run, spread evenly over the 100   (default 10)
//   SCORECOMPARE_MIN_WITHIN_ONE  min share of reports where the two risk levels differ by <= 1 tier (default 0.70)
//   SCORECOMPARE_MAX_UNDER       max share where Claude says HIGH and deterministic says LOW  (default 0.10)
//   SCORECOMPARE_TRIAGE_TIMEOUT_S  per-report wait for server-side triage                      (default 300)
//
// The two thresholds are PROVISIONAL starting values, not a clinical standard: no baseline
// existed when this was written. Run it a few nights, then tighten them to what the data supports.
//
// Output: tests/results/score-compare.json (+ a Markdown table appended to the GitHub step
// summary when running in Actions).

import { readFileSync, readdirSync, mkdirSync, writeFileSync, appendFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { test, skip, api, assert, staffJwtFor, BASE } from '../lib.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(__dir, '../fixtures/score-compare');
const RESULTS  = resolve(__dir, '../results');

const SAMPLE        = parseInt(process.env.SCORECOMPARE_SAMPLE || '10', 10);
const MIN_WITHIN_1  = parseFloat(process.env.SCORECOMPARE_MIN_WITHIN_ONE || '0.70');
const MAX_UNDER     = parseFloat(process.env.SCORECOMPARE_MAX_UNDER || '0.10');
const TRIAGE_WAIT_MS = parseInt(process.env.SCORECOMPARE_TRIAGE_TIMEOUT_S || '300', 10) * 1000;

const TIER = { LOW: 0, MODERATE: 1, HIGH: 2 };
const DONE = new Set(['TRIAGED', 'FAILED', 'NEEDS_MANUAL_REVIEW', 'AWAITING_IDENTITY_CONFIRMATION']);

const sleep = ms => new Promise(r => setTimeout(r, ms));

function pickReports() {
  const files = readdirSync(FIXTURES).filter(f => /^R\d+\.txt$/.test(f)).sort();
  const n = Math.max(1, Math.min(SAMPLE, files.length));
  // Evenly spaced, so the same N always picks the same reports run to run and a regression
  // is not an accident of which reports were drawn.
  return Array.from({ length: n }, (_, i) => files[Math.floor((i * files.length) / n)]);
}

// Name, sex and age come from the generator's ground truth (manifest.json), not from parsing report text:
// the 100 reports use several different header layouts.
const MANIFEST = JSON.parse(readFileSync(resolve(FIXTURES, 'manifest.json'), 'utf8'));

function headerFor(id) {
  const m = MANIFEST[id];
  assert(m, `${id} missing from fixtures/score-compare/manifest.json`);
  const birthYear = parseInt(m.drawDate.slice(0, 4), 10) - m.age;
  return { firstName: m.firstName, lastName: m.lastName, age: m.age, gender: m.sex === 'F' ? 'FEMALE' : 'MALE', drawDate: m.drawDate, dateOfBirth: `${birthYear}-01-01` };
}

async function registerPatient(jwt, id, h) {
  const { status, data } = await api('POST', '/patients', {
    firstName: h.firstName, lastName: h.lastName,
    email: `scorecompare-${id.toLowerCase()}+${Date.now()}@test.previu.health`,
    phone: '9' + String(Date.now()).slice(-9),
    gender: h.gender, dateOfBirth: h.dateOfBirth,
  }, jwt);
  assert((status === 200 || status === 201) && data?.id, `patient create returned HTTP ${status}`);
  return data.id;
}

async function uploadReport(jwt, patientId, text, drawDate, name) {
  const form = new FormData();
  form.append('file', new Blob([text], { type: 'text/plain' }), `${name}.txt`);
  form.append('recordType', 'BLOOD_TEST');
  form.append('drawDate', drawDate);
  form.append('extractedText', text);
  // Not api(): that helper JSON-encodes bodies. Multipart must set its own boundary header.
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
    await sleep(parseInt(process.env.SCORECOMPARE_POLL_MS || '10000', 10));
  }
  return `TIMEOUT(last=${last})`;
}

async function scoresFor(jwt, patientId, recordId) {
  const { status, data } = await api('GET', `/patients/${patientId}/triage-history`, null, jwt);
  assert(status === 200 && Array.isArray(data), `triage-history returned HTTP ${status}`);
  return data.find(r => r.healthRecordId === recordId) || null;
}

function summarise(rows) {
  const both = rows.filter(r => r.claudeLevel && r.detLevel);
  const diff = r => Math.abs(TIER[r.claudeLevel] - TIER[r.detLevel]);
  const within1 = both.filter(r => diff(r) <= 1).length;
  const exact = both.filter(r => diff(r) === 0).length;
  const under = both.filter(r => r.claudeLevel === 'HIGH' && r.detLevel === 'LOW').length;
  const over = both.filter(r => r.claudeLevel === 'LOW' && r.detLevel === 'HIGH').length;
  const scored = both.filter(r => r.claudeScore != null && r.detScore != null);
  const mad = scored.length
    ? scored.reduce((s, r) => s + Math.abs(r.claudeScore - r.detScore), 0) / scored.length : null;
  return { reports: rows.length, withBothScores: both.length, exact, within1, under, over, meanAbsScoreDiff: mad };
}

function writeOutputs(rows, sum) {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(resolve(RESULTS, 'score-compare.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), api: BASE, summary: sum, rows }, null, 2));

  if (!process.env.GITHUB_STEP_SUMMARY) return;
  const pct = (n, d) => (d ? `${Math.round((100 * n) / d)}%` : 'n/a');
  const lines = [
    '### Claude vs deterministic score',
    `Reports: ${sum.reports} · with both scores: ${sum.withBothScores}`,
    `Exact tier match: ${pct(sum.exact, sum.withBothScores)} · within one tier: ${pct(sum.within1, sum.withBothScores)}`,
    `Claude HIGH / deterministic LOW: ${sum.under} · Claude LOW / deterministic HIGH: ${sum.over}`,
    `Mean absolute score difference: ${sum.meanAbsScoreDiff == null ? 'n/a' : sum.meanAbsScoreDiff.toFixed(1)}`,
    '', '| Report | Claude | Deterministic | Organ threat | Markers scored |', '|---|---|---|---|---|',
    ...rows.map(r => `| ${r.report} | ${r.claudeLevel ?? '—'} ${r.claudeScore ?? ''} | ${r.detLevel ?? '—'} ${r.detScore ?? ''} | ${r.organThreat ?? '—'} | ${r.markersScored ?? '—'} |`),
    '',
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'));
}

export async function run() {
  console.log('\n\x1b[2mClaude vs deterministic score — live, through the Java API\x1b[0m');

  const jwt = await staffJwtFor('needs an ADMIN/HEALTH_NAVIGATOR JWT to register patients and upload records');
  if (!jwt) {
    skip('TC-214–218', 'Claude vs deterministic score comparison', 'no ADMIN/HEALTH_NAVIGATOR JWT available');
    return;
  }

  const rows = [];

  await test('TC-214', `Run ${SAMPLE} synthetic reports through the real pipeline`, async () => {
    for (const file of pickReports()) {
      const id = file.replace('.txt', '');
      const text = readFileSync(resolve(FIXTURES, file), 'utf8');
      const row = { report: id, claudeLevel: null, claudeScore: null, detLevel: null, detScore: null,
                    organThreat: null, convergence: null, markersScored: null, riskSource: null, note: null };
      rows.push(row);

      let patientId = null;
      try {
        const h = headerFor(id);
        patientId = await registerPatient(jwt, id, h);
        const recordId = await uploadReport(jwt, patientId, text, h.drawDate, id);
        const final = await waitForTriage(jwt, patientId, recordId);
        if (final !== 'TRIAGED') { row.note = `processingStatus=${final}`; continue; }

        const t = await scoresFor(jwt, patientId, recordId);
        if (!t) { row.note = 'no triage row'; continue; }
        Object.assign(row, {
          claudeLevel: t.claudeRiskLevel, claudeScore: t.claudeRiskScore,
          detLevel: t.deterministicRiskLevel, detScore: t.deterministicRiskScore,
          organThreat: t.deterministicOrganThreat, convergence: t.deterministicConvergence,
          markersScored: t.deterministicMarkersScored, riskSource: t.riskSource,
        });
        console.log(`    ${id}  Claude ${row.claudeLevel}/${row.claudeScore}  deterministic ${row.detLevel}/${row.detScore}`);
      } catch (e) {
        row.note = e.message;
      } finally {
        // Deactivate the throwaway patient even when the report failed.
        if (patientId) await api('DELETE', `/patients/${patientId}`, null, jwt).catch(() => {});
      }
    }
    assert(rows.length > 0, 'no reports ran');
  });

  const sum = summarise(rows);
  writeOutputs(rows, sum);

  await test('TC-215', 'At least 80% of reports return BOTH a Claude and a deterministic score', async () => {
    assert(rows.length > 0, 'no rows');
    const share = sum.withBothScores / sum.reports;
    const missing = rows.filter(r => !(r.claudeLevel && r.detLevel)).map(r => `${r.report}(${r.note || 'no score'})`);
    assert(share >= 0.8, `only ${sum.withBothScores}/${sum.reports} reports scored by both: ${missing.join(', ')}`);
  });

  // With no scored report these two have nothing to measure; TC-215 already reports that failure,
  // so skip them rather than repeat it as two more failures.
  const noData = sum.withBothScores === 0;
  const NO_DATA = 'no report has both scores (see TC-215)';

  if (noData) skip('TC-216', 'Risk levels within one tier', NO_DATA);
  else await test('TC-216', `Risk levels within one tier on >= ${Math.round(MIN_WITHIN_1 * 100)}% of reports`, async () => {
    const share = sum.within1 / sum.withBothScores;
    console.log(`    exact ${sum.exact}/${sum.withBothScores} · within one tier ${sum.within1}/${sum.withBothScores}`);
    assert(share >= MIN_WITHIN_1, `within-one-tier share ${share.toFixed(2)} < ${MIN_WITHIN_1}`);
  });

  if (noData) skip('TC-217', 'Deterministic LOW where Claude says HIGH', NO_DATA);
  else await test('TC-217', `Deterministic LOW where Claude says HIGH on <= ${Math.round(MAX_UNDER * 100)}% of reports`, async () => {
    const bad = rows.filter(r => r.claudeLevel === 'HIGH' && r.detLevel === 'LOW').map(r => r.report);
    assert(bad.length / sum.withBothScores <= MAX_UNDER,
      `${bad.length} under-triaged by the deterministic engine: ${bad.join(', ')}`);
  });

  await test('TC-218', 'Report the score gap (informational — never fails)', async () => {
    console.log(`    mean absolute score difference: ${sum.meanAbsScoreDiff == null ? 'n/a' : sum.meanAbsScoreDiff.toFixed(1)} points`);
    console.log(`    Claude LOW / deterministic HIGH (over-triage): ${sum.over}`);
  });
}
