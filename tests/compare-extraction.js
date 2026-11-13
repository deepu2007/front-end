#!/usr/bin/env node
// tests/compare-extraction.js
// Re-run the comparison of two saved extraction-accuracy.json files without calling anything (free, offline):
//   node tests/compare-extraction.js <baseline.json> <candidate.json>
// Prints the same report the workflow writes, including what produced each run. Exit 1 if a gate fails.
// Gate thresholds come from the same env vars as the suite (EXTRACT_MAX_NET_REGRESSIONS, EXTRACT_MAX_STATUS_DROP,
// EXTRACT_MIN_VALUE_ACC), so an old comparison can be re-judged against different gates.

import { readFileSync } from 'fs';
import { compare, gates, renderMarkdown } from './lib-extract.js';

const [basePath, candPath] = process.argv.slice(2);
if (!basePath || !candPath) {
  console.error('usage: node tests/compare-extraction.js <baseline.json> <candidate.json>');
  process.exit(2);
}
const base = JSON.parse(readFileSync(basePath, 'utf8'));
const cand = JSON.parse(readFileSync(candPath, 'utf8'));
const cmp = compare(base, cand);
const gateRows = gates({
  base, cand, cmp,
  maxNetRegressions: parseInt(process.env.EXTRACT_MAX_NET_REGRESSIONS || '3', 10),
  maxStatusDrop: parseFloat(process.env.EXTRACT_MAX_STATUS_DROP || '0.03'),
  minValueAccuracy: parseFloat(process.env.EXTRACT_MIN_VALUE_ACC || '0.90'),
});
console.log(renderMarkdown({ meta: cand.meta, cand, base, cmp, gateRows }));
process.exit(gateRows.every(g => g.pass) ? 0 : 1);
