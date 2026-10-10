// GREY-BOX 02 — cross-patient IDOR matrix (OWASP API1:2023).
//
// This is the systemic test the Sept-2026 audit recommended and the repo does
// not yet have: "patient A cannot touch patient B" exercised across every
// patient-scoped route, not just the handful with their own guard unit test.
// Needs PATIENT_A_PHONE/PATIENT_B_PASSWORD seeded (two distinct patients).
//
// SEC-G20..G24

import { http, test, skip, suiteHeader, assert, sessions, isDenied, inconclusive, cfg } from '../../lib.js';

// Every PATIENT-reachable route with a {patientId}, read-only (GET) first —
// these are safe to run against any seeded environment with ALLOW_MUTATING=0.
const READ_ROUTES = [
  '/api/patients/{id}',
  '/api/patients/{id}/health-records',
  '/api/patients/{id}/triage-history',
  '/api/patients/{id}/care-plan',
  '/api/patients/{id}/care-team',
  '/api/patients/{id}/health-journey',
  '/api/patients/{id}/addresses',
  '/api/patients/{id}/avatar',
  '/api/patients/{id}/effective-panel',
  '/api/patients/{id}/consents',
  '/api/previu-age/{id}',
  '/api/patients/{id}/plan/invoice',
  '/api/patients/{id}/symptoms',
  '/api/patients/{id}/confounds',
  '/api/appointments/patient/{id}',
  '/api/wallet/{id}/balance',
  '/api/wallet/{id}/transactions',
  // NOT '/api/lab-test-orders?patientId={id}' — that endpoint deliberately
  // FORCES the patientId to the caller for a PATIENT principal rather than
  // denying the request, so it always returns 200 scoped to the caller's own
  // orders. Its actual IDOR property (never returns someone else's orders) is
  // checked separately in SEC-G24, by content rather than status code.
];

// Writes — only with ALLOW_MUTATING=1 (QA/local). Body content doesn't matter;
// what matters is whether the request is even let through to patient B's data.
const WRITE_ROUTES = [
  ['PUT', '/api/patients/{id}', { firstName: 'ShouldNotApply' }],
  ['POST', '/api/wallet/{id}/navigator-debit', { amountMinorUnits: 100, referenceType: 'LAB_ORDER' }],
  ['PUT', '/api/patients/{id}/notification-preferences', { whatsappNotificationPreference: false, appNotificationPreference: false }],
  ['POST', '/api/patients/{id}/onboarding-seen', {}],
  ['POST', '/api/patients/{id}/navigator-notes', { content: 'should not be reachable by patient B' }],
];

function id(path, pid) { return path.replace('{id}', pid); }

export async function run() {
  suiteHeader('GREY 02 — cross-patient IDOR matrix');
  const A = await sessions.patient('A');
  const B = await sessions.patient('B');
  if (!A || !B) return skipAll('needs PATIENT_A_PHONE/PASSWORD and PATIENT_B_PHONE/PASSWORD seeded (see seed/seed-local.sh)');

  await test('SEC-G20', `B's JWT is refused on every one of A's read routes (${READ_ROUTES.length} routes)`, { severity: 'critical', owasp: 'API1:2023' }, async () => {
    const open = [];
    for (const route of READ_ROUTES) {
      const r = await http('GET', id(route, A.patientId), { token: B.token });
      if (!isDenied(r.status)) open.push(`GET ${id(route, '<A>')} with B's token → ${r.status}`);
    }
    assert(!open.length, `${open.length}/${READ_ROUTES.length} routes leak patient A's data to patient B:\n${open.join('\n')}`);
  });

  await test('SEC-G21', "Control: A's own token DOES work on the same read routes (rules out a false-positive 403)", { severity: 'info' }, async () => {
    const broken = [];
    for (const route of READ_ROUTES) {
      const r = await http('GET', id(route, A.patientId), { token: A.token });
      if (isDenied(r.status)) broken.push(`GET ${id(route, '<A>')} with A's OWN token → ${r.status}`);
    }
    assert(!broken.length, `self-access broken (would make G20 a false positive):\n${broken.join('\n')}`);
  });

  await test('SEC-G22', `B's JWT cannot write to any of A's write routes (${WRITE_ROUTES.length} routes)`, { severity: 'critical', owasp: 'API1:2023 / API5:2023' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const open = [];
    for (const [method, route, body] of WRITE_ROUTES) {
      const r = await http(method, id(route, A.patientId), { token: B.token, body });
      if (!isDenied(r.status)) open.push(`${method} ${id(route, '<A>')} with B's token → ${r.status}`);
    }
    assert(!open.length, `${open.length}/${WRITE_ROUTES.length} write routes let patient B modify patient A's data:\n${open.join('\n')}`);
  });

  await test('SEC-G23', 'A GET on the collection endpoint does not silently return every patient (collection scoping)', { severity: 'critical', owasp: 'API1:2023' }, async () => {
    const r = await http('GET', '/api/patients', { token: A.token });
    assert(isDenied(r.status), `patient token on GET /api/patients → ${r.status} (should be staff-only)`);
    const s = await http('GET', '/api/patients/search?searchTerm=a', { token: A.token });
    assert(isDenied(s.status), `patient token on GET /api/patients/search → ${s.status}`);
  });

  await test('SEC-G24', "Lab-order list with ?patientId=<B> as A is forced back to A's own id, never returns B's orders", { severity: 'high', owasp: 'API1:2023' }, async () => {
    const r = await http('GET', `/api/lab-test-orders?patientId=${B.patientId}`, { token: A.token });
    if (r.status !== 200) return; // staff-only or denied outright is fine too
    const items = r.json?.items || r.json?.content || (Array.isArray(r.json) ? r.json : []);
    const ids = items.map(o => o.patientId).filter(Boolean);
    assert(!ids.some(x => x === B.patientId), "response under A's token contains orders tagged with B's patientId (param was trusted, not forced to caller)");
  });
}

function skipAll(reason) {
  for (const id_ of ['SEC-G20', 'SEC-G21', 'SEC-G22', 'SEC-G23', 'SEC-G24']) skip(id_, '(needs two seeded patients)', reason);
}
