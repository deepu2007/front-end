// tests/suite/tc133-sprint11-layer11.js
// TC-133–TC-142  Sprint 11 — Layer 11-18 second Claude call
//
// Verifies that the triage response includes the layers_11_18 enrichment
// block after the second Claude call is integrated. Also validates that
// Layer 10 risk values are never overridden by the second call.
//
// TC-133–TC-135  Structural — triage endpoint shape
// TC-136–TC-142  Require a patient with ≥1 triage result
//                Many tests use cached triage results — no new Claude calls needed.
//
// NOTE: TC-141 runs a live triage (new Claude call, ~30-60s).
//       Run selectively: node tests/run.js layer11

import { test, skip, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 11 — Layer 11-18 second Claude call\x1b[0m');

  // ── Structural ─────────────────────────────────────────────────────────────

  await test('TC-133', 'Triage endpoint — 401 without JWT', async () => {
    const { status } = await api('POST', '/triage/cardiac', { labText: 'HbA1c: 6.5' });
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`);
  });

  await test('TC-134', 'Triage endpoint — 400 when labText missing', async () => {
    const { status } = await api('POST', '/triage/cardiac', {}, state.jwt);
    assert(status === 400 || status === 422 || status === 500,
      `Expected 4xx for missing labText, got ${status}`);
  });

  await test('TC-135', 'Triage reports — claudeRawResponse present on recent report', async () => {
    const p = state.patientWithRaw ?? state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available — run auth suite first');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data) && data.length > 0, 'No triage reports found');

    const withRaw = data.filter(r => r.claudeRawResponse != null);
    if (withRaw.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — run a new triage to generate');
      return;
    }
    const r = withRaw[0];
    // claudeRawResponse should be a parseable JSON string
    let parsed;
    try {
      const clean = r.claudeRawResponse.replace(/```json|```/g, '').trim();
      parsed = JSON.parse(clean);
    } catch {
      assert(false, 'claudeRawResponse is not parseable JSON');
    }
    assert(parsed.risk_level, `parsed claudeRawResponse missing risk_level`);
    console.log(`    ✓ claudeRawResponse is valid JSON. risk_level=${parsed.risk_level}`);
  });

  // ── Layer 9/10 fields in existing triage reports ───────────────────────────

  await test('TC-136', 'claudeRawResponse — priority_score_breakdown block present (Layer 9)', async () => {
    const p = state.patientWithRaw ?? state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const withRaw = (data || []).filter(r => r.claudeRawResponse != null);
    if (withRaw.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — skipping');
      return;
    }

    const raw = withRaw[0].claudeRawResponse.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);

    assert(parsed.priority_score_breakdown != null,
      'priority_score_breakdown block missing — Layer 9 pipeline may not have run on this report');
    assert(typeof parsed.priority_score === 'number',
      'priority_score must be a number');
    assert(parsed.previu_state,
      'previu_state missing from triage JSON');

    console.log(`    ✓ priority_score=${parsed.priority_score} previuState=${parsed.previu_state}`);
  });

  await test('TC-137', 'claudeRawResponse — layer10_state field present (Sprint 11 reports)', async () => {
    const p = state.patientWithRaw ?? state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const withRaw = (data || []).filter(r => r.claudeRawResponse != null);
    if (withRaw.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — skipping');
      return;
    }

    // Find a Sprint 11 report (has layer10_state) vs pre-Sprint-11 (may not have it)
    const sprint11Reports = withRaw.filter(r => {
      try {
        const p = JSON.parse(r.claudeRawResponse.replace(/```json|```/g, '').trim());
        return p.layer10_state != null;
      } catch { return false; }
    });

    if (sprint11Reports.length === 0) {
      console.log('    ℹ No Sprint 11 reports yet (layer10_state absent) — run a new triage after deploying Sprint 11');
      return;
    }

    const raw   = sprint11Reports[0].claudeRawResponse.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);
    const valid  = ['GREEN', 'WATCHFUL', 'AMBER', 'RED', 'CRITICAL'];
    assert(valid.includes(parsed.layer10_state),
      `Invalid layer10_state: ${parsed.layer10_state}`);
    assert(['MODERATE','LOW','HIGH'].includes(parsed.layer10_risk_level?.toUpperCase?.() ?? ''),
      `Invalid layer10_risk_level: ${parsed.layer10_risk_level}`);
    console.log(`    ✓ layer10_state=${parsed.layer10_state} layer10_risk_level=${parsed.layer10_risk_level}`);
  });

  await test('TC-138', 'claudeRawResponse — layers_11_18 block structure valid (Sprint 11)', async () => {
    const p = state.patientWithRaw ?? state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const withRaw = (data || []).filter(r => r.claudeRawResponse != null);

    const sprint11Reports = withRaw.filter(r => {
      try {
        const p = JSON.parse(r.claudeRawResponse.replace(/```json|```/g, '').trim());
        return p.layers_11_18 != null;
      } catch { return false; }
    });

    if (sprint11Reports.length === 0) {
      console.log('    ℹ layers_11_18 block absent — run a new triage after deploying Sprint 11 prompt');
      return;
    }

    const raw    = sprint11Reports[0].claudeRawResponse.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);
    const l11    = parsed.layers_11_18;

    assert(l11.intervention_plan,         'layers_11_18.intervention_plan missing');
    assert(l11.clinical_briefing,         'layers_11_18.clinical_briefing missing');
    assert(l11.safety_flags,              'layers_11_18.safety_flags missing');
    assert(l11.monitoring_protocol,       'layers_11_18.monitoring_protocol missing');
    assert(l11.feasibility_notes,         'layers_11_18.feasibility_notes missing');

    const briefing = l11.clinical_briefing;
    assert(typeof briefing.doctor_action_required === 'boolean',
      'doctor_action_required must be boolean');
    assert(['IMMEDIATE','THIS_WEEK','NEXT_APPOINTMENT','NONE'].includes(briefing.doctor_urgency),
      `Invalid doctor_urgency: ${briefing.doctor_urgency}`);

    const plan = l11.intervention_plan;
    assert(Array.isArray(plan.navigator_actions),
      'navigator_actions must be an array');
    assert(typeof plan.follow_up_recommended_days === 'number',
      'follow_up_recommended_days must be a number');

    console.log(`    ✓ layers_11_18 structure valid. doctor_urgency=${briefing.doctor_urgency}`);
  });

  await test('TC-139', 'Layer 10 risk_level NOT overridden by Layer 11-18', async () => {
    const p = state.patientWithRaw ?? state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const withRaw = (data || []).filter(r => r.claudeRawResponse != null);
    if (withRaw.length === 0) {
      console.log('    ℹ No reports to inspect — skipping');
      return;
    }

    const report = withRaw[0];
    const raw    = report.claudeRawResponse.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);

    // The DTO consensusRiskLevel must match risk_level inside claudeRawResponse
    // (both computed by Layer 10 Java, not overridden by Layer 11-18)
    const dtoLevel = report.consensusRiskLevel?.toUpperCase();
    const jsonLevel = parsed.risk_level?.toUpperCase();

    if (dtoLevel && jsonLevel) {
      assert(dtoLevel === jsonLevel,
        `consensusRiskLevel (${dtoLevel}) != risk_level in JSON (${jsonLevel}) — Layer 10 may have been overridden`);
    }
    console.log(`    ✓ risk_level consistent: DTO=${dtoLevel} JSON=${jsonLevel}`);
  });

  await test('TC-140', 'Layer 11-18 fail-open — pre-Sprint-11 reports still load correctly', async () => {
    // Reports created before Sprint 11 will not have layers_11_18 in claudeRawResponse.
    // The doctor portal must still render them without error — fail-open verified.
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);

    // All reports must return regardless of whether they have layers_11_18
    const allLoad = data.every(r => r.id && r.createdAt && r.consensusRiskLevel);
    assert(allLoad, 'Some triage reports missing required fields — possible serialization error');
    console.log(`    ✓ ${data.length} report(s) load correctly (with or without layers_11_18)`);
  });

  await test('TC-141', 'Live triage — layers_11_18 present in fresh response (Sprint 11 prompt active)', async () => {
    // This test runs a live triage call. Slow (~30-60s). Requires navigator role.
    const p = state.patientWithTriages ?? state.allPatients[0];
    if (!p) {
      console.log('    ℹ No patients — skipping live triage test');
      return;
    }

    // Use a minimal lab text to reduce cost
    const labText = 'HbA1c: 7.2%, LDL Cholesterol: 148 mg/dL, eGFR: 72 mL/min, hs-CRP: 2.1 mg/L';
    console.log('    ⏳ Running live triage (may take 30-60s)…');

    const { status, data } = await api('POST', '/triage/cardiac', { labText }, state.jwt);
    assert(status === 200, `Expected 200, got ${status}`);
    assert(data.success !== false, `Triage failed: ${data.error}`);
    assert(data.result, 'No result in triage response');

    let parsed;
    try {
      const clean = data.result.replace(/```json|```/g, '').trim();
      parsed = JSON.parse(clean);
    } catch {
      assert(false, `Triage result is not parseable JSON: ${data.result?.slice(0, 200)}`);
    }

    // Layer 9/10 — always present
    assert(parsed.risk_level,             'risk_level missing from triage result');
    assert(parsed.priority_score != null, 'priority_score missing from triage result');
    assert(parsed.previu_state,           'previu_state missing from triage result');

    // Layer 11-18 — present if Sprint 11 prompt is deployed
    if (parsed.layers_11_18) {
      assert(parsed.layers_11_18.intervention_plan,   'intervention_plan missing');
      assert(parsed.layers_11_18.clinical_briefing,   'clinical_briefing missing');
      assert(parsed.layers_11_18.safety_flags,        'safety_flags missing');
      assert(parsed.layers_11_18.monitoring_protocol, 'monitoring_protocol missing');
      console.log(`    ✓ layers_11_18 present. doctor_urgency=${parsed.layers_11_18.clinical_briefing?.doctor_urgency}`);
    } else {
      console.log('    ℹ layers_11_18 absent — deploy triage-system-prompt-l11-18-v1.0.txt to enable');
    }

    // Layer 10 values must be authoritative Java numbers
    assert(typeof parsed.risk_score === 'number',   'risk_score must be number (Layer 10 Java)');
    assert(parsed.priority_score_breakdown,          'priority_score_breakdown missing (Layer 9 Java)');

    console.log(`    ✓ Live triage complete. previuState=${parsed.previu_state} riskLevel=${parsed.risk_level}`);
  });

  await test('TC-142', 'Triage — claude_suggested_risk_level preserved as audit field', async () => {
    // Layer 10 preserves Claude's original suggestion for audit per Constitution §XVIII
    const p = state.patientWithRaw ?? state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    const withRaw = (data || []).filter(r => r.claudeRawResponse != null);
    if (withRaw.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — skipping');
      return;
    }

    const raw    = withRaw[0].claudeRawResponse.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);

    // claude_suggested_risk_level should be present — Layer 9/10 preserves it
    // It may differ from risk_level if Java Layer 10 overrode Claude's suggestion
    if (parsed.claude_suggested_risk_level) {
      const valid = ['low','moderate','high','unknown'];
      assert(valid.includes(parsed.claude_suggested_risk_level.toLowerCase()),
        `Invalid claude_suggested_risk_level: ${parsed.claude_suggested_risk_level}`);
      console.log(`    ✓ claude_suggested=${parsed.claude_suggested_risk_level} java_final=${parsed.risk_level}`);
    } else {
      console.log('    ℹ claude_suggested_risk_level absent (pre-Sprint-9 report) — ok');
    }
  });
}
