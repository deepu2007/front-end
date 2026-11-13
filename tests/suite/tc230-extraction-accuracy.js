// tests/suite/tc230-extraction-accuracy.js
// TC-230-TC-232  Marker extraction accuracy, end to end through the deployed backend (QA)
//
// For each sampled synthetic report this suite registers a throwaway patient named as the report names them,
// uploads the report text, starts triage (rerun-triage, as the cost suite does), waits for TRIAGED, and reads back
// the markers the backend stored (triage-history -> claudeRawResponse.markers). Those are scored against the known
// truth in tests/fixtures/extraction-truth.json: found, value correct, mapped to a registry code, status vs the
// truth's abnormal flag, spurious markers.
//
// Why end to end: it covers what the backend's tools/marker-eval cannot, namely the registry mapping and the
// Java status override that run after extraction. Use it to judge a prompt, registry or model change by running it
// before the change (saved as the baseline) and after (compared with the baseline).
//
// REAL MONEY: ~$0.35 per report on QA's Claude key (20 reports is about $7). Excluded from the default run,
// from `all` and from the nightly. Run it deliberately:  node tests/run.js extractacc  (or the workflow).
//
// Env (all optional):
//   EXTRACT_REPORTS          reports to run, spread evenly over the 100              (default 20)
//   EXTRACT_CONCURRENCY      reports in flight at once                                (default 3)
//   EXTRACT_TRIAGE_TIMEOUT_S per-report wait for server-side triage                   (default 600)
//   EXTRACT_REPEAT           2 = score every report twice and record the noise floor (use when saving a baseline;
//                            doubles the cost). Later runs are judged against that stored noise. (default 1)
//   EXTRACT_BASELINE         path of a previous extraction-accuracy.json to compare with
//                            (default tests/baseline/extraction-accuracy.json when it exists)
//   EXTRACT_MAX_NET_REGRESSIONS  fail above this many net regressions vs baseline     (default 3)
//   EXTRACT_MAX_STATUS_DROP      fail above this drop in status agreement, 0-1        (default 0.03)
//   EXTRACT_MIN_VALUE_ACC        absolute floor on value accuracy, 0-1                (default 0.90)
//
// Output: tests/results/extraction-accuracy.json (+ .md, + the GitHub step summary in Actions).
// Sampling is deterministic (evenly spaced), so two runs score the same reports and can be paired.

import { readFileSync, existsSync, mkdirSync, writeFileSync, appendFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { test, skip, api, assert, staffJwtFor, BASE } from '../lib.js';
import { sleep, fetchUsage, readRiskModelConfig } from '../lib-cost.js';
import { markersOf, scoreReport, aggregate, perDomain, compare, gates, renderMarkdown, sha256, readBuildInfo, usageOf } from '../lib-extract.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(__dir, '../fixtures');
const RESULTS = resolve(__dir, '../results');

const REQUESTED = parseInt(process.env.EXTRACT_REPORTS || '20', 10);
const REPEAT = parseInt(process.env.EXTRACT_REPEAT || '1', 10) >= 2 ? 2 : 1;
const CONCURRENCY = Math.max(1, parseInt(process.env.EXTRACT_CONCURRENCY || '3', 10));
const TRIAGE_WAIT_MS = parseInt(process.env.EXTRACT_TRIAGE_TIMEOUT_S || '600', 10) * 1000;
const MAX_NET = parseInt(process.env.EXTRACT_MAX_NET_REGRESSIONS || '3', 10);
const MAX_STATUS_DROP = parseFloat(process.env.EXTRACT_MAX_STATUS_DROP || '0.03');
const MIN_VALUE_ACC = parseFloat(process.env.EXTRACT_MIN_VALUE_ACC || '0.90');
// Baseline precedence: an explicit path, then a committed named baseline (tests/baselines/<name>.json), then the
// newest saved artifact the workflow downloaded into tests/baseline/.
const LABEL = process.env.EXTRACT_LABEL || 'unlabelled';
const BASELINE_PATH = process.env.EXTRACT_BASELINE
  || (process.env.EXTRACT_BASELINE_NAME ? resolve(__dir, `../baselines/${process.env.EXTRACT_BASELINE_NAME}.json`) : null)
  || resolve(__dir, '../baseline/extraction-accuracy.json');
const DONE = new Set(['TRIAGED', 'FAILED', 'NEEDS_MANUAL_REVIEW', 'AWAITING_IDENTITY_CONFIRMATION']);

const TRUTH_TEXT = readFileSync(resolve(FIXTURES, 'extraction-truth.json'), 'utf8');
const TRUTH = JSON.parse(TRUTH_TEXT);
const MANIFEST = JSON.parse(readFileSync(resolve(FIXTURES, 'score-compare/manifest.json'), 'utf8'));

function pickReports() {
  const ids = Object.keys(TRUTH).filter(id => MANIFEST[id]).sort();
  const n = Math.max(1, Math.min(REQUESTED, ids.length));
  return Array.from({ length: n }, (_, i) => ids[Math.floor((i * ids.length) / n)]);
}

async function registerPatient(jwt, id) {
  const m = MANIFEST[id];
  const birthYear = parseInt(m.drawDate.slice(0, 4), 10) - m.age;
  const { status, data } = await api('POST', '/patients', {
    firstName: m.firstName, lastName: m.lastName,
    email: `extractacc-${id.toLowerCase()}+${Date.now()}@test.previu.health`,
    phone: '9' + String(Date.now() + Math.floor(Math.random() * 1000)).slice(-9),
    gender: m.sex === 'F' ? 'FEMALE' : 'MALE', dateOfBirth: `${birthYear}-01-01`,
  }, jwt);
  assert((status === 200 || status === 201) && data?.id, `patient create returned HTTP ${status}`);
  return data.id;
}

async function uploadReport(jwt, patientId, id) {
  const text = readFileSync(resolve(FIXTURES, `score-compare/${id}.txt`), 'utf8');
  const form = new FormData();
  form.append('file', new Blob([text], { type: 'text/plain' }), `${id}.txt`);
  form.append('recordType', 'BLOOD_TEST');
  form.append('drawDate', MANIFEST[id].drawDate);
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
    if (status === 200) { last = data?.processingStatus; if (DONE.has(last)) return last; }
    await sleep(10_000);
  }
  return `TIMEOUT(last=${last})`;
}

async function runOne(jwt, id) {
  let patientId = null;
  try {
    patientId = await registerPatient(jwt, id);
    const recordId = await uploadReport(jwt, patientId, id);
    // Upload with extractedText leaves the record at EXTRACTED; rerun-triage starts the server-side pipeline.
    const start = await api('POST', `/patients/${patientId}/health-records/${recordId}/rerun-triage`, null, jwt);
    assert(start.status === 200 || start.status === 202, `rerun-triage returned HTTP ${start.status}`);
    const final = await waitForTriage(jwt, patientId, recordId);
    if (final !== 'TRIAGED') return { id, patientId, note: `processingStatus=${final}` };
    const { status, data } = await api('GET', `/patients/${patientId}/triage-history`, null, jwt);
    assert(status === 200 && Array.isArray(data), `triage-history returned HTTP ${status}`);
    const t = data.find(r => r.healthRecordId === recordId);
    if (!t) return { id, patientId, note: 'no triage row' };
    const markers = markersOf(t.claudeRawResponse);
    if (!markers.length) return { id, patientId, note: 'triage has no markers array' };
    return { id, patientId, ...scoreReport(TRUTH[id], markers) };
  } catch (e) {
    return { id, note: e.message };
  } finally {
    if (patientId) await api('DELETE', `/patients/${patientId}`, null, jwt).catch(() => {});
  }
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

export async function run() {
  console.log('\n\x1b[2mMarker extraction accuracy - end to end through the backend\x1b[0m');

  const jwt = await staffJwtFor('needs an ADMIN/HEALTH_NAVIGATOR JWT to register patients and start triage');
  if (!jwt) { skip('TC-230', 'Extraction accuracy', 'no ADMIN/HEALTH_NAVIGATOR JWT available'); return; }

  const ids = pickReports();
  const startedAt = (await fetchUsage(jwt, {})).data?.serverTime;   // the backend's clock, to scope usage rows to this run
  let scored = [];
  let allResults = [];
  let secondPass = [];

  await test('TC-230', `Run ${ids.length} synthetic reports through the real pipeline and score the stored markers`, async () => {
    const results = await pool(ids, CONCURRENCY, async id => {
      const r = await runOne(jwt, id);
      console.log(`    ${id}  ${r.note ? `not scored: ${r.note}` : `${Object.keys(r.inst).length} markers scored, ${r.spurious} spurious`}`);
      return r;
    });
    allResults = results;
    scored = results.filter(r => r.inst);
    if (REPEAT === 2) {
      // Second, identical pass: only used to measure how much the system differs from itself.
      secondPass = await pool(ids, CONCURRENCY, async id => { const r = await runOne(jwt, id); console.log(`    ${id}  pass 2 ${r.note ? `not scored: ${r.note}` : 'scored'}`); return r; });
      allResults = [...results, ...secondPass];
    }
    assert(scored.length >= Math.ceil(ids.length * 0.8),
      `only ${scored.length}/${ids.length} reports scored: ${results.filter(r => r.note).map(r => `${r.id}(${r.note})`).join(', ')}`);
  });
  if (!scored.length) return;

  const instances = {};
  let spurious = 0;
  for (const r of scored) { for (const [mid, v] of Object.entries(r.inst)) instances[`${r.id}/${mid}`] = v; spurious += r.spurious; }
  // Everything needed to know what this run measured, so it can be compared with, or reproduced against, another.
  const patientIds = new Set(allResults.map(r => r.patientId).filter(Boolean));
  const usageRows = startedAt ? ((await fetchUsage(jwt, { since: startedAt })).data?.rows ?? []).filter(r => patientIds.has(r.patientId)) : [];
  const run = {
    label: LABEL,
    backend: await readBuildInfo(BASE),
    riskModel: await readRiskModelConfig(BASE, jwt),
    usage: usageOf(usageRows),
    fixtures: { truthSha256: sha256(TRUTH_TEXT), sampleIds: ids, suiteVersion: 1 },
    settings: { concurrency: CONCURRENCY, gates: { maxNetRegressions: MAX_NET, maxStatusDrop: MAX_STATUS_DROP, minValueAccuracy: MIN_VALUE_ACC } },
    ci: { sha: process.env.GITHUB_SHA ?? null, runUrl: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : null },
  };
  let noise = null;
  if (REPEAT === 2) {
    const inst2 = {};
    for (const r of secondPass.filter(x => x.inst)) for (const [mid, v] of Object.entries(r.inst)) inst2[`${r.id}/${mid}`] = v;
    const n = compare({ instances: inst2 }, { instances: instances });
    noise = { passes: 2, paired: n.paired, flips: n.regress + n.improve, regress: n.regress, improve: n.improve };
  }
  const cand = { noise, meta: { generatedAt: new Date().toISOString(), api: BASE, requested: ids.length, reports: scored.map(r => r.id), run },
    summary: aggregate(instances, spurious, scored.length), perDomain: perDomain(instances), instances };

  let base = null;
  if (BASELINE_PATH && existsSync(BASELINE_PATH)) { try { base = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')); } catch { /* unreadable baseline: treated as none */ } }
  const cmp = base ? compare(base, cand) : null;
  const gateRows = gates({ base, cand, cmp, maxNetRegressions: MAX_NET, maxStatusDrop: MAX_STATUS_DROP, minValueAccuracy: MIN_VALUE_ACC });

  mkdirSync(RESULTS, { recursive: true });
  const md = renderMarkdown({ meta: cand.meta, cand, base, cmp, gateRows });
  writeFileSync(resolve(RESULTS, 'extraction-accuracy.json'), JSON.stringify({ ...cand, comparedWithBaseline: !!base }, null, 1));
  writeFileSync(resolve(RESULTS, 'extraction-accuracy.md'), md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
  console.log('\n' + md + '\n');

  await test('TC-231', `Value accuracy is at least ${MIN_VALUE_ACC * 100}% (sanity floor)`, async () => {
    assert(gateRows[0].pass, `value accuracy ${(cand.summary.valueAccuracy * 100).toFixed(1)}%`);
  });

  if (!base) {
    skip('TC-232', 'No regression against the baseline', `no baseline at ${BASELINE_PATH}; this run can be saved as the baseline`);
  } else {
    await test('TC-232', 'No regression against the baseline', async () => {
      const failed = gateRows.filter(g => !g.pass);
      assert(!failed.length, failed.map(g => g.name).join('; '));
    });
  }
}
