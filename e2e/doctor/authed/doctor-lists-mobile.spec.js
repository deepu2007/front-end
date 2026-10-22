// e2e/doctor/authed/doctor-lists-mobile.spec.js
//
// The phone layout of the doctor's My Patients (DoctorPatientsPage.jsx) and
// Appointments (DoctorAppointmentsPage.jsx) lists, following the navigator
// lists (e2e/navigator/authed/mobile-lists.spec.js). Below 768px both render
// as one bordered card of compact rows — initials, name, a muted detail line,
// the triage chip and a chevron for patients; a 12-hour time, the name, the
// appointment type, a status chip and a chevron under date headings for
// appointments. Above 768px both pages are unchanged, and the last tests pin
// that.
//
// Everything the pages read is answered by page.route, so the specs never
// depend on what is in the environment, and nothing is written:
//
//   - GET /doctor/patients            → PATIENTS, paged like the server
//   - GET /doctor/patients/{id}       → a stub patient (the row's destination)
//   - GET /doctor/appointments        → APPOINTMENTS[filter]
//   - GET /navigators/me              → the theme to render in
//   - every other GET                 → []
//   - every write                     → recorded and aborted; each test
//                                        asserts there were none
//
// NOTE: playwright.config.js has no doctor-authed project, so the default
// config does not pick this file up (same as recommendations-table.spec.js).
// It needs a saved doctor session at e2e/.auth/doctor.json and skips cleanly
// without one. It also has to run against a build that has this layout, i.e.
// PREVIU_BASE_URL pointing at a preview or at http://localhost:3000.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('doctor');
// Appointment dates are date-only strings; pin the zone so headings are stable.
test.use({ timezoneId: 'Asia/Kolkata' });

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

const LONG_FIRST = 'Diya Lakshmi Venkataraman';
const LONG_LAST = 'Subramanian-Raghavendran';

// One long name, rows with and without a triage priority, one without an age
// and one without a last visit.
const FIRST_NAMES = ['Aarav', LONG_FIRST, 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Vikram', 'Isha', 'Arjun', 'Kavya'];
const TRIAGE = [null, 'HIGH', 'MODERATE', 'LOW', undefined, 'HIGH', 'LOW', 'MODERATE', null, 'LOW'];
const PATIENTS = FIRST_NAMES.map((firstName, i) => ({
  id: `e2e-dp-${i + 1}`,
  firstName,
  lastName: i === 1 ? LONG_LAST : 'Stub',
  shortId: `A${1000 + i}`, // deprecated; the pages show patientCode, never this
  patientCode: `PRV-7K3M${i}Q`,
  age: i === 2 ? null : 30 + i,
  lastVisitDate: i === 4 ? null : `2026-10-${String(10 + i).padStart(2, '0')}`,
  visitCount: i % 3,
  primaryCondition: i === 0 ? 'Type 2 diabetes' : null,
  triagePriority: TRIAGE[i],
  status: 'ACTIVE',
}));
const STATS = { total: 23, highRisk: 4, pendingActions: 7, recentUploads: 5 };

const appt = (id, appointmentDate, appointmentTime, status, appointmentType, [firstName, lastName]) =>
  ({ id, appointmentDate, appointmentTime, status, appointmentType, patient: { firstName, lastName } });

// Server order kept as-is — deliberately not sorted by date (14, 14, 16, 15).
const APPOINTMENTS = {
  upcoming: [
    appt('e2e-da-1', '2026-10-14', '09:05:00', 'SCHEDULED', 'FOLLOW_UP', ['Aarav', 'Stub']),
    appt('e2e-da-2', '2026-10-14', '14:30:00', 'CONFIRMED', 'CONSULTATION', [LONG_FIRST, LONG_LAST]),
    appt('e2e-da-3', '2026-10-16', '00:15:00', 'PENDING', null, ['Meera', 'Stub']),
    appt('e2e-da-4', '2026-10-15', '12:00:00', 'SCHEDULED', 'TELECONSULT', ['Kabir', 'Stub']),
  ],
  past: [
    appt('e2e-da-5', '2026-10-02', '11:00:00', 'NO_SHOW', 'FOLLOW_UP', ['Meera', 'Stub']),
    appt('e2e-da-6', '2026-10-01', '16:45:00', 'COMPLETED', 'CONSULTATION', ['Rohan', 'Stub']),
  ],
  cancelled: [
    appt('e2e-da-7', '2026-10-20', '10:00:00', 'CANCELLED', 'FOLLOW_UP', ['Ananya', 'Stub']),
  ],
};
APPOINTMENTS.all = [...APPOINTMENTS.upcoming, ...APPOINTMENTS.past, ...APPOINTMENTS.cancelled];

async function stubPages(page, { theme = 'DARK' } = {}) {
  const calls = { patientLists: [], appointmentLists: [], blockedWrites: [] };

  // Registered first, so it is tried last.
  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === 'GET') return route.fulfill(json([]));
    calls.blockedWrites.push(`${req.method()} ${new URL(req.url()).pathname}`);
    return route.abort();
  });

  const getOnly = handler => (route) => (route.request().method() === 'GET' ? handler(route) : route.fallback());

  await page.route(/\/api\/navigators\/me(\?|$)/, getOnly(route => route.fulfill(json({ theme }))));

  await page.route(/\/api\/doctor\/patients(\?|$)/, getOnly((route) => {
    const url = new URL(route.request().url());
    calls.patientLists.push(url);
    const pg = Number(url.searchParams.get('page') || 0);
    return route.fulfill(json({ patients: PATIENTS, totalPages: 3, totalElements: 23, page: pg, stats: STATS }));
  }));

  await page.route(/\/api\/doctor\/patients\/[^/?]+(\?|$)/, getOnly((route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill(json({ ...(PATIENTS.find(p => p.id === id) || PATIENTS[0]), appointments: [], reports: [] }));
  }));

  await page.route(/\/api\/doctor\/appointments(\?|$)/, getOnly((route) => {
    const url = new URL(route.request().url());
    calls.appointmentLists.push(url);
    return route.fulfill(json(APPOINTMENTS[url.searchParams.get('filter')] || []));
  }));

  return calls;
}

async function open(page, path) {
  await page.goto(path);
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
}

const patientRows = page => page.locator('.dr-mlist tbody tr.dr-mlist-row');

// My Patients loads its list twice on open (the mount effect, then the search
// debounce 300ms later), swapping the table for a spinner in between. That is
// existing behaviour; wait until list requests have stopped before measuring.
async function openPatients(page) {
  await open(page, '/doctor/patients');
  let seen = -1;
  await expect.poll(() => {
    const now = calls.patientLists.length;
    const quiet = now > 0 && now === seen;
    seen = now;
    return quiet;
  }, { intervals: [500], timeout: 20_000 }).toBe(true);
  await expect(patientRows(page)).toHaveCount(PATIENTS.length, { timeout: 20_000 });
  await settle(page);
}
const appointmentRows = page => page.locator('.dr-mlist-appts button.card-row');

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

async function hasNoHorizontalScroll(page) {
  return page.evaluate(() => {
    const mc = document.querySelector('.main-content');
    return document.documentElement.scrollWidth <= window.innerWidth
      && (!mc || mc.scrollWidth <= mc.clientWidth);
  });
}

// The lists enter with .fade-in-up (16px upward slide); measure after it ends.
async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

// Scroll every scroller to its end, then return the tab bar's top edge.
async function scrollToEnd(page) {
  await settle(page);
  return page.evaluate(() => {
    const mc = document.querySelector('.main-content');
    if (mc) mc.scrollTop = mc.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
    return document.querySelector('.doctor-bottom-tabs').getBoundingClientRect().top;
  });
}

let calls;

test.describe('Doctor lists — phone layout', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test.beforeEach(() => {
    test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
  });

  test.afterEach(() => {
    if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
    calls = undefined;
  });

  test('My Patients: compact rows, chip, stat strip and one line of dropdowns', async ({ page }) => {
    calls = await stubPages(page);
    await openPatients(page);
    const rows = patientRows(page);
    await expect(rows).toHaveCount(PATIENTS.length, { timeout: 20_000 });

    await expect(page.locator('.mlist-count')).toHaveText('23 patients');
    await expect(page.locator('.page-subtitle')).toBeHidden();

    // At least 6 rows in the first screen, above the tab bar.
    await settle(page);
    const tabTop = await page.locator('.doctor-bottom-tabs').evaluate(el => el.getBoundingClientRect().top);
    const boxes = await rows.evaluateAll(trs => trs.map(tr => tr.getBoundingClientRect()).map(r => ({ top: r.top, bottom: r.bottom, height: r.height })));
    expect(boxes.filter(b => b.bottom <= tabTop).length).toBeGreaterThanOrEqual(6);
    for (const b of boxes) {
      expect(Math.round(b.height)).toBeGreaterThanOrEqual(64);
      expect(Math.round(b.height)).toBeLessThanOrEqual(80);
    }

    // Name on one line (the long one clipped with an ellipsis), no "View →".
    const names = page.getByTestId('doctor-patient-row-link');
    await expect(names).toHaveCount(PATIENTS.length);
    for (const box of await names.evaluateAll(els => els.map(el => el.getBoundingClientRect().height))) {
      expect(box).toBeLessThanOrEqual(22);
    }
    const longName = names.nth(1);
    await expect(longName).toHaveText(`${LONG_FIRST} ${LONG_LAST}`);
    expect(await longName.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect(page.getByRole('button', { name: 'View →' })).toHaveCount(0);
    for (const btn of await page.locator('button', { hasText: 'View →' }).all()) await expect(btn).toBeHidden();

    // The muted line: age · last visit · patient code · visits, with the full text in a title.
    const subs = page.locator('.dr-mlist-sub');
    await expect(subs.nth(0)).toHaveText('30 yrs · 10 Oct 26 · PRV-7K3M0Q · 0 visits');
    await expect(subs.nth(0)).toHaveAttribute('title', '30 yrs · 10 Oct 26 · PRV-7K3M0Q · 0 visits');
    await expect(subs.nth(2)).toHaveText('12 Oct 26 · PRV-7K3M2Q · 2 visits'); // no age
    await expect(subs.nth(4)).toHaveText('34 yrs · PRV-7K3M4Q · 1 visit');     // no last visit

    // Triage chip visible on every row, in sentence case.
    const chips = page.locator('.dr-mlist-c-triage .badge');
    await expect(chips).toHaveCount(PATIENTS.length);
    const chipTexts = await chips.evaluateAll(els => els.map(el => el.innerText.trim()));
    expect(chipTexts).toEqual(['Unknown', 'Critical', 'Moderate', 'Low', 'Unknown', 'Critical', 'Low', 'Moderate', 'Unknown', 'Low']);
    for (const chip of await chips.all()) await expect(chip).toBeVisible();

    // Stat strip: one row of four.
    const statTops = await page.locator('.dr-mlist-stats .stat-card').evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
    expect(statTops).toHaveLength(4);
    expect(new Set(statTops).size).toBe(1);
    await expect(page.locator('.dr-mlist-stats .stat-change').first()).toBeHidden();

    // Search 44px with a label; the two dropdowns on one 44px line.
    const search = page.getByRole('textbox', { name: 'Search patients' });
    await expect(search).toHaveAttribute('id', 'doctor-patient-search');
    expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const triage = page.getByRole('combobox', { name: 'Filter by triage priority' });
    const status = page.getByRole('combobox', { name: 'Filter by patient status' });
    const [t, s] = [await triage.boundingBox(), await status.boundingBox()];
    expect(Math.round(t.y)).toBe(Math.round(s.y));
    expect(t.height).toBeGreaterThanOrEqual(44);
    expect(s.height).toBeGreaterThanOrEqual(44);
    expect(await triage.evaluate(el => getComputedStyle(el).fontSize)).toBe('16px');

    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  test('My Patients: the dropdowns still filter the loaded page exactly as before', async ({ page }) => {
    calls = await stubPages(page);
    await openPatients(page);
    await expect(patientRows(page)).toHaveCount(PATIENTS.length, { timeout: 20_000 });

    await page.getByRole('combobox', { name: 'Filter by triage priority' }).selectOption('HIGH');
    await expect(patientRows(page)).toHaveCount(2);
    await page.getByRole('combobox', { name: 'Filter by triage priority' }).selectOption('ALL');
    await expect(patientRows(page)).toHaveCount(PATIENTS.length);

    // The server never sends a status these options match; unchanged here.
    await page.getByRole('combobox', { name: 'Filter by patient status' }).selectOption('FOLLOW_UP');
    await expect(patientRows(page)).toHaveCount(0);
    await expect(page.getByText('No patients match your filters')).toBeVisible();
  });

  test('My Patients: a tap on a row opens the patient, once', async ({ page }) => {
    calls = await stubPages(page);
    await openPatients(page);
    const rows = patientRows(page);
    await expect(rows).toHaveCount(PATIENTS.length, { timeout: 20_000 });

    // Tap the row's right half (the chip side), not the name itself.
    const box = await rows.nth(3).boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.75, box.y + box.height / 2);
    await expect(page).toHaveURL(/\/doctor\/patients\/e2e-dp-4$/);

    // One history entry: Back returns to the list.
    await page.goBack();
    await expect(page).toHaveURL(/\/doctor\/patients$/);
  });

  test('My Patients: focus ring, 44px pager with keyboard access, nothing behind the tab bar', async ({ page }) => {
    calls = await stubPages(page);
    await openPatients(page);
    await expect(patientRows(page)).toHaveCount(PATIENTS.length, { timeout: 20_000 });

    const link = page.getByTestId('doctor-patient-row-link').first();
    await link.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    expect(await link.evaluate(el => getComputedStyle(el, '::after').outlineStyle)).toBe('solid');

    const pager = await page.locator('.mlist-footer .page-btn').evaluateAll(els => els
      .filter(el => getComputedStyle(el).display !== 'none')
      .map(el => ({ text: el.textContent.trim(), w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height })));
    expect(pager.map(b => b.text)).toEqual(['‹', '1', '›']);
    for (const b of pager) {
      expect(b.w).toBeGreaterThanOrEqual(44);
      expect(b.h).toBeGreaterThanOrEqual(44);
    }
    const next = page.getByRole('button', { name: 'Next page' });
    await next.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => calls.patientLists.some(u => u.searchParams.get('page') === '1')).toBe(true);
    await expect(patientRows(page)).toHaveCount(PATIENTS.length);

    const tabTop = await scrollToEnd(page);
    expect((await patientRows(page).last().boundingBox()).y + (await patientRows(page).last().boundingBox()).height).toBeLessThanOrEqual(tabTop);
    const footer = await page.locator('.mlist-footer').boundingBox();
    expect(footer.y + footer.height).toBeLessThanOrEqual(tabTop);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  test('Appointments: date headings in server order, 12-hour times, chips, chevrons', async ({ page }) => {
    calls = await stubPages(page);
    await open(page, '/doctor/appointments');
    const rows = appointmentRows(page);
    await expect(rows).toHaveCount(APPOINTMENTS.upcoming.length, { timeout: 20_000 });

    await expect(page.locator('.mlist-count')).toHaveText('4 appointments');
    await expect(page.locator('.dr-mlist-date')).toHaveText(['WED 14 OCT 2026', 'FRI 16 OCT 2026', 'THU 15 OCT 2026']);

    const times = await page.locator('.dr-mlist-appts .mlist-time').allInnerTexts();
    expect(times).toEqual(['9:05 AM', '2:30 PM', '12:15 AM', '12:00 PM']);
    for (const t of times) expect(t).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);

    await expect(page.locator('.dr-mlist-appts .card-row-meta:visible')).toHaveText(['Follow up', 'Consultation', 'Consultation', 'Teleconsult']);
    const chips = page.locator('.dr-mlist-appts .badge');
    expect(await chips.evaluateAll(els => els.map(el => el.innerText.trim()))).toEqual(['Scheduled', 'Confirmed', 'Pending', 'Scheduled']);
    await expect(page.locator('.dr-mlist-appts .mlist-chevron:visible')).toHaveCount(4);
    await expect(page.locator('.dr-mlist-appts .date-chip:visible')).toHaveCount(0);

    for (const h of await rows.evaluateAll(els => els.map(el => el.getBoundingClientRect().height))) {
      expect(Math.round(h)).toBeGreaterThanOrEqual(64);
      expect(Math.round(h)).toBeLessThanOrEqual(80);
    }
    for (const h of await page.locator('.dr-mlist-date').evaluateAll(els => els.map(el => el.getBoundingClientRect().height))) {
      expect(Math.round(h)).toBe(32);
    }
    const title = await page.locator('.dr-mlist-appts .card-row-title').nth(1).evaluate(el => ({
      h: el.getBoundingClientRect().height, clipped: el.scrollWidth > el.clientWidth, size: getComputedStyle(el).fontSize, weight: getComputedStyle(el).fontWeight,
    }));
    expect(title).toEqual({ h: expect.any(Number), clipped: true, size: '15px', weight: '600' });
    expect(title.h).toBeLessThanOrEqual(22);

    // NO_SHOW keeps its existing colour (shared with Cancelled).
    await page.getByRole('button', { name: 'Past', exact: true }).click();
    await expect(rows).toHaveCount(APPOINTMENTS.past.length);
    const noShow = rows.filter({ hasText: 'No show' }).locator('.badge');
    await expect(noShow).toHaveText('No show');
    await expect(noShow).toHaveClass(/badge-inactive/);

    // The whole row opens the appointment, exactly as before.
    await rows.first().tap();
    await expect(page).toHaveURL(/\/doctor\/appointments\/e2e-da-5$/);
  });

  test('Appointments: the search narrows the list and combines with a tab', async ({ page }) => {
    calls = await stubPages(page);
    await open(page, '/doctor/appointments');
    const rows = appointmentRows(page);
    await expect(rows).toHaveCount(APPOINTMENTS.upcoming.length, { timeout: 20_000 });

    const search = page.getByRole('textbox', { name: 'Search appointments' });
    await expect(search).toHaveAttribute('id', 'doctor-appointment-search');
    expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await search.fill('meera');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Meera Stub');
    await expect(page.locator('.dr-mlist-date')).toHaveText(['FRI 16 OCT 2026']);

    // Same search on the Past tab: still only Meera, now her past visit.
    await page.getByRole('button', { name: 'Past', exact: true }).click();
    await expect.poll(() => calls.appointmentLists.map(u => u.searchParams.get('filter'))).toContain('past');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('No show');

    await search.fill('nobody');
    await expect(rows).toHaveCount(0);
    await expect(page.getByText('No appointments match')).toBeVisible();

    await search.fill('');
    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(rows).toHaveCount(APPOINTMENTS.all.length);
  });

  test('Appointments: tabs on one scrolling line with 44px targets, nothing behind the tab bar', async ({ page }) => {
    calls = await stubPages(page);
    await open(page, '/doctor/appointments');
    await expect(appointmentRows(page)).toHaveCount(APPOINTMENTS.upcoming.length, { timeout: 20_000 });

    const tabs = page.locator('.dr-mlist-tabs .tab-btn');
    await expect(tabs).toHaveText([/^Upcoming/, 'Past', 'Cancelled', 'All']);
    const tops = await tabs.evaluateAll(els => els.map(el => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    for (const h of await tabs.evaluateAll(els => els.map(el => el.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    expect(await page.locator('.dr-mlist-tabs').evaluate(el => getComputedStyle(el).overflowX)).toBe('auto');

    await page.getByRole('button', { name: 'All', exact: true }).click();
    await expect(appointmentRows(page)).toHaveCount(APPOINTMENTS.all.length);
    const tabTop = await scrollToEnd(page);
    const last = await appointmentRows(page).last().boundingBox();
    expect(last.y + last.height).toBeLessThanOrEqual(tabTop);
    expect(await hasNoHorizontalScroll(page)).toBe(true);
  });

  for (const theme of ['DARK', 'LIGHT']) {
    test(`contrast is at least 4.5:1 in the ${theme.toLowerCase()} theme`, async ({ page }) => {
      calls = await stubPages(page, { theme });
      await openPatients(page);
      await expect(patientRows(page)).toHaveCount(PATIENTS.length, { timeout: 20_000 });
      await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
      for (const sel of ['.mlist-count', '.dr-mlist-stats .stat-value', '.dr-mlist-stats .stat-label span',
        '.dr-mlist-name', '.dr-mlist-sub', '.dr-mlist-c-triage .badge', '.mlist-footer > span', '.mlist-footer .page-btn.active']) {
        const worst = await minContrast(page, sel);
        expect(worst, sel).not.toBeNull();
        expect(worst.ratio, `${sel} "${worst.text}"`).toBeGreaterThanOrEqual(4.5);
      }

      await page.goto('/doctor/appointments');
      await page.getByRole('button', { name: 'All', exact: true }).click();
      await settle(page);
      await expect(appointmentRows(page)).toHaveCount(APPOINTMENTS.all.length, { timeout: 20_000 });
      for (const sel of ['.mlist-count', '.dr-mlist-date', '.dr-mlist-appts .mlist-time', '.dr-mlist-appts .card-row-title',
        '.dr-mlist-appts .card-row-meta', '.dr-mlist-appts .badge', '.dr-mlist-tabs .tab-btn']) {
        const worst = await minContrast(page, sel);
        expect(worst, sel).not.toBeNull();
        expect(worst.ratio, `${sel} "${worst.text}"`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test.describe('Doctor lists — desktop unchanged', () => {
  test.use({ viewport: DESKTOP });

  test.beforeEach(() => {
    test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
  });

  test.afterEach(() => {
    if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
    calls = undefined;
  });

  for (const theme of ['DARK', 'LIGHT']) {
    test(`My Patients at 1280px keeps the table, columns and View → (${theme.toLowerCase()})`, async ({ page }) => {
      calls = await stubPages(page, { theme });
      await openPatients(page);
      await expect(page.locator('.dr-mlist tbody tr')).toHaveCount(PATIENTS.length, { timeout: 20_000 });

      await expect(page.locator('.dr-mlist thead th')).toHaveText(['Patient', 'Age', 'Last Visit', 'Condition', 'Triage', 'Actions']);
      await expect(page.locator('.page-subtitle')).toHaveText('Manage and monitor patient health records');
      await expect(page.locator('.mlist-phone-only:visible')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'View →' })).toHaveCount(PATIENTS.length);
      await expect(page.locator('.stat-icon:visible')).toHaveCount(4);
      await expect(page.locator('.stat-label')).toHaveText(['Total patients', 'Critical cases', 'Uploads (30 days)', 'Pending actions'], { useInnerText: true, ignoreCase: true });
      expect(await page.locator('.dr-mlist-select').evaluateAll(els => els.map(el => getComputedStyle(el).maxWidth))).toEqual(['180px', '180px']);
      // The patient code and the visit count.
      await expect(page.locator('.dr-mlist tbody tr').first().locator('.cell-sub.mono')).toHaveText('PRV-7K3M0Q');
      await expect(page.locator('.dr-mlist tbody tr').first().locator('td').nth(2)).toContainText('0 visits');
      // Desktop chips stay upper case; the row's own avatar keeps its 5-tint pick.
      expect(await page.locator('.dr-mlist tbody .badge').first().evaluate(el => getComputedStyle(el).textTransform)).toBe('uppercase');
      // One row per card line, no grid.
      expect(await page.locator('.dr-mlist tbody tr').first().evaluate(el => getComputedStyle(el).display)).toBe('table-row');
    });

    test(`Appointments at 1280px keeps separate cards with date chips (${theme.toLowerCase()})`, async ({ page }) => {
      calls = await stubPages(page, { theme });
      await open(page, '/doctor/appointments');
      const rows = appointmentRows(page);
      await expect(rows).toHaveCount(APPOINTMENTS.upcoming.length, { timeout: 20_000 });

      await expect(page.locator('.page-subtitle')).toHaveText('Your scheduled appointments');
      await expect(page.locator('.mlist-phone-only:visible')).toHaveCount(0);
      await expect(page.getByRole('textbox', { name: 'Search appointments' })).toBeVisible();
      await expect(page.locator('.dr-mlist-appts .date-chip:visible')).toHaveCount(APPOINTMENTS.upcoming.length);
      await expect(page.locator('.dr-mlist-appts .card-row-meta:visible').first()).toHaveText('FOLLOW_UP · 09:05:00');
      expect(await rows.first().evaluate(el => getComputedStyle(el).display)).toBe('flex');
      await settle(page);
      const gap = await rows.evaluateAll(([a, b]) => b.getBoundingClientRect().top - a.getBoundingClientRect().bottom);
      expect(Math.round(gap)).toBe(8); // separate cards, 8px apart
    });
  }
});
