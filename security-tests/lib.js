// security-tests/lib.js
// Shared scaffold for the Previu black-box / grey-box security suite.
//
// Plain Node 18+ (built-in fetch/crypto). No npm install. Never mutates real
// data unless a test is explicitly marked `mutating` AND ALLOW_MUTATING=1.
//
// Exports: cfg, http, test, skip, inconclusive, assert, sessions, jwt, openapi,
//          finish, suiteHeader, UUID helpers.

import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __dir = dirname(fileURLToPath(import.meta.url));

// ── .env ──────────────────────────────────────────────────────────────────────
const envPath = resolve(__dir, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0 && process.env[t.slice(0, i)] === undefined) process.env[t.slice(0, i)] = t.slice(i + 1);
  }
}
const env = (k, d = '') => (process.env[k] ?? d).trim();

export const cfg = {
  api: env('API_URL').replace(/\/+$/, ''),            // origin, NO /api suffix
  frontend: env('FRONTEND_URL').replace(/\/+$/, ''),
  // No backendDir — the suites that read PreviuAgenticPlatform's source moved
  // into that repo itself (security-checks/, see PreviuAgenticPlatform#260).
  // This repo's static checks only ever need their own source now.
  frontendDir: resolve(__dir, env('FRONTEND_DIR', resolve(__dir, '..'))),
  allowedOrigin: env('ALLOWED_ORIGIN', 'http://localhost:3000'),
  allowMutating: env('ALLOW_MUTATING') === '1',
  allowProd: env('ALLOW_PROD') === '1',
  rateLimitTests: env('RATE_LIMIT_TESTS', '1') === '1',
  llmTests: env('LLM_TESTS') === '1',
  webhookSecret: env('THYROCARE_WEBHOOK_SECRET'),    // only used to prove the *valid* path still works
  accounts: {
    ADMIN:            { email: env('ADMIN_EMAIL'),     password: env('ADMIN_PASSWORD') },
    HEALTH_NAVIGATOR: { email: env('NAVIGATOR_EMAIL'), password: env('NAVIGATOR_PASSWORD') },
    DOCTOR:           { email: env('DOCTOR_EMAIL'),    password: env('DOCTOR_PASSWORD') },
    SUPPORT_STAFF:    { email: env('SUPPORT_EMAIL'),   password: env('SUPPORT_PASSWORD') },
  },
  patients: {
    A: { phone: env('PATIENT_A_PHONE'), password: env('PATIENT_A_PASSWORD') },
    B: { phone: env('PATIENT_B_PHONE'), password: env('PATIENT_B_PASSWORD') },
  },
};

// Refuse to point an *active* attack suite at production by accident.
//
// Deliberately NOT a generic '-production.' / 'up.railway.app' substring
// match: per the DPDP gap-assessment proposal, Railway only ever hosts QA/
// staging — real production is on AWS, Mumbai, reached only via the two
// custom domains below. A Railway service can be (and is) named
// "...-production..." without being production; a substring match on that
// would wrongly refuse the one environment this suite is actually meant to
// run against. Confirmed with the team before relying on this distinction —
// see security-tests/README.md.
const PROD_HINTS = ['app.previu.health', 'api.previu.health'];
// Exported so any test can ask "is this actually real production", using the
// SAME real-hostname list guardTarget() itself relies on — rather than each
// test guessing from the hostname's spelling (e.g. assuming "qa"/"uat" must
// appear in it, which this environment's Railway hostname disproves).
export const isRealProdHost = () => PROD_HINTS.some(h => cfg.api.includes(h));
export function guardTarget() {
  if (!cfg.api) {
    console.error('API_URL is required (origin only, e.g. http://localhost:8080). Copy security-tests/.env.example to .env.');
    process.exit(2);
  }
  const looksProd = PROD_HINTS.some(h => cfg.api.includes(h));
  if (looksProd && !cfg.allowProd) {
    console.error(`Refusing to run active security tests against what looks like production (${cfg.api}).\n` +
      'These suites brute-force logins, forge tokens and fuzz inputs. Use local/QA/UAT, or set ALLOW_PROD=1 if you really mean it.');
    process.exit(2);
  }
}

// ── HTTP ──────────────────────────────────────────────────────────────────────
// Deliberately NO retries/backoff (unlike tests/lib.js): a security test must see
// the first answer, and retrying would mask rate-limit and error behaviour.
export async function http(method, path, opts = {}) {
  const { token, body, headers = {}, cookie, form, timeout = 20_000, base = cfg.api, rawBody, redirect = 'manual' } = opts;
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (cookie) h.Cookie = cookie;
  let payload;
  if (form) payload = form;
  else if (rawBody !== undefined) payload = rawBody;
  else if (body !== undefined) { payload = JSON.stringify(body); if (!h['Content-Type']) h['Content-Type'] = 'application/json'; }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  const t0 = Date.now();
  try {
    const res = await fetch(path.startsWith('http') ? path : `${base}${path}`, { method, headers: h, body: payload, signal: ctl.signal, redirect });
    const text = await res.text().catch(() => '');
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, headers: res.headers, text, json, ms: Date.now() - t0 };
  } catch (e) {
    return { status: 0, headers: new Headers(), text: '', json: null, ms: Date.now() - t0, error: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally { clearTimeout(timer); }
}

export const isDenied = s => s === 401 || s === 403;          // authn/authz refusal
export const isNoLeak = s => s === 401 || s === 403 || s === 404; // refusal OR "not found" (does not confirm existence)
export const is2xx = s => s >= 200 && s < 300;
export const is5xx = s => s >= 500 || s === 0;

// ── Tiny framework ────────────────────────────────────────────────────────────
export const results = [];
let currentSuite = '';
export function suiteHeader(name) {
  currentSuite = name;
  console.log(`\n\x1b[1m${name}\x1b[0m`);
}
class Inconclusive extends Error {}
export const inconclusive = msg => { throw new Inconclusive(msg); };
export function assert(cond, msg) { if (!cond) throw new Error(msg); }

/**
 * test(id, title, meta, fn)
 *   meta.severity  critical|high|medium|low|info
 *   meta.owasp     e.g. 'API1:2023'
 *   meta.known     string — a finding already open in SECURITY_AUDIT. A failure is
 *                  reported as KNOWN (does not fail the run); a pass is reported
 *                  as FIXED so the audit entry can be closed.
 *   meta.mutating  needs ALLOW_MUTATING=1 (writes data on the target)
 */
export async function test(id, title, meta, fn) {
  if (typeof meta === 'function') { fn = meta; meta = {}; }
  const row = { id, title, suite: currentSuite, severity: meta.severity || 'medium', owasp: meta.owasp || '', known: meta.known || '' };
  if (meta.mutating && !cfg.allowMutating) {
    return record({ ...row, result: 'SKIP', note: 'mutating test — set ALLOW_MUTATING=1 (QA/local only)' });
  }
  const t0 = Date.now();
  try {
    await fn();
    record({ ...row, result: meta.known ? 'FIXED' : 'PASS', ms: Date.now() - t0 });
  } catch (e) {
    if (e instanceof Inconclusive) return record({ ...row, result: 'INCONCLUSIVE', note: e.message, ms: Date.now() - t0 });
    record({ ...row, result: meta.known ? 'KNOWN' : 'FAIL', note: e.message, ms: Date.now() - t0 });
  }
}
export const skip = (id, title, reason) => record({ id, title, suite: currentSuite, result: 'SKIP', note: reason, severity: 'info', owasp: '', known: '' });

const COLORS = { PASS: '32', FAIL: '31', KNOWN: '33', FIXED: '36', SKIP: '90', INCONCLUSIVE: '35' };
const ICONS  = { PASS: '✔', FAIL: '✖', KNOWN: '◆', FIXED: '★', SKIP: '–', INCONCLUSIVE: '?' };
function record(r) {
  results.push(r);
  const c = COLORS[r.result];
  const sev = r.result === 'FAIL' ? ` [${r.severity.toUpperCase()}]` : '';
  console.log(`\x1b[${c}m${ICONS[r.result]}\x1b[0m  ${r.id.padEnd(9)} ${r.title}${sev}`);
  if (r.note && r.result !== 'PASS') console.log(`\x1b[${c}m     → ${String(r.note).split('\n').join('\n       ')}\x1b[0m`);
  if (r.result === 'FIXED') console.log(`\x1b[36m     → known issue (${r.known}) now PASSES — close it in the audit doc\x1b[0m`);
}

// Harness logins use a throwaway X-Forwarded-For so repeated local runs don't
// exhaust the per-IP login limiter. (Whether the server *should* honour that
// header is itself tested — see SEC-B43.)
const spoof = () => ({ 'X-Forwarded-For': `198.51.100.${crypto.randomInt(1, 250)}` });
export { spoof };

// ── Sessions (cached logins) ──────────────────────────────────────────────────
const cache = new Map();
const once = (k, fn) => { if (!cache.has(k)) cache.set(k, fn().catch(() => null)); return cache.get(k); };

export const sessions = {
  /** role ∈ ADMIN | HEALTH_NAVIGATOR | DOCTOR | SUPPORT_STAFF. null when not configured / login fails. */
  staff: role => once(`staff:${role}`, async () => {
    const a = cfg.accounts[role];
    if (!a?.email || !a?.password) return null;
    const r = await http('POST', '/api/auth/login', { headers: spoof(), body: { email: a.email, password: a.password } });
    if (r.status !== 200 || !r.json?.token) return null;
    return { role: r.json.role || role, token: r.json.token, email: a.email };
  }),
  /** which ∈ 'A' | 'B' */
  patient: which => once(`patient:${which}`, async () => {
    const a = cfg.patients[which];
    if (!a?.phone || !a?.password) return null;
    const r = await http('POST', '/api/patient-auth/login', { headers: spoof(), body: { phone: a.phone, password: a.password } });
    if (r.status !== 200 || !r.json?.token) return null;
    return { role: 'PATIENT', token: r.json.token, patientId: r.json.patientId, phone: a.phone };
  }),
  /** Self-registers a throwaway subscriber — needs no seed data. */
  subscriber: tag => once(`sub:${tag}`, async () => {
    const email = `sec-${tag}+${Date.now()}.${crypto.randomInt(1e6)}@test.previu.health`;
    const password = 'SecTest-Pass-1234!';
    const r = await http('POST', '/api/subscriber-auth/register', {
      headers: spoof(), body: { firstName: 'Sec', lastName: `Test${tag}`, email, password, country: 'AE', programCategory: 'GUARDIAN_DUBAI' },
    });
    if (r.status !== 200 || !r.json?.token) return null;
    return { role: 'SUBSCRIBER', token: r.json.token, subscriberId: r.json.subscriberId, email, password };
  }),
};

export async function allSessions() {
  const out = {};
  for (const role of Object.keys(cfg.accounts)) out[role] = await sessions.staff(role);
  out.PATIENT_A = await sessions.patient('A');
  out.PATIENT_B = await sessions.patient('B');
  out.SUBSCRIBER_A = await sessions.subscriber('A');
  out.SUBSCRIBER_B = await sessions.subscriber('B');
  return out;
}

// ── JWT helpers (for forgery tests) ───────────────────────────────────────────
const b64u = b => Buffer.from(b).toString('base64url');
export const jwt = {
  decode(token) {
    const [h, p] = token.split('.');
    return { header: JSON.parse(Buffer.from(h, 'base64url')), payload: JSON.parse(Buffer.from(p, 'base64url')) };
  },
  sign(header, payload, secret) {
    const data = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
    const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
    return `${data}.${sig}`;
  },
  none(payload, alg = 'none') { return `${b64u(JSON.stringify({ alg, typ: 'JWT' }))}.${b64u(JSON.stringify(payload))}.`; },
  /** Same signature, altered payload. */
  tamper(token, patch) {
    const [h, p, s] = token.split('.');
    const payload = { ...JSON.parse(Buffer.from(p, 'base64url')), ...patch };
    return `${h}.${b64u(JSON.stringify(payload))}.${s}`;
  },
};

// ── OpenAPI discovery ─────────────────────────────────────────────────────────
// QA/local expose /v3/api-docs (prod does not, by design). The sweep tests are
// driven from it so a newly added endpoint is automatically covered.
export async function openapi() {
  return once('openapi', async () => {
    const r = await http('GET', '/v3/api-docs');
    if (r.status !== 200 || !r.json?.paths) return null;
    const ops = [];
    for (const [path, item] of Object.entries(r.json.paths)) {
      for (const m of ['get', 'post', 'put', 'patch', 'delete']) {
        if (!item[m]) continue;
        ops.push({ method: m.toUpperCase(), path, params: [...path.matchAll(/\{([^}]+)\}/g)].map(x => x[1]), op: item[m] });
      }
    }
    return ops;
  });
}
export const uuid = () => crypto.randomUUID();
export function fillPath(path, values = {}) {
  return path.replace(/\{([^}]+)\}/g, (_, name) => values[name] ?? uuid());
}

// ── Output ────────────────────────────────────────────────────────────────────
export function finish() {
  const n = r => results.filter(x => x.result === r).length;
  const failed = results.filter(x => x.result === 'FAIL');
  console.log('\n' + '─'.repeat(72));
  console.log(`${n('PASS')} passed · \x1b[31m${n('FAIL')} FAILED\x1b[0m · ${n('KNOWN')} known-open · ${n('FIXED')} newly-fixed · ${n('INCONCLUSIVE')} inconclusive · ${n('SKIP')} skipped`);
  if (failed.length) {
    console.log('\nFailures by severity:');
    for (const sev of ['critical', 'high', 'medium', 'low', 'info']) {
      for (const f of failed.filter(x => x.severity === sev)) console.log(`  [${sev.toUpperCase()}] ${f.id} ${f.title}${f.owasp ? ` (${f.owasp})` : ''}`);
    }
  }
  const dir = resolve(__dir, 'reports');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeFileSync(resolve(dir, `security-${stamp}.json`), JSON.stringify({ target: cfg.api, at: new Date().toISOString(), results }, null, 2));
  const md = ['# Previu security test run', '', `Target: \`${cfg.api}\` · ${new Date().toISOString()}`, '',
    '| Result | ID | Severity | OWASP | Test | Note |', '|---|---|---|---|---|---|',
    ...results.map(r => `| ${r.result} | ${r.id} | ${r.severity} | ${r.owasp} | ${r.title} | ${(r.note || '').replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`)].join('\n');
  writeFileSync(resolve(dir, `security-${stamp}.md`), md);
  console.log(`\nReport: security-tests/reports/security-${stamp}.{json,md}`);
  return failed.length ? 1 : 0;
}
