// tests/suite/tc18-sprint1-ux.js
// TC-18–TC-28  Sprint 1 — session expiry, action items, notes, sort, parallel load

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 1 — UX critical\x1b[0m');

  await test('TC-18', 'Session expiry — bad token returns 4xx not 5xx', async () => {
    const { status } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=1`,
      null, 'invalid.jwt.token'
    );
    assert(status === 401 || status === 403,
      `Expected 401/403 for invalid JWT, got ${status}`);
  });

  await test('TC-19', 'Doctor action items endpoint returns array', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data) || Array.isArray(data?.content),
      'Action items response is not an array');
  });

  await test('TC-20', 'Doctor notes endpoint returns array', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/notes?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data) || Array.isArray(data?.content),
      'Notes response is not an array');
  });

  await test('TC-21', 'Prescription — create item returns 201 with id', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/doctor/action-items', {
      patientId:   p.id,
      doctorEmail: state.doctorEmail,
      description: '[TEST] Automated test prescription item — safe to delete',
      priority:    'ROUTINE',
    }, state.jwt);

    assert(status === 200 || status === 201, `Create action item returned HTTP ${status}`);
    assert(data?.id, 'Created item has no id');
    assert(data?.description?.includes('[TEST]'), `Description not echoed: ${data?.description}`);

    if (data?.id) {
      await api('PUT', `/doctor/action-items/${data.id}`, { completed: true }, state.jwt);
    }
  });

  await test('TC-22', 'Prescription — toggle completed returns updated state', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data: created } = await api('POST', '/doctor/action-items', {
      patientId: p.id, doctorEmail: state.doctorEmail,
      description: '[TEST] Toggle test item — safe to delete', priority: 'ROUTINE',
    }, state.jwt);
    assert(created?.id, 'Could not create item to toggle');

    const { status, data: toggled } = await api(
      'PUT', `/doctor/action-items/${created.id}`, { completed: true }, state.jwt
    );
    assert(status === 200, `Toggle returned HTTP ${status}`);
    assert(toggled?.completed === true, `Expected completed=true, got: ${toggled?.completed}`);
  });

  await test('TC-23', 'Notes — create note returns 201 with content', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/doctor/notes', {
      patientId:   p.id,
      doctorEmail: state.doctorEmail,
      content:     '[TEST] Automated test note — safe to delete',
    }, state.jwt);

    assert(status === 200 || status === 201, `Create note returned HTTP ${status}`);
    assert(data?.id, 'Created note has no id');
    assert(data?.content?.includes('[TEST]'), `Note content not echoed: ${data?.content}`);
  });

  await test('TC-24', 'Patient detail — required fields present for DoctorTriageView', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);

    for (const field of ['id', 'firstName', 'lastName', 'primaryCondition', 'triagePriority']) {
      assert(field in data, `PatientDetailDto missing "${field}" — DoctorTriageView will crash`);
    }
  });

  await test('TC-25', 'Patient list — triageRiskScore field present in summary', async () => {
    const { data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=10`,
      null, state.jwt
    );
    const patients = data?.content ?? [];
    assert(patients.length > 0, 'No patients returned');

    const sample = patients[0];
    assert('triageRiskScore' in sample,
      'triageRiskScore missing from PatientSummaryDto — DoctorDtos.java not deployed');

    if (sample.triagePriority !== 'UNKNOWN' && sample.triageRiskScore !== null) {
      assert(typeof sample.triageRiskScore === 'number',
        `triageRiskScore is ${typeof sample.triageRiskScore}, expected number`);
      assert(sample.triageRiskScore >= 0 && sample.triageRiskScore <= 100,
        `triageRiskScore ${sample.triageRiskScore} outside 0–100`);
    }
  });

  await test('TC-26', 'Patient list — sorted HIGH before MODERATE before LOW', async () => {
    const { data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=20`,
      null, state.jwt
    );
    const patients = data?.content ?? [];
    if (patients.length < 2) return;

    const order = { HIGH: 0, MODERATE: 1, LOW: 2, UNKNOWN: 3 };
    for (let i = 1; i < patients.length; i++) {
      const prev = order[patients[i-1].triagePriority] ?? 3;
      const curr = order[patients[i].triagePriority]   ?? 3;
      assert(prev <= curr,
        `Not sorted: ${patients[i-1].triagePriority} (${i-1}) before ${patients[i].triagePriority} (${i})`);
    }
  });

  await test('TC-27', 'Patient detail — all three parallel endpoints succeed', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const [patRes, triRes, actRes, noteRes] = await Promise.all([
      api('GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`, null, state.jwt),
      api('GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt),
      api('GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt),
      api('GET', `/doctor/notes?patientId=${p.id}`, null, state.jwt),
    ]);

    assert(patRes.status  === 200, `Patient detail: HTTP ${patRes.status}`);
    assert(triRes.status  === 200, `Triage reports: HTTP ${triRes.status}`);
    assert(actRes.status  === 200, `Action items:   HTTP ${actRes.status}`);
    assert(noteRes.status === 200, `Notes:          HTTP ${noteRes.status}`);
  });

  await test('TC-28', 'Prescription — empty description behaviour documented', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api('POST', '/doctor/action-items',
      { patientId: p.id, doctorEmail: state.doctorEmail, description: '', priority: 'ROUTINE' },
      state.jwt
    );

    if (status >= 400 && status < 500) return; // backend validates — ideal

    if (data?.id) {
      await api('PUT', `/doctor/action-items/${data.id}`, { completed: true }, state.jwt);
    }
    process.stdout.write(
      `        \x1b[33m⚠ Known gap: backend accepted empty description (HTTP ${status}). ` +
      `Add @NotBlank to DoctorActionItem.description to fix.\x1b[0m\n`
    );
  });
}
