// e2e/doctor/authed/doctor-home-mobile.spec.js
//
// The phone layout of the doctor dashboard (/doctor/home, DoctorHomePage.jsx),
// following the navigator Dashboard and the doctor lists
// (doctor-lists-mobile.spec.js). Below 768px: a compact greeting, "Needs you
// now" first and full width (it stays second in the DOM), the other five
// tiles as one bordered strip of three cells per row, then the AI actions
// card and the two summary cards. Above 768px the page is unchanged, and the
// last tests pin that.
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
// config does not pick this file up (same as doctor-lists-mobile.spec.js).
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

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const GUTTER = 16; // .main-content padding on phones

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
  + 'twice in the last hour; home reading repeated after rest and still above the critical threshold';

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
// Three patients with alerts: the long-named one has 3 (the latest carries a
// long detail), Meera 2, Kabir 1 → 3 patients, 6 alerts, 2 with 2+.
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

async function stubPage(page, { theme = 'DARK', day = BUSY, hold } = {}) {
  const calls = { blockedWrites: [], gets: [] };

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

  // `hold`: a promise the three dashboard requests wait on (the loading state).
  const getOnly = handler => async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    calls.gets.push(new URL(route.request().url()).pathname);
    if (hold) await hold;
    return handler(route);
  };

  await page.route(/\/api\/navigators\/me(\?|$)/, route => (route.request().method() === 'GET'
    ? route.fulfill(json({ theme })) : route.fallback()));
  await page.route(/\/api\/report-reviews\/pending(\?|$)/, route => (route.request().method() === 'GET'
    ? route.fulfill(json(day.reviews || [])) : route.fallback()));
  await page.route(/\/api\/doctor\/appointments(\?|$)/, getOnly(route => route.fulfill(json(day.appointments))));
  await page.route(/\/api\/doctor\/critical-escalations(\?|$)/, getOnly(route => route.fulfill(json(day.escalations))));
  await page.route(/\/api\/doctor\/patients(\?|$)/, getOnly(route => route.fulfill(json({
    patients: day.patients, totalPages: 1, totalElements: day.patients.length, page: 0, stats: day.stats,
  }))));

  return calls;
}

async function open(page) {
  await page.goto('/doctor/home');
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
}

const tile = (page, key) => page.locator(`.dhome-stats .dhome-stat--${key}`);
const STRIP = ['today', 'risk', 'upcoming', 'cohort', 'pending'];

// Loaded: the values are numbers, not the "—" placeholder.
async function openLoaded(page) {
  await open(page);
  await expect(tile(page, 'today').locator('.stat-value')).not.toHaveText('—', { timeout: 20_000 });
  await settle(page);
}

// Lowest contrast between text and its composited background, for every
// visible element matching `selector`. Cells of the stat strip are
// transparent over the strip's ::before surface, so that is their backdrop.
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
      const inCell = !!el.closest('.dhome-cell');
      const layers = [];
      for (let n = el; n; n = n.parentElement) {
        const bg = parse(getComputedStyle(n).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] >= 1) break;
        if (inCell && n.classList.contains('dhome-stats')) {
          const strip = parse(getComputedStyle(n, '::before').backgroundColor);
          if (strip[3] > 0) layers.push(strip);
          if (strip[3] >= 1) break;
        }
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

async function hasNoHorizontalScroll(page) {
  return page.evaluate(() => {
    const mc = document.querySelector('.main-content');
    return document.documentElement.scrollWidth <= window.innerWidth
      && (!mc || mc.scrollWidth <= mc.clientWidth);
  });
}

// The page enters with .fade-in-up (16px upward slide); measure after it ends.
async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

const tabBarTop = page => page.locator('.doctor-bottom-tabs').evaluate(el => el.getBoundingClientRect().top);

// The aria-labels, exactly as the page has always built them.
const ARIA = [
  'Today: 3. Open appointments',
  'Needs you now: 3. Open escalations',
  'High-risk patients: 3. Open patients',
  'Coming up: 2. Open appointments',
  'Patients in cohort: 23. Open patients',
  'Pending actions: 7. Open patients',
];

let calls;

test.describe('Doctor dashboard — phone layout', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test.beforeEach(() => {
    test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
  });

  test.afterEach(() => {
    if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
    calls = undefined;
  });

  test('a day with critical alerts: Needs you now first and full width, then the strip', async ({ page }) => {
    calls = await stubPage(page);
    await openLoaded(page);

    // The DOM order (and so the reading and tab order) is unchanged.
    const buttons = page.locator('.dhome-stats > button');
    expect(await buttons.evaluateAll(els => els.map(el => el.getAttribute('aria-label')))).toEqual(ARIA);

    // Greeting: at most 22px; date 13px muted.
    const title = page.locator('.dhome .page-title');
    await expect(title).toHaveText(/^Good (morning|afternoon|evening), /);
    expect(parseFloat(await title.evaluate(el => getComputedStyle(el).fontSize))).toBeLessThanOrEqual(22);
    const date = page.locator('.dhome .page-subtitle');
    expect(await date.evaluate(el => getComputedStyle(el).fontSize)).toBe('13px');
    const muted = await page.locator('.dhome').evaluate((root) => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--text-muted)';
      root.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    });
    expect(await date.evaluate(el => getComputedStyle(el).color)).toBe(muted);

    // Needs you now: above every other tile, full width, red edge, no icon tile.
    const urgent = tile(page, 'urgent');
    const u = await urgent.boundingBox();
    for (const key of STRIP) expect(u.y + u.height).toBeLessThanOrEqual((await tile(page, key).boundingBox()).y);
    expect(u.width).toBeGreaterThanOrEqual(0.9 * (PHONE.width - 2 * GUTTER));
    await expect(urgent).toHaveClass(/stat-card--alert/);
    expect(await urgent.evaluate(el => getComputedStyle(el).borderLeftWidth)).toBe('3px');
    await expect(page.locator('.dhome .stat-icon:visible')).toHaveCount(0);

    // The number and its caption share a line.
    const value = await urgent.locator('.stat-value').boundingBox();
    const caption = urgent.locator('.stat-change');
    await expect(caption).toHaveText('patients · 6 unacknowledged critical alerts');
    const c = await caption.boundingBox();
    expect(c.x).toBeGreaterThan(value.x + value.width);
    expect(c.y).toBeLessThan(value.y + value.height);
    expect(c.y + c.height).toBeGreaterThan(value.y);

    // The top patient (the long name, wrapped inside the tile), its chip, the
    // latest alert clamped to two lines with the full text in a title.
    const top = urgent.locator('.card-row-title');
    await expect(top).toContainText(LONG_NAME);
    await expect(urgent.locator('.badge-critical')).toHaveText(/^critical × 3$/i);
    expect(await urgent.locator('.badge-critical').evaluate(el => el.innerText)).toBe('CRITICAL × 3');
    expect(await urgent.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const latest = urgent.locator('.dhome-urgent-latest');
    const full = await latest.textContent();
    expect(full).toContain(LONG_DETAIL);
    expect(full).toMatch(/^Latest .+ · /);
    await expect(latest).toHaveAttribute('title', full);
    const clamp = await latest.evaluate(el => ({
      clipped: el.scrollHeight > el.clientHeight + 1,
      lines: el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
    }));
    expect(clamp.clipped).toBe(true);
    expect(Math.round(clamp.lines)).toBe(2);
    await expect(urgent.getByText('+1 more patient with 2+ alerts')).toBeVisible();
    const viewAll = urgent.locator('.dhome-urgent-all');
    await expect(viewAll).toHaveText('View all in Escalations →');
    expect(Math.round((await viewAll.boundingBox()).height)).toBeGreaterThanOrEqual(44);

    // The strip: five cells, three per row over two rows, number above a short
    // label, no caption, inside one bordered surface.
    const cells = page.locator('.dhome-stats .dhome-cell');
    await expect(cells).toHaveCount(5);
    const boxes = await cells.evaluateAll(els => els.map(el => el.getBoundingClientRect()).map(r => ({ x: r.x, y: r.y, w: r.width, h: r.height })));
    const rows = [...new Set(boxes.map(b => Math.round(b.y)))];
    expect(rows).toHaveLength(2);
    expect(boxes.filter(b => Math.round(b.y) === rows[0])).toHaveLength(3);
    expect(boxes.filter(b => Math.round(b.y) === rows[1])).toHaveLength(2);
    expect(Math.round(boxes[3].x)).toBe(Math.round(boxes[0].x));
    expect(Math.round(boxes[4].x)).toBe(Math.round(boxes[1].x));
    for (const b of boxes) expect(Math.round(b.h)).toBeGreaterThanOrEqual(44);
    const strip = await page.locator('.dhome-stats').evaluate((el) => {
      const s = getComputedStyle(el, '::before');
      return { content: s.content, border: s.borderTopStyle, row: `${s.gridRowStart} / ${s.gridRowEnd}`, col: `${s.gridColumnStart} / ${s.gridColumnEnd}` };
    });
    expect(strip).toEqual({ content: '""', border: 'solid', row: '2 / 4', col: '1 / -1' });
    expect(await cells.evaluateAll(els => els.map(el => getComputedStyle(el).boxShadow))).toEqual(Array(5).fill('none'));

    await expect(cells.locator('.dhome-label-short')).toHaveText(['Today', 'High-risk', 'Coming up', 'Cohort', 'Pending']);
    for (const short of await cells.locator('.dhome-label-short').all()) await expect(short).toBeVisible();
    await expect(cells.locator('.stat-value')).toHaveText(['3', '3', '2', '23', '7']);
    for (const cell of await cells.all()) {
      await expect(cell.locator('.stat-change')).toBeHidden();
      const [v, l] = [await cell.locator('.stat-value').boundingBox(), await cell.locator('.dhome-label-short').boundingBox()];
      expect(v.y + v.height).toBeLessThanOrEqual(l.y + 1);
    }
    // The long label is still there for screen readers, visually hidden.
    await expect(tile(page, 'risk').locator('.dhome-label-long')).toHaveText('High-risk patients');
    expect(await tile(page, 'risk').locator('.dhome-label-long').evaluate(el => getComputedStyle(el).display)).not.toBe('none');

    // Today's content sits at the top of its cell, not mid-box.
    const today = await tile(page, 'today').boundingBox();
    const todayValue = await tile(page, 'today').locator('.stat-value').boundingBox();
    expect(todayValue.y - today.y).toBeLessThanOrEqual(12);

    // Red and amber values, as the icon tiles carry them on desktop.
    const color = (key) => tile(page, key).locator('.stat-value').evaluate(el => getComputedStyle(el).color);
    expect(await color('risk')).toBe(await color('pending'));
    expect(await color('risk')).not.toBe(await color('today'));
    expect(await color('urgent')).toBe(await urgent.locator('.badge-critical').evaluate(el => getComputedStyle(el).color));

    // First screen: greeting, the urgent tile and the start of the strip, all
    // above the tab bar.
    const tabTop = await tabBarTop(page);
    expect((await title.boundingBox()).y).toBeGreaterThanOrEqual(0);
    expect(u.y + u.height).toBeLessThanOrEqual(tabTop);
    expect(today.y + today.height).toBeLessThanOrEqual(tabTop);

    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  test('a quiet day: zero values, Needs you now collapses to a compact tile', async ({ page }) => {
    calls = await stubPage(page, { day: QUIET });
    await openLoaded(page);

    const urgent = tile(page, 'urgent');
    await expect(urgent).not.toHaveClass(/stat-card--alert/);
    await expect(urgent.locator('.stat-value')).toHaveText('0');
    await expect(urgent.locator('.stat-change')).toHaveText('patients · 0 unacknowledged critical alerts');
    // The list renders empty and is dropped, margin and all.
    await expect(urgent.locator('.dhome-urgent-list')).toHaveCount(1);
    await expect(urgent.locator('.dhome-urgent-list')).toBeHidden();
    await expect(urgent.locator('.dhome-urgent-all')).toHaveCount(0);
    const u = await urgent.boundingBox();
    const caption = await urgent.locator('.stat-change').boundingBox();
    expect(u.y + u.height - (caption.y + caption.height)).toBeLessThanOrEqual(20);
    expect(u.height).toBeLessThanOrEqual(90);

    // No alerts: no red on the 0 either, only with the red edge.
    expect(await urgent.locator('.stat-value').evaluate(el => getComputedStyle(el).color))
      .toBe(await tile(page, 'today').locator('.stat-value').evaluate(el => getComputedStyle(el).color));
    await expect(page.locator('.dhome-stats .dhome-cell .stat-value')).toHaveText(['0', '0', '0', '0', '0']);
    expect(await page.locator('.dhome-stats > button').evaluateAll(els => els.map(el => el.getAttribute('aria-label')))).toEqual([
      'Today: 0. Open appointments', 'Needs you now: 0. Open escalations', 'High-risk patients: 0. Open patients',
      'Coming up: 0. Open appointments', 'Patients in cohort: 0. Open patients', 'Pending actions: 0. Open patients',
    ]);
    // Today still at the top of its cell.
    const today = await tile(page, 'today').boundingBox();
    expect((await tile(page, 'today').locator('.stat-value').boundingBox()).y - today.y).toBeLessThanOrEqual(12);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  test('alerts but nobody with 2+: the "No patient has 2+" line stays', async ({ page }) => {
    calls = await stubPage(page, { day: { ...BUSY, escalations: SINGLE_ALERTS } });
    await openLoaded(page);
    const urgent = tile(page, 'urgent');
    await expect(urgent.locator('.stat-value')).toHaveText('2');
    await expect(urgent.getByText('No patient has 2+ critical alerts.')).toBeVisible();
    await expect(urgent.locator('.badge-critical')).toHaveCount(0);
    expect(Math.round((await urgent.locator('.dhome-urgent-all').boundingBox()).height)).toBeGreaterThanOrEqual(44);
  });

  test('while loading, values show "—" and the aria-labels still carry the number', async ({ page }) => {
    let release;
    const hold = new Promise((r) => { release = r; });
    calls = await stubPage(page, { hold });
    await open(page);
    await expect(tile(page, 'today').locator('.stat-value')).toHaveText('—');
    await expect(tile(page, 'today')).toHaveAttribute('aria-label', 'Today: 0. Open appointments');
    await expect(tile(page, 'urgent').locator('.dhome-urgent-list')).toHaveCount(0);
    release();
    await expect(tile(page, 'today')).toHaveAttribute('aria-label', ARIA[0], { timeout: 20_000 });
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
    test(`a tap on the ${key} tile goes where it always has`, async ({ page }) => {
      calls = await stubPage(page);
      await openLoaded(page);
      // Tap the tile's lower right, away from its number.
      await tile(page, key).scrollIntoViewIfNeeded();
      const box = await tile(page, key).boundingBox();
      await page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height * 0.8);
      await expect(page).toHaveURL(url);
      await page.goBack();
      await expect(page).toHaveURL(/\/doctor\/home$/);
    });
  }

  test('focus ring, 44px targets, the last card clear of the tab bar', async ({ page }) => {
    calls = await stubPage(page);
    await openLoaded(page);

    for (const key of ['urgent', ...STRIP]) {
      const t = tile(page, key);
      await t.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(t).toBeFocused();
      const ring = await t.evaluate(el => ({ style: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth }));
      expect(ring).toEqual({ style: 'solid', width: '2px' });
      const b = await t.boundingBox();
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }

    // The AI actions card fits the width; the two summary cards are stacked
    // in their existing order.
    const ai = await page.locator('#report-reviews').boundingBox();
    expect(ai.x).toBeGreaterThanOrEqual(GUTTER - 1);
    expect(ai.x + ai.width).toBeLessThanOrEqual(PHONE.width - GUTTER + 1);
    const cards = page.locator('.dhome .detail-grid--2 > .card');
    await expect(cards.locator('.card-title')).toHaveText(['Risk distribution', 'Appointments']);
    const [risk, appts] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
    expect(appts.y).toBeGreaterThanOrEqual(risk.y + risk.height);
    expect(ai.y + ai.height).toBeLessThanOrEqual(risk.y);

    await page.evaluate(() => {
      const mc = document.querySelector('.main-content');
      if (mc) mc.scrollTop = mc.scrollHeight;
      window.scrollTo(0, document.documentElement.scrollHeight);
    });
    const tabTop = await tabBarTop(page);
    const last = await cards.nth(1).boundingBox();
    expect(last.y + last.height).toBeLessThanOrEqual(tabTop);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  for (const theme of ['DARK', 'LIGHT']) {
    test(`contrast is at least 4.5:1 in the ${theme.toLowerCase()} theme`, async ({ page }) => {
      calls = await stubPage(page, { theme });
      await openLoaded(page);
      await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
      for (const sel of ['.dhome .page-title', '.dhome .page-subtitle',
        '.dhome-urgent .stat-label', '.dhome-urgent .stat-value', '.dhome-urgent .stat-change',
        '.dhome-urgent .card-row-title', '.dhome-urgent .card-row-meta', '.dhome-urgent .badge-critical', '.dhome-urgent-all',
        '.dhome-cell .stat-value', '.dhome-cell .dhome-label-short']) {
        const worst = await minContrast(page, sel);
        expect(worst, sel).not.toBeNull();
        expect(worst.ratio, `${sel} "${worst.text}"`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test.describe('Doctor dashboard — desktop unchanged', () => {
  test.use({ viewport: DESKTOP });

  test.beforeEach(() => {
    test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
  });

  test.afterEach(() => {
    if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
    calls = undefined;
  });

  for (const theme of ['DARK', 'LIGHT']) {
    test(`at 1280px: six tiles, three per row in DOM order, icons, captions, long labels (${theme.toLowerCase()})`, async ({ page }) => {
      calls = await stubPage(page, { theme });
      await openLoaded(page);
      await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());

      const buttons = page.locator('.dhome-stats > button');
      expect(await buttons.evaluateAll(els => els.map(el => el.getAttribute('aria-label')))).toEqual(ARIA);
      const boxes = await buttons.evaluateAll(els => els.map(el => el.getBoundingClientRect()).map(r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) })));
      expect(boxes.slice(0, 3).map(b => b.y)).toEqual(Array(3).fill(boxes[0].y));
      expect(boxes.slice(3).map(b => b.y)).toEqual(Array(3).fill(boxes[3].y));
      expect(boxes[3].y).toBeGreaterThan(boxes[0].y);
      expect(new Set(boxes.map(b => b.w)).size).toBe(1);

      await expect(page.locator('.dhome .stat-icon:visible')).toHaveCount(6);
      await expect(page.locator('.dhome .stat-change:visible')).toHaveCount(6);
      await expect(page.locator('.dhome-label-short:visible')).toHaveCount(0);
      await expect(page.locator('.dhome-stats .stat-label')).toHaveText(
        ['Today', 'Needs you now', 'High-risk patients', 'Coming up', 'Patients in cohort', 'Pending actions'],
        { useInnerText: true, ignoreCase: true });
      expect(await page.locator('.dhome-stats').evaluate(el => getComputedStyle(el, '::before').content)).toBe('none');
      expect(await page.locator('.dhome-stats .stat-value').evaluateAll(els => els.map(el => getComputedStyle(el).fontSize)))
        .toEqual(Array(6).fill('30px'));
      expect(await page.locator('.dhome .page-title').evaluate(el => getComputedStyle(el).fontSize)).toBe('26px');
      // The alert line is not clamped on desktop.
      const latest = page.locator('.dhome-urgent-latest');
      expect(await latest.evaluate(el => getComputedStyle(el).display)).toBe('block');
      // The two summary cards side by side.
      const cards = page.locator('.dhome .detail-grid--2 > .card');
      const [a, b] = [await cards.nth(0).boundingBox(), await cards.nth(1).boundingBox()];
      expect(Math.round(a.y)).toBe(Math.round(b.y));
    });
  }
});
