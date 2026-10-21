// e2e/doctor/authed/doctor-home-desktop.spec.js
//
// The desktop layout of the doctor dashboard (/doctor/home, DoctorHomePage.jsx),
// from 769px up. The phone layout below 768px is doctor-home-mobile.spec.js;
// one test here only checks it is still in place at 390px.
//
//   greeting and date
//   Needs you now ………… a full-width panel: count and caption on the left, the
//                        top patient on the right, "View all" as its footer;
//                        a compact single line when there are no alerts
//   Today | High-risk | Coming up | Cohort | Pending
//                        one row of five from 1100px, three per row below
//   AI actions card, full width; then Risk distribution | Appointments
//
// The DOM is unchanged ("Needs you now" is still the second tile in it), so
// the reading order, the buttons and their aria-labels are what they were.
//
// Everything the page reads is answered by page.route, so the specs never
// depend on what is in the environment, and nothing is written:
//
//   - GET /doctor/appointments           → APPOINTMENTS (also the Today /
//                                           Coming up destination)
//   - GET /doctor/critical-escalations   → the day's escalations (also the
//                                           Needs you now destination)
//   - GET /doctor/patients               → PATIENTS and cohort stats (also the
//                                           High-risk / Cohort / Pending destination)
//   - GET /report-reviews/pending        → one report to review, so the AI
//                                           actions card renders (it hides
//                                           itself when every queue is empty)
//   - GET /navigators/me                 → the theme to render in
//   - every other GET                    → []
//   - every write, to any URL            → recorded and aborted; each test
//                                           asserts there were none
//
// NOTE: playwright.config.js has no doctor-authed project, so the default
// config does not pick this file up (same as doctor-home-mobile.spec.js).
// It needs a saved doctor session at e2e/.auth/doctor.json and skips cleanly
// without one. It also has to run against a build that has this layout, i.e.
// PREVIU_BASE_URL pointing at a preview or at http://localhost:3000.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('doctor');
// "Today" is the browser's local date; pin the zone and build dates in it.
const TZ = 'Asia/Kolkata';
test.use({ timezoneId: TZ });

const WIDE = [1280, 1440, 1920];
const HEIGHT = 900;
const SECTION_GAP = 24; // --section-gap

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

// YYYY-MM-DD in TZ, `days` from today.
const isoDay = (days = 0) => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const LONG_NAME = 'Diya Lakshmi Venkataraman Subramanian-Raghavendran';
const LONG_DETAIL = 'Systolic blood pressure 192 mmHg with severe headache, blurred vision and chest tightness reported '
  + 'twice in the last hour; home reading repeated after rest and still above the critical threshold. Repeat reading '
  + 'at the clinic advised, the patient has been asked to stay seated and call if the chest tightness worsens';

const PATIENTS = ['Aarav', 'Meera', 'Kabir', 'Rohan', 'Ananya', 'Vikram', 'Isha', 'Arjun'].map((firstName, i) => ({
  id: `e2e-dh-p${i + 1}`,
  firstName,
  lastName: 'Stub',
  triagePriority: ['HIGH', 'HIGH', 'HIGH', 'MODERATE', 'MODERATE', 'LOW', null, 'LOW'][i],
  status: 'ACTIVE',
}));
const STATS = { total: 23, highRisk: 3, pendingActions: 7, recentUploads: 2 };

const appt = (id, days, appointmentTime, status, bucket) => ({
  id, appointmentDate: isoDay(days), appointmentTime, status, bucket,
  appointmentType: 'FOLLOW_UP', patient: { firstName: 'Aarav', lastName: 'Stub' },
});
// Today: 3 (one completed, so 2 still to see); coming up: 2; one cancelled.
const APPOINTMENTS = [
  appt('e2e-dh-a1', 0, '09:00:00', 'COMPLETED', 'PAST'),
  appt('e2e-dh-a2', 0, '11:30:00', 'SCHEDULED', 'UPCOMING'),
  appt('e2e-dh-a3', 0, '16:00:00', 'CONFIRMED', 'UPCOMING'),
  appt('e2e-dh-a4', 2, '10:00:00', 'SCHEDULED', 'UPCOMING'),
  appt('e2e-dh-a5', 5, '12:00:00', 'PENDING', 'UPCOMING'),
  appt('e2e-dh-a6', 3, '12:00:00', 'CANCELLED', 'CANCELLED'),
];

const esc = (n, patientId, patientName, createdAt, extra = {}) => ({
  id: `e2e-dh-e${n}`, patientId, patientName, createdAt, status: 'PENDING', riskLevel: 'HIGH', ...extra,
});
// A busy day: the long-named patient has 3 alerts (the latest carries a long
// detail), Meera 2, Kabir 1 → 3 patients, 6 alerts, 2 with 2+.
const CRITICAL_DAY = [
  esc(1, 'e2e-dh-p9', LONG_NAME, '2026-10-21T08:10:00Z', { acuteAlertDetail: LONG_DETAIL }),
  esc(2, 'e2e-dh-p9', LONG_NAME, '2026-10-21T06:00:00Z'),
  esc(3, 'e2e-dh-p9', LONG_NAME, '2026-10-20T22:00:00Z', { status: 'NOTIFIED' }),
  esc(4, 'e2e-dh-p2', '', '2026-10-21T05:00:00Z', { acuteAlertDetail: 'SpO2 86%' }),
  esc(5, 'e2e-dh-p2', '', '2026-10-21T04:00:00Z', { status: 'ESCALATED' }),
  esc(6, 'e2e-dh-p3', 'Kabir Stub', '2026-10-21T03:00:00Z'),
];
// Alerts, but nobody with 2+.
const SINGLE_ALERTS = [
  esc(1, 'e2e-dh-p1', 'Aarav Stub', '2026-10-21T08:00:00Z'),
  esc(2, 'e2e-dh-p2', 'Meera Stub', '2026-10-21T07:00:00Z'),
];

const TO_REVIEW = [
  { triageResultId: 'e2e-dh-t1', patientId: 'e2e-dh-p1', patientName: 'Aarav Stub', riskLevel: 'HIGH', riskScore: 72,
    drawDate: '2026-10-19', suggestedActions: [{ id: 'e2e-dh-s1', title: 'Statin review', priority: 'HIGH' }] },
];

const BUSY = { escalations: CRITICAL_DAY, patients: PATIENTS, stats: STATS, appointments: APPOINTMENTS, reviews: TO_REVIEW };
const QUIET = { escalations: [], patients: [], stats: { total: 0, highRisk: 0, pendingActions: 0, recentUploads: 0 }, appointments: [], reviews: [] };

async function stubPage(page, { theme = 'DARK', day = BUSY } = {}) {
  const calls = { blockedWrites: [] };

  // Registered first, so it is tried last: a write to any URL, API or not.
  await page.route('**/*', (route) => {
    const req = route.request();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.fallback();
    calls.blockedWrites.push(`${req.method()} ${req.url()}`);
    return route.abort();
  });

  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'GET') return route.fulfill(json([]));
    calls.blockedWrites.push(`${req.method()} ${new URL(req.url()).pathname}`);
    return route.abort();
  });

  const getOnly = body => route => (route.request().method() === 'GET' ? route.fulfill(json(body)) : route.fallback());
  await page.route(/\/api\/navigators\/me(\?|$)/, getOnly({ theme }));
  await page.route(/\/api\/report-reviews\/pending(\?|$)/, getOnly(day.reviews || []));
  await page.route(/\/api\/doctor\/appointments(\?|$)/, getOnly(day.appointments));
  await page.route(/\/api\/doctor\/critical-escalations(\?|$)/, getOnly(day.escalations));
  await page.route(/\/api\/doctor\/patients(\?|$)/, getOnly({
    patients: day.patients, totalPages: 1, totalElements: day.patients.length, page: 0, stats: day.stats,
  }));

  return calls;
}

const tile = (page, key) => page.locator(`.dhome-stats .dhome-stat--${key}`);
const STRIP = ['today', 'risk', 'upcoming', 'cohort', 'pending'];

// Loaded: the values are numbers, not the "—" placeholder, and the fade-in
// (a 16px upward slide) has ended.
async function openLoaded(page, { reviews = true } = {}) {
  await page.goto('/doctor/home');
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
  await expect(tile(page, 'today').locator('.stat-value')).not.toHaveText('—', { timeout: 20_000 });
  if (reviews) await expect(page.locator('#report-reviews')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
}

async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

const box = async (locator) => {
  const b = await locator.boundingBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.x + b.width, bottom: b.y + b.height };
};

async function hasNoHorizontalScroll(page) {
  return page.evaluate(() => {
    const mc = document.querySelector('.main-content');
    return document.documentElement.scrollWidth <= window.innerWidth
      && (!mc || mc.scrollWidth <= mc.clientWidth);
  });
}

// Lowest contrast between text and its composited background, for every
// visible element matching `selector`.
async function minContrast(page, selector) {
  return page.locator(selector).evaluateAll((els) => {
    const parse = (s) => {
      const p = (s.match(/rgba?\(([^)]+)\)/) || [, '0 0 0 0'])[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
    const lum = c => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const results = els.filter(el => el.offsetParent !== null && el.textContent.trim()).map((el) => {
      const layers = [];
      for (let n = el; n; n = n.parentElement) {
        const bg = parse(getComputedStyle(n).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] >= 1) break;
      }
      let bg = [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
      const fg = over(parse(getComputedStyle(el).color), bg);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      return { text: el.textContent.trim().slice(0, 30), ratio: (a + 0.05) / (b + 0.05) };
    });
    return results.sort((x, y) => x.ratio - y.ratio)[0] || null;
  });
}

// The aria-labels, exactly as the page has always built them, in DOM order.
const ARIA = [
  'Today: 3. Open appointments',
  'Needs you now: 3. Open escalations',
  'High-risk patients: 3. Open patients',
  'Coming up: 2. Open appointments',
  'Patients in cohort: 23. Open patients',
  'Pending actions: 7. Open patients',
];
const LABELS = ['Today', 'Needs you now', 'High-risk patients', 'Coming up', 'Patients in cohort', 'Pending actions'];
const CAPTIONS = ['2 still to see', 'patients · 6 unacknowledged critical alerts', 'of 8 assigned',
  'next appointments', 'assigned to you', 'action items open'];

let calls;

test.beforeEach(() => {
  test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
});

test.afterEach(() => {
  if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
  calls = undefined;
});

for (const width of WIDE) {
  test.describe(`Doctor dashboard — desktop at ${width}px`, () => {
    test.use({ viewport: { width, height: HEIGHT } });

    test('a busy day: Needs you now full width on top, five tiles in one row, AI actions full width', async ({ page }) => {
      calls = await stubPage(page);
      await openLoaded(page);

      // DOM order, labels, captions and aria-labels are unchanged.
      const buttons = page.locator('.dhome-stats > button');
      expect(await buttons.evaluateAll(els => els.map(el => el.getAttribute('aria-label')))).toEqual(ARIA);
      await expect(page.locator('.dhome-stats > button').first()).toHaveClass(/stat-card/);
      await expect(page.locator('.dhome-stats .stat-label')).toHaveText(LABELS, { useInnerText: true, ignoreCase: true });
      await expect(page.locator('.dhome-stats .stat-change')).toHaveText(CAPTIONS);
      for (const c of await page.locator('.dhome-stats .stat-change').all()) await expect(c).toBeVisible();
      await expect(page.locator('.dhome .stat-icon:visible')).toHaveCount(6);
      await expect(page.locator('.dhome-label-short:visible')).toHaveCount(0);
      // Not the phone strip: no strip surface, full-size numbers and greeting.
      expect(await page.locator('.dhome-stats').evaluate(el => getComputedStyle(el, '::before').content)).toBe('none');
      expect(await page.locator('.dhome-stats .stat-value').evaluateAll(els => els.map(el => getComputedStyle(el).fontSize)))
        .toEqual(Array(6).fill('30px'));
      expect(await page.locator('.dhome .page-title').evaluate(el => getComputedStyle(el).fontSize)).toBe('26px');

      // Needs you now: the whole content width, above every other tile, the
      // red edge kept, still the one button.
      const root = await box(page.locator('.dhome'));
      const urgent = tile(page, 'urgent');
      await expect(urgent).toHaveJSProperty('tagName', 'BUTTON');
      await expect(urgent).toHaveClass(/stat-card--alert/);
      expect(await urgent.evaluate(el => getComputedStyle(el).borderLeftWidth)).toBe('3px');
      const u = await box(urgent);
      expect(Math.abs(u.x - root.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(u.w - root.w)).toBeLessThanOrEqual(1);

      // The five tiles: one row, equal widths and heights, content at the top.
      const cells = [];
      for (const key of STRIP) cells.push(await box(tile(page, key)));
      for (const c of cells) {
        expect(Math.round(c.y)).toBe(Math.round(cells[0].y));
        expect(Math.abs(c.w - cells[0].w)).toBeLessThanOrEqual(1);
        expect(Math.abs(c.h - cells[0].h)).toBeLessThanOrEqual(1);
        expect(c.y).toBeGreaterThanOrEqual(u.bottom);
      }
      for (let i = 1; i < cells.length; i++) expect(cells[i].x).toBeGreaterThan(cells[i - 1].right);
      expect(Math.abs(cells[0].x - root.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(cells[4].right - root.right)).toBeLessThanOrEqual(1);
      for (const key of STRIP) {
        const t = tile(page, key);
        const pad = parseFloat(await t.evaluate(el => getComputedStyle(el).paddingTop));
        const head = await box(t.locator('.stat-card-head'));
        expect(head.y - (await box(t)).y).toBeLessThanOrEqual(pad + 2);
      }
      // The tile's own colour on its value: amber for High-risk and Pending,
      // red for Needs you now (with alerts), the plain text colour otherwise.
      const color = key => tile(page, key).locator('.stat-value').evaluate(el => getComputedStyle(el).color);
      expect(await color('risk')).toBe(await color('pending'));
      expect(await color('risk')).not.toBe(await color('today'));
      expect(await color('urgent')).toBe(await urgent.locator('.badge-critical').evaluate(el => getComputedStyle(el).color));

      // Inside the panel: the count and caption on the left, the top patient,
      // its chip and the latest alert (two lines, full text in the title) on
      // the right, "+1 more" kept, "View all" the full-width footer.
      const value = await box(urgent.locator('.stat-value'));
      const caption = await box(urgent.locator('.stat-change'));
      const top = urgent.locator('.dhome-urgent-list > .card-row-body');
      const t = await box(top);
      expect(t.x).toBeGreaterThan(Math.max(value.right, caption.right));
      expect(t.y).toBeLessThan(caption.bottom);
      await expect(top.locator('.card-row-title')).toContainText(LONG_NAME);
      expect(await urgent.locator('.badge-critical').evaluate(el => el.innerText)).toBe('CRITICAL × 3');
      const latest = urgent.locator('.dhome-urgent-latest');
      const full = await latest.textContent();
      expect(full).toContain(LONG_DETAIL);
      await expect(latest).toHaveAttribute('title', full);
      const clamp = await latest.evaluate(el => ({
        clipped: el.scrollHeight > el.clientHeight + 1,
        lines: el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
      }));
      expect(clamp.clipped).toBe(true);
      expect(Math.round(clamp.lines)).toBe(2);
      await expect(urgent.getByText('+1 more patient with 2+ alerts')).toBeVisible();
      expect(await urgent.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      const all = urgent.locator('.dhome-urgent-all');
      await expect(all).toHaveText('View all in Escalations →');
      const a = await box(all);
      expect(Math.round(a.h)).toBeGreaterThanOrEqual(44);
      expect(a.y).toBeGreaterThanOrEqual(t.bottom);
      expect(Math.abs(a.bottom - u.bottom)).toBeLessThanOrEqual(2);
      expect(a.w).toBeGreaterThanOrEqual(u.w - 4);

      // The AI actions card: full width, below the tiles; then the two
      // summary cards side by side.
      const ai = await box(page.locator('#report-reviews'));
      expect(Math.abs(ai.x - root.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(ai.w - root.w)).toBeLessThanOrEqual(1);
      await expect(page.locator('#report-reviews')).toContainText('Recommendations');
      const cards = page.locator('.dhome .detail-grid--2 > .card');
      await expect(cards.locator('.card-title')).toHaveText(['Risk distribution', 'Appointments']);
      const [risk, appts] = [await box(cards.nth(0)), await box(cards.nth(1))];
      expect(Math.round(risk.y)).toBe(Math.round(appts.y));
      expect(appts.x).toBeGreaterThan(risk.right);

      // One gap between the sections: header → panel, panel → tiles, tiles →
      // AI actions, AI actions → summary cards.
      const header = await box(page.locator('.dhome .page-header'));
      const gaps = [u.y - header.bottom, cells[0].y - u.bottom, ai.y - cells[0].bottom, risk.y - ai.bottom];
      for (const g of gaps) expect(Math.round(g)).toBe(SECTION_GAP);

      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });

    test('a quiet day: Needs you now is one compact line, the tiles still one row', async ({ page }) => {
      calls = await stubPage(page, { day: QUIET });
      await openLoaded(page, { reviews: false });

      const urgent = tile(page, 'urgent');
      await expect(urgent).not.toHaveClass(/stat-card--alert/);
      await expect(urgent.locator('.stat-value')).toHaveText('0');
      await expect(urgent.locator('.stat-change')).toHaveText('patients · 0 unacknowledged critical alerts');
      // The list renders empty and takes no room; no "View all".
      await expect(urgent.locator('.dhome-urgent-list')).toHaveCount(1);
      await expect(urgent.locator('.dhome-urgent-list')).toBeHidden();
      await expect(urgent.locator('.dhome-urgent-all')).toHaveCount(0);
      const u = await box(urgent);
      const root = await box(page.locator('.dhome'));
      expect(Math.abs(u.w - root.w)).toBeLessThanOrEqual(1);
      // One line: label, count and caption share a row.
      const [l, v, c] = [await box(urgent.locator('.stat-label')), await box(urgent.locator('.stat-value')), await box(urgent.locator('.stat-change'))];
      expect(v.x).toBeGreaterThan(l.right);
      expect(c.x).toBeGreaterThan(v.right);
      for (const b of [l, v, c]) expect(b.y).toBeLessThan(u.y + u.h / 2 + 4);
      expect(u.h).toBeLessThanOrEqual(64);
      // No red on the 0, only with the red edge.
      expect(await urgent.locator('.stat-value').evaluate(el => getComputedStyle(el).color))
        .toBe(await tile(page, 'today').locator('.stat-value').evaluate(el => getComputedStyle(el).color));

      const cells = [];
      for (const key of STRIP) cells.push(await box(tile(page, key)));
      for (const cell of cells) expect(Math.round(cell.y)).toBe(Math.round(cells[0].y));
      await expect(page.locator('.dhome-stats .dhome-cell .stat-value')).toHaveText(['0', '0', '0', '0', '0']);

      // The AI actions card hides itself; the summary cards follow the tiles
      // at the same section gap.
      await expect(page.locator('#report-reviews')).toHaveCount(0);
      const risk = await box(page.locator('.dhome .detail-grid--2 > .card').first());
      expect(Math.round(risk.y - cells[0].bottom)).toBe(SECTION_GAP);
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });
  });
}

test.describe('Doctor dashboard — desktop at 1280px, details', () => {
  test.use({ viewport: { width: 1280, height: HEIGHT } });

  test('alerts but nobody with 2+: "No patient has 2+" takes the top patient\'s place', async ({ page }) => {
    calls = await stubPage(page, { day: { ...BUSY, escalations: SINGLE_ALERTS } });
    await openLoaded(page);
    const urgent = tile(page, 'urgent');
    await expect(urgent.locator('.stat-value')).toHaveText('2');
    const none = urgent.getByText('No patient has 2+ critical alerts.');
    await expect(none).toBeVisible();
    await expect(urgent.locator('.badge-critical')).toHaveCount(0);
    expect((await box(none)).x).toBeGreaterThan((await box(urgent.locator('.stat-change'))).right);
    expect(Math.round((await box(urgent.locator('.dhome-urgent-all'))).h)).toBeGreaterThanOrEqual(44);
  });

  const DESTINATIONS = [
    ['today', /\/doctor\/appointments$/],
    ['urgent', /\/doctor\/escalations$/],
    ['risk', /\/doctor\/patients$/],
    ['upcoming', /\/doctor\/appointments$/],
    ['cohort', /\/doctor\/patients$/],
    ['pending', /\/doctor\/patients$/],
  ];
  for (const [key, url] of DESTINATIONS) {
    test(`a click on the ${key} tile goes where it always has`, async ({ page }) => {
      calls = await stubPage(page);
      await openLoaded(page);
      // Click the tile's lower right, away from its number.
      const b = await box(tile(page, key));
      await page.mouse.click(b.x + b.w * 0.8, b.y + b.h * 0.85);
      await expect(page).toHaveURL(url);
      await page.goBack();
      await expect(page).toHaveURL(/\/doctor\/home$/);
    });
  }

  test('keyboard: every tile in DOM order with a visible focus ring', async ({ page }) => {
    calls = await stubPage(page);
    await openLoaded(page);
    const order = ['today', 'urgent', ...STRIP.slice(1)];
    await tile(page, 'today').focus();
    await page.keyboard.press('Shift+Tab');
    for (const key of order) {
      await page.keyboard.press('Tab');
      const t = tile(page, key);
      await expect(t).toBeFocused();
      const ring = await t.evaluate(el => ({ style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth }));
      expect(ring).toEqual({ style: 'solid', width: '2px' });
    }
  });

  for (const theme of ['DARK', 'LIGHT']) {
    test(`contrast is at least 4.5:1 in the ${theme.toLowerCase()} theme`, async ({ page }) => {
      calls = await stubPage(page, { theme });
      await openLoaded(page);
      await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
      for (const sel of ['.dhome .page-title', '.dhome .page-subtitle',
        '.dhome-stats .stat-label', '.dhome-stats .stat-value', '.dhome-stats .stat-change',
        '.dhome-urgent .card-row-title', '.dhome-urgent .card-row-meta', '.dhome-urgent .badge-critical', '.dhome-urgent-all']) {
        const worst = await minContrast(page, sel);
        expect(worst, sel).not.toBeNull();
        expect(worst.ratio, `${sel} "${worst.text}"`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test.describe('Doctor dashboard — 769px to 1100px', () => {
  test.use({ viewport: { width: 900, height: HEIGHT } });

  test('at 900px: Needs you now full width, then three tiles per row', async ({ page }) => {
    calls = await stubPage(page);
    await openLoaded(page);
    const root = await box(page.locator('.dhome'));
    const u = await box(tile(page, 'urgent'));
    expect(Math.abs(u.w - root.w)).toBeLessThanOrEqual(1);
    const cells = [];
    for (const key of STRIP) cells.push(await box(tile(page, key)));
    const rows = [...new Set(cells.map(c => Math.round(c.y)))];
    expect(rows).toHaveLength(2);
    expect(cells.filter(c => Math.round(c.y) === rows[0])).toHaveLength(3);
    expect(Math.round(cells[3].x)).toBe(Math.round(cells[0].x));
    expect(Math.round(cells[4].x)).toBe(Math.round(cells[1].x));
    for (const c of cells) expect(c.y).toBeGreaterThanOrEqual(u.bottom);
    for (const c of await page.locator('.dhome-stats .stat-change').all()) await expect(c).toBeVisible();
    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  test('five per row from 1100px, three below it, and no horizontal scroll from 769px to 1920px', async ({ page }) => {
    calls = await stubPage(page);
    await openLoaded(page);
    const perFirstRow = async () => {
      const ys = await page.locator('.dhome-stats .dhome-cell').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().y)));
      return ys.filter(y => y === ys[0]).length;
    };
    for (const width of [769, 800, 900, 1024, 1099, 1100, 1180, 1280, 1366, 1440, 1600, 1920]) {
      await page.setViewportSize({ width, height: HEIGHT });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      expect(await perFirstRow(), `tiles in the first row at ${width}px`).toBe(width >= 1100 ? 5 : 3);
      expect(await hasNoHorizontalScroll(page), `no horizontal scroll at ${width}px`).toBe(true);
    }
  });
});

test.describe('Doctor dashboard — phone untouched', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('at 390px the phone layout is still the strip (doctor-home-mobile.spec.js has the detail)', async ({ page }) => {
    calls = await stubPage(page);
    await openLoaded(page);
    await expect(page.locator('.dhome .stat-icon:visible')).toHaveCount(0);
    const strip = await page.locator('.dhome-stats').evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return { content: s.content, row: `${s.gridRowStart} / ${s.gridRowEnd}` };
    });
    expect(strip).toEqual({ content: '""', row: '2 / 4' });
    const ys = await page.locator('.dhome-stats .dhome-cell').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().y)));
    expect(ys.filter(y => y === ys[0])).toHaveLength(3);
    for (const c of await page.locator('.dhome-cell .stat-change').all()) await expect(c).toBeHidden();
    expect(await page.locator('.dhome-urgent-list').evaluate(el => getComputedStyle(el).display)).toBe('flex');
    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });
});
