// STATIC 03 — frontend-specific static checks: security headers config,
// JWT storage location (audit #9), dependency vulnerabilities (audit #10),
// and a couple of common frontend mistakes CI doesn't already check.
//
// SEC-S10..S14

import { test, suiteHeader, assert, cfg } from '../../lib.js';
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { resolve } from 'path';
import { execSync } from 'child_process';

const SKIP_DIRS = /^(node_modules|build|dist|coverage|\.git|playwright-report|e2e\/\.auth)$/;
function walk(dir, cb) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.test(entry)) continue;
    const p = resolve(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, cb);
    else cb(p);
  }
}

export async function run() {
  suiteHeader('STATIC 03 — frontend code checks');
  const root = cfg.frontendDir;
  if (!existsSync(root)) { console.log(`  (skipped — frontend not found at ${root})`); return; }

  await test('SEC-S10', 'vercel.json declares CSP, HSTS, X-Frame-Options and Permissions-Policy on every route (audit #8)', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    const path = resolve(root, 'vercel.json');
    assert(existsSync(path), 'vercel.json not found');
    const cfgJson = JSON.parse(readFileSync(path, 'utf8'));
    const global = (cfgJson.headers || []).find(h => h.source === '/(.*)');
    assert(global, 'no global header rule (source: "/(.*)") in vercel.json');
    const keys = global.headers.map(h => h.key);
    for (const required of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Content-Security-Policy', 'Permissions-Policy']) {
      assert(keys.includes(required), `missing header: ${required}`);
    }
    const csp = global.headers.find(h => h.key === 'Content-Security-Policy')?.value || '';
    assert(!/script-src[^;]*'unsafe-inline'/.test(csp), "CSP script-src allows 'unsafe-inline'");
    assert(/frame-ancestors 'none'/.test(csp), 'CSP missing frame-ancestors \'none\' (clickjacking)');
    assert(/object-src 'none'/.test(csp), "CSP missing object-src 'none'");
  });

  await test('SEC-S11', 'The auth token is not written to localStorage/sessionStorage (audit #9 — XSS → full token theft)', {
    severity: 'medium', owasp: 'API2:2023',
    known: 'SECURITY_AUDIT_2026-09.md #9 — "JWT stored in localStorage" — open, no target date set.',
  }, async () => {
    const hits = [];
    walk(resolve(root, 'src'), file => {
      if (!/\.(js|jsx|ts|tsx)$/.test(file)) return;
      const text = readFileSync(file, 'utf8');
      if (/(localStorage|sessionStorage)\.setItem\(\s*['"][\w-]*(token|jwt)[\w-]*['"]/i.test(text)) hits.push(file.replace(root, ''));
    });
    assert(!hits.length, `token written to Web Storage in: ${hits.join(', ')}`);
  });

  await test('SEC-S12', 'No dangerouslySetInnerHTML renders unsanitized external/user content', { severity: 'high', owasp: 'A03:2021 — XSS' }, async () => {
    const hits = [];
    walk(resolve(root, 'src'), file => {
      if (!/\.(js|jsx|ts|tsx)$/.test(file)) return;
      const text = readFileSync(file, 'utf8');
      if (/dangerouslySetInnerHTML/.test(text) && !/DOMPurify|sanitize/i.test(text)) hits.push(file.replace(root, ''));
    });
    assert(!hits.length, `dangerouslySetInnerHTML with no visible sanitization: ${hits.join(', ')}`);
  });

  await test('SEC-S13', 'npm audit: no CRITICAL vulnerabilities in the dependency tree (audit #10)', {
    severity: 'high', owasp: 'A06:2021',
    known: 'SECURITY_AUDIT_2026-09.md #10 — "48 npm vulnerabilities (2 critical, 23 high)" — open.',
  }, async () => {
    let out;
    try { out = execSync('npm audit --json', { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); }
    catch (e) { out = e.stdout; } // npm audit exits non-zero when vulns exist
    const data = JSON.parse(out);
    const v = data.metadata?.vulnerabilities || {};
    assert(!v.critical, `${v.critical} CRITICAL, ${v.high} high, ${v.moderate} moderate npm vulnerabilities — run \`npm audit\` for detail`);
  });

  await test('SEC-S14', 'No source map exposes original source in the production build output (if a build/ dir is present)', { severity: 'low', owasp: 'API8:2023' }, async () => {
    const buildDir = resolve(root, 'build');
    if (!existsSync(buildDir)) return; // no build artifact to check — fine, CI builds separately
    let found = false;
    walk(buildDir, file => { if (file.endsWith('.js.map')) found = true; });
    assert(!found, 'production build/ contains .js.map files — GENERATE_SOURCEMAP=false is expected for a prod build');
  });
}
