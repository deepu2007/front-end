#!/usr/bin/env node
// tests/run.js
// Previu Integration Test Orchestrator
//
// Requirements: Node 18+ (built-in fetch). No npm install needed.
// Usage:
//   node tests/run.js                  — run every suite EXCEPT the Claude-backed ones
//   node tests/run.js all              — run every suite, Claude-backed included
//   node tests/run.js auth             — run one suite by name
//   node tests/run.js llmclient layer9 — run multiple suites
//
// Suite index
// ─────────────────────────────────────────────────────────────────────────────
// auth         TC-01–TC-04   Login + patient discovery (must run first)
// fix1         TC-05–TC-07   Duplicate triage dedup
// fix2         TC-08–TC-11   claudeRawResponse / disease risk
// fix3         TC-12–TC-17   primaryCondition + regression
// sprint1      TC-18–TC-28   Session expiry, action items, notes, sort, parallel
// sprint2      TC-29–TC-38   Empty states, prescription lifecycle, PDF, a11y
// threshold    TC-39–TC-47   CanonicalThreshold Registry, India thresholds
// orchestrator TC-48–TC-52   TriageActionOrchestrator, V20/V21 migrations
// escalation   TC-53–TC-62   CRITICAL escalation pipeline (Gap 1)
// confidence   TC-63–TC-70   First-draw LOW confidence block (Gap 2)
// previuage    TC-71–TC-82   Previu Age engine + Disease Risk + draw-date
// llmclient    TC-83–TC-92   LlmClient abstraction (IP Strategy Action #4)
// biomarker    TC-93–TC-102  BiomarkerFusionService Layer 3 (IP Strategy Gap 2)
// layer9       TC-103–TC-112 Layer 9/10 Java priority scoring (Constitution §III)
// phiaudit     TC-113–TC-122 PHI access audit log + escalation SLA fields (Sprint 11)
// chat         TC-123–TC-132 Patient chat PII stripping + system prompt governance (Sprint 11)
// layer11      TC-133–TC-142 Layer 11-18 second Claude call (Sprint 11)
// sprint12     TC-143–TC-162 Consent capture, care plan, triage results (Sprint 12)
// backfill      TC-163–TC-175 Previu Age backfill endpoint + GET contract hardening
// wallet        TC-176–TC-186 Wallet refund — navigator bookings, refund-on-cancel, Group C
// guardiandubai TC-187–TC-199 Guardian Dubai subscriber platform — auth, IDOR, plan billing
// guardianphase2 TC-200–TC-213 Guardian Dubai phase 2 — plan rules, self-service, Navigator link, domestic plan
// scorecompare  TC-214–TC-218 Live Claude vs deterministic score on synthetic reports (Claude-backed, nightly)
// llmcost       TC-220–TC-228 Claude tokens + approx cost: report upload, recommendations, AI assistant (EXPLICIT ONLY)
// extractacc    TC-230–TC-232 Marker extraction accuracy end to end vs synthetic ground truth (EXPLICIT ONLY)

import { results, BASE, EMAIL } from './lib.js';
import { run as runAuth }         from './suite/tc01-auth.js';
import { run as runFix1 }         from './suite/tc05-fix1-triage-dedup.js';
import { run as runFix2 }         from './suite/tc08-fix2-claude-raw.js';
import { run as runFix3 }         from './suite/tc12-fix3-primary-condition.js';
import { run as runSprint1 }      from './suite/tc18-sprint1-ux.js';
import { run as runSprint2 }      from './suite/tc29-sprint2-ux.js';
import { run as runThreshold }    from './suite/tc39-sprint8-threshold.js';
import { run as runOrchestrator } from './suite/tc48-sprint9-orchestrator.js';
import { run as runEscalation }   from './suite/tc53-sprint9-escalation.js';
import { run as runConfidence }   from './suite/tc63-gap2-confidence.js';
import { run as runPreviuAge }    from './suite/tc71-previu-age.js';
import { run as runLlmClient }    from './suite/tc83-llmclient.js';
import { run as runBiomarker }    from './suite/tc93-biomarker-fusion.js';
import { run as runLayer9 }       from './suite/tc103-layer9-priority.js';
import { run as runPhiAudit }     from './suite/tc113-sprint11-phi-audit.js';
import { run as runChat }         from './suite/tc123-sprint11-chat-pii.js';
import { run as runLayer11 }      from './suite/tc133-sprint11-layer11.js';
import { run as runSprint12 }     from './suite/tc143-sprint12-patient-features.js';
import { run as runBackfill }    from './suite/tc163-previu-age-backfill.js';
import { run as runWallet }      from './suite/tc176-wallet-refund.js';
import { run as runGuardianDubai }   from './suite/tc187-guardian-dubai-subscribers.js';
import { run as runGuardianPhase2 }  from './suite/tc200-guardian-dubai-phase2.js';
import { run as runScoreCompare }    from './suite/tc214-claude-vs-deterministic.js';
import { run as runLlmCost }         from './suite/tc220-llm-cost.js';
import { run as runExtractAcc }      from './suite/tc230-extraction-accuracy.js';

const ALL_SUITES = {
  auth:         runAuth,
  fix1:         runFix1,
  fix2:         runFix2,
  fix3:         runFix3,
  sprint1:      runSprint1,
  sprint2:      runSprint2,
  threshold:    runThreshold,
  orchestrator: runOrchestrator,
  escalation:   runEscalation,
  confidence:   runConfidence,
  previuage:    runPreviuAge,
  llmclient:    runLlmClient,
  biomarker:    runBiomarker,
  layer9:       runLayer9,
  phiaudit:     runPhiAudit,
  chat:         runChat,
  layer11:      runLayer11,
  sprint12:     runSprint12,
  backfill:     runBackfill,
  wallet:       runWallet,
  guardiandubai: runGuardianDubai,
  guardianphase2: runGuardianPhase2,
  scorecompare:   runScoreCompare,
  llmcost:        runLlmCost,
  extractacc:     runExtractAcc,
};

// ── Parse CLI args ────────────────────────────────────────────────────────────
// Suites that POST to /triage/cardiac or /chat/message, so each run bills the
// backend's Anthropic key (a full-panel triage is ~20 Sonnet calls). They run
// only when named explicitly or via `all` — CI does that on the nightly
// schedule and workflow_dispatch, not on every push/PR.
const CLAUDE_SUITES = ['llmclient', 'biomarker', 'layer9', 'chat', 'layer11', 'scorecompare', 'llmcost', 'extractacc'];

// Costs real money on every run and uploads reports, so it is NOT part of `all` (nightly included).
// It runs only when named: `node tests/run.js llmcost` (see .github/workflows/llm-cost.yml).
const EXPLICIT_ONLY = ['llmcost', 'extractacc'];

const args = process.argv.slice(2).map(a => a.toLowerCase());
let suitesToRun;

if (args.length === 0) {
  suitesToRun = Object.entries(ALL_SUITES).filter(([name]) => !CLAUDE_SUITES.includes(name));
} else if (args.includes('all')) {
  suitesToRun = Object.entries(ALL_SUITES).filter(([name]) => !EXPLICIT_ONLY.includes(name));
} else {
  suitesToRun = args.map(name => {
    if (!ALL_SUITES[name]) {
      console.error(`Unknown suite: "${name}". Available: ${Object.keys(ALL_SUITES).join(', ')}`);
      process.exit(1);
    }
    return [name, ALL_SUITES[name]];
  });
  // Auth suite must always run first — it populates shared state
  const hasAuth = suitesToRun.some(([name]) => name === 'auth');
  if (!hasAuth && suitesToRun.length > 0) {
    suitesToRun = [['auth', runAuth], ...suitesToRun];
  }
}

// ── Run ───────────────────────────────────────────────────────────────────────
console.log('\n\x1b[1mPreviu Doctor Portal — Integration Tests\x1b[0m');
console.log(`API:    ${BASE}`);
console.log(`Email:  ${EMAIL}`);
console.log(`Suites: ${suitesToRun.map(([n]) => n).join(', ')}`);
console.log('─'.repeat(70));

for (const [, runFn] of suitesToRun) {
  await runFn();
}

// ── Summary ───────────────────────────────────────────────────────────────────
const passed  = results.filter(r => r.pass === true).length;
const failed  = results.filter(r => r.pass === false).length;
const skipped = results.filter(r => r.pass === null).length;
const wallMs  = results.reduce((sum, r) => sum + r.ms, 0);

console.log('\n' + '─'.repeat(70));

if (failed === 0) {
  process.stdout.write(`\x1b[32m${passed} passed\x1b[0m`);
} else {
  process.stdout.write(`\x1b[32m${passed} passed\x1b[0m · \x1b[31m${failed} failed\x1b[0m`);
}
if (skipped > 0) process.stdout.write(` · \x1b[33m${skipped} skipped\x1b[0m`);
console.log(`    total: ${(wallMs / 1000).toFixed(1)}s\n`);

if (failed > 0) {
  console.log('Failed:');
  results.filter(r => r.pass === false).forEach(r => {
    console.log(`  ✖ ${r.id}: ${r.error}`);
  });
  console.log('');
}

if (skipped > 0) {
  console.log('Skipped (no test data — run a new triage to generate):');
  results.filter(r => r.pass === null && r.skip).forEach(r => {
    console.log(`  – ${r.id}: ${r.skip}`);
  });
  console.log('');
}

process.exit(failed > 0 ? 1 : 0);
