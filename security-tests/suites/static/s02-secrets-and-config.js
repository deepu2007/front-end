// STATIC 02 — committed secrets in THIS repo's own source. No running server
// needed.
//
// The backend-source half of this check (and the Flyway/Spring-version
// config checks, which only ever applied to PreviuAgenticPlatform) moved to
// that repo's own security-checks/s02-secrets-and-config.js — see
// PreviuAgenticPlatform#260. Scanning a second repo's source from here meant
// checking it out just to grep it, which this suite no longer needs to do.
//
// SEC-S02

import { test, suiteHeader, assert, cfg } from '../../lib.js';
import { readFileSync, readdirSync, statSync } from 'fs';
import { resolve } from 'path';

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
  suiteHeader('STATIC 02 — committed secrets (frontend source)');

  await test('SEC-S02', 'No live-looking secret pattern is present in tracked source', { severity: 'critical', owasp: 'API8:2023' }, async () => {
    const hits = [];
    walk(cfg.frontendDir, file => {
      if (!/\.(js|jsx|ts|tsx|env|json|md|sh|yml|yaml)$/.test(file)) return;
      if (/\.(backup|example)\./.test(file) || /\.env\.example$/.test(file)) return; // example/template files are expected to show shapes, not real values
      let text;
      try { text = readFileSync(file, 'utf8'); } catch { return; }
      for (const [re, label] of SECRET_PATTERNS) {
        const m = text.match(re);
        if (m) hits.push(`${label} in ${file.replace(cfg.frontendDir, '')}: ${m[0].slice(0, 12)}…`);
      }
    });
    assert(!hits.length, hits.join('\n'));
  });
}
