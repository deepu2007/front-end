// BLACK-BOX 06 — the deployed frontend origin itself (not the API). Skipped
// entirely unless FRONTEND_URL is set — most environments only have the API
// reachable from this container.
//
// SEC-B60..B62

import { cfg, http, test, suiteHeader, assert } from '../../lib.js';

export async function run() {
  suiteHeader('BLACK 06 — frontend origin');
  if (!cfg.frontend) { console.log('  (skipped — FRONTEND_URL not set)'); return; }

  await test('SEC-B60', 'Frontend origin sends the same security headers as vercel.json declares', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    const r = await http('GET', '/', { base: cfg.frontend });
    for (const h of ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'content-security-policy']) {
      assert(r.headers.get(h), `missing ${h} on the deployed frontend`);
    }
  });

  await test('SEC-B61', 'No .map files or source archives are served from the frontend root', { severity: 'low', owasp: 'API8:2023' }, async () => {
    for (const p of ['/static/js/main.js.map', '/src.zip', '/.env', '/.git/config']) {
      const r = await http('GET', p, { base: cfg.frontend });
      assert(r.status !== 200, `${p} → 200 on the deployed frontend`);
    }
  });

  await test('SEC-B62', 'index.html is not cached (so a stale SPA shell can never outlive a deploy)', { severity: 'low' }, async () => {
    const r = await http('GET', '/index.html', { base: cfg.frontend });
    const cc = r.headers.get('cache-control') || '';
    assert(/no-cache|no-store/.test(cc), `index.html Cache-Control: "${cc}"`);
  });
}
