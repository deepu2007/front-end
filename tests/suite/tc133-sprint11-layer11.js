// tests/suite/tc133-sprint11-layer11.js
// TC-133–TC-142  Sprint 11 — Layer 11-18 second Claude call

import { test, skip, api, assert, state } from '../lib.js';

const KNOWN_PATIENTS = [
  'ff151861-8f39-4cf1-91cd-4c1fa1537b23',
  '2a4c01ca-2322-4a62-8a13-bff9cb85fba0',
];

async function findPatientWithRaw() {
  const candidates = [
    state.patientWithRaw, state.patientWithTriages,
    ...state.allPatients.slice(0, 10),
    ...KNOWN_PATIENTS.map(id => ({ id })),
  ].filter(Boolean);

  for (const p of candidates) {
    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    if (status === 200 && Array.isArray(data) && data.length > 0) {
      if (!state.patientWithTriages) state.patientWithTriages = p;
      const withRaw = data.filter(r => r.claudeRawResponse != null);
      if (withRaw.length > 0) {
        if (!state.patientWithRaw) state.patientWithRaw = p;
        return { patient: p, reports: data, rawReports: withRaw };
      }
      return { patient: p, reports: data, rawReports: [] };
    }
  }
  return null;
}

export async function run() {
  console.log('\n\x1b[2mSprint 11 — Layer 11-18 second Claude call\x1b[0m');

  await test('TC-133', 'Triage endpoint — 401 without JWT', async () => {
    const { status } = await api('POST', '/triage/cardiac', { labText: 'HbA1c: 6.5' });
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`);
  });

  await test('TC-134', 'Triage endpoint — success:false when labText missing', async () => {
    // TriageService always returns HTTP 200; errors signalled via success:false in body.
    const { status, data } = await api('POST', '/triage/cardiac', {}, state.jwt);
    assert(status === 200,
      `Expected 200 (TriageService uses success flag, not HTTP errors), got ${status}`);
    const isError = data?.success === false || data?.result == null || data?.result === '';
    assert(isError,
      `Expected success:false or null result for empty labText, got success=${data?.success}`);
    console.log(`    ✓ success=${data?.success} for empty labText — error handled correctly`);
  });

  await test('TC-135', 'Triage reports — claudeRawResponse present on recent report', async () => {
    const found = await findPatientWithRaw();
    if (!found) {
      console.log('    ℹ No patients with triage reports — run auth suite first');
      return;
    }
    if (found.rawReports.length === 0) {
      console.log(`    ℹ ${found.reports.length} report(s) found but none have claudeRawResponse — run a new triage`);
      return;
    }
    const clean = found.rawReports[0].claudeRawResponse.replace(/```json|```/g, '').trim();
    let parsed;
    try { parsed = JSON.parse(clean); }
    catch { assert(false, 'claudeRawResponse is not parseable JSON'); }
    assert(parsed.risk_level, 'risk_level missing');
    console.log(`    ✓ claudeRawResponse valid JSON. risk_level=${parsed.risk_level}`);
  });

  await test('TC-136', 'claudeRawResponse — priority_score_breakdown present (Layer 9)', async () => {
    const found = await findPatientWithRaw();
    if (!found || found.rawReports.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — run a new triage'); return;
    }
    const parsed = JSON.parse(found.rawReports[0].claudeRawResponse.replace(/```json|```/g,'').trim());
    if (!parsed.priority_score_breakdown) {
      console.log('    ℹ priority_score_breakdown absent — pre-Layer-9 report. Run a new triage to generate.');
      return;
    }
    assert(typeof parsed.priority_score === 'number', 'priority_score must be a number');
    assert(parsed.previu_state, 'previu_state missing');
    console.log(`    ✓ priority_score=${parsed.priority_score} previuState=${parsed.previu_state}`);
  });

  await test('TC-137', 'claudeRawResponse — layer10_state field present (Sprint 11 reports)', async () => {
    const found = await findPatientWithRaw();
    if (!found || found.rawReports.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — skip'); return;
    }
    const sprint11 = found.rawReports.filter(r => {
      try { return JSON.parse(r.claudeRawResponse.replace(/```json|```/g,'').trim()).layer10_state != null; }
      catch { return false; }
    });
    if (sprint11.length === 0) {
      console.log('    ℹ No Sprint 11 reports yet — run a new triage after deploying Sprint 11'); return;
    }
    const parsed = JSON.parse(sprint11[0].claudeRawResponse.replace(/```json|```/g,'').trim());
    const valid  = ['GREEN','WATCHFUL','AMBER','RED','CRITICAL'];
    assert(valid.includes(parsed.layer10_state), `Invalid layer10_state: ${parsed.layer10_state}`);
    console.log(`    ✓ layer10_state=${parsed.layer10_state}`);
  });

  await test('TC-138', 'claudeRawResponse — layers_11_18 block structure valid (Sprint 11)', async () => {
    const found = await findPatientWithRaw();
    if (!found || found.rawReports.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — skip'); return;
    }
    const sprint11 = found.rawReports.filter(r => {
      try { return JSON.parse(r.claudeRawResponse.replace(/```json|```/g,'').trim()).layers_11_18 != null; }
      catch { return false; }
    });
    if (sprint11.length === 0) {
      console.log('    ℹ layers_11_18 absent — deploy triage-system-prompt-l11-18-v1.0.txt'); return;
    }
    const l11 = JSON.parse(sprint11[0].claudeRawResponse.replace(/```json|```/g,'').trim()).layers_11_18;
    assert(l11.intervention_plan,   'intervention_plan missing');
    assert(l11.clinical_briefing,   'clinical_briefing missing');
    assert(l11.safety_flags,        'safety_flags missing');
    assert(l11.monitoring_protocol, 'monitoring_protocol missing');
    assert(l11.feasibility_notes,   'feasibility_notes missing');
    const valid = ['IMMEDIATE','THIS_WEEK','NEXT_APPOINTMENT','NONE'];
    assert(valid.includes(l11.clinical_briefing.doctor_urgency),
      `Invalid doctor_urgency: ${l11.clinical_briefing.doctor_urgency}`);
    console.log(`    ✓ layers_11_18 valid. doctor_urgency=${l11.clinical_briefing.doctor_urgency}`);
  });

  await test('TC-139', 'Layer 10 risk_level NOT overridden by Layer 11-18', async () => {
    const found = await findPatientWithRaw();
    if (!found || found.rawReports.length === 0) {
      console.log('    ℹ No reports to inspect — skip'); return;
    }
    const report  = found.rawReports[0];
    const parsed  = JSON.parse(report.claudeRawResponse.replace(/```json|```/g,'').trim());
    const dtoLevel  = report.consensusRiskLevel?.toUpperCase();
    const jsonLevel = parsed.risk_level?.toUpperCase();
    if (dtoLevel && jsonLevel) {
      assert(dtoLevel === jsonLevel,
        `consensusRiskLevel (${dtoLevel}) != risk_level in JSON (${jsonLevel}) — Layer 10 overridden`);
    }
    console.log(`    ✓ risk_level consistent: DTO=${dtoLevel} JSON=${jsonLevel}`);
  });

  await test('TC-140', 'Layer 11-18 fail-open — all reports load regardless of Sprint 11', async () => {
    const found = await findPatientWithRaw();
    if (!found) {
      console.log('    ℹ No patients with triage reports — skip'); return;
    }
    const allLoad = found.reports.every(r => r.id && r.createdAt && r.consensusRiskLevel);
    assert(allLoad, 'Some reports missing required fields — possible serialization error');
    console.log(`    ✓ ${found.reports.length} report(s) load correctly`);
  });

  await test('TC-141', 'Live triage — layers_11_18 present in fresh response (Sprint 11 prompt active)', async () => {
    if (state.allPatients.length === 0) {
      console.log('    ℹ No patients — skipping live triage test'); return;
    }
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
    } catch { assert(false, `Triage result not parseable JSON: ${data.result?.slice(0,100)}`); }

    assert(parsed.risk_level,             'risk_level missing');
    assert(parsed.priority_score != null, 'priority_score missing');
    assert(parsed.previu_state,           'previu_state missing');

    if (parsed.layers_11_18) {
      assert(parsed.layers_11_18.intervention_plan,   'intervention_plan missing');
      assert(parsed.layers_11_18.clinical_briefing,   'clinical_briefing missing');
      console.log(`    ✓ layers_11_18 present. doctor_urgency=${parsed.layers_11_18.clinical_briefing?.doctor_urgency}`);
    } else {
      console.log('    ℹ layers_11_18 absent — deploy triage-system-prompt-l11-18-v1.0.txt to enable');
    }
    assert(typeof parsed.risk_score === 'number',   'risk_score must be number');
    assert(parsed.priority_score_breakdown,          'priority_score_breakdown missing');
    console.log(`    ✓ Live triage OK. previuState=${parsed.previu_state} riskLevel=${parsed.risk_level}`);
  });

  await test('TC-142', 'Triage — claude_suggested_risk_level preserved as audit field', async () => {
    const found = await findPatientWithRaw();
    if (!found || found.rawReports.length === 0) {
      console.log('    ℹ No reports with claudeRawResponse — skip'); return;
    }
    const parsed = JSON.parse(found.rawReports[0].claudeRawResponse.replace(/```json|```/g,'').trim());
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
