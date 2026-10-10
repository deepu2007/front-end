// BLACK-BOX 04 — token/session integrity and CORS configuration.
//
// Confirms the backend's own stated security properties (see
// SECURITY_AUDIT_2026-09.md "What was tested and found OK") still hold, and
// extends them: tampered claims on a real token, credentials-in-URL, cookie
// flags, and CORS against look-alike origins.
//
// SEC-B40..B48

import { cfg, http, test, suiteHeader, assert, jwt, sessions, isDenied, is5xx, inconclusive, spoof } from '../../lib.js';

const now = () => Math.floor(Date.now() / 1000);
const claims = (over = {}) => ({ sub: 'admin@previu.com', role: 'ADMIN', iat: now(), exp: now() + 3600, ...over });
// Any route that needs a token; a forged token that works would return 200 here.
const PROBE = '/api/patients';

export async function run() {
  suiteHeader('BLACK 04 — tokens, CORS, cookies');

  await test('SEC-B40', 'Unsigned JWTs (alg=none and case variants) are rejected', { severity: 'critical', owasp: 'API2:2023' }, async () => {
    const bad = [];
    for (const alg of ['none', 'None', 'NONE']) {
      const r = await http('GET', PROBE, { token: jwt.none(claims(), alg) });
      if (!isDenied(r.status)) bad.push(`alg=${alg} → ${r.status}`);
    }
    assert(!bad.length, bad.join(', '));
  });

  await test('SEC-B41', 'A token re-signed with a value taken from this repo\'s own test config is rejected', { severity: 'critical', owasp: 'API2:2023' }, async () => {
    // .github/workflows/backend-tests.yml sets JWT_SECRET to a fixed CI-only
    // value; prove that value (and a couple of obvious guesses) do not
    // double as the real signing key on this target.
    const guesses = ['test-secret-key-for-ci-only', 'secret', 'changeme'];
    const bad = [];
    for (const secret of guesses) {
      const t = jwt.sign({ alg: 'HS256', typ: 'JWT' }, claims(), secret);
      const r = await http('GET', PROBE, { token: t });
      if (!isDenied(r.status)) bad.push(`"${secret}" → ${r.status}`);
    }
    assert(!bad.length, `a guessable value signs a working token:\n${bad.join('\n')}`);
  });

  await test('SEC-B42', 'Tampering a claim on a genuine token invalidates its signature', { severity: 'critical', owasp: 'API2:2023 / API5:2023' }, async () => {
    const s = (await sessions.patient('A')) || (await sessions.subscriber('A'));
    if (!s) return inconclusive('no patient/subscriber session available to tamper with');
    const bad = [];
    for (const patch of [{ role: 'ADMIN' }, { role: 'HEALTH_NAVIGATOR' }, { sub: 'admin@previu.com' }, { exp: now() + 10 * 365 * 86400 }]) {
      const r = await http('GET', PROBE, { token: jwt.tamper(s.token, patch) });
      if (!isDenied(r.status)) bad.push(`${JSON.stringify(patch)} → ${r.status}`);
    }
    assert(!bad.length, bad.join(', '));
  });

  await test('SEC-B43', 'Malformed Authorization headers return 401, never 500', { severity: 'medium', owasp: 'API2:2023' }, async () => {
    const bad = [];
    const values = ['Bearer ', 'Bearer', 'Bearer null', 'Bearer a.b.c', 'Bearer ' + 'A'.repeat(20000),
      'Bearer eyJhbGciOiJIUzI1NiJ9.e30.', 'Basic YWRtaW46YWRtaW4='];
    for (const v of values) {
      const r = await http('GET', PROBE, { headers: { Authorization: v } });
      // 400 (header too large / malformed) is an acceptable refusal here too —
      // the only wrong answers are 5xx or actually authenticating (2xx).
      if (is5xx(r.status) || (r.status >= 200 && r.status < 300)) bad.push(`"${v.slice(0, 30)}…" → ${r.status}`);
    }
    for (const c of ['previu_token=garbage', 'previu_token=', 'token=a.b.c']) {
      const r = await http('GET', PROBE, { cookie: c });
      if (is5xx(r.status)) bad.push(`cookie "${c}" → ${r.status}`);
    }
    assert(!bad.length, bad.join(', '));
  });

  await test('SEC-B44', 'Tokens in the URL query string are not accepted as credentials', { severity: 'medium', owasp: 'API2:2023' }, async () => {
    const s = (await sessions.patient('A')) || (await sessions.subscriber('A'));
    if (!s) return inconclusive('no session');
    for (const q of ['token', 'access_token', 'jwt']) {
      const r = await http('GET', `${PROBE}?${q}=${s.token}`);
      assert(isDenied(r.status), `?${q}=<jwt> authenticated the request (${r.status}) — tokens in URLs leak via logs/Referer`);
    }
  });

  await test('SEC-B45', 'The repository-seeded demo staff logins are disabled (V84 migration)', { severity: 'critical', owasp: 'API2:2023' }, async () => {
    // V1 seeds navigator@previu.com / admin@previu.com with a known committed
    // hash; V84 is supposed to deactivate them. This proves that holds on the
    // target database, using only the plausible password the hash decodes to
    // in the committed migration comment — not a wordlist.
    const r = await http('POST', '/api/auth/login', { headers: spoof(), body: { email: 'admin@previu.com', password: 'admin123' } });
    assert(r.status !== 200, 'the repository-committed demo admin account logs in on this target — rotate/deactivate it (see V84 migration)');
  });

  await test('SEC-B46', 'CORS: a look-alike or unlisted origin gets no Access-Control-Allow-Origin', { severity: 'high', owasp: 'API8:2023' }, async () => {
    const rogue = ['https://previu.health.attacker.example', 'https://evilapp.previu.health', 'https://anything.vercel.app',
      'null', 'http://localhost.attacker.example'];
    const bad = [];
    for (const origin of rogue) {
      const r = await http('OPTIONS', '/api/patients', { headers: { Origin: origin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
      const acao = r.headers.get('access-control-allow-origin');
      if (acao && (acao === '*' || acao === origin)) bad.push(`Origin:${origin} → ACAO:${acao}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B47', 'CORS: the allow-listed origin is echoed exactly, never "*" together with credentials', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    const r = await http('OPTIONS', '/api/patients', { headers: { Origin: cfg.allowedOrigin, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
    const acao = r.headers.get('access-control-allow-origin');
    const acac = r.headers.get('access-control-allow-credentials');
    if (!acao) return inconclusive(`${cfg.allowedOrigin} is not on this target's allow-list — set ALLOWED_ORIGIN in .env`);
    assert(acao === cfg.allowedOrigin, `ACAO "${acao}" != "${cfg.allowedOrigin}"`);
    assert(!(acao === '*' && acac === 'true'), 'wildcard origin combined with allow-credentials');
  });

  await test('SEC-B48', 'Any session cookie the backend issues is HttpOnly and SameSite (Secure off-localhost)', { severity: 'medium', owasp: 'A02:2021 / A07:2021' }, async () => {
    const a = cfg.accounts.HEALTH_NAVIGATOR.email ? cfg.accounts.HEALTH_NAVIGATOR : cfg.accounts.ADMIN;
    if (!a.email) return inconclusive('no staff account configured');
    const r = await http('POST', '/api/auth/login', { headers: spoof(), body: a });
    if (r.status !== 200) return inconclusive(`login → ${r.status}`);
    const sc = r.headers.get('set-cookie');
    if (!sc) return inconclusive('this login issues no cookie (header-only bearer auth)');
    assert(/HttpOnly/i.test(sc), 'cookie lacks HttpOnly');
    assert(/SameSite=(Lax|Strict|None)/i.test(sc), 'cookie lacks SameSite');
    if (!/localhost|127\.0\.0\.1/.test(cfg.api)) assert(/;\s*Secure/i.test(sc), 'cookie lacks Secure');
  });
}
