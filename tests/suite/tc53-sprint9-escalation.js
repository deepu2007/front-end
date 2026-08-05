// tests/suite/tc53-sprint9-escalation.js
// TC-53–TC-62  Sprint 9 — Gap 1: CRITICAL escalation pipeline
//
// TC-53–TC-57  Structural + auth — run on any environment
// TC-58–TC-62  Require a patient with HIGH/CRITICAL triage in the environment
//              If none exists, tests soft-pass with an ℹ note.
//              To generate data: upload a lab report that scores HIGH on any marker.

import { test, api, assert, state, EMAIL } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 9 — CRITICAL escalation pipeline\x1b[0m');

  await test('TC-53', 'Critical escalations — endpoint auth-guarded (401 without JWT)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status } = await api('GET', `/doctor/critical-escalations?patientId=${p.id}`);
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`);
  });

  await test('TC-54', 'Critical escalations — 200 + array for valid patientId', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/critical-escalations?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), `Expected array, got ${typeof data}`);
    console.log(`    ✓ ${data.length} escalation(s) found for patient`);
  });

  await test('TC-55', 'Critical escalations — 200 + array (open queue) when patientId missing', async () => {
    // TC-N002 (commit 4ddaa94) deliberately repurposed the no-patientId case
    // to return the cross-patient open-escalations queue instead of a 400 —
    // needed for a sidebar badge/queue view that doesn't have a patientId to
    // hand. This test predates that change; updated to match the current,
    // intentional contract (same shape as TC-54).
    const { status, data } = await api('GET', `/doctor/critical-escalations`, null, state.jwt);
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), `Expected array, got ${typeof data}`);
  });

  await test('TC-56', 'Acknowledge escalation — endpoint auth-guarded', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000001';
    const { status } = await api('POST',
      `/doctor/critical-escalations/${fakeId}/acknowledge?doctorEmail=test@test.com`);
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status}`);
  });

  await test('TC-57', 'Acknowledge escalation — 404 for unknown ID (not 500)', async () => {
    const fakeId = '00000000-0000-0000-0000-000000000001';
    const { status } = await api('POST',
      `/doctor/critical-escalations/${fakeId}/acknowledge?doctorEmail=${EMAIL}`,
      { note: 'test' }, state.jwt
    );
    assert(status === 404 || status === 400,
      `Expected 404 or 400, got ${status} — must not be 500`);
    assert(status !== 500, `Got 500 — unhandled exception for unknown escalation ID`);
  });

  await test('TC-58', 'Critical escalation — row exists for HIGH-risk patient', async () => {
    if (!state.criticalPatientId) {
      console.log('    ℹ No HIGH-risk patient found — upload a HIGH-risk lab report to test this');
      return;
    }

    const { status, data } = await api(
      'GET', `/doctor/critical-escalations?patientId=${state.criticalPatientId}`,
      null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data) && data.length > 0,
      `Expected ≥1 escalation for HIGH-risk patient, got ${data.length}`);

    state.criticalEscalationId = data[0].id;
    console.log(`    ✓ escalation id=${state.criticalEscalationId} status=${data[0].status}`);
  });

  await test('TC-59', 'Critical escalation row — required fields present', async () => {
    if (!state.criticalPatientId) {
      console.log('    ℹ Skipped — no HIGH-risk patient');
      return;
    }

    const { data } = await api(
      'GET', `/doctor/critical-escalations?patientId=${state.criticalPatientId}`,
      null, state.jwt
    );
    assert(Array.isArray(data) && data.length > 0, 'No escalations to inspect');

    const e = data[0];
    for (const field of ['id', 'triageResultId', 'patientId', 'status', 'riskLevel', 'createdAt']) {
      assert(e[field], `Missing field: ${field}`);
    }

    const validStatuses = ['PENDING', 'NOTIFIED', 'ACKNOWLEDGED', 'ESCALATED'];
    assert(validStatuses.includes(e.status),
      `Invalid status: ${e.status}. Expected one of ${validStatuses.join(', ')}`);
    console.log(`    ✓ status=${e.status} riskLevel=${e.riskLevel}`);
  });

  await test('TC-60', 'Critical escalation — status is NOTIFIED or beyond (WhatsApp fired)', async () => {
    if (!state.criticalPatientId) {
      console.log('    ℹ Skipped — no HIGH-risk patient');
      return;
    }

    const { data } = await api(
      'GET', `/doctor/critical-escalations?patientId=${state.criticalPatientId}`,
      null, state.jwt
    );
    assert(Array.isArray(data) && data.length > 0, 'No escalations to inspect');

    const e = data[0];
    const notStuck = e.status !== 'PENDING' || e.notificationAttempts > 0;
    assert(notStuck,
      `Escalation is PENDING with 0 attempts — recordEscalation() may not have fired WhatsApp. ` +
      `Check Railway logs for WATI errors.`);

    if (e.status === 'PENDING') {
      console.log(`    ⚠ Still PENDING (attempts=${e.notificationAttempts}) — ` +
        `check ESCALATION_NAVIGATOR_PHONE is set in Railway env vars`);
    } else {
      console.log(`    ✓ status=${e.status} notifiedAt=${e.notifiedAt}`);
    }
  });

  await test('TC-61', 'Acknowledge escalation — happy path', async () => {
    if (!state.criticalEscalationId) {
      console.log('    ℹ Skipped — no escalation ID from TC-58');
      return;
    }

    const { status, data } = await api('POST',
      `/doctor/critical-escalations/${state.criticalEscalationId}/acknowledge?doctorEmail=${EMAIL}`,
      { note: 'Integration test acknowledgement' },
      state.jwt
    );

    assert(status === 200, `Expected 200, got ${status}`);
    assert(data.status === 'ACKNOWLEDGED', `Expected ACKNOWLEDGED, got ${data.status}`);
    assert(data.acknowledgedAt, 'acknowledgedAt should be set after acknowledgement');
    assert(data.acknowledgementNote === 'Integration test acknowledgement',
      `Note not saved. Got: ${data.acknowledgementNote}`);
    console.log(`    ✓ Acknowledged at ${data.acknowledgedAt}`);
  });

  await test('TC-62', 'Acknowledge escalation — idempotent on double-acknowledge', async () => {
    if (!state.criticalEscalationId) {
      console.log('    ℹ Skipped — no escalation ID from TC-58');
      return;
    }

    // TC-61 already acknowledged it — call again
    const { status, data } = await api('POST',
      `/doctor/critical-escalations/${state.criticalEscalationId}/acknowledge?doctorEmail=${EMAIL}`,
      { note: 'Second acknowledgement' },
      state.jwt
    );

    assert(status === 200, `Expected 200 on double-acknowledge, got ${status}`);
    assert(data.status === 'ACKNOWLEDGED', `Expected ACKNOWLEDGED, got ${data.status}`);
    console.log(`    ✓ Double-acknowledge is safe (status=${data.status})`);
  });
}
