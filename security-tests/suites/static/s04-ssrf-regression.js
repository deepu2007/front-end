// STATIC 04 — SSRF regression check (OWASP API7:2023 / A10:2021).
//
// SECURITY_AUDIT_2026-09.md #15: LabTestOrderService.downloadReportPdf()
// fetched Thyrocare's `reportUrl` with no validation — a compromised partner
// response (or a bug elsewhere mis-populating the field) could make the
// backend fetch an internal host (cloud metadata endpoint, admin service) and
// store the response as if it were a lab report. Fixed, merged via backend
// PR #161.
//
// Why this is a STATIC check, not an HTTP exploit test: `reportUrl` is read
// from Thyrocare's own report API response inside `importPartnerReportToHealthRecord`,
// never from a request body or query param a test can supply — there is no
// endpoint that lets an external caller hand the backend an arbitrary URL to
// fetch. The black/grey-box suites genuinely cannot reach this code path from
// outside; this is the honest form of a regression test for it: confirm the
// validating guard still exists, still blocks the things it's meant to, and
// is still called before the actual outbound fetch.
//
// SEC-S20

import { test, suiteHeader, assert, cfg } from '../../lib.js';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

export async function run() {
  suiteHeader('STATIC 04 — SSRF regression (Thyrocare report download)');
  const path = resolve(cfg.backendDir, 'src/main/java/com/healthplatform/patient/service/LabTestOrderService.java');
  if (!existsSync(path)) { console.log(`  (skipped — backend not found at ${path})`); return; }
  const src = readFileSync(path, 'utf8');

  await test('SEC-S20', 'downloadReportPdf() still validates reportUrl before fetching it (no SSRF regression)', { severity: 'critical', owasp: 'API7:2023 / A10:2021 SSRF' }, async () => {
    const fetchMethod = src.match(/private byte\[\] downloadReportPdf\([^)]*\)\s*\{([\s\S]*?)\n    \}/);
    assert(fetchMethod, 'downloadReportPdf() method not found — method was renamed/removed; update this check or confirm the fix still exists under its new name');
    const body = fetchMethod[1];

    // The guard must run BEFORE the outbound call, not after.
    const guardIdx = body.search(/validateReportUrlIsSafe\(/);
    const fetchIdx = body.search(/restTemplate\.getForObject/);
    assert(guardIdx !== -1, 'no call to a URL-validating guard before the outbound fetch — SSRF protection appears to have been removed');
    assert(fetchIdx === -1 || guardIdx < fetchIdx, 'the outbound fetch happens before the validation guard — SSRF protection is no longer effective');

    const guardMethod = src.match(/validateReportUrlIsSafe\([^)]*\)\s*\{([\s\S]*?)\n    \}/);
    assert(guardMethod, 'validateReportUrlIsSafe() guard method not found');
    const guard = guardMethod[1];

    assert(/equalsIgnoreCase\("https"\)|"https"\.equalsIgnoreCase/.test(guard), 'guard no longer enforces https-only scheme');
    for (const check of ['isLoopbackAddress', 'isLinkLocalAddress', 'isSiteLocalAddress', 'isAnyLocalAddress']) {
      assert(guard.includes(check), `guard no longer blocks ${check} — an internal/private address could be reached again`);
    }
  });
}
