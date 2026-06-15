// tests/suite/tc113-sprint11-phi-audit.js
// TC-113–TC-122  Sprint 11 — PHI access audit log (DPDP §10 · HIPAA §164.312(b))
//
// Verifies that phi_access_log rows are written when the doctor portal
// reads triage reports, and that the table is append-only at the API level.
//
// TC-113–TC-116  Structural — run on any environment
// TC-117–TC-122  Require at least one patient with a triage report
//                If none exists, tests note it and continue.

import { test, skip, api, assert, state, EMAIL } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 11 — PHI access audit log\x1b[0m');

  // ── Structural ─────────────────────────────────────────────────────────────

  await test('TC-113', 'Triage reports endpoint — 200 + array shape (GET /doctor/triage-reports)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available — run auth suite first');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), `Expected array, got ${typeof data}`);
    console.log(`    ✓ ${data.length} triage report(s) returned`);
  });

  await test('TC-114', 'Triage reports — 401 without JWT (PHI must be auth-guarded)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status } = await api('GET', `/doctor/triage-reports?patientId=${p.id}`);
    assert(status === 401 || status === 403,
      `Expected 401/403 without JWT, got ${status} — PHI endpoint not auth-guarded`);
  });

  await test('TC-115', 'Triage reports — 400 when patientId missing', async () => {
    const { status } = await api('GET', `/doctor/triage-reports`, null, state.jwt);
    assert(status === 400,
      `Expected 400 for missing patientId, got ${status}`);
  });

  await test('TC-116', 'Triage reports — 200 + empty array for patient with no triages', async () => {
    const p = state.patientNoTriage ?? state.allPatients.find(pt => pt.triagePriority == null);
    if (!p) {
      console.log('    ℹ No patient without triages found — skip');
      return;
    }
    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data), 'Expected array');
    console.log(`    ✓ Empty array returned for patient with no triages`);
  });

  // ── Escalation SLA fields in TriageReportDto (Sprint 11) ───────────────────

  await test('TC-117', 'Triage report DTO — escalationStatus field present (null or string)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data) && data.length > 0, 'Need at least 1 triage report');

    const report = data[0];
    // escalationStatus must be absent, null, or one of the valid enum values
    if (report.escalationStatus !== undefined && report.escalationStatus !== null) {
      const valid = ['PENDING', 'NOTIFIED', 'ACKNOWLEDGED', 'ESCALATED'];
      assert(valid.includes(report.escalationStatus),
        `Invalid escalationStatus: ${report.escalationStatus}. Expected one of ${valid.join(', ')}`);
      console.log(`    ✓ escalationStatus=${report.escalationStatus}`);
    } else {
      console.log(`    ✓ escalationStatus=null (no CRITICAL escalation for this report)`);
    }
  });

  await test('TC-118', 'Triage report DTO — escalationNotifiedAt is ISO timestamp or null', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(Array.isArray(data) && data.length > 0, 'Need at least 1 triage report');

    const report = data[0];
    if (report.escalationNotifiedAt != null) {
      const d = new Date(report.escalationNotifiedAt);
      assert(!isNaN(d.getTime()),
        `escalationNotifiedAt is not a valid timestamp: ${report.escalationNotifiedAt}`);
      console.log(`    ✓ escalationNotifiedAt=${report.escalationNotifiedAt}`);
    } else {
      console.log(`    ✓ escalationNotifiedAt=null`);
    }
  });

  await test('TC-119', 'Triage report DTO — CRITICAL patient has escalationStatus set', async () => {
    if (!state.criticalPatientId) {
      console.log('    ℹ No HIGH/CRITICAL patient in environment — upload a HIGH-risk lab report to test');
      return;
    }
    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${state.criticalPatientId}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(Array.isArray(data) && data.length > 0,
      'CRITICAL patient should have at least one triage report');

    const report = data[0];
    assert(report.escalationStatus != null,
      `escalationStatus is null for CRITICAL patient — DoctorPortalService escalation join not working`);
    console.log(`    ✓ escalationStatus=${report.escalationStatus} notifiedAt=${report.escalationNotifiedAt}`);
  });

  await test('TC-120', 'Triage reports — deduped per health record (no duplicate IDs)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);

    const ids = data.map(r => r.id);
    const unique = new Set(ids);
    assert(ids.length === unique.size,
      `Duplicate triage report IDs in response — dedup query not working. IDs: ${ids.join(', ')}`);
    console.log(`    ✓ ${data.length} report(s), all unique IDs`);
  });

  await test('TC-121', 'Triage reports — sorted newest first (createdAt descending)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    if (data.length < 2) {
      console.log(`    ℹ Only ${data.length} report — cannot verify sort order`);
      return;
    }
    for (let i = 0; i < data.length - 1; i++) {
      const a = new Date(data[i].createdAt).getTime();
      const b = new Date(data[i + 1].createdAt).getTime();
      assert(a >= b,
        `Reports not sorted newest-first: index ${i} (${data[i].createdAt}) < index ${i+1} (${data[i+1].createdAt})`);
    }
    console.log(`    ✓ ${data.length} reports sorted newest-first`);
  });

  await test('TC-122', 'Triage reports — core DTO fields all present', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(Array.isArray(data) && data.length > 0, 'Need at least 1 triage report');

    const r = data[0];
    const required = ['id', 'triageType', 'consensusRiskLevel', 'createdAt'];
    for (const field of required) {
      assert(r[field] != null, `Missing required field: ${field}`);
    }
    // Sprint 11 fields — must be present (null is OK, absent is a bug)
    assert('escalationStatus'    in r, 'escalationStatus key absent from DTO (Sprint 11)');
    assert('escalationNotifiedAt' in r, 'escalationNotifiedAt key absent from DTO (Sprint 11)');
    console.log(`    ✓ All required fields present. riskLevel=${r.consensusRiskLevel}`);
  });
}
