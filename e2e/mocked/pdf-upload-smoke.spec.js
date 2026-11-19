// e2e/mocked/pdf-upload-smoke.spec.js
//
// Smoke test for the browser-side PDF pipeline (utils/pdfText.js, pdf.js), run against the real production build:
// a navigator uploads a lab report on a patient's Health Records tab and the app extracts its text IN THE BROWSER
// with the bundled pdf.js and its module worker, then hands the text to the (mocked) backend.
//
// Run it after any change to pdfjs-dist, the bundler (CRA -> Vite), the CSP or the worker setup:
//   npm run test:e2e:mocked -- pdf-upload-smoke
//
// What it proves, and why each assertion exists:
//   - text PDF     PATCH .../extracted-text carries the report's own text. This is the end-to-end proof that the
//                  worker loaded and pdf.js parsed the file; a broken worker/MIME type/CSP fails here.
//   - scanned PDF  no text layer: the record is handed to the server's scan reader (retry-triage), no crash.
//   - corrupt PDF  the screen shows the failure and keeps working.
//   - always       no CSP violation, no page error, no failed worker request. The production CSP from vercel.json
//                  is applied to the page (minus upgrade-insecure-requests, which only makes sense over https).
//
// The PDFs are rendered at test time from made-up HTML with page.pdf() (Chromium only): no patient data, no fixtures.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('./test');
const F = require('./fixtures');

test.use({ role: 'HEALTH_NAVIGATOR' });

const PATIENT = F.IDS.patientAsha;
const RECORD_ID = 'rec-smoke-0001';

// ── The production CSP (vercel.json), so a worker/script change that CSP would block fails here ────────────────────
const CSP = JSON.parse(fs.readFileSync(path.join(__dirname, '../../vercel.json'), 'utf8')).headers
  .flatMap((h) => h.headers)
  .find((h) => h.key === 'Content-Security-Policy').value
  .split(';').map((d) => d.trim()).filter((d) => d && d !== 'upgrade-insecure-requests').join('; ');

// ── Made-up test files ──────────────────────────────────────────────────────────────────────────────────────────────
const REPORT_HTML = `<!doctype html><html><body style="font: 14px Arial, sans-serif; padding: 24px">
  <h2>TEST DIAGNOSTICS LAB</h2>
  <p>Patient: Test Patient &nbsp; Age: 45 &nbsp; Sex: Female</p>
  <p>Sample collected: 04 Jan 2026</p>
  <table style="margin-top: 16px">
    <tr><td>Haemoglobin</td><td>13.1</td><td>g/dL</td><td>12.0 - 15.0</td></tr>
    <tr><td>Total Cholesterol</td><td>196</td><td>mg/dL</td><td>&lt; 200</td></tr>
    <tr><td>HbA1c</td><td>5.4</td><td>%</td><td>4.0 - 5.6</td></tr>
  </table></body></html>`;

// An image-only page: renders as pixels, so the PDF has no text layer (like a scan).
const SCAN_HTML = `<!doctype html><html><body style="margin:0">
  <canvas id="c" width="600" height="300"></canvas>
  <script>const c=document.getElementById('c').getContext('2d');c.fillStyle='#ddd';c.fillRect(0,0,600,300);
  c.fillStyle='#000';c.font='28px Arial';c.fillText('Haemoglobin 13.1 g/dL',40,150);
  document.body.innerHTML='<img src="'+document.getElementById('c').toDataURL()+'" width="600">';</script></body></html>`;

let FILES = null;
async function makeFiles(browser) {
  if (FILES) return FILES;
  const page = await browser.newPage();
  const pdf = async (html) => { await page.setContent(html); return page.pdf({ format: 'A4' }); };
  FILES = {
    text: await pdf(REPORT_HTML),
    scan: await pdf(SCAN_HTML),
    // Starts like a PDF but is not one: pdf.js must reject it, not hang.
    corrupt: Buffer.from('%PDF-1.4\nthis is not a real pdf, just text that looks like the start of one\n'),
  };
  await page.close();
  return FILES;
}

// ── Mock backend for this flow (everything the patient page + upload pipeline call) ───────────────────────────────
function mockFlow(api) {
  const ok = (json) => ({ status: 200, json });
  const record = (extra = {}) => ({
    id: RECORD_ID, patientId: PATIENT, recordType: 'BLOOD_TEST', fileName: 'report.pdf', mimeType: 'application/pdf',
    fileSizeBytes: 4096, drawDate: '2026-01-04', uploadedAt: F.localDateTime(0), uploadedByName: 'Nina Navigator',
    processingStatus: 'UPLOADED', latestTriage: null, ...extra,
  });

  api.override('GET', /^\/patients\/([^/]+)$/, () => ok({
    id: PATIENT, firstName: 'Asha', lastName: 'Menon', gender: 'FEMALE', dateOfBirth: '1981-03-02', age: 45,
    phone: '+919800000001', email: 'asha@example.test', status: 'ACTIVE',
  }));
  // The navigator's Health Records tab reads a plain array (the shared default is the patient portal's paged shape).
  // Stateful list: the record shows up (with its progress banner) once uploaded, as it does for real.
  const uploaded = [];
  api.override('GET', /^\/patients\/([^/]+)\/health-records$/, () => ok(uploaded));
  api.override('POST', /^\/patients\/([^/]+)\/health-records$/, () => { const r = record(); uploaded.unshift(r); return ok(r); });
  api.override('PATCH', /\/health-records\/([^/]+)\/extracted-text$/, () => ok(record({ processingStatus: 'EXTRACTED' })));
  api.override('POST', /^\/triage\/cardiac$/, () => ok({
    success: true,
    result: JSON.stringify({ risk_level: 'LOW', risk_score: 12, key_findings: ['All markers within range'], recommendation: 'Routine follow-up', missing_markers: [] }),
  }));
  api.override('POST', /\/health-records\/([^/]+)\/triage$/, () => ok({ id: 'triage-1', claudeRiskLevel: 'LOW', claudeRiskScore: 12 }));
  api.override('POST', /\/health-records\/([^/]+)\/retry-triage$/, () => ok(record({ processingStatus: 'HELD' })));
  // Quiet defaults for the rest of the patient page; anything else still fails the test as unmocked.
  api.override('GET', /^\/appointments\/patient\/([^/]+)(\/upcoming)?$/, () => ok([]));
  api.override('GET', /^\/patients\/([^/]+)\/(addresses|notes|care-plan|care-team)$/, () => ok([]));
}

/** Watches the page for everything that means "the PDF pipeline is broken in this build". */
function watchPage(page) {
  const w = { errors: [], csp: [], workerResponses: [], workerFailures: [] };
  page.on('pageerror', (e) => w.errors.push(String(e)));
  // Ignored: our own 501s and blocked third-party loads. A CSP violation (inline handlers included) is NOT ignored.
  page.on('console', (m) => { if (m.type() === 'error' && !/UNMOCKED|status of 501|Failed to load resource/.test(m.text())) w.errors.push(m.text()); });
  page.on('response', (r) => { if (/pdf\.worker/.test(r.url())) w.workerResponses.push({ url: r.url(), status: r.status(), type: r.headers()['content-type'] || '' }); });
  page.on('requestfailed', (r) => { if (/pdf\.worker/.test(r.url())) w.workerFailures.push(r.url()); });
  return page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { (window.__csp = window.__csp || []).push(`${e.violatedDirective} ${e.blockedURI}`); });
  }).then(() => w);
}

async function applyCsp(page) {
  await page.route((u) => /^(127\.0\.0\.1|localhost)$/.test(u.hostname), async (route) => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': CSP } });
  });
}

async function uploadReport(page, api, name, buffer, { autoDate } = {}) {
  await page.goto(`/patients/${PATIENT}?tab=Health%20Records`);
  const crashed = page.getByText('Previu could not load this page');
  const upload = page.getByRole('button', { name: '+ Upload Document' });
  await expect(crashed.or(upload)).toBeVisible({ timeout: 15000 });
  if (await crashed.isVisible()) {
    await page.getByText('Error detail').click();
    throw new Error(`Patient page crashed before the upload: ${await page.locator('pre').first().innerText().catch(() => '(no detail)')}\nAPI calls:\n${api.calls.map((c) => `${c.method} ${c.path}`).join('\n')}`);
  }
  await upload.click();
  await page.locator('input[type="file"]').setInputFiles({ name, mimeType: 'application/pdf', buffer });
  // The modal's fields are reachable by their labels (accessible names).
  await expect(page.getByLabel('Lab / Hospital')).toBeVisible();
  await expect(page.getByLabel('Notes (optional)')).toBeVisible();
  const testDate = page.getByLabel('Test / Visit Date');
  if (autoDate) {
    // The report names its collection date, so the field fills itself; the test does not type one.
    await expect(testDate).toHaveValue(autoDate, { timeout: 15000 });
  } else {
    // No readable date (scan, corrupt file): the field stays empty and the navigator types it.
    await expect(testDate).toHaveValue('');
    await testDate.fill('2026-01-04');
  }
  await page.getByRole('button', { name: '⬆ Upload Document' }).click();
}

test.describe('PDF upload smoke (pdf.js in the production bundle)', () => {
  test.beforeEach(async ({ page, api }) => {
    mockFlow(api);
    await applyCsp(page);
    // Google Fonts is aborted by the mock backend; answer the report-fonts stylesheet so its load event can fire.
    await page.route(/fonts\.googleapis\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '/* stub */' }));
  });

  test('text PDF: pdf.js extracts the report text in the browser and the app sends it on', async ({ page, api, browser }) => {
    const files = await makeFiles(browser);
    const watch = await watchPage(page);
    await uploadReport(page, api, 'report.pdf', files.text, { autoDate: '2026-01-04' });

    const patch = await api.waitForCall('PATCH', /extracted-text$/, { timeout: 20000 });
    expect(patch.path).toBe(`/patients/${PATIENT}/health-records/${RECORD_ID}/extracted-text`);
    expect(patch.body.extractedText).toContain('TEST DIAGNOSTICS LAB');
    // The line rebuild (utils/pdfTextLines.js) keeps a table row on ONE line with the value after the name; the backend's
    // line-anchored patterns depend on it.
    expect(patch.body.extractedText).toMatch(/Haemoglobin\s+13\.1\s+g\/dL/);
    expect(patch.body.extractedText).toMatch(/HbA1c\s+5\.4\s+%/);

    const triage = await api.waitForCall('POST', /^\/triage\/cardiac$/, { timeout: 15000 });
    expect(triage.body.labText).toContain('Haemoglobin');
    await api.waitForCall('POST', /\/health-records\/[^/]+\/triage$/, { timeout: 15000 });

    // The module worker was fetched from our own origin, as JavaScript, and nothing was blocked.
    expect(watch.workerFailures).toEqual([]);
    expect(watch.workerResponses.length).toBeGreaterThan(0);
    for (const r of watch.workerResponses) {
      expect(r.status).toBe(200);
      expect(r.type).toMatch(/javascript/);
      expect(new URL(r.url).hostname).toBe('127.0.0.1');
    }
    expect(await page.evaluate(() => window.__csp || [])).toEqual([]);
    expect(watch.errors).toEqual([]);
    // The report fonts are non-blocking (media=print) until downloaded, then switched on without an inline handler.
    await expect.poll(() => page.evaluate(() => document.getElementById('report-fonts')?.media)).toBe('all');
  });

  test('test date: a date the navigator typed is never replaced by the next report\'s date', async ({ page, api, browser }) => {
    const files = await makeFiles(browser);
    await page.goto(`/patients/${PATIENT}?tab=Health%20Records`);
    await page.getByRole('button', { name: '+ Upload Document' }).click();
    const testDate = page.getByLabel('Test / Visit Date');
    await page.locator('input[type="file"]').setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: files.text });
    await expect(testDate).toHaveValue('2026-01-04', { timeout: 15000 });
    await testDate.fill('2026-02-10'); // the navigator takes over the field
    await page.locator('input[type="file"]').setInputFiles({ name: 'b.pdf', mimeType: 'application/pdf', buffer: files.text });
    await page.waitForTimeout(3000); // long enough for the second extraction to finish
    await expect(testDate).toHaveValue('2026-02-10');
  });

  test('scanned PDF: no text layer, handed to the server scan reader without crashing', async ({ page, api, browser }) => {
    const files = await makeFiles(browser);
    const watch = await watchPage(page);
    await uploadReport(page, api, 'scan.pdf', files.scan);

    await api.waitForCall('POST', /\/health-records\/[^/]+\/retry-triage$/, { timeout: 20000 });
    expect(api.callsTo('PATCH', /extracted-text$/)).toEqual([]);
    expect(api.callsTo('POST', /^\/triage\/cardiac$/)).toEqual([]);
    expect(await page.evaluate(() => window.__csp || [])).toEqual([]);
    expect(watch.errors).toEqual([]);
  });

  test('corrupt PDF: the failure is shown and the screen keeps working', async ({ page, api, browser }) => {
    const files = await makeFiles(browser);
    const watch = await watchPage(page);
    await uploadReport(page, api, 'broken.pdf', files.corrupt);

    await expect(page.getByText(/extraction failed|could not read|scanned/i).first()).toBeVisible({ timeout: 20000 });
    expect(api.callsTo('PATCH', /extracted-text$/)).toEqual([]);
    // Still usable: the upload button is available again for the next file.
    await expect(page.getByRole('button', { name: '+ Upload Document' })).toBeEnabled({ timeout: 15000 });
    expect(await page.evaluate(() => window.__csp || [])).toEqual([]);
    expect(watch.errors).toEqual([]);
  });
});
