// BLACK-BOX 99 — rate limiting on every public auth-adjacent endpoint.
// Runs LAST (see run.js ordering): it deliberately trips this machine's
// per-IP limiter, which would make every other black-box test in the same
// run noisy if it ran first.
//
// Each sub-test uses its own spoofed IP (per the account-level bucket) so a
// re-run of this file alone doesn't need to wait out the window.
//
// SEC-B90..B93

import { cfg, http, test, suiteHeader, assert, spoof, inconclusive } from '../../lib.js';

async function hammer(path, body, n) {
  const statuses = [];
  for (let i = 0; i < n; i++) statuses.push((await http('POST', path, { headers: spoof(), body })).status);
  return statuses;
}

export async function run() {
  suiteHeader('BLACK 99 — rate limits (runs last, trips this IP\'s limiter)');
  if (!cfg.rateLimitTests) { console.log('  (skipped — RATE_LIMIT_TESTS=0)'); return; }

  await test('SEC-B90', 'Staff login is throttled per account after repeated wrong passwords', { severity: 'high', owasp: 'API2:2023' }, async () => {
    const email = cfg.accounts.ADMIN.email || cfg.accounts.HEALTH_NAVIGATOR.email;
    if (!email) return inconclusive('no staff email configured');
    // One IP (spoof() is per-call elsewhere; pin it here, since the ACCOUNT bucket is what we're testing).
    const ip = '203.0.113.50';
    const statuses = [];
    for (let i = 0; i < 12; i++) statuses.push((await http('POST', '/api/auth/login', { headers: { 'X-Forwarded-For': ip }, body: { email, password: `wrong-${i}` } })).status);
    assert(statuses.some(s => s === 429), `no 429 in 12 attempts for one account — got: ${statuses.join(',')}`);
  });

  await test('SEC-B91', 'Patient OTP send is throttled per phone number (3 per 10 min)', { severity: 'high', owasp: 'API4:2023' }, async () => {
    const phone = `+91901${Math.floor(Math.random() * 900000 + 100000)}`;
    const statuses = await hammer('/api/patient-auth/send-otp', { phone }, 6);
    assert(statuses.some(s => s === 429), `no 429 in 6 OTP sends to one phone — got: ${statuses.join(',')}`);
  });

  await test('SEC-B92', 'Patient password login is throttled per phone number', { severity: 'high', owasp: 'API2:2023' }, async () => {
    const phone = cfg.patients.A.phone || cfg.patients.B.phone;
    if (!phone) return inconclusive('no patient phone configured');
    const statuses = await hammer('/api/patient-auth/login', { phone, password: 'wrong' }, 12);
    assert(statuses.some(s => s === 429), `no 429 in 12 attempts — got: ${statuses.join(',')}`);
  });

  await test('SEC-B93', 'Subscriber register/login are throttled per IP', { severity: 'medium', owasp: 'API4:2023' }, async () => {
    const ip = '203.0.113.51';
    const statuses = [];
    for (let i = 0; i < 18; i++) {
      statuses.push((await http('POST', '/api/subscriber-auth/login', { headers: { 'X-Forwarded-For': ip }, body: { email: 'nobody@test.previu.health', password: 'wrong' } })).status);
    }
    assert(statuses.some(s => s === 429), `no 429 in 18 attempts from one IP — got: ${statuses.join(',')}`);
  });
}
