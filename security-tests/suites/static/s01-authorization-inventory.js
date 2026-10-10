// STATIC 01 — "every id-bearing controller method has an ownership check"
// inventory. No running server needed. This is the regression net the Sept
// 2026 audit's systemic recommendation asked for: a new @PathVariable UUID
// patientId/id controller method with no @PreAuthorize and no obvious
// staff-only role check is exactly the shape of the IDOR bug fixed in PR #144.
//
// Heuristic, not a parser — flags methods for human review rather than
// asserting correctness, since "no annotation" is sometimes fine (public
// endpoints, endpoints secured purely via SecurityConfig path matchers for a
// collection with no per-row ownership concept). Review flagged ones by hand.
//
// SEC-S01

import { test, suiteHeader, assert, cfg } from '../../lib.js';
import { readFileSync } from 'fs';
import { resolve } from 'path';

function listJavaFiles(dir) {
  const out = [];
  const { readdirSync, statSync } = require('fs');
  (function walk(d) {
    for (const entry of readdirSync(d)) {
      const p = resolve(d, entry);
      const st = statSync(p);
      if (st.isDirectory()) { if (!/target|node_modules|\.git/.test(entry)) walk(p); }
      else if (entry.endsWith('Controller.java')) out.push(p);
    }
  })(dir);
  return out;
}
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

// Matches the whole contiguous annotation cluster above a `public` method
// declaration (order-independent — @PreAuthorize can precede OR follow the
// @XxxMapping annotation in this codebase) plus its parameter list, so the
// authorization check is found regardless of annotation order.
const METHOD_RE = /((?:^[ \t]*@\w[\w.()"'=,\s]*\n)+)[ \t]*public\s+[\w<>,.\[\]\s]+\s+\w+\s*\(([^{]*?)\)(?:\s*throws\s+[\w,\s.]+)?\s*\{/gm;

export async function run() {
  suiteHeader('STATIC 01 — controller authorization inventory');
  const dir = resolve(cfg.backendDir, 'src/main/java/com/healthplatform');
  let files;
  try { files = listJavaFiles(dir); } catch (e) { console.log(`  (skipped — backend source not found at ${dir}: ${e.message})`); return; }

  const flagged = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    const classHasPreAuth = /@PreAuthorize/.test(src.split(/class\s+\w+/)[0] || '');
    let m;
    METHOD_RE.lastIndex = 0;
    while ((m = METHOD_RE.exec(src))) {
      const [, annosBlock, params] = m;
      // Only look at @XxxMapping-annotated methods (i.e. actual endpoints).
      if (!/@(Get|Post|Put|Patch|Delete)Mapping/.test(annosBlock)) continue;
      const hasIdParam = /@PathVariable[^,)]*\b(id|patientId|subscriberId|orderId|navigatorId|doctorId)\b/i.test(params);
      if (!hasIdParam) continue;
      const hasMethodPreAuth = /@PreAuthorize/.test(annosBlock);
      const hasRoleCheck = /hasRole|hasAnyRole/.test(annosBlock);
      if (!hasMethodPreAuth && !hasRoleCheck && !classHasPreAuth) {
        const line = src.slice(0, m.index).split('\n').length;
        flagged.push(`${file.replace(cfg.backendDir + '/', '')}:${line}`);
      }
    }
  }

  await test('SEC-S01', `Every id-path controller method has a visible @PreAuthorize/role check (heuristic scan, ${files.length} controllers)`, { severity: 'high', owasp: 'API1:2023 / API5:2023' }, async () => {
    assert(!flagged.length, `${flagged.length} method(s) take an id path/param with no visible ownership check — review by hand (may be intentionally public, or secured only via SecurityConfig path matchers):\n${flagged.join('\n')}`);
  });
}
