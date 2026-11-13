// tests/lib-extract.js
// Scoring + comparison for the extraction-accuracy suite (tc230). Pure functions, no network.
//
// Ground truth is tests/fixtures/extraction-truth.json (synthetic, from the backend's tools/marker-eval).
// The "got" side is what the deployed backend stored for the report: claudeRawResponse.markers, i.e. the
// extraction output AFTER the registry step (canonical_code + status overwritten by Java where mapped).

import { createHash } from 'crypto';

const FLAG_OK = new Set(['', 'normal', 'optimal']);

export const num = s => {
  if (s == null) return null;
  const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
};

const decimals = s => { const m = String(s).match(/\.(\d+)/); return m ? m[1].length : 0; };
const squash = s => String(s ?? '').toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, '');
export const normName = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

function ratio(a, b) {
  if (!a.length && !b.length) return 1;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - dp[a.length][b.length] / Math.max(a.length, b.length);
}

/** Numbers in a printed range, e.g. "4.00 - 5.50" -> [4, 5.5]; compared as numbers so spacing and dashes do not matter. */
export const refNumbers = s => (String(s ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);

export function refOk(printed, got) {
  const a = refNumbers(printed), b = refNumbers(got);
  if (!a.length) return squash(printed) === squash(got);          // qualitative reference ("Nil", "Non-Reactive"): compare as text
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Same value to the precision the report prints it with; qualitative results compare as text. */
export function valueOk(truth, got) {
  const t = num(truth), g = num(got);
  if (t != null && g != null) return +g.toFixed(decimals(truth)) === +t.toFixed(decimals(truth));
  return squash(truth) === squash(got);
}

export const isFlagged = status => !FLAG_OK.has(String(status ?? '').toLowerCase());

/** Markers array from the stored triage JSON (string or object); [] when unreadable. */
export function markersOf(claudeRawResponse) {
  try {
    const root = typeof claudeRawResponse === 'string'
      ? JSON.parse(claudeRawResponse.replace(/```json|```/g, '').trim()) : claudeRawResponse;
    const m = Array.isArray(root?.markers) ? root.markers : root?.sub_scores?.markers;
    return Array.isArray(m) ? m : [];
  } catch { return []; }
}

/**
 * Scores one report. Returns { inst: {markerId: {...}}, spurious: n }.
 * Matching is by the name printed in the report (what extraction returns), exact first, then fuzzy (OCR noise).
 */
export function scoreReport(truth, extracted) {
  const used = new Set();
  const norm = extracted.map(m => normName(m.name));
  const match = new Map();
  for (const t of truth.markers) {                       // pass 1: exact printed name
    const i = norm.findIndex((n, k) => !used.has(k) && n === normName(t.name));
    if (i >= 0) { used.add(i); match.set(t.id, i); }
  }
  for (const t of truth.markers) {                       // pass 2: fuzzy, for OCR noise echoed from the report
    if (match.has(t.id)) continue;
    let best = -1, bestR = 0.85;
    norm.forEach((n, k) => { if (used.has(k)) return; const r = ratio(n, normName(t.name)); if (r >= bestR) { best = k; bestR = r; } });
    if (best >= 0) { used.add(best); match.set(t.id, best); }
  }
  const inst = {};
  for (const t of truth.markers) {
    const i = match.get(t.id);
    const m = i == null ? null : extracted[i];
    inst[t.id] = {
      domain: t.domain, name: t.name, abnormal: !!t.abnormal,
      found: !!m, valueOk: !!m && valueOk(t.value, m.value),
      // Does the stored reference range equal the one printed on the report? null when the report prints none.
      refOk: m && t.ref ? refOk(t.ref, m.reference) : null,
      mapped: !!m && !!m.canonical_code, code: m?.canonical_code ?? null,
      status: m ? String(m.status ?? '').toLowerCase() : null,
      flagged: m ? isFlagged(m.status) : null,
    };
  }
  return { inst, spurious: extracted.length - used.size };
}

export const sha256 = text => createHash('sha256').update(text).digest('hex');

/** What the deployed backend says it is (GET /health, public, outside /api): commit, branch, start time. Never throws. */
export async function readBuildInfo(base) {
  try {
    const res = await fetch(`${base.replace(/\/api$/, '')}/health`);
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const j = await res.json();
    const b = j.build || j;
    return { commit: b.commit ?? null, branch: b.branch ?? null, startedAt: b.startedAt ?? null };
  } catch (e) { return { error: e.message }; }
}

/** Models and spend for the run's patients, from the backend's own usage rows (provider-reported model names). */
export function usageOf(rows) {
  const models = {};
  let calls = 0, inputTokens = 0, outputTokens = 0, costUsd = 0;
  for (const r of rows) {
    calls++; inputTokens += r.inputTokens || 0; outputTokens += r.outputTokens || 0; costUsd += r.costUsd || 0;
    const step = r.callLabel ? `${r.feature}/${r.callLabel.startsWith('1a-') ? '1a-extraction' : r.callLabel}` : r.feature;
    const k = `${step} @ ${r.model ?? 'unknown'}`;
    models[k] = (models[k] || 0) + 1;
  }
  return { calls, inputTokens, outputTokens, costUsd: +costUsd.toFixed(4), callsByStepAndModel: models };
}

const rate = (k, n) => (n ? k / n : null);

export function aggregate(instances, spurious, reports) {
  const rows = Object.values(instances);
  const found = rows.filter(r => r.found);
  const abn = rows.filter(r => r.abnormal);
  const abnFound = abn.filter(r => r.found);
  const normFound = found.filter(r => !r.abnormal);
  return {
    reports, instances: rows.length,
    foundRate: rate(found.length, rows.length),
    valueAccuracy: rate(rows.filter(r => r.valueOk).length, rows.length),
    abnormalValueAccuracy: rate(abn.filter(r => r.valueOk).length, abn.length),
    mappedRate: rate(found.filter(r => r.mapped).length, found.length),
    // Reference range stored for a marker equals the range printed on the report (found markers whose report prints one).
    referenceMatch: rate(found.filter(r => r.refOk).length, found.filter(r => r.refOk !== null).length),
    // How often the stored status agrees with the truth's abnormal flag. The truth ranges are the generator's, not the
    // registry's, so read this as a before/after number rather than an absolute grade.
    statusAgreement: rate(found.filter(r => r.flagged === r.abnormal).length, found.length),
    abnormalFlagged: rate(abnFound.filter(r => r.flagged).length, abnFound.length),
    falseFlag: rate(normFound.filter(r => r.flagged).length, normFound.length),
    spuriousPerReport: reports ? spurious / reports : null,
  };
}

export function perDomain(instances) {
  const by = {};
  for (const r of Object.values(instances)) (by[r.domain] ||= []).push(r);
  return Object.fromEntries(Object.entries(by).map(([d, rs]) => [d, {
    n: rs.length, valueAccuracy: rate(rs.filter(r => r.valueOk).length, rs.length),
    referenceMatch: rate(rs.filter(r => r.found && r.refOk).length, rs.filter(r => r.found && r.refOk !== null).length),
    mappedRate: rate(rs.filter(r => r.found && r.mapped).length, rs.filter(r => r.found).length),
    statusAgreement: rate(rs.filter(r => r.found && r.flagged === r.abnormal).length, rs.filter(r => r.found).length),
  }]));
}

/**
 * Paired comparison on the reports both runs scored. A "regression" is a marker that was read correctly in the
 * baseline and is not now; status changes list markers whose stored status differs.
 */
export function compare(base, cand) {
  const keys = Object.keys(cand.instances).filter(k => k in base.instances);
  let regress = 0, improve = 0;
  const regressions = [], statusChanges = [];
  for (const k of keys) {
    const b = base.instances[k], c = cand.instances[k];
    const bOk = b.found && b.valueOk, cOk = c.found && c.valueOk;
    if (bOk && !cOk) { regress++; regressions.push({ marker: k, name: c.name, base: 'ok', now: c.found ? 'wrong value' : 'missing' }); }
    if (!bOk && cOk) improve++;
    if (b.found && c.found && b.status !== c.status) statusChanges.push({ marker: k, name: c.name, domain: c.domain, was: b.status, now: c.status, abnormal: c.abnormal });
  }
  return { paired: keys.length, regress, improve, net: regress - improve, regressions, statusChanges };
}

export function gates({ base, cand, cmp, maxNetRegressions, maxStatusDrop, minValueAccuracy }) {
  // When the baseline measured its own run-to-run noise, never demand fewer net regressions than the markers that flipped
  // between two identical passes: that much difference is chance, not the change under test.
  const noiseFlips = base?.noise?.flips ?? 0;
  const allowed = Math.max(maxNetRegressions, noiseFlips);
  const out = [];
  out.push({ name: `value accuracy >= ${(minValueAccuracy * 100).toFixed(0)}% (sanity floor)`, pass: (cand.summary.valueAccuracy ?? 0) >= minValueAccuracy });
  if (base && cmp) {
    out.push({ name: `net regressions <= ${allowed}${noiseFlips > maxNetRegressions ? ` (the baseline's measured noise: ${noiseFlips} markers flipped between two identical passes)` : ''} (read correctly before, not now, minus the reverse)`, pass: cmp.net <= allowed });
    const drop = (base.summary.statusAgreement ?? 0) - (cand.summary.statusAgreement ?? 0);
    out.push({ name: `status agreement drop <= ${(maxStatusDrop * 100).toFixed(0)} pts`, pass: drop <= maxStatusDrop });
  }
  return out;
}

const pc = v => (v == null ? 'n/a' : `${(v * 100).toFixed(1)}%`);

export function renderMarkdown({ meta, cand, base, cmp, gateRows }) {
  const L = ['# Extraction accuracy (end to end, through the backend)', '',
    `Environment: ${meta.api}  |  Run: ${meta.generatedAt}  |  Reports scored: ${cand.summary.reports} of ${meta.requested}`, ''];
  const runRows = [['Label', r => r?.label], ['Backend commit', r => r?.backend?.commit ?? r?.backend?.error], ['Risk model (config)', r => r?.riskModel],
    ['Claude calls / est. cost', r => (r?.usage ? `${r.usage.calls} / $${r.usage.costUsd}` : null)],
    ['Fixtures sha256', r => r?.fixtures?.truthSha256?.slice(0, 12)], ['Workflow run', r => r?.ci?.runUrl]];
  L.push('## What produced each run', '', '| | This run |' + (base ? ' Baseline |' : ''), '|---|---|' + (base ? '---|' : ''));
  for (const [label, f] of runRows) L.push(`| ${label} | ${f(cand.meta.run) ?? '-'} |` + (base ? ` ${f(base.meta?.run) ?? '-'} |` : ''));
  const stepsModels = Object.entries(cand.meta.run?.usage?.callsByStepAndModel || {});
  if (stepsModels.length) L.push('', `Calls by step and model: ${stepsModels.map(([k, v]) => `${k} x${v}`).join('; ')}`);
  if (base && base.meta?.run?.fixtures?.truthSha256 && base.meta.run.fixtures.truthSha256 !== cand.meta.run?.fixtures?.truthSha256)
    L.push('', '**Warning: the ground-truth fixtures differ between the two runs; the comparison is not like for like.**');
  L.push('');
  const nz = r => (r?.noise ? `${r.noise.flips} of ${r.noise.paired} markers differed between two identical passes` : null);
  if (nz(cand) || nz(base)) L.push(`Noise floor: this run ${nz(cand) ?? 'not measured'}; baseline ${nz(base) ?? 'not measured'}.`, '');
  L.push('| Metric | This run |' + (base ? ' Baseline | Change |' : ''), '|---|---:|' + (base ? '---:|---:|' : ''));
  const rows = [['Marker found', 'foundRate'], ['Value accuracy', 'valueAccuracy'], ['Abnormal-marker value accuracy', 'abnormalValueAccuracy'],
    ['Mapped to a registry code', 'mappedRate'], ['Reference range matches the report', 'referenceMatch'], ['Status agrees with truth flag', 'statusAgreement'],
    ['Abnormal markers flagged', 'abnormalFlagged'], ['Normal markers flagged', 'falseFlag']];
  for (const [label, k] of rows) {
    const c = cand.summary[k], b = base?.summary[k];
    L.push(`| ${label} | ${pc(c)} |` + (base ? ` ${pc(b)} | ${c != null && b != null ? `${((c - b) * 100).toFixed(1)} pts` : 'n/a'} |` : ''));
  }
  L.push(`| Spurious markers per report | ${cand.summary.spuriousPerReport?.toFixed(2) ?? 'n/a'} |` + (base ? ` ${base.summary.spuriousPerReport?.toFixed(2) ?? 'n/a'} | |` : ''), '');
  if (cmp) {
    L.push(`## Paired comparison (${cmp.paired} markers in both runs)`, '',
      `Read correctly before and not now: **${cmp.regress}**. Not before and correct now: **${cmp.improve}**. Net: **${cmp.net}**.`, '');
    if (cmp.regressions.length) L.push('| Regressed marker | Now |', '|---|---|', ...cmp.regressions.slice(0, 30).map(r => `| ${r.marker} ${r.name} | ${r.now} |`), '');
    L.push(`Markers whose stored status changed: **${cmp.statusChanges.length}**`, '');
    if (cmp.statusChanges.length) L.push('| Marker | Was | Now | Truth abnormal |', '|---|---|---|---|',
      ...cmp.statusChanges.slice(0, 40).map(s => `| ${s.marker} ${s.name} | ${s.was} | ${s.now} | ${s.abnormal} |`), '');
  } else {
    L.push('_No baseline: this run is the reference. Run the workflow with "Save as baseline" before the change you want to measure._', '');
  }
  L.push('## By domain', '', '| Domain | Markers | Value accuracy | Mapped | Reference matches | Status agreement |', '|---|---:|---:|---:|---:|---:|',
    ...Object.entries(cand.perDomain).map(([d, v]) => `| ${d} | ${v.n} | ${pc(v.valueAccuracy)} | ${pc(v.mappedRate)} | ${pc(v.referenceMatch)} | ${pc(v.statusAgreement)} |`), '');
  L.push('## Gates', '', ...gateRows.map(g => `- ${g.pass ? 'PASS' : 'FAIL'}: ${g.name}`), '');
  return L.join('\n');
}
