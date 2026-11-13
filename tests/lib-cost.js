// tests/lib-cost.js
// Helpers for the llm-cost suite: read the backend's token-usage API (GET /api/admin/llm-usage),
// group rows by step, and render a Markdown report. Costs come from the backend (Anthropic list
// price x provider-reported tokens), so they are an estimate, not an invoice.

import { api } from './lib.js';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Server clock + rows. Use serverTime as the next `since` to avoid CI/server clock skew. */
export async function fetchUsage(jwt, { since, patientId, feature } = {}) {
  const q = new URLSearchParams();
  if (since) q.set('since', since);
  if (patientId) q.set('patientId', patientId);
  if (feature) q.set('feature', feature);
  q.set('limit', '2000');
  const { status, data } = await api('GET', `/admin/llm-usage?${q}`, null, jwt);
  return { status, data };
}

/** Poll until `predicate(rows)` holds (usage rows are written asynchronously) or the deadline passes. */
export async function waitForRows(jwt, query, predicate, timeoutMs = 120_000, pollMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  let rows = [];
  while (true) {
    const { status, data } = await fetchUsage(jwt, query);
    if (status === 200) rows = data.rows;
    if (predicate(rows) || Date.now() > deadline) return rows;
    await sleep(pollMs);
  }
}

/**
 * Poll until `countFn(rows)` has not changed for `stableMs` (usage rows land asynchronously after the work finishes),
 * then return the rows. Gives up after `timeoutMs` and returns what it has.
 */
export async function waitForStable(jwt, query, countFn, stableMs = 15_000, timeoutMs = 120_000, pollMs = 5_000) {
  const deadline = Date.now() + timeoutMs;
  let rows = [], last = -1, since = Date.now();
  while (true) {
    const { status, data } = await fetchUsage(jwt, query);
    if (status === 200) rows = data.rows;
    const n = countFn(rows);
    if (n !== last) { last = n; since = Date.now(); }
    if ((n > 0 && Date.now() - since >= stableMs) || Date.now() > deadline) return rows;
    await sleep(pollMs);
  }
}

export function sum(rows) {
  const t = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, unpriced: 0 };
  for (const r of rows) {
    t.calls++;
    t.input += r.inputTokens || 0;
    t.output += r.outputTokens || 0;
    t.cacheRead += r.cacheReadTokens || 0;
    t.cacheWrite += r.cacheCreationTokens || 0;
    if (r.costUsd == null) t.unpriced++; else t.costUsd += r.costUsd;
  }
  return t;
}

export function groupBy(rows, keyFn) {
  const g = new Map();
  for (const r of rows) {
    const k = keyFn(r);
    if (!g.has(k)) g.set(k, []);
    g.get(k).push(r);
  }
  return g;
}

const n = v => v.toLocaleString('en-US');
const usd = v => `$${v.toFixed(4)}`;

/** sections: [{ title, steps: [{ name, rows }] }] -> Markdown. */
export function renderReport(sections, meta) {
  const out = [];
  out.push('# Previu - Claude token & cost report', '');
  out.push(`Environment: ${meta.api}  |  Run: ${meta.when}`, '');
  out.push('> Tokens are provider-reported (Anthropic usage block). Cost = tokens x Anthropic list price for the model used; it ignores batch/priority/negotiated discounts, so treat it as an estimate.', '');
  const grand = { calls: 0, input: 0, output: 0, costUsd: 0 };
  for (const s of sections) {
    out.push(`## ${s.title}`, '');
    out.push('| Step | Calls | Input | Output | Cache read | Cache write | Est. cost (USD) |');
    out.push('|---|---:|---:|---:|---:|---:|---:|');
    const all = [];
    for (const st of s.steps) {
      const t = sum(st.rows);
      all.push(...st.rows);
      out.push(`| ${st.name} | ${t.calls} | ${n(t.input)} | ${n(t.output)} | ${n(t.cacheRead)} | ${n(t.cacheWrite)} | ${usd(t.costUsd)} |`);
    }
    const t = sum(all);
    out.push(`| **Total** | **${t.calls}** | **${n(t.input)}** | **${n(t.output)}** | **${n(t.cacheRead)}** | **${n(t.cacheWrite)}** | **${usd(t.costUsd)}** |`, '');
    if (t.unpriced) out.push(`_${t.unpriced} call(s) used a model with no price on file and are excluded from cost._`, '');
    grand.calls += t.calls; grand.input += t.input; grand.output += t.output; grand.costUsd += t.costUsd;
  }
  out.push('## Grand total', '');
  out.push(`${n(grand.calls)} Claude calls, ${n(grand.input)} input + ${n(grand.output)} output tokens, **${usd(grand.costUsd)}** (estimated)`, '');
  return out.join('\n');
}

export function totalCost(sections) {
  return sections.reduce((a, s) => a + s.steps.reduce((b, st) => b + sum(st.rows).costUsd, 0), 0);
}
