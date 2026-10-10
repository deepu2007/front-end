// GREY-BOX 03 — Guardian Dubai subscriber cross-tenant IDOR, and PATIENT vs.
// SUBSCRIBER token confusion across the two parallel auth systems. Self-
// registers its own throwaway subscribers, so it needs no seeding.
//
// SEC-G30..G34

import { http, test, suiteHeader, assert, sessions, isDenied, inconclusive } from '../../lib.js';

export async function run() {
  suiteHeader('GREY 03 — subscriber cross-tenant & audience confusion');
  const subA = await sessions.subscriber('g3a');
  const subB = await sessions.subscriber('g3b');
  if (!subA || !subB) { console.log('  (skipped — subscriber self-registration failed, see /api/subscriber-auth/register)'); return; }

  await test('SEC-G30', "Subscriber B's token cannot read subscriber A's beneficiary list", { severity: 'critical', owasp: 'API1:2023' }, async () => {
    const r = await http('GET', `/api/subscribers/${subA.subscriberId}/beneficiaries`, { token: subB.token });
    assert(isDenied(r.status), `→ ${r.status}`);
  });

  await test('SEC-G31', "Subscriber B's token cannot enroll a beneficiary against subscriber A's id", { severity: 'critical', owasp: 'API1:2023' }, async () => {
    const r = await http('POST', `/api/subscribers/${subA.subscriberId}/beneficiaries`, {
      token: subB.token,
      body: { firstName: 'Ghost', lastName: 'Beneficiary', phone: `+9715${Math.floor(Math.random() * 90000000 + 10000000)}`, gender: 'FEMALE', dateOfBirth: '1990-01-01', consentGiven: true },
    });
    assert(isDenied(r.status), `→ ${r.status}`);
  });

  await test('SEC-G32', "Subscriber B's token cannot reach subscriber A's beneficiary's triage reports/documents (nested resource)", { severity: 'critical', owasp: 'API1:2023' }, async () => {
    // Even with a non-existent patientId under A, the subscriberId mismatch alone must deny.
    const fakePatientId = '00000000-0000-0000-0000-00000000aaaa';
    const r = await http('GET', `/api/subscribers/${subA.subscriberId}/beneficiaries/${fakePatientId}/triage-reports`, { token: subB.token });
    assert(isDenied(r.status), `→ ${r.status}`);
  });

  await test('SEC-G33', "Control: subscriber A's OWN token works on its own beneficiaries route (rules out a false-positive 403)", { severity: 'info' }, async () => {
    const r = await http('GET', `/api/subscribers/${subA.subscriberId}/beneficiaries`, { token: subA.token });
    assert(r.status === 200, `A on A's own route → ${r.status}`);
  });

  await test('SEC-G34', "A SUBSCRIBER token cannot authenticate against PATIENT-only routes, and vice versa (two parallel principal types, one JWT format)", { severity: 'high', owasp: 'API2:2023' }, async () => {
    const patient = await sessions.patient('A');
    const bad = [];
    const r1 = await http('GET', `/api/subscribers/${subA.subscriberId}/beneficiaries`, { token: patient?.token });
    if (patient && !isDenied(r1.status)) bad.push(`PATIENT token on subscriber route → ${r1.status}`);
    if (patient) {
      const r2 = await http('GET', `/api/patients/${patient.patientId}`, { token: subA.token });
      if (!isDenied(r2.status)) bad.push(`SUBSCRIBER token on patient route → ${r2.status}`);
    } else {
      return inconclusive('no PATIENT session configured — only tested SUBSCRIBER→patient direction is skipped');
    }
    assert(!bad.length, bad.join(', '));
  });
}
