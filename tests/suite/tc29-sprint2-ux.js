// tests/suite/tc29-sprint2-ux.js
// TC-29–TC-38  Sprint 2 — empty states, prescription lifecycle, PDF, a11y, sort regression

import { test, skip, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mSprint 2 — UX significant\x1b[0m');

  await test('TC-29', 'Empty search — returns 200 with empty content', async () => {
    const { status, data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=10&search=zzzzzznotapatient`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    const patients = data?.patients ?? data?.content ?? [];
    assert(Array.isArray(patients), 'Response is not an array');
    assert(patients.length === 0,
      `Expected 0 results for nonsense search, got ${patients.length}`);
  });

  // Precondition checked BEFORE test() (not by mutating results[] from inside
  // the callback) — results.push() for the CURRENT test only happens after
  // its callback returns, so "the last entry" at that point was always the
  // PREVIOUS test's, not this one's. The old pattern silently relabeled
  // TC-29's result as skipped, while TC-30 itself fell through to a
  // false-positive pass without running any assertion. Same class of bug
  // fixed in tc08-fix2-claude-raw.js's TC-09/TC-10.
  if (!state.allPatients[state.allPatients.length - 1]) {
    skip('TC-30', 'Patient detail — loads without triage (EmptyState path)', 'No patients');
  } else {
    await test('TC-30', 'Patient detail — loads without triage (EmptyState path)', async () => {
      const p = state.allPatients[state.allPatients.length - 1];
      const { status } = await api(
        'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
        null, state.jwt
      );
      assert(status === 200 || status === 404,
        `Patient detail returned HTTP ${status} — 5xx would show error state instead of EmptyState`);
    });
  }

  await test('TC-31', 'Prescription toggle — accepts true and false (rollback path)', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data: created } = await api('POST', '/doctor/action-items',
      { patientId: p.id, doctorEmail: state.doctorEmail, description: '[TEST] Toggle round-trip', priority: 'ROUTINE' },
      state.jwt);
    assert(created?.id, 'Could not create item');

    const { status: s1, data: d1 } = await api('PUT', `/doctor/action-items/${created.id}`, { completed: true }, state.jwt);
    assert(s1 === 200, `Toggle true: HTTP ${s1}`);
    assert(d1?.completed === true, `Expected true, got ${d1?.completed}`);

    const { status: s2, data: d2 } = await api('PUT', `/doctor/action-items/${created.id}`, { completed: false }, state.jwt);
    assert(s2 === 200, `Toggle false: HTTP ${s2}`);
    assert(d2?.completed === false, `Expected false, got ${d2?.completed}`);

    await api('PUT', `/doctor/action-items/${created.id}`, { completed: true }, state.jwt);
  });

  await test('TC-32', 'Prescription toggle — rapid toggles no 5xx', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data: item } = await api('POST', '/doctor/action-items',
      { patientId: p.id, doctorEmail: state.doctorEmail, description: '[TEST] Rapid toggle stress', priority: 'ROUTINE' },
      state.jwt);
    assert(item?.id, 'Could not create item');

    const toggleResults = await Promise.all([
      api('PUT', `/doctor/action-items/${item.id}`, { completed: true },  state.jwt),
      api('PUT', `/doctor/action-items/${item.id}`, { completed: false }, state.jwt),
      api('PUT', `/doctor/action-items/${item.id}`, { completed: true },  state.jwt),
    ]);
    for (const r of toggleResults) {
      assert(r.status === 200, `Rapid toggle returned HTTP ${r.status}`);
    }
    await api('PUT', `/doctor/action-items/${item.id}`, { completed: true }, state.jwt);
  });

  await test('TC-33', 'PDF export — patient detail has required fields', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);

    for (const f of ['id', 'firstName', 'lastName']) {
      assert(f in data, `PDF export will fail — PatientDetailDto missing "${f}"`);
    }
    if (state.triageReports.length > 0) {
      assert('createdAt'           in state.triageReports[0], 'TriageReportDto missing createdAt');
      assert('consensusRiskScore'  in state.triageReports[0], 'TriageReportDto missing consensusRiskScore');
    }
  });

  if (!state.patientWithTriages || state.triageReports.length === 0) {
    skip('TC-34', 'PDF export — risk score is 0-100 for ring chart', 'No patient with triage reports');
  } else {
    await test('TC-34', 'PDF export — risk score is 0-100 for ring chart', async () => {
      const score = state.triageReports[0].consensusRiskScore;
      if (score === null || score === undefined) return;

      assert(typeof score === 'number', `consensusRiskScore is ${typeof score}, expected number`);
      assert(score >= 0 && score <= 100,
        `consensusRiskScore ${score} outside 0–100 — score ring will render incorrectly`);
    });
  }

  await test('TC-35', 'Semantic HTML — patient summary has firstName, lastName, triagePriority', async () => {
    const { data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=10`,
      null, state.jwt
    );
    const patients = data?.patients ?? data?.content ?? [];
    assert(patients.length > 0, 'No patients to check');

    for (const p of patients.slice(0, 3)) {
      assert(p.firstName?.trim().length > 0, `Patient ${p.id} has empty firstName`);
      assert(p.lastName?.trim().length  > 0, `Patient ${p.id} has empty lastName`);
      assert(p.triagePriority, `Patient ${p.id} missing triagePriority`);
    }
  });

  await test('TC-36', 'Focus management — patient detail loads correctly for heading focus', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(data?.firstName, 'firstName missing — heading ref will have empty text');
    assert(data?.lastName,  'lastName missing — heading ref will have empty text');
  });

  await test('TC-37', 'Prescription lifecycle — create, complete, verify', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { data: created } = await api('POST', '/doctor/action-items',
      { patientId: p.id, doctorEmail: state.doctorEmail, description: '[TEST] Lifecycle test item', priority: 'HIGH' },
      state.jwt);
    assert(created?.id, 'Create failed');
    assert(created.completed === false, `New item should be incomplete`);
    assert(created.priority === 'HIGH', `Expected HIGH, got ${created.priority}`);

    const { data: list } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt);
    const items = Array.isArray(list) ? list : list?.content ?? [];
    assert(items.find(i => i.id === created.id), 'Created item not found in list');

    const { data: completed } = await api('PUT', `/doctor/action-items/${created.id}`, { completed: true }, state.jwt);
    assert(completed?.completed === true, 'Complete toggle did not persist');

    const { data: list2 } = await api('GET', `/doctor/action-items?patientId=${p.id}`, null, state.jwt);
    const items2 = Array.isArray(list2) ? list2 : list2?.content ?? [];
    const found2 = items2.find(i => i.id === created.id);
    assert(found2, 'Completed item disappeared from list');
    assert(found2.completed === true, 'Completed state not persisted');
  });

  await test('TC-38', 'Regression — patient list sort intact after Sprint 2', async () => {
    const { status, data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=20`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    const patients = data?.patients ?? data?.content ?? [];
    if (patients.length < 2) return;

    const order = { HIGH: 0, MODERATE: 1, LOW: 2, UNKNOWN: 3 };
    for (let i = 1; i < patients.length; i++) {
      const prev = order[patients[i-1].triagePriority] ?? 3;
      const curr = order[patients[i].triagePriority]   ?? 3;
      assert(prev <= curr,
        `Sort broken after Sprint 2: ${patients[i-1].triagePriority} before ${patients[i].triagePriority}`);
    }
  });
}
