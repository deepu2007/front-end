// e2e/patient/authed/onboarding-dark.spec.js
//
// /patient/onboarding, step 1 ("Getting started" — the first screen a new
// patient sees after login), in the dark theme. --brand-dark and --text-inverse
// both collapse to the same near-black there, so the hero heading was drawn in
// the colour of its own background (1:1), and the current step dot and the
// "Get started" button sat at ~1.04:1 on the black page. Light theme must not
// change.
//
// Every GET is stubbed — the patient profile comes back as a first-login
// patient (onboardingSeenAt null) in the theme under test — and every non-GET
// is aborted and recorded. The page stamps its one showing with
// POST /patients/{id}/onboarding-seen on mount; that is by design and is the
// only write allowed (aborted, so it never reaches the backend). Nothing else
// may be attempted.
//
// Only the saved session's patient identity is used, written into the app's
// own origin — so this runs against a local build as well as a deployed one —
// with a placeholder token, since no request ever leaves the browser.
const fs = require('fs');
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const API_URL = /\/api\//;
const ONBOARDING_SEEN = /\/api\/patients\/[^/]+\/onboarding-seen$/;

function savedPatient() {
  const { origins = [] } = JSON.parse(fs.readFileSync(authFilePath('patient'), 'utf8'));
  for (const o of origins) {
    const entry = (o.localStorage || []).find(e => e.name === 'previu_patient');
    if (entry) return JSON.parse(entry.value);
  }
  return null;
}

async function openOnboarding(page, baseURL, theme, { width, height }) {
  const patient = savedPatient();
  expect(patient?.id, 'saved session has a patient').toBeTruthy();
  await page.setViewportSize({ width, height });

  await page.addInitScript(p => {
    localStorage.setItem('previu_patient', p);
    localStorage.setItem('previu_token', 'e2e-placeholder-token');
  }, JSON.stringify(patient));

  const writes = [];
  const appOrigin = new URL(baseURL).origin;
  await page.route(() => true, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const isApi = API_URL.test(url.pathname);
    if (url.origin === appOrigin && !isApi) return route.fallback(); // the app's own bundle
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${url.pathname}`);
      return route.abort();
    }
    if (url.pathname.endsWith(`/patients/${patient.id}`)) {
      return route.fulfill({ json: { ...patient, theme, onboardingSeenAt: null, gender: 'FEMALE' } });
    }
    if (url.pathname.endsWith('/avatar')) return route.fulfill({ status: 404, json: {} });
    if (isApi) return route.fulfill({ json: [] });
    return route.fulfill({ status: 200, body: '' }); // fonts, third-party scripts
  });

  await page.goto('/patient/onboarding');
  await expect(page).toHaveURL(/\/patient\/onboarding$/);
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme === 'DARK' ? 'dark' : 'light');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // The step dots animate their colour; read them once they've settled.
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
  return { writes };
}

// Contrast of the heading, each step dot and the "Get started" button against
// what is actually painted behind them (backgrounds composited up the tree).
// Elements are found by structure, not by class, so this reads the same on a
// build that predates the fix.
function measure(page) {
  return page.evaluate(() => {
    const parse = s => { const v = s.match(/[\d.]+/g).map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
    const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
    const lum = c => {
      const ch = x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const behind = el => {
      const chain = [];
      for (let n = el.parentElement; n; n = n.parentElement) chain.unshift(n);
      return chain.reduce((c, n) => { const b = parse(getComputedStyle(n).backgroundColor); return b.a > 0 ? over(b, c) : c; },
        { r: 255, g: 255, b: 255, a: 1 });
    };
    const fill = el => over(parse(getComputedStyle(el).backgroundColor), behind(el));

    const h1 = document.querySelector('main h1');
    const btn = [...document.querySelectorAll('main button')].find(b => /Get started/.test(b.textContent));
    const dots = [...btn.parentElement.parentElement.firstElementChild.children];
    const h1Bg = behind(h1);
    const btnFill = fill(btn);
    return {
      heading: ratio(over(parse(getComputedStyle(h1).color), h1Bg), h1Bg),
      dots: dots.map(d => ({ current: d.offsetWidth > d.offsetHeight, ratio: ratio(fill(d), behind(d)) })),
      buttonText: ratio(over(parse(getComputedStyle(btn).color), btnFill), btnFill),
      buttonFill: ratio(btnFill, behind(btn)),
    };
  });
}

async function noHorizontalOverflow(page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

// Scrolled to the end of the page's scroll container, the whole button is on
// screen and nothing (the phone bottom tab bar) is drawn over either edge.
async function expectGetStartedReachable(page) {
  const r = await page.evaluate(() => {
    const main = document.querySelector('main');
    main.scrollTop = main.scrollHeight;
    const btn = [...main.querySelectorAll('button')].find(b => /Get started/.test(b.textContent));
    const box = btn.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const hits = (y) => btn.contains(document.elementFromPoint(cx, y));
    return {
      top: box.top, bottom: box.bottom, viewport: window.innerHeight,
      topEdgeClear: hits(box.top + 2), bottomEdgeClear: hits(box.bottom - 2),
    };
  });
  expect(r.top, '"Get started" top on screen').toBeGreaterThanOrEqual(0);
  expect(r.bottom, '"Get started" bottom on screen').toBeLessThanOrEqual(r.viewport);
  expect(r.topEdgeClear, '"Get started" top edge not covered').toBe(true);
  expect(r.bottomEdgeClear, '"Get started" bottom edge not covered').toBe(true);
}

const SIZES = [{ width: 1280, height: 720 }, { width: 390, height: 844 }];

test.describe('Patient onboarding — dark theme', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  });

  for (const size of SIZES) {
    test(`dark ${size.width}x${size.height}: heading, step dots and Get started are visible and reachable`, async ({ page, baseURL }) => {
      const { writes } = await openOnboarding(page, baseURL, 'DARK', size);

      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome to Previu Health');

      const m = await measure(page);
      expect(m.heading, 'heading text contrast').toBeGreaterThanOrEqual(4.5);
      expect(m.dots).toHaveLength(3);
      m.dots.forEach((d, i) => expect(d.ratio, `step dot ${i + 1} contrast`).toBeGreaterThanOrEqual(3));
      expect(m.buttonText, '"Get started" text contrast').toBeGreaterThanOrEqual(4.5);
      expect(m.buttonFill, '"Get started" fill vs page').toBeGreaterThanOrEqual(3);

      await noHorizontalOverflow(page);

      await expectGetStartedReachable(page);
      // Step 2 is local state; its reads are stubbed like every other GET.
      await page.getByRole('button', { name: /Get started/ }).click();
      await expect(page.getByRole('heading', { name: 'Tell us about your health' })).toBeVisible();

      expect(writes.filter(w => !ONBOARDING_SEEN.test(w.split(' ')[1]))).toEqual([]);
    });
  }

  for (const size of SIZES) {
    test(`light ${size.width}x${size.height}: the same elements stay visible`, async ({ page, baseURL }) => {
      const { writes } = await openOnboarding(page, baseURL, 'LIGHT', size);

      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome to Previu Health');

      const m = await measure(page);
      expect(m.heading, 'heading text contrast').toBeGreaterThanOrEqual(4.5);
      // Only the current dot. The light theme's inactive dots (--bg-hover on
      // --bg-canvas) are ~1.04:1 — a separate, pre-existing light-theme issue
      // this dark-only change deliberately leaves pixel-identical.
      const current = m.dots.filter(d => d.current);
      expect(current).toHaveLength(1);
      expect(current[0].ratio, 'current step dot contrast').toBeGreaterThanOrEqual(3);
      expect(m.buttonText, '"Get started" text contrast').toBeGreaterThanOrEqual(4.5);
      expect(m.buttonFill, '"Get started" fill vs page').toBeGreaterThanOrEqual(3);

      await noHorizontalOverflow(page);

      await expectGetStartedReachable(page);

      expect(writes.filter(w => !ONBOARDING_SEEN.test(w.split(' ')[1]))).toEqual([]);
    });
  }
});
