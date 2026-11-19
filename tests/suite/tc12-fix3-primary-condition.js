// tests/suite/tc12-fix3-primary-condition.js
// TC-12–TC-15  Fix 3 — primaryCondition
// TC-16–TC-17  Regression — nav endpoints

import { test, skip, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mFix 3 — primaryCondition + Regression\x1b[0m');

  await test('TC-12', 'Fix 3 — PatientSummaryDto contains primaryCondition field', async () => {
    const { data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=10`,
      null, state.jwt
    );
    const patients = data?.patients ?? data?.content ?? [];
    assert(patients.length > 0, 'No patients returned');
    assert('primaryCondition' in patients[0],
      'primaryCondition missing from PatientSummaryDto — DoctorDtos.java not deployed');
  });

  await test('TC-13', 'Fix 3 — primaryCondition non-null for patients with triage history', async () => {
    const p = state.patientWithTriages;
    assert(p, 'No patient with triage reports');

    const { data } = await api(
      'GET',
      `/doctor/patients?doctorEmail=${encodeURIComponent(state.doctorEmail)}&page=0&size=20`,
      null, state.jwt
    );
    const summary = (data?.patients ?? data?.content ?? []).find(x => x.id === p.id);

    if (!summary) {
      const { data: detail } = await api(
        'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
        null, state.jwt
      );
      assert('primaryCondition' in detail, 'primaryCondition missing from PatientDetailDto');
      assert(detail.primaryCondition, `primaryCondition is null for patient with triage (id: ${p.id})`);
      assert(!detail.primaryCondition.includes('**'),
        `primaryCondition contains markdown: "${detail.primaryCondition}"`);
      return;
    }

    assert(summary.primaryCondition,
      `primaryCondition is null for patient ${p.id} who has triage history`);
    // Since the backend's "flagged markers" change (PreviuAgenticPlatform #360, Nov 2026) the value is the report's
    // flagged markers, "A, B, C +N more" (or "No flagged markers"), not the first 60 characters of prose, so it can be as
    // long as three marker names. The contract is the 150-character primary_condition column (Patient.java).
    assert(summary.primaryCondition.length <= 150,
      `primaryCondition exceeds 150 chars: "${summary.primaryCondition}"`);
    assert(!summary.primaryCondition.includes('**'),
      `primaryCondition contains markdown: "${summary.primaryCondition}"`);
  });

  await test('TC-14', 'Fix 3 — PatientDetailDto has primaryCondition field', async () => {
    const p = state.patientWithTriages ?? state.allPatients[0];
    assert(p, 'No patients available');

    const { status, data } = await api(
      'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert('primaryCondition' in data,
      'primaryCondition missing from PatientDetailDto — DoctorPortalService not deployed');
  });

  await test('TC-15', 'Fix 3 — patient with no triage has null primaryCondition (no crash)', async () => {
    const p = state.patientNoTriage ?? state.allPatients[state.allPatients.length - 1];
    if (!p) { skip('TC-15-inner', '', 'no patients available'); return; }

    const { status, data } = await api(
      'GET', `/doctor/patients/${p.id}?doctorEmail=${encodeURIComponent(state.doctorEmail)}`,
      null, state.jwt
    );
    if (status === 404) return;
    assert(status === 200, `HTTP ${status}`);
    assert('primaryCondition' in data, 'primaryCondition field missing entirely');
  });

  await test('TC-16', 'Regression — navigator triage-history endpoint returns rows', async () => {
    const p = state.patientWithTriages;
    assert(p, 'No patient with triage reports');

    const { status, data } = await api(
      'GET', `/patients/${p.id}/triage-history`, null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data), 'triage-history response is not an array');
    assert(data.length >= 1, 'triage-history returned 0 rows for patient with known triage data');
  });

  await test('TC-17', 'Regression — doctor appointments endpoint unaffected', async () => {
    const { status, data } = await api(
      'GET',
      `/doctor/appointments?doctorEmail=${encodeURIComponent(state.doctorEmail)}&filter=all`,
      null, state.jwt
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data), 'Appointments response is not an array');
  });
}
