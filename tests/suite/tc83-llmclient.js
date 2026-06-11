// tests/suite/tc83-llmclient.js
// TC-83–TC-92  LlmClient abstraction — Gap 1 IP Strategy v1.0 Action #4
//
// TC-83  Triage endpoint still responds correctly after LlmClient migration
// TC-84  Triage response contains risk_level field (Java Layer 9/10 injected)
// TC-85  Triage response contains risk_score as integer 0-100
// TC-86  Triage response contains previu_state field (GREEN/WATCHFUL/AMBER/RED/CRITICAL)
// TC-87  Triage response contains priority_score float 0.0-1.0
// TC-88  Triage response contains priority_score_breakdown audit object
// TC-89  priority_score_breakdown has all 7 component fields
// TC-90  claude_suggested_risk_level preserved for audit (LlmClient migration)
// TC-91  Lifestyle recommendation endpoint still reachable
// TC-92  Triage endpoint is auth-guarded (no regression from LlmClient change)

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mLlmClient abstraction — Gap 1 / IP Strategy Action #4\x1b[0m');

  // ── TC-83 — Triage endpoint live after migration ──────────────────────────

  await test('TC-83', 'POST /triage/cardiac reachable after LlmClient migration', async () => {
    // Send minimal lab text — just enough to get a JSON response back
    const { status, data } = await api(
      'POST', '/triage/cardiac',
      { labText: 'Patient: Test Age: 35 HbA1c: 5.6% FBS: 92 mg/dL LDL: 110 mg/dL' },
      state.jwt
    );
    // 200 = Claude responded correctly. 500 = LlmClient wiring broken.
    assert(status === 200, `Expected 200, got ${status} — LlmClient may not be wired correctly`);
    assert(data != null, 'Response body is null');
    assert(data.success === true || data.result != null,
      `Unexpected response shape: ${JSON.stringify(data).slice(0, 200)}`);
    state.triageResult = data.result;
    console.log('    ✓ POST /triage/cardiac returned 200 after LlmClient migration');
  });

  // ── TC-84–TC-90 — Layer 9/10 fields in triage response ───────────────────

  let parsed = null;
  await test('TC-84', 'Triage response contains risk_level (Java Layer 9/10 injected)', async () => {
    if (!state.triageResult) {
      console.log('    ℹ Skipped — TC-83 did not obtain triage result');
      return;
    }
    try {
      parsed = JSON.parse(state.triageResult.replace(/```json|```/g, '').trim());
    } catch (e) {
      throw new Error(`Could not parse triage result JSON: ${e.message}`);
    }
    assert('risk_level' in parsed,
      'risk_level missing from triage response — Java Layer 10 may not be injecting');
    const validLevels = ['low', 'moderate', 'high'];
    assert(validLevels.includes(parsed.risk_level),
      `risk_level "${parsed.risk_level}" is not one of ${validLevels.join('/')}`);
    console.log(`    ✓ risk_level="${parsed.risk_level}"`);
  });

  await test('TC-85', 'risk_score is integer 0-100 (Layer 9 PREVIU_PRIORITY_SCORE × 100)', async () => {
    if (!parsed) { console.log('    ℹ Skipped — no parsed result'); return; }
    assert('risk_score' in parsed, 'risk_score missing');
    assert(Number.isInteger(parsed.risk_score),
      `risk_score should be integer, got: ${typeof parsed.risk_score} ${parsed.risk_score}`);
    assert(parsed.risk_score >= 0 && parsed.risk_score <= 100,
      `risk_score ${parsed.risk_score} out of range 0-100`);
    console.log(`    ✓ risk_score=${parsed.risk_score}`);
  });

  await test('TC-86', 'previu_state present — full 5-state clinical state from Layer 10', async () => {
    if (!parsed) { console.log('    ℹ Skipped — no parsed result'); return; }
    assert('previu_state' in parsed,
      'previu_state missing — TriageStateAssigner output not injected');
    const validStates = ['GREEN', 'WATCHFUL', 'AMBER', 'RED', 'CRITICAL'];
    assert(validStates.includes(parsed.previu_state),
      `previu_state "${parsed.previu_state}" not in ${validStates.join('/')}`);
    console.log(`    ✓ previu_state="${parsed.previu_state}"`);
  });

  await test('TC-87', 'priority_score is float 0.0-1.0 (PREVIU_PRIORITY_SCORE from Layer 9)', async () => {
    if (!parsed) { console.log('    ℹ Skipped — no parsed result'); return; }
    assert('priority_score' in parsed, 'priority_score missing');
    const ps = parsed.priority_score;
    assert(typeof ps === 'number', `priority_score should be number, got ${typeof ps}`);
    assert(ps >= 0.0 && ps <= 1.0, `priority_score ${ps} out of range 0.0-1.0`);
    console.log(`    ✓ priority_score=${ps}`);
  });

  await test('TC-88', 'priority_score_breakdown audit object present (The Constitution §XVIII)', async () => {
    if (!parsed) { console.log('    ℹ Skipped — no parsed result'); return; }
    assert('priority_score_breakdown' in parsed,
      'priority_score_breakdown missing — audit trail not generated');
    const b = parsed.priority_score_breakdown;
    assert(typeof b === 'object' && b !== null, 'priority_score_breakdown is not an object');
    console.log('    ✓ priority_score_breakdown present');
  });

  await test('TC-89', 'priority_score_breakdown has all 7 component fields', async () => {
    if (!parsed?.priority_score_breakdown) {
      console.log('    ℹ Skipped — no breakdown');
      return;
    }
    const b = parsed.priority_score_breakdown;
    const required = [
      'organ_threat', 'trajectory', 'convergence', 'confidence',
      'symptom_burden', 'physician_urgency', 'reversibility',
    ];
    for (const field of required) {
      assert(field in b,
        `priority_score_breakdown missing field: "${field}" — PreviuPriorityScoreCalculator result not serialised`);
    }
    console.log(`    ✓ All 7 sub-score components present in breakdown`);
  });

  await test('TC-90', 'claude_suggested_risk_level preserved for audit', async () => {
    if (!parsed) { console.log('    ℹ Skipped — no parsed result'); return; }
    // claude_suggested_risk_level should be present (audit trail of what LLM said)
    // It may equal risk_level if the suggestion was accepted
    assert('claude_suggested_risk_level' in parsed,
      'claude_suggested_risk_level missing — LlmClient audit trail not written');
    console.log(`    ✓ claude_suggested_risk_level="${parsed.claude_suggested_risk_level}" preserved`);
  });

  // ── TC-91 — Lifestyle service reachable ───────────────────────────────────

  await test('TC-91', 'Lifestyle recommendation visible on existing triage report', async () => {
    // Verify the lifestyle service (which also uses LlmClient) is still generating
    // recommendations. We check an existing saved triage result, not trigger a new one.
    const p = state.patientWithTriages || state.allPatients[0];
    assert(p, 'No patient available');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);

    // Find a report with lifestyle recommendation (may not exist for all patients)
    const withLifestyle = (data || []).find(r => r.lifestyleRecommendation);
    if (!withLifestyle) {
      console.log('    ℹ No report with lifestyleRecommendation found — service may not have run yet');
      console.log('    ℹ Run a new triage to trigger LifestyleRecommendationService');
      return;
    }
    assert(withLifestyle.lifestyleRecommendation.length > 50,
      'Lifestyle recommendation is suspiciously short');
    console.log(`    ✓ lifestyleRecommendation present (${withLifestyle.lifestyleRecommendation.length} chars)`);
  });

  // ── TC-92 — Auth guard regression ────────────────────────────────────────

  await test('TC-92', 'POST /triage/cardiac auth-guarded — no regression from LlmClient change', async () => {
    const { status } = await api(
      'POST', '/triage/cardiac',
      { labText: 'HbA1c: 5.6%' },
      null  // no JWT
    );
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status} — auth guard may have been broken`);
    console.log(`    ✓ ${status} returned without JWT`);
  });
}
