// e2e/navigator/authed/appointments-desktop.spec.js
//
// The navigator's Appointments list (AppointmentsPage.js) on desktop, now laid
// out like the Lab Tests list: a search box beside the status chips, a patient
// cell with initials, name and patient code, dotted status badges, 12-hour
// times, readable Type/Mode labels, a "Doctor / Navigator" column, and an
// "Open patient" arrow plus a "⋯" menu on every row. The chips are the real
// appointment statuses on every width — no "Pending" — so the last test pins
// the list on a phone too.
//
// Every GET is stubbed with page.route and every other request is aborted and
// counted; each test asserts none was attempted. "Cancel appointment" is only
// ever looked at inside its open menu, never clicked.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as mobile-lists.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

// 15 appointments: all five statuses, three booked by a navigator (no
// doctor), one with no patient code (its patientId is a UUID).
const NAMES = ['Aarav Mehta', 'Diya Sharma', 'Kabir Rao', 'Meera Iyer', 'Rohan Gupta', 'Ananya Nair', 'Vikram Singh',
  'Isha Patel', 'Arjun Menon', 'Kavya Reddy', 'Neel Joshi', 'Priya Das', 'Sahil Khan', 'Tara Bose', 'Zoya Ali'];
const STATUSES = ['SCHEDULED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const DATES = ['2026-10-21', '2026-10-21', '2026-10-21', '2026-10-21', '2026-10-22', '2026-10-22', '2026-10-22', '2026-10-22',
  '2026-10-23', '2026-10-23', '2026-10-23', '2026-10-24', '2026-10-24', '2026-10-24', '2026-10-24'];
const TIMES = ['09:00:00', '10:30:00', '14:15:00', '16:45:00', '08:30:00', '11:00:00', '12:45:00', '17:20:00',
  '09:15:00', '13:30:00', '18:00:00', '10:00:00', '11:45:00', '15:30:00', '19:10:00'];
// Enums from patient bookings, and the free text the navigator's form sends.
const TYPES = ['FOLLOW_UP', 'NEW_CONSULTATION', 'Follow-up', 'CONSULTATION', 'ROUTINE'];
const MODES = ['IN_PERSON', 'VIDEO_CALL', 'In-person', 'IN_PERSON', 'TELECONSULTATION'];
const NAVIGATORS = ['Nisha Varma', 'Rahul Pillai', 'Asha Thomas'];
const NAV_ROWS = [1, 7, 10];
const NO_CODE_ROW = 5;

const APPOINTMENTS = NAMES.map((patientName, i) => ({
  id: `e2e-ap-${i + 1}`,
  appointmentDate: DATES[i],
  appointmentTime: TIMES[i],
  patientId: i === NO_CODE_ROW ? '3f2a9c1e-8b7d-4e6f-a5c4-1d2e3f4a5b6c' : `e2e-pt-${i + 1}`,
  patientName,
  patientCode: i === NO_CODE_ROW ? null : `PRV-${String(7000 + i * 37).padStart(4, '0')}`,
  ...(NAV_ROWS.includes(i)
    ? { navigatorName: NAVIGATORS[NAV_ROWS.indexOf(i)] }
    : { doctorName: ['Dr. Kiran Shah', 'Dr. Leela Krishnan', 'Dr. Omar Siddiqui'][i % 3] }),
  appointmentType: TYPES[i % TYPES.length],
  consultationMode: MODES[i % MODES.length],
  status: STATUSES[i % STATUSES.length],
}));

// The clinic-visit statuses (Arrived, In consultation) sit between Confirmed and Completed; none of the stubbed rows has one.
const CHIPS = ['All', 'Scheduled', 'Confirmed', 'Arrived', 'In consultation', 'Completed', 'Cancelled', 'No-show'];
const CHIP_STATUS = {
  Scheduled: 'SCHEDULED', Confirmed: 'CONFIRMED', Arrived: 'ARRIVED', 'In consultation': 'IN_CONSULTATION',
  Completed: 'COMPLETED', Cancelled: 'CANCELLED', 'No-show': 'NO_SHOW',
};

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the list of non-GET requests the page tried to send (all aborted).
async function stubAll(page, theme) {
  const writes = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${req.url()}`);
      return route.abort();
    }
    const path = new URL(req.url()).pathname;
    if (/\/appointments$/.test(path)) return json(route, APPOINTMENTS);
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return json(route, {});
  });
  return writes;
}

const rows = page => page.locator('.appointments-table tbody tr.mlist-row');
const row = (page, name) => rows(page).filter({ hasText: name });
const searchBox = page => page.getByRole('textbox', { name: 'Search appointments' });
const chips = page => page.getByRole('group', { name: 'Filter by status' }).getByRole('button');

async function openAppointments(page, theme) {
  await page.goto('/appointments');
  if (/login/.test(page.url())) test.skip(true, 'The saved navigator session has expired');
  await expect(rows(page)).toHaveCount(APPOINTMENTS.length, { timeout: 20_000 });
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await settle(page);
}

// The page enters with .fade-in-up (16px upward slide); measure after it ends.
async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running'));
}

async function expectNoSidewaysScroll(page) {
  const { doc, main } = await page.evaluate(() => {
    const m = document.querySelector('.main-content');
    return {
      doc: { scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth },
      main: { scroll: m.scrollWidth, client: m.clientWidth },
    };
  });
  expect(doc.scroll, 'page scrollWidth').toBeLessThanOrEqual(doc.client);
  expect(main.scroll, 'main-content scrollWidth').toBeLessThanOrEqual(main.client);
}

for (const theme of ['LIGHT', 'DARK']) {
  test.describe(`Appointments list — desktop, ${theme.toLowerCase()}`, () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test('columns, patient cell, badges, times and labels', async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      const writes = await stubAll(page, theme);
      await openAppointments(page, theme);

      await expect(page.locator('.appointments-table thead th')).toHaveText([
        'Date & Time', 'Patient', 'Doctor / Navigator', 'Type', 'Mode', 'Status', 'Actions',
      ]);
      await expect(page.getByRole('button', { name: 'Book appointment' })).toBeVisible();

      // Patient cell: initials avatar, bold name, patient code underneath.
      const first = row(page, 'Aarav Mehta');
      await expect(first.locator('.patient-cell .avatar')).toBeVisible();
      await expect(first.locator('.patient-cell .avatar')).toHaveText('AM');
      await expect(first.locator('.mlist-name')).toHaveText('Aarav Mehta');
      expect(Number(await first.locator('.mlist-name').evaluate(el => getComputedStyle(el).fontWeight))).toBeGreaterThanOrEqual(700);
      await expect(first.locator('.appts-sub')).toHaveText('PRV-7000');
      // No patient code: an empty sub-line, never the UUID.
      const noCode = row(page, 'Ananya Nair');
      await expect(noCode.locator('.appts-sub')).toHaveText('');
      expect(await noCode.innerText()).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/i);

      // Status badges: a dot on every one, and NO_SHOW reads "NO SHOW".
      const badges = page.locator('.appointments-table .mlist-c-status .badge');
      await expect(badges).toHaveCount(APPOINTMENTS.length);
      const dots = await badges.evaluateAll(els => els.map(el => {
        const before = getComputedStyle(el, '::before');
        return el.classList.contains('badge--dot') && before.content !== 'none' && before.display !== 'none' && before.width === '6px';
      }));
      expect(dots.every(Boolean), 'every badge shows its dot').toBe(true);
      await expect(row(page, 'Rohan Gupta').locator('.badge .mlist-desktop-only')).toHaveText('NO SHOW');
      expect(await page.locator('.appointments-table').innerText()).not.toContain('NO_SHOW');
      // "SCHEDULED" with its dot stays on one line.
      const scheduled = row(page, 'Aarav Mehta').locator('.badge');
      expect((await scheduled.boundingBox()).height).toBeLessThan(26);

      // 12-hour times under the date.
      await expect(row(page, 'Meera Iyer').locator('.mlist-c-when')).toContainText('4:45 PM');
      const times = await rows(page).locator('.mlist-c-when div.mlist-desktop-only').allInnerTexts();
      expect(times).toHaveLength(APPOINTMENTS.length);
      for (const t of times) expect(t).toMatch(/^\d{1,2}:\d{2} (AM|PM)$/);

      // Readable Type / Mode; free text left as it is.
      await expect(row(page, 'Aarav Mehta').locator('td').nth(3)).toHaveText('Follow-up');
      await expect(row(page, 'Aarav Mehta').locator('td').nth(4)).toHaveText('In-person');
      await expect(row(page, 'Diya Sharma').locator('td').nth(3)).toHaveText('New consultation');
      await expect(row(page, 'Diya Sharma').locator('td').nth(4)).toHaveText('Video call');
      await expect(row(page, 'Kabir Rao').locator('td').nth(3)).toHaveText('Follow-up');
      for (const col of [3, 4]) {
        for (const text of await rows(page).locator(`td:nth-child(${col + 1})`).allInnerTexts()) expect(text).not.toContain('_');
      }

      // Doctor, or "<name> (Navigator)" when a navigator booked it.
      const who = name => row(page, name).locator('.mlist-c-who .mlist-desktop-only');
      await expect(who('Aarav Mehta')).toHaveText('Dr. Kiran Shah');
      await expect(who('Diya Sharma')).toHaveText('Nisha Varma (Navigator)');
      await expect(who('Isha Patel')).toHaveText('Rahul Pillai (Navigator)');

      await expectNoSidewaysScroll(page);
      expect(writes, 'no write was attempted').toEqual([]);
    });

    test('search box and status chips filter the rows', async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      const writes = await stubAll(page, theme);
      await openAppointments(page, theme);

      await expect(searchBox(page)).toBeVisible();
      await expect(searchBox(page)).toHaveAttribute('placeholder', 'Search loaded appointments by patient name…');
      await searchBox(page).fill('diya');
      await expect(rows(page)).toHaveCount(1);
      await expect(rows(page).first()).toContainText('Diya Sharma');
      await searchBox(page).fill('');
      await expect(rows(page)).toHaveCount(APPOINTMENTS.length);

      await expect(chips(page)).toHaveText(CHIPS);
      await expect(page.getByRole('button', { name: 'Pending', exact: true })).toHaveCount(0);
      for (const label of CHIPS.slice(1)) {
        await chips(page).filter({ hasText: label }).click();
        const expected = APPOINTMENTS.filter(a => a.status === CHIP_STATUS[label]).map(a => a.patientName);
        await expect(rows(page).locator('.mlist-name')).toHaveText(expected);
      }
      await chips(page).filter({ hasText: 'All' }).click();
      await expect(rows(page)).toHaveCount(APPOINTMENTS.length);

      await settle(page);
      await expectNoSidewaysScroll(page);
      expect(writes, 'no write was attempted').toEqual([]);
    });

    test('row actions: Open patient arrow and the ⋯ menu', async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      const writes = await stubAll(page, theme);
      await openAppointments(page, theme);

      await expect(page.getByRole('button', { name: 'Open patient' })).toHaveCount(APPOINTMENTS.length);
      await expect(page.getByRole('button', { name: 'Patient', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);

      // Cancellable (CONFIRMED): View patient and Cancel appointment.
      // Not cancellable (SCHEDULED, COMPLETED): View patient only.
      for (const [name, items] of [
        ['Diya Sharma', ['View patient', 'Cancel appointment']],
        ['Aarav Mehta', ['View patient']],
        ['Kabir Rao', ['View patient']],
      ]) {
        const more = page.getByRole('button', { name: `More actions for ${name}` });
        await expect(more).toHaveCount(1);
        await more.click();
        const menu = page.getByRole('menu');
        await expect(menu.getByRole('menuitem')).toHaveText(items);
        await page.keyboard.press('Escape');
        await expect(menu).toHaveCount(0);
      }

      await row(page, 'Aarav Mehta').getByRole('button', { name: 'Open patient' }).click();
      await expect(page).toHaveURL(/\/patients\/e2e-pt-1$/);
      expect(writes, 'no write was attempted').toEqual([]);
    });
  });

  test.describe(`Appointments list — phone, ${theme.toLowerCase()}`, () => {
    test.use({ viewport: { width: 390, height: 844 } });

    test('the same chips, and no sideways scroll', async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      const writes = await stubAll(page, theme);
      await openAppointments(page, theme);

      await expect(chips(page)).toHaveText(CHIPS);
      await chips(page).filter({ hasText: 'No-show' }).click();
      await expect(rows(page).locator('.mlist-name')).toHaveText(
        APPOINTMENTS.filter(a => a.status === 'NO_SHOW').map(a => a.patientName),
      );
      await settle(page);
      await expectNoSidewaysScroll(page);
      expect(writes, 'no write was attempted').toEqual([]);
    });
  });
}
