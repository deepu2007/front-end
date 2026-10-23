// e2e/doctor/authed/doctor-header-pills.spec.js
//
// The doctor's patient page (DoctorPatientDetailPage.jsx): the hero no longer
// repeats the lab-tests pill (patient.primaryCondition, e.g. "HbA1c, LDL
// Cholesterol, Vitamin D +14 more") or the "N retests recommended" pill — both
// are already in the patient's profile and on the Health Records tab. The
// effective-panel request that only fed the retests pill is gone too (the
// Health Records tab still makes its own when it is opened). The name, the
// age · gender · phone · code line, the Navigator line and the visits pill stay.
//
// Everything the page reads is answered by page.route, so nothing depends on
// what is in the environment, and nothing is written:
//
//   - GET /doctor/patients/:id               → PATIENT (2 visits, long lab list)
//   - GET /patients/:id/effective-panel      → 38 recommendations, so the old
//                                               pill would show if requested
//   - GET /navigators/me                     → the theme to render in
//   - every other GET under /api/            → []
//   - every write, to any URL                → recorded and aborted; each test
//                                               asserts there were none
//
// NOTE: playwright.config.js has no doctor-authed project (same as the other
// doctor/authed specs), so run this file directly. It needs a saved doctor
// session at e2e/.auth/doctor.json and skips cleanly without one.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('doctor');
const SKIP_REASON = 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable';

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = body => ({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

const PID = '5f0e6a12-9c3b-4d7e-8a21-000000000002';
const LAB_TESTS = 'FASTING BLOOD SUGAR (FBS), HBA1C (GLYCATED HAEMOGLOBIN), TSH (THYROID STIMULATING HORMONE) +14 MORE';
const PATIENT = {
  id: PID, patientCode: 'PRV-7K3M9Q', firstName: 'Aarav', lastName: 'Sharma', age: 66, gender: 'MALE',
  phone: '+91 98765 43211', email: 'aarav@example.com', navigatorName: 'Kavya Menon',
  triagePriority: 'MODERATE', triageScore: 53, visitCount: 2, lastVisitDate: '2026-09-18',
  primaryCondition: LAB_TESTS,
};
const PANEL = { recommendations: Array.from({ length: 38 }, (_, i) => ({ id: i })) };

async function stubPage(page, theme, patient = PATIENT) {
  const log = { gets: [], writes: [] };

  // Registered first, so it is tried last: a write to any URL, API or not.
  await page.route('**/*', (route) => {
    const req = route.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.fallback();
    log.writes.push(`${req.method()} ${req.url()}`);
    return route.abort();
  });

  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() !== 'GET') {
      log.writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
      return route.abort();
    }
    const p = new URL(req.url()).pathname.replace(/^.*?\/api/, '');
    log.gets.push(p);
    if (p === '/navigators/me') return route.fulfill(json({ theme }));
    if (p === `/doctor/patients/${PID}`) return route.fulfill(json(patient));
    if (p === `/patients/${PID}/effective-panel`) return route.fulfill(json(PANEL));
    return route.fulfill(json([]));
  });

  return log;
}

async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

async function openPatient(page, theme) {
  await page.goto(`/doctor/patients/${PID}`);
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
  await expect(page.locator('.patient-hero')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  // Let the background requests settle, so a late effective-panel call is counted.
  await page.waitForLoadState('networkidle');
  await settle(page);
}

async function hasNoHorizontalScroll(page) {
  return page.evaluate(() => {
    const mc = document.querySelector('.main-content');
    return document.documentElement.scrollWidth <= window.innerWidth
      && (!mc || mc.scrollWidth <= mc.clientWidth);
  });
}

let log;

test.beforeEach(() => {
  test.skip(!hasSavedSession('doctor'), SKIP_REASON);
});

test.afterEach(() => {
  if (log) expect(log.writes, 'no write may reach the server').toEqual([]);
  log = undefined;
});

test.describe('Doctor patient header — pills', () => {
  test.use({ viewport: DESKTOP });

  test('no lab-tests or retests pill, no effective-panel request; the rest of the header stays', async ({ page }) => {
    log = await stubPage(page, 'LIGHT');
    await openPatient(page, 'LIGHT');

    const hero = page.locator('.patient-hero');
    await expect(hero.locator('.patient-name-lg')).toHaveText('Aarav Sharma');
    await expect(hero).not.toContainText('+14 MORE', { ignoreCase: true });
    await expect(hero).not.toContainText('FASTING BLOOD SUGAR', { ignoreCase: true });
    await expect(hero).not.toContainText(/retests? recommended/i);

    await expect(hero.locator('.patient-meta-lg').first()).toContainText('PRV-7K3M9Q');
    await expect(hero.locator('.patient-meta-lg').nth(1)).toHaveText('Navigator: Kavya Menon');
    const badges = hero.locator('.badge');
    await expect(badges).toHaveCount(1);
    await expect(badges).toHaveText('2 visits');
    for (const name of ['Chat', 'Open documents', 'Open clinical notes']) {
      await expect(hero.getByRole('button', { name })).toBeVisible();
    }

    expect(log.gets, 'patient was loaded').toContain(`/doctor/patients/${PID}`);
    expect(log.gets.filter(p => p.includes('/effective-panel')), 'effective-panel requests').toEqual([]);
  });

  test('HIGH priority: the Critical and visits pills sit side by side, nothing else', async ({ page }) => {
    log = await stubPage(page, 'LIGHT', { ...PATIENT, triagePriority: 'HIGH' });
    await openPatient(page, 'LIGHT');

    const hero = page.locator('.patient-hero');
    await expect(hero.locator('.badge')).toHaveText(['Critical', '2 visits']);
    await expect(hero).not.toContainText('FASTING BLOOD SUGAR', { ignoreCase: true });
    await expect(hero).not.toContainText(/retests? recommended/i);

    // One row, 6px apart (the row's gap): no hidden pill between them.
    const [critical, visits] = await hero.locator('.badge').evaluateAll(els => els.map(el => el.getBoundingClientRect().toJSON()));
    expect(Math.abs(critical.top - visits.top), 'same row').toBeLessThanOrEqual(1);
    expect(visits.left - critical.right, 'gap between the pills').toBeCloseTo(6, 0);
  });

  test('no visit count: no pills, and no space below the Navigator line beyond its own margin', async ({ page }) => {
    log = await stubPage(page, 'LIGHT', { ...PATIENT, visitCount: null });
    await openPatient(page, 'LIGHT');

    const hero = page.locator('.patient-hero');
    await expect(hero.locator('.badge')).toHaveCount(0);
    await expect(hero).not.toContainText('FASTING BLOOD SUGAR', { ignoreCase: true });
    await expect(hero).not.toContainText(/retests? recommended/i);
    await expect(hero.locator('.patient-meta-lg').nth(1)).toHaveText('Navigator: Kavya Menon');

    // The (empty) pill row's top margin collapses into the Navigator line's
    // own .patient-meta-lg bottom margin, so the text column ends no further
    // below that line than the margin itself.
    const { gap, margin } = await hero.locator('.patient-meta-lg').nth(1).evaluate((nav) => ({
      gap: nav.parentElement.getBoundingClientRect().bottom - nav.getBoundingClientRect().bottom,
      margin: parseFloat(getComputedStyle(nav).marginBottom),
    }));
    expect(gap, 'space below the Navigator line').toBeLessThanOrEqual(margin + 1);
  });
});

for (const [label, viewport] of [['1280px', DESKTOP], ['390px', PHONE]]) {
  for (const theme of ['LIGHT', 'DARK']) {
    test.describe(`Doctor patient header — ${label}, ${theme.toLowerCase()}`, () => {
      test.use({ viewport });

      test('no sideways scroll, visits pill shown', async ({ page }) => {
        log = await stubPage(page, theme);
        await openPatient(page, theme);
        await expect(page.locator('.patient-hero .badge')).toHaveText(['2 visits']);
        expect(await hasNoHorizontalScroll(page)).toBe(true);
      });
    });
  }
}
