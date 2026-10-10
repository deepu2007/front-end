// STATIC 02 — committed secrets and risky config, backend + frontend repos.
// No running server needed. Covers audit findings #5 (committed secrets),
// #12 (framework version), #13 (Flyway flags) as a standing regression check.
//
// SEC-S02..S05

import { test, suiteHeader, assert, cfg } from '../../lib.js';
import { readFileSync, existsSync, readdirSync, statSync } from 'fs';
import { resolve, extname } from 'path';
import { execSync } from 'child_process';

const SECRET_PATTERNS = [
  [/sk-ant-api\d{2}-[A-Za-z0-9_-]{20,}/, 'Anthropic API key'],
  [/AKIA[0-9A-Z]{16}/, 'AWS access key id'],
  [/-----BEGIN (RSA|EC|DSA|OPENSSH|PRIVATE) KEY-----/, 'private key'],
  // rzp_live_ is a real Razorpay key id and worth flagging if committed; rzp_test_
  // is excluded — Razorpay key IDs (not secrets) are meant to be client-visible,
  // and rzp_test_1DP5mmOlF5G5ag specifically is Razorpay's own published docs
  // sample, not a real credential.
  [/rzp_live_[A-Za-z0-9]{10,}/, 'Razorpay LIVE key id'],
  [/sk_live_[A-Za-z0-9]{10,}/, 'Stripe live secret key'],
  // Require an actual non-placeholder credential (reject <...>, ***, x's — doc
  // examples use these) between the scheme and the @.
  [/postgres(?:ql)?:\/\/(?!<)[^:\s"'<>]{3,}:(?!<)[^@\s"'<>]{3,}@(?!<)/, 'Postgres connection string with embedded credentials'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, 'Slack token'],
];
const SKIP_DIRS = /^(node_modules|target|\.git|build|dist|coverage|\.next|playwright-report|e2e-test-results)$/;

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
  suiteHeader('STATIC 02 — committed secrets & risky config');

  await test('SEC-S02', 'No live-looking secret pattern is present in tracked source (backend + frontend, working tree)', { severity: 'critical', owasp: 'API8:2023' }, async () => {
    const hits = [];
    for (const root of [cfg.backendDir, cfg.frontendDir]) {
      if (!existsSync(root)) continue;
      walk(root, file => {
        if (!/\.(properties|yml|yaml|java|js|jsx|ts|tsx|env|json|md|sh)$/.test(file)) return;
        if (/\.(backup|example)\./.test(file) || /\.env\.example$/.test(file)) return; // example/template files are expected to show shapes, not real values
        let text;
        try { text = readFileSync(file, 'utf8'); } catch { return; }
        for (const [re, label] of SECRET_PATTERNS) {
          const m = text.match(re);
          if (m) hits.push(`${label} in ${file.replace(root, '')}: ${m[0].slice(0, 12)}…`);
        }
      });
    }
    assert(!hits.length, hits.join('\n'));
  });

  await test('SEC-S03', 'No backup/config file that previously held secrets is tracked by git (audit #5 — add .gitignore + confirm clean)', { severity: 'critical', owasp: 'API8:2023' }, async () => {
    if (!existsSync(resolve(cfg.backendDir, '.git'))) return; // not a git checkout in this environment
    let tracked;
    try { tracked = execSync('git ls-files', { cwd: cfg.backendDir, encoding: 'utf8' }); } catch { return; }
    const risky = tracked.split('\n').filter(f => /\.backup(\.properties)?$|application\.properties\.backup/.test(f));
    assert(!risky.length, `still tracked by git: ${risky.join(', ')}`);
  });

  await test('SEC-S04', 'Flyway integrity flags are production-safe (validate-on-migrate / out-of-order) — audit #13', {
    severity: 'low', owasp: 'A08:2021',
    known: 'SECURITY_AUDIT_2026-09.md #13 — spring.flyway.validate-on-migrate=false + out-of-order=true, open at Low/Medium.',
  }, async () => {
    const path = resolve(cfg.backendDir, 'src/main/resources/application.properties');
    if (!existsSync(path)) return;
    const text = readFileSync(path, 'utf8');
    assert(!/spring\.flyway\.validate-on-migrate\s*=\s*false/.test(text), 'validate-on-migrate=false in the base profile — a migration file edited after it ran will not be detected');
    assert(!/spring\.flyway\.out-of-order\s*=\s*true/.test(text), 'out-of-order=true — two migrations applied in the wrong sequence will not be caught');
  });

  await test('SEC-S05', 'The Spring Boot parent version is current (audit #12 — superseded framework = known framework CVEs)', {
    severity: 'medium', owasp: 'A06:2021',
    known: 'SECURITY_AUDIT_2026-09.md #12 — Spring Boot 3.2.0 was superseded even at audit time.',
  }, async () => {
    const pom = resolve(cfg.backendDir, 'pom.xml');
    if (!existsSync(pom)) return;
    const text = readFileSync(pom, 'utf8');
    const m = text.match(/<parent>[\s\S]*?<artifactId>spring-boot-starter-parent<\/artifactId>[\s\S]*?<version>([\d.]+)<\/version>/);
    assert(m, 'could not find the spring-boot-starter-parent version in pom.xml');
    const [major, minor] = m[1].split('.').map(Number);
    assert(major > 3 || (major === 3 && minor >= 3), `Spring Boot ${m[1]} — audit flagged 3.2.0 as superseded; bump to a current 3.3.x+/3.4.x+ line`);
  });
}
