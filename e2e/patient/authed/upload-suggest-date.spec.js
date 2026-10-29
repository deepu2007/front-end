// e2e/patient/authed/upload-suggest-date.spec.js
//
// Upload Report (PatientUploadPage.jsx): picking a report suggests "Date of
// test" from it (utils/reportDate.js), which the patient can change:
//   - a labelled collection date → the field is filled, with "Found in your
//     report: … Change it if it's wrong."
//   - no date, two different collection dates, a scanned (image-only) PDF or a
//     corrupt file → the field stays empty, no hint, no error, page works
//   - a header row with Age/Sex and the collection date side by side still
//     gives the collection date (only the Age column is ignored)
//   - nothing in the text but a date in the file name → "Taken from the file
//     name: …"
//   - a date the patient typed or changed is never overwritten; a later pick
//     without a date clears only a suggestion still in the field
//   - max is the LOCAL today (it used to be the UTC one, a day behind in India
//     before 05:30)
//   - nothing overflows sideways at 1280 and 390, light and dark
//
// The test PDFs are rendered at test time from made-up HTML with page.pdf()
// (no patient data). Every GET is stubbed with made-up data, every other
// request is aborted and recorded, and the tests assert there were none — the
// form is never submitted. Only the saved session's patient id is used, with a
// placeholder token. Skips without a saved patient session.
//
// UPLOAD_SHOT_DIR=<dir> writes the screenshots and the pixel-comparison
// captures there (otherwise into the test's output folder).
const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');
// 02:00 in India is still the previous day in UTC: max must follow the local day.
test.use({ timezoneId: 'Asia/Kolkata', locale: 'en-IN' });

const TOKEN = 'e2e-placeholder-token';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const NOW = new Date('2026-10-29T02:00:00+05:30');
const LOCAL_TODAY = '2026-10-29';
const SUGGESTED = '2026-01-04';
const HINT_REPORT = "Found in your report: 04 Jan 2026. Change it if it's wrong.";
const HINT_FILE = "Taken from the file name: 04 Jan 2026. Change it if it's wrong.";
const MINE = '2026-02-10';

function savedPatientId() {
  if (!hasSavedSession('patient')) return null;
  const { origins = [] } = JSON.parse(fs.readFileSync(authFilePath('patient'), 'utf8'));
  for (const o of origins) {
    const entry = (o.localStorage || []).find(e => e.name === 'previu_patient');
    if (entry) return JSON.parse(entry.value).id;
  }
  return null;
}

// ── Made-up test files, rendered once per worker ─────────────────────────────
const doc = (lines) => `<!doctype html><html><body style="font: 14px Arial, sans-serif; padding: 24px">
  <h2>TEST DIAGNOSTICS LAB</h2>${lines.map(l => (l.startsWith('<') ? l : `<p>${l}</p>`)).join('')}
  <table style="margin-top: 16px"><tr><td>Haemoglobin</td><td>13.1</td><td>g/dL</td><td>12.0 - 15.0</td></tr>
  <tr><td>Total WBC</td><td>7.2</td><td>10^3/uL</td><td>4.5 - 11.0</td></tr></table></body></html>`;

let FILES = null;
async function makeFiles(browser) {
  if (FILES) return FILES;
  const page = await browser.newPage();
  const pdf = async (html) => { await page.setContent(html); return page.pdf({ format: 'A4' }); };
  const labelled = await pdf(doc(['Patient: Test Patient', 'Sample Collected : 04 Jan 2026', 'Report Date : 06 Jan 2026', 'DOB: 12/03/1979']));
  const dateless = await pdf(doc(['Patient: Test Patient', 'Complete Blood Count']));
  // A header row with Age and the collection date side by side, as two columns.
  const ageRow = await pdf(doc(['Patient: Test Patient',
    '<table><tr><td style="padding-right: 120px">Age/Sex : 46 Y/M</td><td>Sample Collected : 04/01/2026</td></tr></table>']));
  const twoDates = await pdf(doc(['Patient: Test Patient', 'Sample Collected : 04 Jan 2026', 'Sample Collected : 05 Jan 2026']));
  // A scan: the same labelled report, but drawn into a canvas, so the PDF has no text layer.
  await page.setContent('<canvas id="c" width="600" height="300"></canvas>');
  const png = await page.evaluate(() => {
    const c = document.getElementById('c');
    const g = c.getContext('2d');
    g.fillStyle = 'white'; g.fillRect(0, 0, 600, 300);
    g.fillStyle = 'black'; g.font = '20px Arial';
    ['TEST DIAGNOSTICS LAB', 'Sample Collected : 04 Jan 2026', 'Haemoglobin 13.1 g/dL'].forEach((t, i) => g.fillText(t, 20, 50 + i * 40));
    return c.toDataURL('image/png');
  });
  const scanned = await pdf(`<!doctype html><body style="margin:0"><img src="${png}" width="600" height="300"></body>`);
  await page.close();
  FILES = {
    labelled: { name: 'Test_Report.pdf', mimeType: 'application/pdf', buffer: labelled },
    ageRow: { name: 'Test_Report.pdf', mimeType: 'application/pdf', buffer: ageRow },
    dateless: { name: 'Test_Report.pdf', mimeType: 'application/pdf', buffer: dateless },
    twoDates: { name: 'Test_Report.pdf', mimeType: 'application/pdf', buffer: twoDates },
    scanned: { name: 'Test_Report.pdf', mimeType: 'application/pdf', buffer: scanned },
    corrupt: { name: 'Test_Report.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nthis is not really a pdf\n%%EOF') },
    named: { name: 'Blood_Test_Report_Test_Patient_04-Jan-2026.pdf', mimeType: 'application/pdf', buffer: dateless },
    photo: { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') },
  };
  return FILES;
}

async function openUpload(page, baseURL, { theme = 'LIGHT', width = 1280, height = 800 } = {}) {
  const id = savedPatientId();
  test.skip(!id, 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  const patient = { id, firstName: 'Test', lastName: 'Patient', phone: '9000000000', email: 'test.patient@example.com' };
  await page.setViewportSize({ width, height });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([p, token]) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_patient', p);
    localStorage.setItem('previu_token', token);
  }, [JSON.stringify(patient), TOKEN]);

  const log = { writes: [], pageErrors: [] };
  page.on('pageerror', e => log.pageErrors.push(String(e)));
  const appOrigin = new URL(baseURL).origin;
  await page.route(() => true, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const isApi = url.pathname.includes('/api/');
    if (url.origin === appOrigin && !isApi) return route.fallback(); // the app's own bundle + pdf.js worker
    const method = req.method();
    if (method === 'GET' && /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.fallback();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (method !== 'GET') {
      log.writes.push(`${method} ${url.pathname}`);
      return route.abort();
    }
    const json = (data, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname.endsWith(`/patients/${id}`)) {
      return json({ ...patient, theme, gender: 'FEMALE', dateOfBirth: '1979-03-12', onboardingSeenAt: '2026-01-01T00:00:00Z', preferredLanguage: 'en' });
    }
    if (url.pathname.endsWith('/patient-auth/me')) return json({ hasPassword: true });
    if (url.pathname.endsWith('/avatar')) return json({}, 404);
    if (isApi) return json([]);
    return route.fulfill({ status: 200, headers: CORS, body: '' }); // third-party scripts
  });

  const profileLoaded = page.waitForResponse(r => new URL(r.url()).pathname.endsWith(`/patients/${id}`));
  await page.goto('/patient/upload');
  await profileLoaded;
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme === 'DARK' ? 'dark' : 'light', { timeout: 15_000 });
  await expect(page.getByText('Upload a report')).toBeVisible();
  return log;
}

const dateInput = (page) => page.locator('#drawDate');
const hint = (page) => page.locator('#drawDateHint');

async function pick(page, file) {
  await page.locator('input[type="file"]').setInputFiles(file);
  await expect(page.getByText(file.name, { exact: true })).toBeVisible();
}

// A negative result has no signal to wait for: give pdf.js time to load,
// read (or fail on) the file, and for any suggestion to land.
async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);
}

async function expectNoSuggestion(page, log) {
  await settle(page);
  await expect(dateInput(page)).toHaveValue('');
  await expect(hint(page)).toHaveCount(0);
  await expect(page.locator('[role="alert"]')).toHaveCount(0);
  expect(log.pageErrors).toEqual([]);
}

function shotPath(testInfo, name) {
  const dir = process.env.UPLOAD_SHOT_DIR;
  if (!dir) return testInfo.outputPath(name);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}

test.describe('Patient upload — suggested date of test', () => {
  test('(a) labelled report: collected date filled, "Found in your report" hint', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await pick(page, files.labelled);
    await expect(dateInput(page)).toHaveValue(SUGGESTED);
    await expect(hint(page)).toHaveText(HINT_REPORT);
    await expect(dateInput(page)).toHaveAttribute('aria-describedby', 'drawDateHint');
    // The patient can change it; the hint goes away.
    await dateInput(page).fill(MINE);
    await expect(dateInput(page)).toHaveValue(MINE);
    await expect(hint(page)).toHaveCount(0);
    expect(log.writes).toEqual([]);
    expect(log.pageErrors).toEqual([]);
  });

  test('header row "Age/Sex : 46 Y/M    Sample Collected : 04/01/2026": collected date, hint', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await pick(page, files.ageRow);
    await expect(dateInput(page)).toHaveValue(SUGGESTED);
    await expect(hint(page)).toHaveText(HINT_REPORT);
    expect(log.writes).toEqual([]);
    expect(log.pageErrors).toEqual([]);
  });

  for (const key of ['dateless', 'twoDates', 'scanned', 'corrupt']) {
    test(`(${key}) no suggestion: field empty, no hint, no error, page works`, async ({ page, baseURL, browser }) => {
      const files = await makeFiles(browser);
      const log = await openUpload(page, baseURL);
      await pick(page, files[key]);
      await expectNoSuggestion(page, log);
      // The page still works: choose a type and type a date.
      await page.getByRole('button', { name: /Prescription/ }).click();
      await page.getByRole('button', { name: /Blood Test/ }).click();
      await dateInput(page).fill(MINE);
      await expect(dateInput(page)).toHaveValue(MINE);
      await expect(page.getByRole('button', { name: /Upload and analyse/ })).toBeEnabled();
      expect(log.writes).toEqual([]);
    });
  }

  test('a failed read does not break the next pick', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await pick(page, files.corrupt);
    await expectNoSuggestion(page, log);
    await pick(page, files.labelled);
    await expect(dateInput(page)).toHaveValue(SUGGESTED);
    await expect(hint(page)).toHaveText(HINT_REPORT);
    expect(log.writes).toEqual([]);
  });

  test('(f) dateless PDF with a date in its name: "Taken from the file name" hint', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await pick(page, files.named);
    await expect(dateInput(page)).toHaveValue(SUGGESTED);
    await expect(hint(page)).toHaveText(HINT_FILE);
    expect(log.writes).toEqual([]);
  });

  test('the patient types a date first, then picks (a): their date is kept', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await dateInput(page).fill(MINE);
    await pick(page, files.labelled);
    await settle(page);
    await expect(dateInput(page)).toHaveValue(MINE);
    await expect(hint(page)).toHaveCount(0);
    expect(log.writes).toEqual([]);
  });

  test('pick (a), change the date, pick (f): the changed date is kept', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await pick(page, files.labelled);
    await expect(dateInput(page)).toHaveValue(SUGGESTED);
    await dateInput(page).fill(MINE);
    await pick(page, files.named);
    await settle(page);
    await expect(dateInput(page)).toHaveValue(MINE);
    await expect(hint(page)).toHaveCount(0);
    expect(log.writes).toEqual([]);
  });

  test('pick (a), then (b) without editing: the suggestion is cleared', async ({ page, baseURL, browser }) => {
    const files = await makeFiles(browser);
    const log = await openUpload(page, baseURL);
    await pick(page, files.labelled);
    await expect(dateInput(page)).toHaveValue(SUGGESTED);
    await pick(page, { ...files.dateless, name: 'Second_Report.pdf' });
    await expect(dateInput(page)).toHaveValue('');
    await expect(hint(page)).toHaveCount(0);
    expect(log.writes).toEqual([]);
  });

  test('max is the local today (02:00 IST is still yesterday in UTC)', async ({ page, baseURL }) => {
    await openUpload(page, baseURL);
    expect(await page.evaluate(() => new Date().toISOString().slice(0, 10))).toBe('2026-10-28');
    await expect(dateInput(page)).toHaveAttribute('max', LOCAL_TODAY);
  });

  for (const [theme, width, height] of [['LIGHT', 1280, 800], ['DARK', 1280, 800], ['LIGHT', 390, 844], ['DARK', 390, 844]]) {
    test(`layout, ${theme.toLowerCase()} ${width}: hint visible, no sideways overflow`, async ({ page, baseURL, browser }, testInfo) => {
      const files = await makeFiles(browser);
      const log = await openUpload(page, baseURL, { theme, width, height });
      await pick(page, files.labelled);
      await expect(hint(page)).toHaveText(HINT_REPORT);
      await hint(page).scrollIntoViewIfNeeded();
      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const h = document.getElementById('drawDateHint');
        const card = h.closest('.form-grid').parentElement;
        const wide = [card, ...card.querySelectorAll('*')]
          .filter(el => el.getBoundingClientRect().right > vw + 0.5)
          .map(el => el.className || el.tagName);
        const s = getComputedStyle(h);
        return { scrollWidth: document.documentElement.scrollWidth, clientWidth: vw, wide, color: s.color, fontSize: s.fontSize };
      });
      expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth);
      expect(r.wide).toEqual([]);
      expect(r.fontSize).toBe('11.5px');
      const tag = `${theme.toLowerCase()}-${width}`;
      await page.locator('.form-grid').screenshot({ path: shotPath(testInfo, `upload-date-hint-${tag}.png`) });
      await page.screenshot({ path: shotPath(testInfo, `upload-page-hint-${tag}.png`), fullPage: true });
      expect(log.writes).toEqual([]);
    });
  }

  // The pixel comparison with main: run on both builds with UPLOAD_SHOT_DIR set
  // and compare the files. With no suggestion (nothing picked, and a photo with
  // no date in its name) the page must be identical.
  for (const [theme, width, height] of [['LIGHT', 1280, 800], ['DARK', 1280, 800], ['LIGHT', 390, 844], ['DARK', 390, 844]]) {
    test(`pixel capture, ${theme.toLowerCase()} ${width}: no suggestion`, async ({ page, baseURL, browser }, testInfo) => {
      const files = await makeFiles(browser);
      await openUpload(page, baseURL, { theme, width, height });
      await page.evaluate(() => document.fonts.ready);
      const tag = `${theme.toLowerCase()}-${width}`;
      for (const state of ['empty', 'photo']) {
        if (state === 'photo') {
          await pick(page, files.photo);
          await settle(page);
          await expect(hint(page)).toHaveCount(0);
        }
        await page.setViewportSize({ width, height });
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.activeElement?.blur());
        // The shell scrolls an inner container, not the document: grow the
        // viewport until nothing scrolls so fullPage sees the whole page.
        for (let i = 0; i < 5; i += 1) {
          const tall = await page.evaluate(() => Math.ceil(Math.max(
            document.documentElement.scrollHeight,
            ...[...document.querySelectorAll('body *')]
              .filter(el => el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))
              .map(el => el.scrollHeight - el.clientHeight + window.innerHeight),
          )));
          if (tall <= page.viewportSize().height) break;
          await page.setViewportSize({ width, height: tall });
        }
        await page.screenshot({
          path: shotPath(testInfo, `pixel-${tag}-${state}.png`),
          fullPage: true, animations: 'disabled', caret: 'hide',
        });
      }
    });
  }
});
