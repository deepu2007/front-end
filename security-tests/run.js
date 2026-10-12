#!/usr/bin/env node
// security-tests/run.js — Previu black-box / grey-box security suite
//
//   node security-tests/run.js                 all active suites (black + grey), then static
//   node security-tests/run.js black           black-box only (no credentials needed)
//   node security-tests/run.js grey            grey-box only (needs seeded accounts)
//   node security-tests/run.js static          source-aware checks, no running server needed
//   node security-tests/run.js b04 g02         individual suites by id
//
// Exit code 1 if any non-"known" test FAILS — safe to wire into CI.

import { cfg, guardTarget, finish, allSessions } from './lib.js';

const SUITES = {
  b01: ['black',  () => import('./suites/black/b01-recon-and-exposure.js')],
  b02: ['black',  () => import('./suites/black/b02-unauthenticated-sweep.js')],
  b03: ['black',  () => import('./suites/black/b03-input-attacks.js')],
  b04: ['black',  () => import('./suites/black/b04-tokens-and-cors.js')],
  b05: ['black',  () => import('./suites/black/b05-public-flows-and-webhooks.js')],
  b06: ['black',  () => import('./suites/black/b06-frontend.js')],
  g01: ['grey',   () => import('./suites/grey/g01-role-matrix.js')],
  g02: ['grey',   () => import('./suites/grey/g02-patient-idor.js')],
  g03: ['grey',   () => import('./suites/grey/g03-subscriber-and-cross-audience.js')],
  g04: ['grey',   () => import('./suites/grey/g04-mass-assignment-and-exposure.js')],
  g05: ['grey',   () => import('./suites/grey/g05-sessions.js')],
  g06: ['grey',   () => import('./suites/grey/g06-business-logic.js')],
  g07: ['grey',   () => import('./suites/grey/g07-files-and-llm.js')],
  b99: ['black',  () => import('./suites/black/b99-rate-limits.js')],   // last: trips limiters
  // s01 (controller authorization inventory) and s04 (SSRF regression) moved
  // into PreviuAgenticPlatform's own repo (security-checks/, see that repo's
  // PR #260) — they only ever needed that repo's own source.
  s02: ['static', () => import('./suites/static/s02-secrets-and-config.js')],
  s03: ['static', () => import('./suites/static/s03-frontend-code.js')],
};

const args = process.argv.slice(2).map(a => a.toLowerCase());
const groups = ['black', 'grey', 'static'];
let ids;
if (!args.length) ids = Object.keys(SUITES);
else {
  ids = [];
  for (const a of args) {
    if (groups.includes(a)) ids.push(...Object.entries(SUITES).filter(([, v]) => v[0] === a).map(([k]) => k));
    else if (SUITES[a]) ids.push(a);
    else { console.error(`Unknown suite "${a}". Groups: ${groups.join(', ')}. Suites: ${Object.keys(SUITES).join(', ')}`); process.exit(2); }
  }
  ids = [...new Set(ids)];
}
ids.sort((a, b) => (a === 'b99') - (b === 'b99') || a.localeCompare(b));   // b99 always last

const needsServer = ids.some(i => SUITES[i][0] !== 'static');
if (needsServer) guardTarget();

console.log('\n\x1b[1mPreviu security tests\x1b[0m');
if (needsServer) console.log(`Target:  ${cfg.api}`);
console.log(`Suites:  ${ids.join(', ')}`);
console.log(`Mutating tests: ${cfg.allowMutating ? 'ON' : 'off (ALLOW_MUTATING=1 to enable)'}`);

if (needsServer) {
  const s = await allSessions();
  const have = Object.entries(s).filter(([, v]) => v).map(([k]) => k);
  const miss = Object.entries(s).filter(([, v]) => !v).map(([k]) => k);
  console.log(`Sessions: ${have.join(', ') || 'none'}${miss.length ? `\x1b[33m  (unavailable: ${miss.join(', ')} — dependent tests will be skipped/inconclusive)\x1b[0m` : ''}`);
}
console.log('─'.repeat(72));

for (const id of ids) {
  const mod = await SUITES[id][1]();
  await mod.run();
}
process.exit(finish());
