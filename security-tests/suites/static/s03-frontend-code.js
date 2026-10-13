// STATIC 03 — frontend-specific static checks: security headers config,
// JWT storage location (audit #9), dependency vulnerabilities (audit #10),
// and a couple of common frontend mistakes CI doesn't already check.
//
// SEC-S10..S16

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

  await test('SEC-S15', 'Versioned third-party CDN scripts (pdf.js) are loaded with Subresource Integrity', { severity: 'medium', owasp: 'A08:2021 — Software and Data Integrity Failures' }, async () => {
    // Deliberately NOT checking js.stripe.com or checkout.razorpay.com here:
    // both vendors explicitly ask integrators not to pin them with SRI — their
    // script content rotates live (fraud detection / compliance updates), so
    // an integrity hash would break payments the next time either vendor ships
    // an update with no warning. SRI only makes sense for a FIXED, versioned
    // asset, which is exactly what the pdf.js CDN load is
    // (cdnjs.cloudflare.com/.../pdf.js/3.11.174/...) and what the other two are not.
    const hits = [];
    walk(resolve(root, 'src'), file => {
      if (!/\.(js|jsx|ts|tsx)$/.test(file)) return;
      const text = readFileSync(file, 'utf8');
      // Find each `script.src = 'https://cdnjs.cloudflare.com/...'` assignment
      // and check whether `.integrity` / `.crossOrigin` are set on the same
      // script object anywhere in the same function-ish neighborhood (a loose
      // window, not a full AST parse — good enough to catch "never set at all").
      const re = /script\.src\s*=\s*['"]https:\/\/cdnjs\.cloudflare\.com\/[^'"]+['"];?/g;
      let m;
      while ((m = re.exec(text))) {
        const windowText = text.slice(Math.max(0, m.index - 400), m.index + 400);
        if (!/\.integrity\s*=/.test(windowText) || !/\.crossOrigin\s*=/.test(windowText)) {
          hits.push(`${file.replace(root, '')} (around "${m[0].slice(0, 70)}...")`);
        }
      }
    });
    assert(!hits.length, `cdnjs.cloudflare.com script injected without integrity+crossOrigin set nearby:\n${hits.join('\n')}`);
  });

  await test('SEC-S17', 'pdf.js is bundled with the app: no cdnjs.cloudflare.com in src/ or in the CSP', { severity: 'medium', owasp: 'A08:2021 — Software and Data Integrity Failures' }, async () => {
    // pdf.js used to be injected from cdnjs at runtime, which needed cdnjs allowed in the CSP for BOTH
    // script-src and worker-src (and SRI that was never set). It now ships from our own origin via the
    // `pdfjs-dist` dependency (see src/utils/pdfText.js), so any cdnjs reference is a regression.
    const hits = [];
    walk(resolve(root, 'src'), file => {
      if (!/\.(js|jsx|ts|tsx)$/.test(file)) return;
      if (/cdnjs\.cloudflare\.com/.test(readFileSync(file, 'utf8'))) hits.push(file.replace(root, ''));
    });
    const vercel = resolve(root, 'vercel.json');
    if (existsSync(vercel) && /cdnjs\.cloudflare\.com/.test(readFileSync(vercel, 'utf8'))) hits.push('/vercel.json (CSP)');
    assert(!hits.length, `cdnjs.cloudflare.com is referenced again — pdf.js must stay self-hosted:\n${hits.join('\n')}`);
  });

  // Routes whose BACKEND counterpart SecurityConfig restricts to ADMIN/
  // HEALTH_NAVIGATOR only (see PreviuAgenticPlatform's SecurityConfig.java /
  // NavigatorController.getAllNavigators) — so the frontend route rendering
  // for ANY authenticated staff member, not just those roles, is a client-side
  // privileged-UI gap: a DOCTOR or SUPPORT_STAFF account can navigate there
  // directly and see the page shell, even though the data calls it makes will
  // themselves 403 (the backend is the real, enforced boundary — this is a
  // defense-in-depth/UX gap on top of that, not a data breach by itself).
  const STAFF_ADMIN_ONLY_FRONTEND_ROUTES = ['/organizations', '/organizations/:id', '/patients/import', '/users'];

  await test('SEC-S16', 'Admin/navigator-only pages are gated by role on the client, not just "any staff member logged in"', { severity: 'medium', owasp: 'A01:2021 — Broken Access Control' }, async () => {
    const path = resolve(root, 'src/App.js');
    if (!existsSync(path)) return;
    const text = readFileSync(path, 'utf8');
    const ungated = [];
    for (const routePath of STAFF_ADMIN_ONLY_FRONTEND_ROUTES) {
      const re = new RegExp(`<Route\\s+path="${routePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*element=\\{([^}]*)\\}`);
        const m = text.match(re);
      if (!m) continue; // route not found — nothing to check (may have been removed/renamed)
      const element = m[1];
      // Looking for ANY role-aware wrapper, not a specific named one — this
      // intentionally doesn't assume a component name, since none exists yet.
      const looksRoleGated = /allowedRoles|requireRole|RoleRoute|AdminRoute|role\s*===|roles\.includes/.test(element);
      if (!looksRoleGated) ungated.push(routePath);
    }
    assert(!ungated.length,
      `these admin/navigator-only routes render for ANY authenticated staff role (PrivateRoute has no role check): ${ungated.join(', ')}. ` +
      `Backend still enforces the underlying API calls (confirmed by g01's role matrix) — this is a client-side defense-in-depth gap, not a live data leak.`);
  });
}
