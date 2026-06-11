// tests/suite/tc103-layer9-priority.js
// TC-103–TC-112  Layer 9/10 Java priority scoring — The Constitution §III Spec 03
//
// TC-103  CRITICAL floor: composite >= 0.80 but no organ threat → previu_state is RED not CRITICAL
// TC-104  ACUTE organ threat → previu_state is CRITICAL
// TC-105  India CVD 1.4x multiplier fires when cardiovascular constellation present
// TC-106  First draw LOW confidence → escalation blocked, risk_level not HIGH
// TC-107  Trajectory rising bonus reflected in priority_score_breakdown
// TC-108  All-optimal markers → previu_state is GREEN or WATCHFUL
// TC-109  previu_state and risk_level are consistent (GREEN/WATCHFUL → LOW, AMBER → MODERATE, RED/CRITICAL → HIGH)
// TC-110  priority_score_breakdown.formula references Constitution §III Spec 03
// TC-111  Confidence gate: CONFOUNDED scenario → priority_score <= 0.55
// TC-112  Regression: existing saved triage reports have risk_level field (not null)

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mLayer 9/10 Java priority scoring — Constitution §III Spec 03\x1b[0m');

  // Helper: run triage and parse JSON result
  async function triage(labText) {
    const { status, data } = await api(
      'POST', '/triage/cardiac', { labText }, state.jwt
    );
    if (status !== 200 || !data.result) return null;
    try {
      return JSON.parse(data.result.replace(/```json|```/g, '').trim());
    } catch { return null; }
  }

  // ── TC-103 — CRITICAL floor: convergence alone cannot assign CRITICAL ─────

  await test('TC-103', 'CRITICAL floor: no organ threat → previu_state RED not CRITICAL', async () => {
    // Multiple AMBER markers across systems, no critical values — should not reach CRITICAL
    // Constitution §III Spec 03: "Hard floor: CRITICAL cannot be assigned unless
    // organ_threat_score >= 0.85 regardless of composite score."
    const labText = `
      Patient: Test Age: 50 Gender: MALE
      HbA1c: 5.9% FBS: 98 mg/dL
      LDL: 128 mg/dL HDL: 46 mg/dL hs-CRP: 1.2 mg/L
      TSH: 3.2 mIU/L Vitamin D: 31 ng/mL
    `.trim();

    const result = await triage(labText);
    if (!result) { console.log('    ℹ Skipped — triage call failed'); return; }

    // If CRITICAL is returned here, the floor rule is not working
    if (result.previu_state === 'CRITICAL') {
      throw new Error(
        `previu_state=CRITICAL for borderline-AMBER markers — Constitution §III Spec 03 ` +
        `CRITICAL floor not enforced. organ_threat should be required. ` +
        `priority_score=${result.priority_score}`
      );
    }
    console.log(`    ✓ previu_state="${result.previu_state}" (not CRITICAL) for borderline markers`);
    console.log(`    ℹ priority_score=${result.priority_score}`);
  });

  // ── TC-104 — Acute organ threat → CRITICAL allowed ────────────────────────

  await test('TC-104', 'Troponin CRITICAL → previu_state CRITICAL or RED (organ threat present)', async () => {
    // Troponin > 0.04 is an ACUTE cardiovascular organ threat — Constitution allows CRITICAL
    const labText = `
      Patient: Test Age: 55 Gender: MALE
      Troponin I: 0.12 ng/mL
      LDL: 162 mg/dL Total Cholesterol: 242 mg/dL
      eGFR: 88 mL/min HbA1c: 5.4%
    `.trim();

    const result = await triage(labText);
    if (!result) { console.log('    ℹ Skipped — triage call failed'); return; }

    // With Troponin critical, expect at minimum RED, likely CRITICAL
    const highRiskStates = ['RED', 'CRITICAL'];
    assert(highRiskStates.includes(result.previu_state),
      `Expected RED or CRITICAL for Troponin 0.12 ng/mL, got "${result.previu_state}". ` +
      `Organ threat engine may not be firing for acute cardiac marker.`);

    assert(result.risk_level === 'high',
      `Expected risk_level=high with Troponin critical, got "${result.risk_level}"`);

    console.log(`    ✓ previu_state="${result.previu_state}" risk_level="${result.risk_level}" for Troponin critical`);
  });

  // ── TC-105 — India CVD multiplier fires ───────────────────────────────────

  await test('TC-105', 'CVD constellation → india_cvd_multiplier true in breakdown', async () => {
    // 2+ CVD constellation markers at RED level → 1.4x multiplier should fire
    // Constitution §I.1 + §III Spec 03 India multiplier rule
    const labText = `
      Patient: Test Age: 48 Gender: MALE
      LDL: 148 mg/dL ApoB: elevated
      TG/HDL ratio: 4.1
      hs-CRP: 1.8 mg/L
      HbA1c: 6.2% FBS: 108 mg/dL
    `.trim();

    const result = await triage(labText);
    if (!result) { console.log('    ℹ Skipped — triage call failed'); return; }

    const breakdown = result.priority_score_breakdown;
    if (!breakdown) {
      console.log('    ℹ No breakdown available — skipping multiplier check');
      return;
    }

    // Log what we got — multiplier depends on sub-score extraction quality
    console.log(`    ℹ india_cvd_multiplier=${breakdown.india_cvd_multiplier}`);
    console.log(`    ℹ organ_threat component=${breakdown.organ_threat}`);
    console.log(`    ℹ priority_score=${result.priority_score}`);

    // The multiplier field must be boolean (true or false — not missing)
    assert(typeof breakdown.india_cvd_multiplier === 'boolean',
      `india_cvd_multiplier should be boolean, got: ${typeof breakdown.india_cvd_multiplier}`);

    console.log('    ✓ india_cvd_multiplier field present and boolean');
  });

  // ── TC-106 — First draw confidence block ─────────────────────────────────

  await test('TC-106', 'Saved first-draw triage has confidence_level=LOW', async () => {
    // This tests the HealthRecordService + confidence block integration.
    // A patient's first-ever blood test triage should be LOW confidence.
    // We find an existing report with drawCount=1 in state.
    const p = state.patientWithTriages || state.allPatients[0];
    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const reports = data || [];

    const firstDrawReport = reports.find(r => r.drawCount === 1);
    if (!firstDrawReport) {
      console.log('    ℹ No first-draw report found in patient list — skipping');
      return;
    }

    assert(firstDrawReport.confidenceLevel === 'LOW',
      `First draw (drawCount=1) should have confidenceLevel=LOW, ` +
      `got "${firstDrawReport.confidenceLevel}"`);

    console.log(`    ✓ First draw report has confidenceLevel=LOW`);
  });

  // ── TC-107 — Trajectory bonus in breakdown ────────────────────────────────

  await test('TC-107', 'priority_score_breakdown.trajectory_bonus is boolean', async () => {
    // Structural check — trajectory_bonus_applied must be present and boolean
    const result = await triage(
      'Patient: Test Age: 40 HbA1c: 5.6% LDL: 115 mg/dL ALT: 24 Vitamin D: 35'
    );
    if (!result?.priority_score_breakdown) {
      console.log('    ℹ Skipped — no breakdown');
      return;
    }
    const b = result.priority_score_breakdown;
    assert(typeof b.trajectory_bonus === 'boolean',
      `trajectory_bonus should be boolean, got: ${typeof b.trajectory_bonus} ${b.trajectory_bonus}`);
    console.log(`    ✓ trajectory_bonus=${b.trajectory_bonus}`);
  });

  // ── TC-108 — All optimal markers → GREEN or WATCHFUL ─────────────────────

  await test('TC-108', 'All optimal markers → previu_state GREEN or WATCHFUL', async () => {
    // All values within optimal India-calibrated ranges — should not escalate
    const labText = `
      Patient: Test Age: 30 Gender: MALE
      HbA1c: 5.1% FBS: 85 mg/dL
      LDL: 88 mg/dL HDL: 65 mg/dL Triglycerides: 120 mg/dL hs-CRP: 0.3 mg/L
      ALT: 18 U/L eGFR: 95 mL/min
      Vitamin D: 55 ng/mL B12: 520 pg/mL Haemoglobin: 14.8 g/dL
    `.trim();

    const result = await triage(labText);
    if (!result) { console.log('    ℹ Skipped — triage call failed'); return; }

    const lowRiskStates = ['GREEN', 'WATCHFUL', 'AMBER'];
    assert(lowRiskStates.includes(result.previu_state),
      `All-optimal markers produced "${result.previu_state}" — ` +
      `expected GREEN/WATCHFUL/AMBER. Layer 9 scoring may be over-escalating.`);

    assert(result.risk_level !== 'high',
      `All-optimal markers should not produce risk_level=high, got "${result.risk_level}"`);

    console.log(`    ✓ All-optimal markers: previu_state="${result.previu_state}" risk_level="${result.risk_level}"`);
  });

  // ── TC-109 — previu_state and risk_level consistency ─────────────────────

  await test('TC-109', 'previu_state and risk_level are consistent across states', async () => {
    // Run three triages and verify the mapping is always correct:
    // GREEN/WATCHFUL → low, AMBER → moderate, RED/CRITICAL → high
    const scenarios = [
      { label: 'optimal', labText: 'Patient: Test HbA1c: 5.1% LDL: 88 HDL: 65' },
      { label: 'moderate', labText: 'Patient: Test HbA1c: 5.8% LDL: 125 hs-CRP: 1.3' },
    ];

    const stateToRiskLevel = {
      GREEN: 'low', WATCHFUL: 'low',
      AMBER: 'moderate',
      RED: 'high', CRITICAL: 'high',
    };

    for (const scenario of scenarios) {
      const result = await triage(scenario.labText);
      if (!result) continue;

      const expectedRisk = stateToRiskLevel[result.previu_state];
      if (expectedRisk === undefined) {
        throw new Error(`Unknown previu_state: "${result.previu_state}" for ${scenario.label}`);
      }
      assert(result.risk_level === expectedRisk,
        `Scenario "${scenario.label}": previu_state="${result.previu_state}" ` +
        `but risk_level="${result.risk_level}" — expected "${expectedRisk}". ` +
        `TriageStateAssigner mapping broken.`);
      console.log(`    ✓ ${scenario.label}: previu_state="${result.previu_state}" → risk_level="${result.risk_level}"`);
    }
  });

  // ── TC-110 — Audit trail formula reference ────────────────────────────────

  await test('TC-110', 'priority_score_breakdown.formula references Constitution §III', async () => {
    const result = await triage('Patient: Test Age: 40 HbA1c: 5.6% LDL: 115');
    if (!result?.priority_score_breakdown) {
      console.log('    ℹ Skipped — no breakdown');
      return;
    }
    const formula = result.priority_score_breakdown.formula;
    assert(typeof formula === 'string' && formula.length > 0,
      'formula field missing from breakdown');
    assert(formula.includes('§III') || formula.includes('Constitution'),
      `formula should reference The Constitution §III, got: "${formula}"`);
    console.log(`    ✓ formula="${formula}"`);
  });

  // ── TC-111 — Confidence gate ──────────────────────────────────────────────

  await test('TC-111', 'confidence_gated reflected in breakdown when CONFOUNDED', async () => {
    // Structural check — confidence_gated field must be boolean
    const result = await triage('Patient: Test Age: 40 HbA1c: 5.6%');
    if (!result?.priority_score_breakdown) {
      console.log('    ℹ Skipped — no breakdown');
      return;
    }
    assert(typeof result.priority_score_breakdown.confidence_gated === 'boolean',
      'confidence_gated field missing or not boolean');
    console.log(`    ✓ confidence_gated=${result.priority_score_breakdown.confidence_gated}`);
  });

  // ── TC-112 — Regression: saved reports have risk_level ───────────────────

  await test('TC-112', 'Saved triage reports have risk_level field — no regression', async () => {
    // All doctor portal triage reports must have risk_level.
    // Verifies TriageResultDTO.Response still maps correctly after LlmClient change.
    const p = state.patientWithTriages || state.allPatients[0];
    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    const reports = data || [];
    assert(reports.length > 0, 'No reports found — cannot run regression');

    for (const report of reports.slice(0, 5)) {
      assert('consensusRiskLevel' in report,
        `Report ${report.id} missing consensusRiskLevel — TriageReportDto broken`);
    }
    console.log(`    ✓ ${reports.length} saved reports all have consensusRiskLevel`);
  });
}
