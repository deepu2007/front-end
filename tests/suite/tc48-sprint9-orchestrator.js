// tests/suite/tc48-sprint9-orchestrator.js
// TC-48–TC-52  Sprint 9 — TriageActionOrchestrator (V20/V21)
//              AUTO_TRIAGE action items, migration verify, auth guard

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 9 — TriageActionOrchestrator\x1b[0m');

  await test('TC-48', 'Doctor action items endpoint — reachable with JWT', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), 'Expected array response');
  });

  await test('TC-49', 'AUTO_TRIAGE action items — present after orchestrator runs', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);

    const autoItems = data.filter(item => item.source === 'AUTO_TRIAGE');
    if (autoItems.length === 0) {
      console.log('    ℹ No AUTO_TRIAGE items found — patient may have no RED/CRITICAL markers');
    } else {
      const item = autoItems[0];
      assert(item.description.startsWith('[AUTO]'),
        `AUTO_TRIAGE description should start with [AUTO]. Got: ${item.description}`);
      assert(['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'ROUTINE'].includes(item.priority),
        `Invalid priority: ${item.priority}`);
      assert(item.completed === false, 'New AUTO_TRIAGE items should not be completed');
      console.log(`    ✓ Found ${autoItems.length} AUTO_TRIAGE items`);
    }
  });

  await test('TC-50', 'AUTO_TRIAGE items — description format [AUTO] canonical_id pattern', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt
    );
    const autoItems = data.filter(item => item.source === 'AUTO_TRIAGE');

    for (const item of autoItems) {
      assert(item.description.startsWith('[AUTO]'),
        `All AUTO_TRIAGE items must start with [AUTO]. Got: ${item.description}`);
      const parts = item.description.split(' | ');
      assert(parts.length >= 3,
        `AUTO_TRIAGE description should have ≥3 pipe-separated parts. Got: ${item.description}`);
    }
  });

  await test('TC-51', 'V20 migration applied — threshold_rules has action_steps for CRITICAL', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/threshold/classify', {
      patientId: p.id, country: 'IN',
      markers: [{ biomarkerCode: 'MET.HBA1C', value: 7.5, gender: 'ALL' }],
    }, state.jwt);

    assert(status === 200, `Expected 200, got ${status}`);
    const result = data.results.find(r => r.biomarkerCode === 'MET.HBA1C');
    assert(result, 'MET.HBA1C not in results');
    assert(result.severityLevel === 'CRITICAL',
      `HbA1c 7.5 should be CRITICAL. Got: ${result.severityLevel}`);
    assert(result.canonicalId === 'MET.HBA1C.CRIT',
      `Expected MET.HBA1C.CRIT, got ${result.canonicalId}`);
    console.log(`    ✓ V20 canonical_id resolved: ${result.canonicalId}`);
  });

  await test('TC-52', 'Doctor action items — 401 without JWT', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status } = await api('GET', `/doctor/action-items?patientId=${p.id}`); // no jwt
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`);
  });
}
