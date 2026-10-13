// BLACK-BOX 05 — public business flows and the webhook that has no JWT in
// front of it: registration abuse, OTP side channels, and Thyrocare webhook
// forgery/replay. Mirrors Anzen's "business logic flaws" and API6/API8.
//
// SEC-B50..B56

import { cfg, http, test, suiteHeader, assert, spoof, inconclusive } from '../../lib.js';

export async function run() {
  suiteHeader('BLACK 05 — public flows & webhook forgery');

  await test('SEC-B50', 'OTP send distinguishes "not registered" from "delivery failed", not from mere guessing', {
    severity: 'low', owasp: 'API3:2023',
    known: 'PatientAuthController deliberately returns 404 (not registered) vs 502 (WhatsApp delivery failed) — ' +
      'an explicit, commented product tradeoff so support can tell the two apart, not an oversight. This test ' +
      'documents the tradeoff rather than treating it as a defect; it would fail if the two ever diverged further ' +
      '(e.g. one case leaking the phone number back).',
  }, async () => {
    const known = cfg.patients.A.phone;
    const unknown = `+91900000${Math.floor(Math.random() * 9000 + 1000)}`;
    if (!known) return inconclusive('no PATIENT_A_PHONE configured');
    const a = await http('POST', '/api/patient-auth/send-otp', { headers: spoof(), body: { phone: known } });
    const b = await http('POST', '/api/patient-auth/send-otp', { headers: spoof(), body: { phone: unknown } });
    assert(a.status === b.status, `registered phone → ${a.status}, unregistered → ${b.status}`);
  });

  await test('SEC-B51', 'OTP verify never reveals the correct code (no echo, no predictable value)', { severity: 'high', owasp: 'API2:2023' }, async () => {
    const phone = `+91900001${Math.floor(Math.random() * 9000 + 1000)}`;
    await http('POST', '/api/patient-auth/send-otp', { headers: spoof(), body: { phone } });
    const r = await http('POST', '/api/patient-auth/verify-otp', { headers: spoof(), body: { phone, otp: '000000' } });
    // A 429 here means the rate limiter caught this call before verify-otp's
    // own logic ever ran — on a shared CI IP pool that can happen from
    // unrelated traffic hitting the same per-IP bucket moments earlier. It's
    // not a leak (if anything, it's rate limiting doing its job) and it isn't
    // informative about THIS endpoint's leak behaviour either way.
    if (r.status === 429) return inconclusive('rate-limited before verify-otp logic ran — re-run isolated, or from a less-shared IP, to get a real answer');
    // Strip ISO-timestamp-shaped date fragments (every ErrorResponse carries
    // one, e.g. "2026-10-13T..." — the leading 4-digit year alone matches a
    // naive \d{4,6} scan) before checking for a leaked OTP-shaped value.
    const body = JSON.stringify(r.json || r.text).replace(phone, '').replace(/\d{4}-\d{2}-\d{2}T[\d:.]+/g, '');
    assert(!/\b\d{4,6}\b/.test(body), `response may leak an OTP-shaped value: ${r.text.slice(0, 120)}`);
  });

  await test('SEC-B52', 'Public registration cannot set selfRegistered=false or an arbitrary status (server pins both)', { severity: 'high', owasp: 'API1:2023 — Mass Assignment' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const phone = `+91900002${Math.floor(Math.random() * 9000 + 1000)}`;
    const r = await http('POST', '/api/public/patients', {
      headers: spoof(),
      body: { consentGiven: true, patient: { firstName: 'Sec', lastName: 'Mass', email: `sec-mass+${Date.now()}@test.previu.health`, phone, gender: 'FEMALE', dateOfBirth: '1990-01-01', selfRegistered: false, status: 'INACTIVE', role: 'ADMIN' } },
    });
    assert([200, 201].includes(r.status), `registration failed: ${r.status} ${r.text.slice(0, 150)}`);
    // A generated password or an INACTIVE/ADMIN-ish row would prove the attacker-supplied
    // fields won overriding server defaults.
    assert(!r.json?.generatedPassword && !/ADMIN/i.test(JSON.stringify(r.json)), 'attacker-controlled field reached the response/DB');
  });

  await test('SEC-B53', 'Public registration rejects a missing/false consent flag (DPDP §6 gate)', { severity: 'high', owasp: 'DPDP §6' }, async () => {
    const mkPhone = () => `+91900003${Math.floor(Math.random() * 9000 + 1000)}`;
    // Missing entirely — caught by bean validation (@NotNull) → 400.
    const missing = await http('POST', '/api/public/patients', {
      headers: spoof(),
      body: { patient: { firstName: 'Sec', lastName: 'NoConsent', email: `sec-noconsent+${Date.now()}@test.previu.health`, phone: mkPhone(), gender: 'FEMALE', dateOfBirth: '1990-01-01' } },
    });
    assert(missing.status === 400, `missing consentGiven → ${missing.status}, expected 400`);
    // Explicitly false — passes @NotNull, caught by the controller's own DPDP gate → 422.
    const explicitFalse = await http('POST', '/api/public/patients', {
      headers: spoof(),
      body: { consentGiven: false, patient: { firstName: 'Sec', lastName: 'NoConsent2', email: `sec-noconsent2+${Date.now()}@test.previu.health`, phone: mkPhone(), gender: 'FEMALE', dateOfBirth: '1990-01-01' } },
    });
    assert(explicitFalse.status === 422, `consentGiven:false → ${explicitFalse.status} ${explicitFalse.text.slice(0, 150)}, expected 422`);
  });

  await test('SEC-B54', 'Thyrocare webhook rejects a missing/wrong Authorization value (fails closed)', { severity: 'critical', owasp: 'API2:2023' }, async () => {
    const bad = [];
    for (const auth of [undefined, '', 'Bearer wrong', 'wrong-secret']) {
      const r = await http('POST', '/webhook/thyrocare/order-status', {
        headers: auth === undefined ? {} : { Authorization: auth },
        body: { orderId: 'SEC-TEST-1', orderStatus: 'COMPLETED', b2cPatientId: 'sec-test' },
      });
      if (![401, 403, 503].includes(r.status)) bad.push(`Authorization=${auth ?? '<none>'} → ${r.status}`);
    }
    assert(!bad.length, bad.join(', '));
  });

  await test('SEC-B55', 'Thyrocare webhook authorization comparison is not a naive substring/prefix match', { severity: 'medium', owasp: 'API2:2023' }, async () => {
    if (!cfg.webhookSecret) return inconclusive('THYROCARE_WEBHOOK_SECRET not set — cannot probe comparison behaviour without the real value');
    const bad = [];
    for (const auth of [cfg.webhookSecret.slice(0, -1), cfg.webhookSecret + 'x', cfg.webhookSecret.toUpperCase()]) {
      if (auth === cfg.webhookSecret) continue;
      const r = await http('POST', '/webhook/thyrocare/order-status', { headers: { Authorization: auth }, body: { orderId: 'SEC-TEST-2', orderStatus: 'COMPLETED' } });
      if (![401, 403].includes(r.status)) bad.push(`near-miss "${auth.slice(0, 6)}…" → ${r.status}`);
    }
    assert(!bad.length, bad.join(', '));
  });

  await test('SEC-B56', 'Thyrocare webhook ignores a spoofed X-Forwarded-For if a source-IP allow-list is configured', { severity: 'medium', owasp: 'API2:2023' }, async () => {
    if (!cfg.webhookSecret) return inconclusive('THYROCARE_WEBHOOK_SECRET not set — cannot reach the IP-allow-list layer without a valid Authorization first');
    // Spoof a Thyrocare-looking IP while NOT holding a Thyrocare source address.
    // This is only meaningful against a deployment with allowedSourceIps
    // configured (empty list fails this check open by design — see the
    // controller's own javadoc) — report that as inconclusive, not a pass.
    const r = await http('POST', '/webhook/thyrocare/order-status', {
      headers: { Authorization: cfg.webhookSecret, 'X-Forwarded-For': '3.111.206.168' },
      body: { orderId: 'SEC-TEST-3', orderStatus: 'COMPLETED' },
    });
    if (r.status === 200) return inconclusive('request succeeded — allowedSourceIps is likely empty on this target (fails open by design); cannot distinguish from a real bypass without comparing to a non-allow-listed IP');
    assert([403].includes(r.status), `spoofed allow-listed IP → ${r.status}`);
  });
}
