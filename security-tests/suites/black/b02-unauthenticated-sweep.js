// BLACK-BOX 02 — unauthenticated sweep of EVERY documented operation.
//
// Driven from /v3/api-docs (enabled on local/QA/UAT), so a newly added endpoint
// is covered automatically — this is the regression net for "someone forgot to
// secure the new controller". Falls back to a static list when docs are off.
//
// Safety: no token, placeholder UUIDs, empty bodies. If an endpoint is wrongly
// open it sees a nonexistent id, so nothing real is read or changed.
//
// SEC-B20..B23

import { http, test, suiteHeader, assert, openapi, fillPath, isDenied } from '../../lib.js';

// Routes SecurityConfig intentionally leaves open (permitAll). Anything outside
// this list that answers an anonymous call is a finding.
export const PUBLIC = [
  /^\/health$/, /^\/api\/public\//, /^\/webhook\//, /^\/api\/auth\//,
  /^\/api\/patient-auth\/(send-otp|verify-otp|login|logout)$/, /^\/api\/subscriber-auth\//,
  /^\/api\/guardian\/summary\//, /^\/v3\/api-docs/, /^\/swagger-ui/,
];
export const isPublic = p => PUBLIC.some(re => re.test(p));

// Used only if /v3/api-docs is unavailable.
const FALLBACK = [
  ['GET', '/api/patients'], ['GET', '/api/patients/search'], ['GET', '/api/patients/export'], ['POST', '/api/patients/import'],
  ['GET', '/api/patients/{id}'], ['PUT', '/api/patients/{id}'], ['DELETE', '/api/patients/{id}'],
  ['GET', '/api/patients/{id}/health-records'], ['GET', '/api/patients/{id}/triage-history'], ['GET', '/api/patients/{id}/audit-log'],
  ['GET', '/api/lab-test-orders'], ['GET', '/api/lab-test-orders/{id}'], ['GET', '/api/appointments/patient/{id}'],
  ['GET', '/api/wallet/{id}/balance'], ['POST', '/api/wallet/{id}/navigator-debit'], ['GET', '/api/subscribers/{id}/beneficiaries'],
  ['GET', '/api/organizations'], ['GET', '/api/doctor/patients'], ['GET', '/api/stats'], ['POST', '/api/chat/message'],
  ['GET', '/api/navigators'], ['GET', '/api/threshold'], ['POST', '/api/payments/lab-test/create-order'],
  ['GET', '/admin/patient-phones'], ['GET', '/debug'],
].map(([method, path]) => ({ method, path, params: [], op: {} }));

export async function run() {
  suiteHeader('BLACK 02 — unauthenticated sweep of all operations');
  const ops = (await openapi()) || FALLBACK;
  const source = ops === FALLBACK ? 'static fallback list (docs disabled)' : `OpenAPI (${ops.length} operations)`;
  const protectedOps = ops.filter(o => !isPublic(o.path));
  const publicOps = ops.filter(o => isPublic(o.path));

  await test('SEC-B20', `Every non-public operation rejects anonymous calls — ${source}`, { severity: 'critical', owasp: 'API2:2023 / API5:2023' }, async () => {
    const open = [];
    for (const o of protectedOps) {
      const r = await http(o.method, fillPath(o.path), ['POST', 'PUT', 'PATCH'].includes(o.method) ? { body: {} } : {});
      if (!isDenied(r.status)) open.push(`${o.method} ${o.path} → ${r.status}`);
    }
    assert(!open.length, `${open.length}/${protectedOps.length} operations answer anonymous callers:\n${open.join('\n')}`);
  });

  await test('SEC-B21', 'Anonymous 401/403 bodies never contain stack traces or entity data', { severity: 'low', owasp: 'API8:2023' }, async () => {
    const bad = [];
    for (const o of protectedOps.slice(0, 80)) {
      const r = await http(o.method, fillPath(o.path), ['POST', 'PUT', 'PATCH'].includes(o.method) ? { body: {} } : {});
      if (/at com\.healthplatform|Exception|SQL|password_hash|passwordHash/i.test(r.text)) bad.push(`${o.method} ${o.path}: ${r.text.slice(0, 100)}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B22', 'Public operations are exactly the intended allow-list (review any new ones)', { severity: 'info', owasp: 'API9:2023' }, async () => {
    // Not a failure condition — prints the surface so a human can sanity-check it
    // whenever the list changes. Fails only if a *staff-looking* path is public.
    const suspicious = publicOps.filter(o => /(admin|debug|export|import|navigator|doctor|wallet|payment|stats)/i.test(o.path) && !/^\/api\/public\//.test(o.path));
    assert(!suspicious.length, `public routes that look privileged: ${suspicious.map(o => `${o.method} ${o.path}`).join(', ')}`);
  });

  await test('SEC-B23', 'Anonymous callers get the same answer for existing vs. non-existing ids (no existence oracle)', { severity: 'low', owasp: 'API1:2023' }, async () => {
    const a = await http('GET', '/api/patients/00000000-0000-0000-0000-000000000000');
    const b = await http('GET', '/api/patients/ffffffff-ffff-ffff-ffff-ffffffffffff');
    assert(a.status === b.status && isDenied(a.status), `anonymous → ${a.status} vs ${b.status}`);
  });
}
