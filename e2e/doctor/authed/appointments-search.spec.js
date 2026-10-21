// e2e/doctor/authed/appointments-search.spec.js
//
// The patient search on the doctor's Appointments page (/doctor/appointments,
// DoctorAppointmentsPage.jsx), now at every width: one box above the
// Upcoming / Past / Cancelled / All tabs. It filters the loaded rows of the
// current tab in the browser — the endpoint returns every appointment in the
// tab — by patient name and appointment type (as stored, "FOLLOW_UP", and as
// read, "follow up"); never by notes, phone or email. The text is kept across
// tab switches, the tab's count badge still counts the whole tab, and a
// "Showing N of M appointments" live region appears only while searching.
// The phone layout is doctor-lists-mobile.spec.js; one test here only checks
// there is still exactly one box at 390px.
//
// Everything the page reads is answered by page.route, so the specs never
// depend on what is in the environment, and nothing is written:
//
//   - GET /doctor/appointments        → APPOINTMENTS[filter]
//   - GET /navigators/me              → the theme to render in
//   - every other GET                 → []
//   - every write, to any URL         → recorded and aborted; each test
//                                        asserts there were none
//
// NOTE: playwright.config.js has no doctor-authed project, so the default
// config does not pick this file up (same as doctor-lists-mobile.spec.js).
// It needs a saved doctor session at e2e/.auth/doctor.json and skips cleanly
// without one. It also has to run against a build that has this search, i.e.
// PREVIU_BASE_URL pointing at a preview or at http://localhost:3000.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('doctor');
test.use({ timezoneId: 'Asia/Kolkata' });

const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };

const API = /\/api\//;
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const json = (body, status = 200) => ({ status, contentType: 'application/json', headers: CORS, body: JSON.stringify(body) });

// Notes, phone and email carry words that appear nowhere else, so a match on
// them would show up as rows.
const appt = (id, appointmentDate, appointmentTime, status, appointmentType, [firstName, lastName]) => ({
  id, appointmentDate, appointmentTime, status, appointmentType,
  notes: 'Bring the zubin reports',
  patient: { firstName, lastName, phone: '+91 98450 77777', email: `${firstName.toLowerCase()}@quillmail.test` },
});

const APPOINTMENTS = {
  upcoming: [
    appt('e2e-as-1', '2026-10-14', '09:05:00', 'SCHEDULED', 'FOLLOW_UP', ['Aarav', 'Stub']),
    appt('e2e-as-2', '2026-10-14', '14:30:00', 'CONFIRMED', 'CONSULTATION', ['Meera', 'Iyer']),
    appt('e2e-as-3', '2026-10-16', '00:15:00', 'PENDING', 'TELECONSULT', ['Kabir', 'Rao']),
    appt('e2e-as-4', '2026-10-15', '12:00:00', 'SCHEDULED', null, ['Ananya', 'Das']), // shown as "Consultation"
  ],
  past: [
    appt('e2e-as-5', '2026-10-02', '11:00:00', 'COMPLETED', 'FOLLOW_UP', ['Meera', 'Iyer']),
    appt('e2e-as-6', '2026-10-01', '16:45:00', 'NO_SHOW', 'CONSULTATION', ['Rohan', 'Shah']),
  ],
  cancelled: [
    appt('e2e-as-7', '2026-10-20', '10:00:00', 'CANCELLED', 'FOLLOW_UP', ['Kabir', 'Rao']),
  ],
};
APPOINTMENTS.all = [...APPOINTMENTS.upcoming, ...APPOINTMENTS.past, ...APPOINTMENTS.cancelled];

async function stubPage(page, { theme = 'DARK', lists = APPOINTMENTS } = {}) {
  const calls = { appointmentLists: [], blockedWrites: [] };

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

  const getOnly = handler => route => (route.request().method() === 'GET' ? handler(route) : route.fallback());
  await page.route(/\/api\/navigators\/me(\?|$)/, getOnly(route => route.fulfill(json({ theme }))));
  await page.route(/\/api\/doctor\/appointments(\?|$)/, getOnly((route) => {
    const url = new URL(route.request().url());
    calls.appointmentLists.push(url.searchParams.get('filter'));
    return route.fulfill(json(lists[url.searchParams.get('filter')] || []));
  }));

  return calls;
}

const rows = page => page.locator('.dr-mlist-appts button.card-row');
const titles = page => page.locator('.dr-mlist-appts .card-row-title');
const searchBox = page => page.getByRole('textbox', { name: 'Search appointments' });
const countLine = page => page.locator('#doctor-appointment-search-count');
const tab = (page, name) => page.getByRole('button', { name, exact: true });
const tabBadge = page => page.locator('.dr-mlist-tabs .tab-btn.active .tab-count');

async function openList(page) {
  await page.goto('/doctor/appointments');
  if (/login/.test(page.url())) test.skip(true, 'The saved doctor session has expired');
  await expect(rows(page)).toHaveCount(APPOINTMENTS.upcoming.length, { timeout: 20_000 });
  await settle(page);
}

// The page enters with .fade-in-up (16px upward slide); measure after it ends.
async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

// Lowest contrast between text and its composited background, for every
// visible element matching `selector`; `pseudo` reads the colour of e.g.
// ::placeholder instead of the element's own.
async function minContrast(page, selector, pseudo = null) {
  return page.locator(selector).evaluateAll((els, pseudoEl) => {
    const parse = (s) => {
      const p = (s.match(/rgba?\(([^)]+)\)/) || [, '0 0 0 0'])[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
    const lum = c => c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const results = els.filter(el => el.offsetParent !== null && (el.textContent.trim() || el.value || pseudoEl)).map((el) => {
      const layers = [];
      for (let n = el; n; n = n.parentElement) {
        const bg = parse(getComputedStyle(n).backgroundColor);
        if (bg[3] > 0) layers.push(bg);
        if (bg[3] >= 1) break;
      }
      let bg = [255, 255, 255];
      for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
      const fg = over(parse(getComputedStyle(el, pseudoEl).color), bg);
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      return { text: (el.value || el.textContent.trim() || el.placeholder || '').slice(0, 30), ratio: (a + 0.05) / (b + 0.05) };
    });
    return results.sort((x, y) => x.ratio - y.ratio)[0] || null;
  }, pseudo);
}

let calls;

test.beforeEach(() => {
  test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
});

test.afterEach(() => {
  if (calls) expect(calls.blockedWrites, 'no write may reach the server').toEqual([]);
  calls = undefined;
});

test.describe('Doctor appointments search — desktop at 1280px', () => {
  test.use({ viewport: DESKTOP });

  test('one labelled search box, above the tabs, with no result line while empty', async ({ page }) => {
    calls = await stubPage(page);
    await openList(page);

    const search = searchBox(page);
    await expect(search).toBeVisible();
    await expect(page.locator('input[type="text"]:visible')).toHaveCount(1);
    await expect(search).toHaveAttribute('id', 'doctor-appointment-search');
    await expect(page.locator('label[for="doctor-appointment-search"]')).toHaveText('Search appointments');
    await expect(search).toHaveAttribute('placeholder', 'Search by patient or type…');
    await expect(search).toHaveAttribute('maxlength', '100');

    const box = await search.boundingBox();
    const tabs = await page.locator('.dr-mlist-tabs').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);

    await expect(countLine(page)).toHaveAttribute('aria-live', 'polite');
    await expect(countLine(page)).toHaveText('');
    await expect(page.getByText(/^Showing \d+ of \d+/)).toHaveCount(0);
    await expect(tabBadge(page)).toHaveText('4');

    // Visible focus ring when tabbed to.
    await page.locator('.page-title').click();
    await search.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(search).toBeFocused();
    const ring = await search.evaluate(el => ({ outline: getComputedStyle(el).outlineStyle, shadow: getComputedStyle(el).boxShadow }));
    expect(ring.outline === 'solid' || ring.shadow !== 'none', JSON.stringify(ring)).toBe(true);
  });

  test('narrows by patient name, case-insensitively, and not by notes, phone or email', async ({ page }) => {
    calls = await stubPage(page);
    await openList(page);
    const search = searchBox(page);

    await search.fill('MEERA');
    await expect(titles(page)).toHaveText(['Meera Iyer']);
    await expect(countLine(page)).toHaveText('Showing 1 of 4 appointments');
    await expect(tabBadge(page)).toHaveText('4'); // still the whole tab

    await search.fill('kabir rao');
    await expect(titles(page)).toHaveText(['Kabir Rao']);

    for (const term of ['zubin', '77777', 'quillmail']) {
      await search.fill(term);
      await expect(rows(page)).toHaveCount(0);
      await expect(countLine(page)).toHaveText('Showing 0 of 4 appointments');
    }
  });

  test('narrows by appointment type, stored or readable', async ({ page }) => {
    calls = await stubPage(page);
    await openList(page);
    const search = searchBox(page);

    await search.fill('follow up');
    await expect(titles(page)).toHaveText(['Aarav Stub']);
    await search.fill('FOLLOW_UP');
    await expect(titles(page)).toHaveText(['Aarav Stub']);
    await search.fill('teleconsult');
    await expect(titles(page)).toHaveText(['Kabir Rao']);
    // A row with no type reads "Consultation", and matches it.
    await search.fill('consultation');
    await expect(titles(page)).toHaveText(['Meera Iyer', 'Ananya Das']);
    await expect(countLine(page)).toHaveText('Showing 2 of 4 appointments');
  });

  test('the text persists across tabs and applies to each tab’s rows', async ({ page }) => {
    calls = await stubPage(page);
    await openList(page);
    const search = searchBox(page);

    await search.fill('follow up');
    await expect(titles(page)).toHaveText(['Aarav Stub']);

    await tab(page, 'Past').click();
    await expect.poll(() => calls.appointmentLists).toContain('past');
    await expect(search).toHaveValue('follow up');
    await expect(titles(page)).toHaveText(['Meera Iyer']);
    await expect(rows(page).first().locator('.badge')).toHaveText('Completed');
    await expect(countLine(page)).toHaveText('Showing 1 of 2 appointments');
    await expect(tabBadge(page)).toHaveText('2');

    await tab(page, 'Cancelled').click();
    await expect(search).toHaveValue('follow up');
    await expect(titles(page)).toHaveText(['Kabir Rao']);
    await expect(countLine(page)).toHaveText('Showing 1 of 1 appointment');

    await tab(page, 'All').click();
    await expect(titles(page)).toHaveText(['Aarav Stub', 'Meera Iyer', 'Kabir Rao']);
    await expect(countLine(page)).toHaveText('Showing 3 of 7 appointments');
    await expect(tabBadge(page)).toHaveText('7');
    expect(calls.appointmentLists).toEqual(['upcoming', 'past', 'cancelled', 'all']);

    // The row still opens its appointment, exactly as before.
    await page.locator('button.card-row').first().click();
    await expect(page).toHaveURL(/\/doctor\/appointments\/e2e-as-1$/);
  });

  test('no match: the empty state with Clear, which restores the list', async ({ page }) => {
    calls = await stubPage(page);
    await openList(page);
    const search = searchBox(page);

    await search.fill('nobody');
    await expect(rows(page)).toHaveCount(0);
    await expect(page.getByText('No appointments match')).toBeVisible();
    await expect(countLine(page)).toHaveText('Showing 0 of 4 appointments');

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(rows(page)).toHaveCount(APPOINTMENTS.upcoming.length);
    await expect(page.getByText('No appointments match')).toHaveCount(0);
    await expect(countLine(page)).toHaveText('');
  });

  test('an empty tab keeps its own empty state, without Clear', async ({ page }) => {
    calls = await stubPage(page, { lists: { ...APPOINTMENTS, past: [] } });
    await openList(page);

    await tab(page, 'Past').click();
    await expect(page.getByText('No past appointments')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clear search' })).toHaveCount(0);
    await expect(countLine(page)).toHaveText('');
  });

  for (const theme of ['DARK', 'LIGHT']) {
    test(`contrast is at least 4.5:1 in the ${theme.toLowerCase()} theme`, async ({ page }) => {
      calls = await stubPage(page, { theme });
      await openList(page);
      await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
      const search = searchBox(page);

      const placeholder = await minContrast(page, '#doctor-appointment-search', '::placeholder');
      expect(placeholder.ratio, `placeholder "${placeholder.text}"`).toBeGreaterThanOrEqual(4.5);

      await search.fill('meera');
      await expect(countLine(page)).toHaveText('Showing 1 of 4 appointments');
      for (const sel of ['#doctor-appointment-search', '#doctor-appointment-search-count']) {
        const worst = await minContrast(page, sel);
        expect(worst, sel).not.toBeNull();
        expect(worst.ratio, `${sel} "${worst.text}"`).toBeGreaterThanOrEqual(4.5);
      }

      await search.fill('nobody');
      await expect(page.getByText('No appointments match')).toBeVisible();
      for (const sel of ['.empty-state .empty-title', '.empty-state .empty-desc', '.empty-state .btn']) {
        const worst = await minContrast(page, sel);
        expect(worst, sel).not.toBeNull();
        expect(worst.ratio, `${sel} "${worst.text}"`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

test.describe('Doctor appointments search — phone at 390px', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test('still exactly one 44px box, and it searches', async ({ page }) => {
    calls = await stubPage(page);
    await openList(page);

    await expect(page.locator('input[type="text"]:visible')).toHaveCount(1);
    const search = searchBox(page);
    await expect(search).toHaveAttribute('id', 'doctor-appointment-search');
    expect((await search.boundingBox()).height).toBeGreaterThanOrEqual(44);
    expect((await search.boundingBox()).y + 44).toBeLessThanOrEqual((await page.locator('.dr-mlist-tabs').boundingBox()).y);

    await search.fill('follow up');
    await expect(titles(page)).toHaveText(['Aarav Stub']);
    await expect(countLine(page)).toHaveText('Showing 1 of 4 appointments');
  });
});
