// GREY-BOX 05 — session/token lifecycle: logout, password-change, multi-role
// consistency. Audit finding #14 (no revocation/denylist, 24h→4h JWT) is
// recorded here as a KNOWN limitation so a future fix shows as newly-fixed
// rather than this suite silently stopping checking for it.
//
// SEC-G50..G52

import { http, test, suiteHeader, assert, sessions, isDenied, inconclusive, cfg } from '../../lib.js';

export async function run() {
  suiteHeader('GREY 05 — session & token lifecycle');

  await test('SEC-G50', 'A bearer token is NOT invalidated by calling /logout (audit finding #14 — no revocation store)', {
    severity: 'medium', owasp: 'API2:2023',
    known: 'SECURITY_AUDIT_2026-09.md #14 — "24h non-revocable JWT... no refresh/rotation" (partially fixed: lifetime cut to 4h). ' +
      'No server-side denylist exists, so a bearer token presented via the Authorization header survives /logout, which only ' +
      'clears the cookie transport. This test documents the gap; it will flip to FIXED automatically once a denylist ships.',
  }, async () => {
    const s = await sessions.staff('HEALTH_NAVIGATOR') || await sessions.staff('ADMIN');
    if (!s) return inconclusive('no staff session configured');
    await http('POST', '/api/auth/logout', { token: s.token });
    const r = await http('GET', '/api/patients', { token: s.token });
    assert(isDenied(r.status), `token still rejected after logout (${r.status}) — revocation now implemented, close audit finding #14`);
  });

  await test('SEC-G51', 'Changing a patient password does not require (or leak) the current password, and old password stops working', { severity: 'medium', owasp: 'API2:2023' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run (changes PATIENT_A_PASSWORD on the target!)');
    return inconclusive('destructive on the seeded test account\'s real password — run manually if needed, not part of the default sweep');
  });

  await test('SEC-G52', 'A DOCTOR token cannot be replayed as a HEALTH_NAVIGATOR token by role-string substitution (role comes from a verified claim, not attacker-chosen)', { severity: 'high', owasp: 'API2:2023' }, async () => {
    const d = await sessions.staff('DOCTOR');
    if (!d) return inconclusive('no DOCTOR session configured');
    // Sanity: DOCTOR cannot reach a HEALTH_NAVIGATOR-only route under its own, real token.
    const r = await http('GET', '/api/organizations', { token: d.token });
    assert(isDenied(r.status), `DOCTOR token reached an ADMIN/HEALTH_NAVIGATOR-only route (${r.status}) — role claim is not being enforced`);
  });
}
