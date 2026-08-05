// tests/suite/tc01-auth.js
// TC-01–TC-04  Auth + patient discovery
//
// Must run first — populates state.jwt, state.allPatients, state.patientWithTriages
// and other shared state that all subsequent suites depend on.

import { test, api, assert, state, EMAIL, PASS } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mAuth + Discovery\x1b[0m');

  await test('TC-01', 'Login + obtain doctor JWT', async () => {
    const { status, data } = await api('POST', '/auth/login', { email: EMAIL, password: PASS });
    assert(status === 200, `Login returned HTTP ${status}`);
    assert(data?.token, 'No token in login response');
    assert(
      data?.role === 'ADMIN' || data?.role === 'DOCTOR' || data?.role === 'HEALTH_NAVIGATOR',
      `Unexpected role: ${data?.role}`
    );
    state.jwt         = data.token;
    state.doctorEmail = data.email;
    state.staffRole   = data.role;
  });

  await test('TC-02', 'Patient list returns data', async () => {
    const { status, data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=20`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    const patients = data?.patients ?? data?.content ?? [];
    assert(Array.isArray(patients), 'patients is not an array');
    state.allPatients = patients;

    for (const p of patients) {
      if (p.primaryCondition && !state.patientWithTriages) state.patientWithTriages = p;
      if (!p.primaryCondition && !state.patientNoTriage)   state.patientNoTriage    = p;
    }
  });

  await test('TC-03', 'Triage reports endpoint reachable for first patient', async () => {
    const p = state.allPatients[0];
    assert(p, 'No patients in list — cannot proceed');

    const { status, data } = await api(
      'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data), 'Response is not an array');

    if (data.length > 0) {
      state.patientWithTriages = p;
      state.triageReports      = data;
      if (data[0].claudeRawResponse)  state.patientWithRaw    = p;
      if (!data[0].claudeRawResponse) state.patientWithoutRaw = p;
    }
  });

  await test('TC-04', 'Scan patients — discover edge-case specimens', async () => {
    for (const p of state.allPatients.slice(0, 10)) {
      if (state.patientWithDuplicates && state.patientWithRaw && state.patientWithoutRaw) break;
      try {
        const { data } = await api(
          'GET', `/doctor/triage-reports?patientId=${p.id}`, null, state.jwt
        );
        if (!Array.isArray(data) || data.length === 0) continue;

        const ids    = data.map(r => r.id);
        const unique = new Set(ids);
        assert(ids.length === unique.size,
          `Patient ${p.id} still has duplicate triage report IDs: ${ids.join(', ')}`);

        if (!state.patientWithRaw    && data[0].claudeRawResponse)  { state.patientWithRaw    = p; }
        if (!state.patientWithoutRaw && !data[0].claudeRawResponse) { state.patientWithoutRaw = p; }
        if (!state.patientWithTriages && data.length > 0)           { state.patientWithTriages = p; state.triageReports = data; }
      } catch (err) {
        if (err.message.includes('duplicate')) throw err;
      }
    }

    // Discover critical patient for escalation suite
    if (state.patientWithTriages) {
      const { data: reports } = await api(
        'GET', `/doctor/triage-reports?patientId=${state.patientWithTriages.id}`, null, state.jwt
      );
      if (Array.isArray(reports)) {
        const highReport = reports.find(r =>
          r.consensusRiskLevel === 'HIGH' || r.hasAcuteAlert === true);
        if (highReport) state.criticalPatientId = state.patientWithTriages.id;
      }
    }
  });
}
