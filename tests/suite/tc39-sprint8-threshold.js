// tests/suite/tc39-sprint8-threshold.js
// TC-39–TC-47  Sprint 8 — CanonicalThreshold Registry, India thresholds,
//              oncology hold, conditional pending, auth guard

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 8 — CanonicalThreshold Registry\x1b[0m');

  await test('TC-39', 'Threshold classify endpoint — reachable with valid JWT', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'MET.HBA1C', value: 5.7, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `Expected 200, got HTTP ${status}`);
    assert(Array.isArray(data?.results), 'Response missing results array');
    assert(typeof data?.hasAcuteAlert === 'boolean', 'Response missing hasAcuteAlert');
    assert(typeof data?.oncologyHoldCount === 'number', 'Response missing oncologyHoldCount');
    assert(typeof data?.conditionalPendingCount === 'number', 'Response missing conditionalPendingCount');
  });

  await test('TC-40', 'India threshold — HbA1c 5.7 classified AMBER (not OPTIMAL per Western)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'MET.HBA1C', value: 5.7, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
    assert(result, 'MET.HBA1C not in results');
    assert(result.severityLevel === 'AMBER',
      `HbA1c 5.7 should be AMBER in India (threshold 5.4). Got: ${result.severityLevel}`);
    assert(result.canonicalId === 'MET.HBA1C.AMB',
      `Wrong canonical ID: expected MET.HBA1C.AMB, got ${result.canonicalId}`);
  });

  await test('TC-41', 'India threshold — TSH 3.0 classified AMBER (India 2.5, not 4.0 Western)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'THYR.TSH', value: 3.0, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'THYR.TSH');
    assert(result, 'THYR.TSH not in results');
    assert(result.severityLevel === 'AMBER',
      `TSH 3.0 should be AMBER in India (threshold 2.5). Got: ${result.severityLevel}`);
  });

  await test('TC-42', 'Classify — HbA1c 5.0 returns OPTIMAL', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'MET.HBA1C', value: 5.0, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
    assert(result, 'MET.HBA1C not in results');
    assert(result.severityLevel === 'OPTIMAL', `HbA1c 5.0 should be OPTIMAL. Got: ${result.severityLevel}`);
    assert(result.oncologyHold === false, 'OPTIMAL marker should not have oncologyHold set');
  });

  await test('TC-43', 'Classify — HbA1c 7.5 returns CRITICAL + hasAcuteAlert true', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'MET.HBA1C', value: 7.5, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
    assert(result, 'MET.HBA1C not in results');
    assert(result.severityLevel === 'CRITICAL',
      `HbA1c 7.5 should be CRITICAL. Got: ${result.severityLevel}`);
    assert(data.hasAcuteAlert === true,
      `CRITICAL result should set hasAcuteAlert=true. Got: ${data.hasAcuteAlert}`);
  });

  await test('TC-44', 'Gender split — Hb 13.5 is AMBER for M, OPTIMAL for F', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data: maleData }   = await api('POST', '/threshold/classify',
      { patientId: p.id, country: 'IN', markers: [{ biomarkerCode: 'HAE.HB', value: 13.5, gender: 'M' }] }, state.jwt);
    const { data: femaleData } = await api('POST', '/threshold/classify',
      { patientId: p.id, country: 'IN', markers: [{ biomarkerCode: 'HAE.HB', value: 13.5, gender: 'F' }] }, state.jwt);

    const m = maleData.results.find(r => r.biomarkerCode === 'HAE.HB');
    const f = femaleData.results.find(r => r.biomarkerCode === 'HAE.HB');
    assert(m, 'HAE.HB not in male results');
    assert(f, 'HAE.HB not in female results');
    assert(m.severityLevel === 'AMBER',   `Hb 13.5 (M) should be AMBER. Got: ${m.severityLevel}`);
    assert(f.severityLevel === 'OPTIMAL', `Hb 13.5 (F) should be OPTIMAL. Got: ${f.severityLevel}`);
  });

  await test('TC-45', 'Oncology hold — CEA 8.0 sets oncologyHold flag', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'ONC.CEA', value: 8.0, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'ONC.CEA');
    assert(result, 'ONC.CEA not in results');
    assert(result.severityLevel === 'RED', `CEA 8.0 should be RED. Got: ${result.severityLevel}`);
    assert(result.oncologyHold === true,
      `CEA RED should set oncologyHold=true. Got: ${result.oncologyHold}`);
    assert(data.oncologyHoldCount === 1, `oncologyHoldCount should be 1. Got: ${data.oncologyHoldCount}`);
  });

  await test('TC-46', 'Insulin 10 classifies as AMBER (unconditional, per Clinical Architecture v5.7 A4)', async () => {
    // V48__clinical_architecture_precedence.sql deliberately retired the
    // conditional MET.INS.AMB.COND rule (which gated on BMI/TG-HDL/HbA1c/
    // family-history context) and replaced it with unconditional AMBER/RED
    // bands. This test originally asserted the pre-V48 CONDITIONAL_PENDING
    // behavior; updated to match the current, sign-off-governed rule set.
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'MET.INS', value: 10.0, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `HTTP ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'MET.INS');
    assert(result, 'MET.INS not in results');
    assert(result.severityLevel === 'AMBER',
      `Insulin 10 should be AMBER. Got: ${result.severityLevel}`);
    assert(!result.conditionalPending, `conditionalPending flag should be false`);
    assert(data.conditionalPendingCount === 0,
      `conditionalPendingCount should be 0. Got: ${data.conditionalPendingCount}`);
  });

  await test('TC-47', 'Classify endpoint — 401 without JWT', async () => {
    const { status } = await api('POST', '/threshold/classify', {
      patientId: 'any', country: 'IN',
      markers: [{ biomarkerCode: 'MET.HBA1C', value: 5.7, gender: 'ALL' }],
    }); // no jwt
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`);
  });
}
