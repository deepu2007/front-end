// e2e/patient/authed/language-setting.spec.js
//
// The patient's preferred language on Settings → Preferences
// (PatientSettingsPage.jsx + services/languageAPI.js, backend PR #337):
//   - English / മലയാളം / हिन्दी, the current one selected — from the profile's
//     preferredLanguage, else GET /api/me/language, else English
//   - choosing one sends exactly one PATCH /api/me/language, shows
//     "Language updated." and survives a reload
//   - a 400 / 500 shows the error and keeps the previous choice
//   - a 404 (backend not deployed yet) hides the setting, with no error
//   - a 401 / 403 never logs the patient out
//   - nothing overflows sideways at 1280 and 390, light and dark, and the
//     Malayalam / Hindi labels render in Noto Sans (#548)
//
// Every GET is stubbed except Google Fonts (so the Noto check means
// something); PATCH /api/me/language answers with whatever the test wants;
// every other non-GET is aborted and recorded, and the tests assert there were
// none. Only the saved session's patient identity is used, with a placeholder
// token, so nothing reaches the backend. Skips without a saved patient session.
//
// LANGUAGE_SHOT_DIR=<dir> writes the screenshots and the pixel-comparison
// captures there (otherwise into the test's output folder).
const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const TOKEN = 'e2e-placeholder-token';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const NOW = new Date('2026-10-28T10:30:00+05:30');
const OPTIONS = [
  { value: 'en', name: 'English' },
  { value: 'ml', name: 'മലയാളം' },
  { value: 'hi', name: 'हिन्दी' },
];

function savedPatient() {
  if (!hasSavedSession('patient')) return null;
  const { origins = [] } = JSON.parse(fs.readFileSync(authFilePath('patient'), 'utf8'));
  for (const o of origins) {
    const entry = (o.localStorage || []).find(e => e.name === 'previu_patient');
    if (entry) return JSON.parse(entry.value);
  }
  return null;
}

// profileLang: what GET /patients/{id} carries (undefined = a backend that
// predates the field). get / patch: a status number, or 'ok' to answer with
// the stored value. A successful PATCH updates what the profile and GET
// return next, the way the backend would.
async function openSettings(page, baseURL, {
  theme = 'LIGHT', width = 1280, height = 800,
  profileLang, getLang = 'en', get = 'ok', patch = 'ok', hash = '#language',
} = {}) {
  const patient = savedPatient();
  test.skip(!patient?.id, 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  await page.setViewportSize({ width, height });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([p, token]) => {
    window.addEventListener('previu:session-expired', () => { window.__e2eSessionExpired = true; });
    // Once per tab, so a logout's redirect isn't logged straight back in.
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_patient', p);
    localStorage.setItem('previu_token', token);
  }, [JSON.stringify(patient), TOKEN]);

  const state = { profileLang, getLang };
  const log = { get: 0, patch: [], writes: [] };
  const appOrigin = new URL(baseURL).origin;
  await page.route(() => true, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const isApi = url.pathname.includes('/api/');
    if (url.origin === appOrigin && !isApi) return route.fallback(); // the app's own bundle
    const method = req.method();
    if (method === 'GET' && /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.fallback();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const json = (data, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname.endsWith('/api/me/language')) {
      if (method === 'GET') {
        log.get += 1;
        return get === 'ok' ? json(state.getLang ? { preferredLanguage: state.getLang } : {}) : json({ message: `GET ${get}` }, get);
      }
      if (method === 'PATCH') {
        const body = req.postDataJSON();
        log.patch.push(body);
        if (patch !== 'ok') return json({ message: patch === 400 ? 'preferredLanguage must be one of en, ml, hi' : 'Something went wrong' }, patch);
        state.profileLang = state.getLang = body.preferredLanguage;
        return json({ preferredLanguage: body.preferredLanguage });
      }
    }
    if (method !== 'GET') {
      log.writes.push(`${method} ${url.pathname}`);
      return route.abort();
    }
    if (url.pathname.endsWith(`/patients/${patient.id}`)) {
      return json({
        ...patient, theme, gender: 'FEMALE', onboardingSeenAt: '2026-01-01T00:00:00Z',
        ...(state.profileLang ? { preferredLanguage: state.profileLang } : {}),
      });
    }
    if (url.pathname.endsWith('/patient-auth/me')) return json({ hasPassword: true });
    if (url.pathname.endsWith('/avatar')) return json({}, 404);
    if (isApi) return json([]);
    return route.fulfill({ status: 200, headers: CORS, body: '' }); // third-party scripts
  });

  const profileLoaded = page.waitForResponse(r => new URL(r.url()).pathname.endsWith(`/patients/${patient.id}`));
  await page.goto(`/patient/settings${hash}`);
  await profileLoaded;
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme === 'DARK' ? 'dark' : 'light', { timeout: 15_000 });
  return { log, state, section: page.locator('#language') };
}

// Each option is a role=button card whose title carries lang="en|ml|hi".
const option = (section, name) => {
  const { value } = OPTIONS.find(o => o.name === name);
  return section.getByRole('button').filter({ has: section.page().locator(`[lang="${value}"]`) });
};

async function expectSelected(section, value) {
  for (const o of OPTIONS) {
    await expect(option(section, o.name)).toHaveAttribute('aria-pressed', String(o.value === value));
  }
}

async function expectStillLoggedIn(page) {
  await expect(page).toHaveURL(/\/patient\/settings/);
  const stored = await page.evaluate(() => ({
    token: localStorage.getItem('previu_token'),
    patient: !!localStorage.getItem('previu_patient'),
    expired: !!window.__e2eSessionExpired,
  }));
  expect(stored).toEqual({ token: TOKEN, patient: true, expired: false });
}

// The rest of the page still works: switch tabs and back.
async function expectPageWorks(page) {
  await expect(page.getByText('Choose how the Previu portal looks for you.')).toBeVisible();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await expect(page.getByText('Phone number is your login ID and cannot be changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(page.getByText('Choose how the Previu portal looks for you.')).toBeVisible();
}

function shotPath(testInfo, name) {
  const dir = process.env.LANGUAGE_SHOT_DIR;
  if (!dir) return testInfo.outputPath(name);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}

test.describe('Patient settings — Language', () => {
  test('three options, the profile\'s language selected (no GET needed)', async ({ page, baseURL }) => {
    const { log, section } = await openSettings(page, baseURL, { profileLang: 'hi', getLang: 'en' });
    await expect(section).toBeVisible();
    await expect(section).toContainText('Language');
    for (const o of OPTIONS) await expect(option(section, o.name)).toBeVisible();
    await expectSelected(section, 'hi');
    expect(log.get).toBe(0);
    expect(log.patch).toEqual([]);
    expect(log.writes).toEqual([]);
  });

  test('profile without preferredLanguage: selected from GET /api/me/language', async ({ page, baseURL }) => {
    const { log, section } = await openSettings(page, baseURL, { profileLang: undefined, getLang: 'ml' });
    await expectSelected(section, 'ml');
    expect(log.get).toBe(1);
    expect(log.writes).toEqual([]);
  });

  test('GET answers without a value: English', async ({ page, baseURL }) => {
    const { section } = await openSettings(page, baseURL, { profileLang: undefined, getLang: null });
    await expectSelected(section, 'en');
  });

  test('choosing മലയാളം: one PATCH, "Language updated.", still selected after reload', async ({ page, baseURL }) => {
    const { log, section } = await openSettings(page, baseURL, { profileLang: 'en' });
    await expectSelected(section, 'en');

    const patched = page.waitForResponse(r => r.url().endsWith('/api/me/language') && r.request().method() === 'PATCH');
    await option(section, 'മലയാളം').click();
    await patched;
    await expect(section.getByText('Language updated.')).toBeVisible();
    await expectSelected(section, 'ml');
    // Choosing the current one again sends nothing.
    await option(section, 'മലയാളം').click();
    expect(log.patch).toEqual([{ preferredLanguage: 'ml' }]);

    await page.reload();
    await expectSelected(page.locator('#language'), 'ml');
    expect(log.patch).toHaveLength(1);
    expect(log.writes).toEqual([]);
    await expectStillLoggedIn(page);
  });

  for (const status of [400, 500]) {
    test(`PATCH ${status}: error shown, previous choice kept`, async ({ page, baseURL }) => {
      const { log, section } = await openSettings(page, baseURL, { profileLang: 'en', patch: status });
      await option(section, 'हिन्दी').click();
      await expect(section.getByText(status === 400 ? 'preferredLanguage must be one of en, ml, hi' : 'Something went wrong')).toBeVisible();
      await expectSelected(section, 'en');
      await expect(section.getByText('Language updated.')).toHaveCount(0);
      expect(log.patch).toEqual([{ preferredLanguage: 'hi' }]);
      expect(log.writes).toEqual([]);
      await expectStillLoggedIn(page);
    });
  }

  test('GET 404 (backend not deployed): no Language setting, no error, page works', async ({ page, baseURL }) => {
    const { log, section } = await openSettings(page, baseURL, { profileLang: undefined, get: 404 });
    await expect.poll(() => log.get).toBe(1);
    await expect(section).toHaveCount(0);
    await expect(page.locator('.alert-error')).toHaveCount(0);
    await expectPageWorks(page);
    await expect(section).toHaveCount(0);
    expect(log.writes).toEqual([]);
    await expectStillLoggedIn(page);
  });

  test('PATCH 404: the setting goes away, no error, page works', async ({ page, baseURL }) => {
    const { log, section } = await openSettings(page, baseURL, { profileLang: 'en', patch: 404 });
    await option(section, 'മലയാളം').click();
    await expect(section).toHaveCount(0);
    await expect(page.locator('.alert-error')).toHaveCount(0);
    expect(log.patch).toEqual([{ preferredLanguage: 'ml' }]);
    await expectPageWorks(page);
    expect(log.writes).toEqual([]);
    await expectStillLoggedIn(page);
  });

  for (const status of [401, 403]) {
    test(`GET ${status}: setting hidden, patient NOT logged out`, async ({ page, baseURL }) => {
      const { log, section } = await openSettings(page, baseURL, { profileLang: undefined, get: status });
      await expect.poll(() => log.get).toBe(1);
      await expect(section).toHaveCount(0);
      await expectPageWorks(page);
      await expectStillLoggedIn(page);
    });

    test(`PATCH ${status}: error shown, previous choice kept, patient NOT logged out`, async ({ page, baseURL }) => {
      const { log, section } = await openSettings(page, baseURL, { profileLang: 'en', patch: status });
      await option(section, 'हिन्दी').click();
      await expect(section.getByText('Something went wrong')).toBeVisible();
      await expectSelected(section, 'en');
      expect(log.patch).toEqual([{ preferredLanguage: 'hi' }]);
      await expectStillLoggedIn(page);
      expect(log.writes).toEqual([]);
    });
  }

  for (const [theme, width, height] of [['LIGHT', 1280, 800], ['DARK', 1280, 800], ['LIGHT', 390, 844], ['DARK', 390, 844]]) {
    test(`layout, ${theme.toLowerCase()} ${width}: no sideways overflow, Malayalam and Hindi in Noto Sans`, async ({ page, baseURL }, testInfo) => {
      const { section } = await openSettings(page, baseURL, { theme, width, height, profileLang: 'ml' });
      await expect(section).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await section.scrollIntoViewIfNeeded();

      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const sec = document.getElementById('language');
        const wide = [sec, ...sec.querySelectorAll('*')]
          .filter(el => el.getBoundingClientRect().right > vw + 0.5)
          .map(el => el.className || el.tagName);
        const label = (lang) => sec.querySelector(`[lang="${lang}"]`);
        return {
          scrollWidth: document.documentElement.scrollWidth, clientWidth: vw, wide,
          mlFont: getComputedStyle(label('ml')).fontFamily,
          hiFont: getComputedStyle(label('hi')).fontFamily,
          mlLoaded: document.fonts.check('700 15px "Noto Sans Malayalam"', 'മലയാളം'),
          hiLoaded: document.fonts.check('700 15px "Noto Sans Devanagari"', 'हिन्दी'),
          mlHeight: label('ml').getBoundingClientRect().height,
          hiHeight: label('hi').getBoundingClientRect().height,
        };
      });
      expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth);
      expect(r.wide).toEqual([]);
      expect(r.mlFont).toContain('Noto Sans Malayalam');
      expect(r.hiFont).toContain('Noto Sans Devanagari');
      expect(r.mlLoaded).toBe(true);
      expect(r.hiLoaded).toBe(true);
      expect(r.mlHeight).toBeGreaterThan(0);
      expect(r.hiHeight).toBeGreaterThan(0);
      await expect(section.getByText('മലയാളം')).toBeVisible();
      await expect(section.getByText('हिन्दी')).toBeVisible();

      const tag = `${theme.toLowerCase()}-${width}`;
      await section.screenshot({ path: shotPath(testInfo, `language-section-${tag}.png`) });
      await page.screenshot({ path: shotPath(testInfo, `settings-preferences-${tag}.png`), fullPage: true });
    });
  }

  // The pixel comparison with main: run on both builds with LANGUAGE_SHOT_DIR
  // set and compare the files. The Language section is removed from layout
  // (display:none), so anything else that moved or changed shows up.
  for (const [theme, width, height] of [['LIGHT', 1280, 800], ['DARK', 1280, 800], ['LIGHT', 390, 844], ['DARK', 390, 844]]) {
    test(`pixel capture, ${theme.toLowerCase()} ${width}: every tab with Language masked`, async ({ page, baseURL }, testInfo) => {
      await openSettings(page, baseURL, { theme, width, height, profileLang: 'ml', hash: '' });
      await page.addStyleTag({ content: '#language { display: none !important; }' });
      await page.evaluate(() => document.fonts.ready);
      const tag = `${theme.toLowerCase()}-${width}`;
      for (const tab of ['Profile', 'Preferences', 'Health Info', 'Privacy & consent']) {
        await page.setViewportSize({ width, height });
        await page.getByRole('button', { name: tab, exact: true }).click();
        await page.mouse.move(0, 0);
        await page.evaluate(() => document.activeElement?.blur());
        // The shell scrolls an inner container, not the document, so fullPage
        // only sees one screen. Grow the viewport until nothing scrolls.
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
          path: shotPath(testInfo, `pixel-${tag}-${tab.split(' ')[0].toLowerCase()}.png`),
          fullPage: true, animations: 'disabled', caret: 'hide',
        });
      }
    });
  }
});
