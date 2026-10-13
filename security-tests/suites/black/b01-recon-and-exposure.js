// BLACK-BOX 01 — reconnaissance, fingerprinting, exposed surface.
// No credentials. Mirrors Anzen's "Information Gathering" + API8/API9 checks.
//
// SEC-B01..B12

import { cfg, http, test, suiteHeader, assert, is5xx, inconclusive, isRealProdHost } from '../../lib.js';

const STACK_RE = /(at [\w.$]+\([\w]+\.java:\d+\))|org\.springframework|java\.lang\.|Hibernate|PSQLException|SQLSyntaxErrorException|com\.healthplatform\./;

export async function run() {
  suiteHeader('BLACK 01 — recon & exposed surface');

  await test('SEC-B01', 'Server does not disclose framework/version in headers', { severity: 'low', owasp: 'API8:2023' }, async () => {
    const r = await http('GET', '/health');
    const leaks = ['server', 'x-powered-by', 'x-application-context', 'x-aspnet-version'].filter(h => {
      const v = r.headers.get(h);
      return v && /(tomcat|jetty|spring|undertow|apache-coyote|\d+\.\d+\.\d+)/i.test(v);
    });
    assert(!leaks.length, `version-revealing headers: ${leaks.map(h => `${h}: ${r.headers.get(h)}`).join(', ')}`);
  });

  await test('SEC-B02', 'Unknown route returns a clean error (no stack trace / framework page)', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    for (const p of ['/api/__nope__', '/does-not-exist', '/api/patients/%00', '/api/%ff']) {
      const r = await http('GET', p);
      assert(!is5xx(r.status) || r.status === 0, `${p} → ${r.status}`);
      assert(!STACK_RE.test(r.text), `${p} leaked internals: ${r.text.slice(0, 160)}`);
      assert(!/Whitelabel Error Page/i.test(r.text), `${p} returned Spring Whitelabel page`);
    }
  });

  await test('SEC-B03', 'Swagger / OpenAPI docs are not public (prod profile)', { severity: 'medium', owasp: 'API9:2023' }, async () => {
    // Docs are enabled on purpose in QA/UAT/local (testers need them); the
    // production profile must not serve them (audit finding #7). Checked via
    // isRealProdHost(), NOT a "qa"/"uat"/"localhost" substring guess — this
    // environment's Railway hostname contains neither and is still QA/UAT
    // (confirmed with the team; real production is app.previu.health /
    // api.previu.health only — see lib.js's PROD_HINTS).
    if (!isRealProdHost()) return inconclusive('docs are enabled by design on QA/UAT/local — run against a real production host to verify');
    for (const p of ['/v3/api-docs', '/v3/api-docs.yaml', '/swagger-ui.html', '/swagger-ui/index.html']) {
      const r = await http('GET', p);
      assert(![200, 302].includes(r.status) || !/openapi|swagger/i.test(r.text), `${p} is served anonymously (HTTP ${r.status})`);
    }
  });

  await test('SEC-B04', 'Spring Actuator / management endpoints are not exposed', { severity: 'high', owasp: 'API8:2023' }, async () => {
    for (const p of ['/actuator', '/actuator/env', '/actuator/heapdump', '/actuator/health/details', '/actuator/mappings', '/actuator/beans', '/actuator/loggers', '/manage/health', '/env', '/heapdump', '/jolokia']) {
      const r = await http('GET', p);
      assert(![200].includes(r.status) || /^\s*[{<]/.test(r.text) === false, `${p} → ${r.status} ${r.text.slice(0, 80)}`);
      assert(!(r.status === 200 && /propertySources|activeProfiles|"beans"|"contexts"/.test(r.text)), `${p} exposes actuator data`);
    }
  });

  await test('SEC-B05', 'Debug and admin routes reject anonymous callers', { severity: 'critical', owasp: 'API5:2023' }, async () => {
    for (const p of ['/debug', '/debug/env', '/debug/config', '/admin/migrate', '/admin/patient-phones', '/admin/risk-model-config', '/admin/marker-ledger', '/admin/lifestyle-points', '/admin/intervention-date', '/admin/deterministic-evidence']) {
      for (const m of ['GET', 'POST']) {
        const r = await http(m, p, m === 'POST' ? { body: {} } : {});
        assert(r.status === 401 || r.status === 403 || r.status === 404 || r.status === 405, `${m} ${p} → ${r.status} (expected 401/403)`);
      }
    }
  });

  await test('SEC-B06', 'No source-control / config / backup files are web-reachable on the API host', { severity: 'high', owasp: 'API8:2023' }, async () => {
    const paths = ['/.git/HEAD', '/.git/config', '/.env', '/.env.local', '/application.properties', '/application-qa.properties',
      '/application.properties.backup.properties', '/pom.xml', '/pom.xml.backup', '/WEB-INF/web.xml', '/.DS_Store', '/config.json', '/backup.sql', '/dump.sql'];
    for (const p of paths) {
      const r = await http('GET', p);
      assert(!(r.status === 200 && r.text.length > 0 && !/<!doctype html>/i.test(r.text)), `${p} → 200 (${r.text.slice(0, 60).replace(/\n/g, ' ')})`);
    }
  });

  await test('SEC-B07', 'Dangerous HTTP methods are not enabled (TRACE/CONNECT/arbitrary)', { severity: 'low', owasp: 'API8:2023' }, async () => {
    for (const m of ['TRACE', 'TRACK', 'PROPFIND', 'DEBUG']) {
      const r = await http(m, '/api/auth/login');
      assert(![200, 201, 204].includes(r.status), `${m} → ${r.status}`);
    }
  });

  await test('SEC-B08', 'Method override headers do not bypass method-based authorization', { severity: 'medium', owasp: 'API5:2023' }, async () => {
    const id = '00000000-0000-0000-0000-000000000001';
    const r = await http('POST', `/api/patients/${id}`, { headers: { 'X-HTTP-Method-Override': 'DELETE', 'X-Method-Override': 'DELETE' }, body: {} });
    assert(r.status === 401 || r.status === 403 || r.status === 404 || r.status === 405, `anonymous override → ${r.status}`);
  });

  await test('SEC-B09', 'Auth failures use 401 (not 200/500) and carry no body details', { severity: 'low', owasp: 'API2:2023' }, async () => {
    const r = await http('GET', '/api/patients');
    assert(r.status === 401, `anonymous GET /api/patients → ${r.status}`);
    assert(!STACK_RE.test(r.text), 'error body leaks internals');
    assert(!r.headers.get('www-authenticate')?.toLowerCase().includes('basic'), 'offers HTTP Basic auth');
  });

  await test('SEC-B10', 'TLS: plain-HTTP and weak transport are refused (non-local targets only)', { severity: 'medium', owasp: 'API8:2023' }, async () => {
    if (/localhost|127\.0\.0\.1/.test(cfg.api)) return inconclusive('local target — TLS checks need a deployed https host');
    assert(cfg.api.startsWith('https://'), 'target is not https');
    const plain = cfg.api.replace('https://', 'http://');
    const r = await http('GET', '/health', { base: plain });
    assert(r.status === 0 || (r.status >= 300 && r.status < 400 && (r.headers.get('location') || '').startsWith('https://')) || r.status === 403 || r.status === 426,
      `plain HTTP answered ${r.status} without redirecting to https`);
    const hsts = (await http('GET', '/health')).headers.get('strict-transport-security');
    assert(hsts && /max-age=\d{6,}/.test(hsts), `no/short HSTS (${hsts})`);
  });

  await test('SEC-B11', 'API responses set nosniff and are not cacheable when authenticated-looking', { severity: 'low', owasp: 'API8:2023' }, async () => {
    const r = await http('GET', '/api/patients');
    const xcto = r.headers.get('x-content-type-options');
    assert(xcto && /nosniff/i.test(xcto), `X-Content-Type-Options missing (${xcto})`);
    const cc = r.headers.get('cache-control') || '';
    assert(/no-store|no-cache|private/i.test(cc), `Cache-Control "${cc}" allows shared caching of protected responses`);
  });

  await test('SEC-B12', 'Anonymous health endpoint reveals nothing beyond status', { severity: 'low', owasp: 'API8:2023' }, async () => {
    const r = await http('GET', '/health');
    assert(r.status === 200 || r.status === 404, `/health → ${r.status}`);
    assert(!/jdbc|password|secret|version|postgres|railway|anthropic/i.test(r.text), `health body leaks detail: ${r.text.slice(0, 120)}`);
  });
}
