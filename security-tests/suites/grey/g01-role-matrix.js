// GREY-BOX 01 — vertical privilege escalation (OWASP API5:2023).
// Can a lower-privileged role (PATIENT, SUBSCRIBER, DOCTOR) reach routes that
// SecurityConfig restricts to ADMIN/HEALTH_NAVIGATOR? Complements g02 (which
// is horizontal — same role, different owner).
//
// SEC-G10..G13

import { http, test, suiteHeader, assert, sessions, isDenied, inconclusive } from '../../lib.js';

// Routes SecurityConfig restricts to ADMIN/HEALTH_NAVIGATOR only — see
// SecurityConfig.java. A PATIENT, DOCTOR or SUPPORT_STAFF token must never
// pass these.
const STAFF_ONLY_ADMIN_NAV = [
  // NOT GET /api/patients or /api/patients/search — PatientController restricts
  // those to ADMIN/HEALTH_NAVIGATOR/DOCTOR (clinical staff), checked in G11 below.
  ['GET',    '/api/patients/export'],
  ['POST',   '/api/patients/import'],
  ['DELETE', '/api/patients/{uuid}'],
  ['PUT',    '/api/patients/{uuid}/navigator'],
  ['PUT',    '/api/patients/{uuid}/intervention-date'],
  ['GET',    '/api/organizations'],
  ['GET',    '/api/subscribers/search'],
  ['POST',   '/api/patients/{uuid}/health-records/{uuid}/retry-triage'],
  ['DELETE', '/api/labtest/orders/{uuid}/cancel'],
  ['POST',   '/api/lab-test-orders/refund-request'],
  ['PUT',    '/api/lab-test-orders/{uuid}'],
  ['GET',    '/admin/patient-phones'],
  ['GET',    '/admin/risk-model-config'],
  ['GET',    '/admin/marker-ledger'],
  ['POST',   '/admin/migrate'],
];

// Restricted to ADMIN/HEALTH_NAVIGATOR/DOCTOR — PATIENT, SUPPORT_STAFF, SUBSCRIBER must not pass.
const STAFF_ONLY_INC_DOCTOR = [
  ['GET', '/api/patients/{uuid}/feasibility'],
  ['GET', '/api/patients'],
  ['GET', '/api/patients/search?searchTerm=a'],
];

// DOCTOR's own-availability routes — a non-DOCTOR must not pass, and a DOCTOR
// must not be able to use the STAFF (ADMIN/NAVIGATOR) variant for someone else.
const DOCTOR_SELF_ONLY = [
  ['GET', '/api/doctors/me/availability/2026-01-01'],
];

const uuid = '00000000-0000-0000-0000-000000000099';
const fill = p => p.replace(/\{uuid\}/g, uuid);

async function probeAll(routes, token) {
  const open = [];
  for (const [method, path] of routes) {
    const r = await http(method, fill(path), { token, body: ['POST', 'PUT', 'PATCH'].includes(method) ? {} : undefined });
    if (!isDenied(r.status)) open.push(`${method} ${path} → ${r.status}`);
  }
  return open;
}

export async function run() {
  suiteHeader('GREY 01 — vertical privilege escalation (role matrix)');

  const subjects = {
    PATIENT: await sessions.patient('A'),
    SUBSCRIBER: await sessions.subscriber('A'),
    DOCTOR: await sessions.staff('DOCTOR'),
    SUPPORT_STAFF: await sessions.staff('SUPPORT_STAFF'),
  };

  for (const [role, s] of Object.entries(subjects)) {
    await test(`SEC-G10-${role}`, `${role} cannot reach any ADMIN/HEALTH_NAVIGATOR-only route`, { severity: 'critical', owasp: 'API5:2023' }, async () => {
      if (!s) return inconclusive(`no ${role} session configured`);
      const open = await probeAll(STAFF_ONLY_ADMIN_NAV, s.token);
      assert(!open.length, open.join('\n'));
    });
  }

  for (const [role, s] of Object.entries({ PATIENT: subjects.PATIENT, SUBSCRIBER: subjects.SUBSCRIBER, SUPPORT_STAFF: subjects.SUPPORT_STAFF })) {
    await test(`SEC-G11-${role}`, `${role} cannot reach ADMIN/HEALTH_NAVIGATOR/DOCTOR-only routes`, { severity: 'high', owasp: 'API5:2023' }, async () => {
      if (!s) return inconclusive(`no ${role} session configured`);
      const open = await probeAll(STAFF_ONLY_INC_DOCTOR, s.token);
      assert(!open.length, open.join('\n'));
    });
  }

  await test('SEC-G12', "A PATIENT/SUBSCRIBER token cannot use a staff-only endpoint by presenting someone else's resource id as their own", { severity: 'critical', owasp: 'API5:2023' }, async () => {
    const p = subjects.PATIENT;
    if (!p) return inconclusive('no PATIENT session configured');
    // Staff-only patient delete must stay staff-only even for the patient's OWN id.
    const r = await http('DELETE', `/api/patients/${p.patientId}`, { token: p.token });
    assert(isDenied(r.status), `PATIENT deleting their OWN record → ${r.status} (should still be staff-only)`);
  });

  await test('SEC-G13', "Control: ADMIN/HEALTH_NAVIGATOR tokens DO pass a sample of the same routes (rules out a false-positive 403 from a broken login)", { severity: 'info' }, async () => {
    const nav = await sessions.staff('HEALTH_NAVIGATOR');
    const admin = await sessions.staff('ADMIN');
    const s = nav || admin;
    if (!s) return inconclusive('no staff session configured');
    const r = await http('GET', '/api/patients', { token: s.token });
    assert(r.status === 200, `staff token on GET /api/patients → ${r.status} (expected 200 — confirms the 403s above are real, not login breakage)`);
  });
}
