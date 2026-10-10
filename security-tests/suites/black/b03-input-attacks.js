// BLACK-BOX 03 — injection and malformed-input attacks against every
// unauthenticated entry point (login, OTP, registration, magic-link tokens).
//
// Pass criteria are deliberately behavioural, not signature-based:
//   • never a 5xx (an unhandled exception = unvalidated input reached code)
//   • never a database / framework error string in the body
//   • no time-based side channel (pg_sleep payloads must not slow the reply)
//   • nothing is reflected back as HTML
//
// SEC-B30..B37

import { cfg, http, test, suiteHeader, assert, is5xx, spoof } from '../../lib.js';

const DB_ERR = /(PSQLException|org\.postgresql|syntax error at or near|unterminated quoted|SQLSyntaxError|SQLGrammar|ERROR:\s+(column|relation|syntax)|JDBC|Hibernate|could not execute (statement|query)|unexpected token|JsonParseException|com\.fasterxml|java\.lang\.)/i;

const SQLI = [
  `' OR '1'='1`, `' OR 1=1--`, `admin'--`, `'; DROP TABLE patients;--`, `' UNION SELECT NULL,NULL,NULL--`,
  `1; SELECT pg_sleep(4)--`, `'||(SELECT pg_sleep(4))||'`, `\\'; SELECT 1--`, `" OR ""="`, `%27%20OR%201%3D1--`,
];
const XSS = [`<script>alert(1)</script>`, `"><img src=x onerror=alert(1)>`, `javascript:alert(1)`, `{{1337*3}}`, `\${1337*3}`, `<svg/onload=alert(1)>`];
const TRAVERSAL = [`../../../../etc/passwd`, `..%2f..%2f..%2fetc%2fpasswd`, `%00`, `....//....//etc/passwd`, `/etc/passwd%00.png`];
const WEIRD = ['', ' ', 'A'.repeat(5000), '𝕏'.repeat(200), '\u0000', '\r\nX-Injected: 1', '٠١٢٣٤٥', '🔥'.repeat(500), 'null', 'undefined', '-1', '9'.repeat(400)];

// `writes: true` entry points can create real rows when a payload happens to be
// valid, so they only run with ALLOW_MUTATING=1 (QA/local).
const ALL_ENTRYPOINTS = [
  { name: 'staff login',        path: '/api/auth/login',               body: v => ({ email: v, password: v }) },
  { name: 'patient login',      path: '/api/patient-auth/login',       body: v => ({ phone: v, password: v }) },
  { name: 'patient send-otp',   path: '/api/patient-auth/send-otp',    body: v => ({ phone: v }) },
  { name: 'patient verify-otp', path: '/api/patient-auth/verify-otp',  body: v => ({ phone: v, otp: v }) },
  { name: 'subscriber login',   path: '/api/subscriber-auth/login',    body: v => ({ email: v, password: v }) },
  { name: 'subscriber register',path: '/api/subscriber-auth/register', body: v => ({ firstName: v, lastName: v, email: v, password: v, country: v, programCategory: v }), writes: true },
  { name: 'patient register',   path: '/api/public/patients',          body: v => ({ patient: { firstName: v, lastName: v, phone: v, email: v, gender: v, dateOfBirth: v }, consentGiven: true }), writes: true },
];
const ENTRYPOINTS = ALL_ENTRYPOINTS.filter(e => !e.writes || cfg.allowMutating);

async function fire(ep, value) {
  // A fresh spoofed IP per request keeps the rate limiter out of the way so we
  // test the INPUT handling, not the throttle.
  return http('POST', ep.path, { headers: spoof(), body: ep.body(value), timeout: 15_000 });
}

export async function run() {
  suiteHeader('BLACK 03 — injection & malformed input on public entry points');

  await test('SEC-B30', 'SQL-injection payloads never cause 5xx or DB errors', { severity: 'critical', owasp: 'A03:2021 Injection' }, async () => {
    const bad = [];
    for (const ep of ENTRYPOINTS) for (const p of SQLI.filter(x => !/pg_sleep/.test(x))) {
      const r = await fire(ep, p);
      if (is5xx(r.status) || DB_ERR.test(r.text)) bad.push(`${ep.name} ← ${p} → ${r.status} ${r.text.slice(0, 90)}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B31', 'Time-based SQLi (pg_sleep) does not delay responses', { severity: 'critical', owasp: 'A03:2021 Injection' }, async () => {
    const slow = [];
    for (const ep of ENTRYPOINTS) {
      const base = (await fire(ep, 'baseline')).ms;
      for (const p of SQLI.filter(x => /pg_sleep/.test(x))) {
        const r = await fire(ep, p);
        if (r.ms - base > 3000) slow.push(`${ep.name} ← ${p}: ${base}ms → ${r.ms}ms`);
      }
    }
    assert(!slow.length, `possible blind SQLi:\n${slow.join('\n')}`);
  });

  await test('SEC-B32', 'XSS / template-injection payloads are not reflected as executable HTML', { severity: 'high', owasp: 'A03:2021 Injection' }, async () => {
    const bad = [];
    for (const ep of ENTRYPOINTS) for (const p of XSS) {
      const r = await fire(ep, p);
      const ct = r.headers.get('content-type') || '';
      if (/html/i.test(ct) && r.text.includes(p)) bad.push(`${ep.name} reflects ${p} as ${ct}`);
      if (/1337\*3/.test(p) && /(^|[^0-9])4011([^0-9]|$)/.test(r.text)) bad.push(`${ep.name} evaluated template ${p}`);
      if (is5xx(r.status)) bad.push(`${ep.name} ← ${p} → ${r.status}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B33', 'Path-traversal / null-byte payloads in path variables are refused cleanly', { severity: 'high', owasp: 'A01:2021' }, async () => {
    const bad = [];
    const targets = ['/api/guardian/summary/', '/api/public/invites/', '/api/patients/', '/webhook/thyrocare/'];
    for (const t of targets) for (const p of TRAVERSAL) {
      const r = await http('GET', t + encodeURI(p).replace(/%25/g, '%'), { headers: spoof() });
      if (is5xx(r.status) || /root:.*:0:0:|\[boot loader\]/.test(r.text) || DB_ERR.test(r.text)) bad.push(`GET ${t}${p} → ${r.status} ${r.text.slice(0, 80)}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B34', 'Odd values (empty, 5k chars, unicode, control chars, huge numbers) never 5xx', { severity: 'medium', owasp: 'API4:2023' }, async () => {
    const bad = [];
    for (const ep of ENTRYPOINTS) for (const v of WEIRD) {
      const r = await fire(ep, v);
      if (is5xx(r.status)) bad.push(`${ep.name} ← ${JSON.stringify(v).slice(0, 30)}… → ${r.status}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B35', 'Type confusion (array/object/number/null for strings) yields 4xx, not 5xx', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    const bad = [];
    const confusions = [['x'], { $ne: null }, 12345, null, true, { a: { b: { c: 1 } } }, [[[[[]]]]]];
    for (const ep of ENTRYPOINTS) for (const c of confusions) {
      const r = await fire(ep, c);
      if (is5xx(r.status)) bad.push(`${ep.name} ← ${JSON.stringify(c)} → ${r.status}`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B36', 'Malformed bodies / wrong content-types / XXE are rejected with 4xx and no internals', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    const bad = [];
    const cases = [
      ['broken json',   { 'Content-Type': 'application/json' }, '{"email": '],
      ['empty body',    { 'Content-Type': 'application/json' }, ''],
      ['xml (XXE)',     { 'Content-Type': 'application/xml' }, '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]><x>&e;</x>'],
      ['form-encoded',  { 'Content-Type': 'application/x-www-form-urlencoded' }, 'email=a&password=b'],
      ['text/plain',    { 'Content-Type': 'text/plain' }, 'hello'],
      ['deep nesting',  { 'Content-Type': 'application/json' }, '['.repeat(5000) + ']'.repeat(5000)],
      ['dup keys',      { 'Content-Type': 'application/json' }, '{"email":"a","email":"b","password":"x","password":"y"}'],
    ];
    for (const ep of ENTRYPOINTS.filter(e => !e.writes)) for (const [name, headers, rawBody] of cases) {
      const r = await http('POST', ep.path, { headers: { ...headers, ...spoof() }, rawBody });
      if (is5xx(r.status)) bad.push(`${ep.name} / ${name} → ${r.status}`);
      else if (r.status >= 200 && r.status < 300) bad.push(`${ep.name} / ${name} → ${r.status} (accepted)`);
      if (/root:.*:0:0:/.test(r.text) || DB_ERR.test(r.text)) bad.push(`${ep.name} / ${name} leaked internals`);
    }
    assert(!bad.length, bad.join('\n'));
  });

  await test('SEC-B37', 'Oversized request bodies are refused (no unbounded buffering)', { severity: 'medium', owasp: 'API4:2023' }, async () => {
    const big = JSON.stringify({ email: 'a@b.c', password: 'x'.repeat(12 * 1024 * 1024) });
    const r = await http('POST', '/api/auth/login', { headers: { ...spoof(), 'Content-Type': 'application/json' }, rawBody: big, timeout: 30_000 });
    assert([400, 401, 408, 413, 414, 422].includes(r.status) || r.status === 0,
      `12 MB login body answered ${r.status} — expected a size limit (413/400); the app is buffering and processing it`);
  });
}
