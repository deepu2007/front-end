// e2e/navigator/authed/mobile-lists.spec.js
//
// Covers the phone layout of the navigator's Patients and Appointments lists
// (PatientListPage.js, AppointmentsPage.js). Below 768px both now render as
// one bordered card of compact rows — initials, name, a muted detail line and
// a chevron for patients; 12-hour time, patient, doctor and a status chip
// under date headings for appointments — instead of the stacked table cells
// with a "View →" button on every patient. Above 768px each page keeps its
// desktop table, and the last test pins that.
//
// The patient list, dashboard stats, appointments and the caller's own
// profile (which carries the theme) are stubbed with page.route, and every
// write is aborted, so this changes nothing and does not depend on the real
// data. Add patient, Book and Cancel are never clicked.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as dashboard.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const FIRST_NAMES = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Vikram', 'Isha', 'Arjun', 'Kavya'];
const PATIENTS = FIRST_NAMES.map((firstName, i) => ({
  id: `e2e-pt-${i + 1}`,
  firstName,
  lastName: 'Stub',
  gender: i % 2 ? 'FEMALE' : 'MALE',
  medicalHistory: i === 3 ? 'Type 2 diabetes with a deliberately long history line' : null,
  status: i === 2 ? 'PENDING' : i === 5 ? 'INACTIVE' : 'ACTIVE',
  patientCode: `E2E-${1000 + i}`,
}));

const STATS = { totalPatients: 14, totalActive: 12, newThisMonth: 3, appointmentsToday: 4, appointmentsPending: 2 };

// Server order kept as-is: two on Wed 14 Oct, one on Thu 15 Oct.
const APPOINTMENTS = [
  { id: 'e2e-ap-1', appointmentDate: '2026-10-14', appointmentTime: '09:05:00', patientId: 'e2e-pt-1', patientName: 'Aarav Stub', doctorName: 'Dr. Stub One', status: 'SCHEDULED' },
  { id: 'e2e-ap-2', appointmentDate: '2026-10-14', appointmentTime: '14:30:00', patientId: 'e2e-pt-2', patientName: 'Diya Stub', navigatorName: 'Nav Stub', status: 'CONFIRMED' },
  { id: 'e2e-ap-3', appointmentDate: '2026-10-15', appointmentTime: '00:15:00', patientId: 'e2e-pt-3', patientName: 'Kabir Stub', doctorName: 'Dr. Stub Two', status: 'COMPLETED' },
];

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

async function stubLists(page, { theme = 'LIGHT' } = {}) {
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') return route.abort();
    const path = new URL(req.url()).pathname;
    if (/\/patients(\/search)?$/.test(path)) {
      return json(route, { content: PATIENTS, totalPages: 2, totalElements: STATS.totalPatients });
    }
    if (/\/stats\/dashboard$/.test(path)) return json(route, STATS);
    if (/\/appointments$/.test(path)) return json(route, APPOINTMENTS);
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return route.fallback();
  });
}

async function openPatients(page) {
  await page.goto('/patients');
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('patient-row-link').first()).toBeVisible();
}

async function openAppointments(page) {
  await page.goto('/appointments');
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.mlist-row').first()).toBeVisible();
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

// WCAG relative luminance of the first non-transparent background at or above el.
function effectiveBgLuminance(el) {
  for (let n = el; n; n = n.parentElement) {
    const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([^)]+)\)/);
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (a === 0) continue;
    const lin = [r, g, b].map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }
  return 1; // nothing painted: the browser's white canvas
}

test.describe('Patients and Appointments lists — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('patients: at least 7 compact rows in the first screen, no "View →", no sideways scroll', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLists(page);
    await openPatients(page);

    const boxes = [];
    for (const row of await page.getByTestId('patient-row-link').all()) boxes.push(await row.boundingBox());
    expect(boxes).toHaveLength(PATIENTS.length);
    for (const [i, box] of boxes.entries()) expect(box.height, `row ${i + 1} height`).toBeLessThan(70);
    const inFirstScreen = boxes.filter(b => b.y >= 0 && b.y + b.height <= 844);
    expect(inFirstScreen.length, 'rows fully inside the first 844px').toBeGreaterThanOrEqual(7);

    await expect(page.getByRole('button', { name: 'View →' })).toHaveCount(0);
    await expect(page.getByText('14 registered')).toBeVisible();
    // Sentence case on the detail line; a status chip only on non-active rows.
    await expect(page.getByTestId('patient-row-link').first()).toContainText('Male · No diagnosis');
    await expect(page.getByTestId('patient-row-link').locator('.badge:visible')).toHaveCount(2);
    await expectNoSidewaysScroll(page);
  });

  test('patients: the ⋯ menu offers Export and Import Patients and Escape returns focus', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLists(page);
    await openPatients(page);

    const more = page.getByRole('button', { name: 'More patient actions' });
    await more.click();
    const menu = page.getByRole('menu');
    await expect(menu.getByRole('menuitem', { name: /Export/ })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: 'Import Patients' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(more).toBeFocused();
  });

  test('appointments: date headings, 12-hour times, and the search narrows the list', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLists(page);
    await openAppointments(page);

    const headings = page.locator('.mlist-date-row');
    await expect(headings).toHaveText(['WED 14 OCT 2026', 'THU 15 OCT 2026']);
    await expect(page.locator('.mlist-time')).toHaveText(['9:05 AM', '2:30 PM', '12:15 AM']);
    // Doctor, or the navigator when there is no doctor.
    await expect(page.locator('.mlist-row').nth(1)).toContainText('Nav Stub');

    const rows = page.locator('.mlist-row');
    await expect(rows).toHaveCount(3);
    await page.getByLabel('Search appointments').fill('diya');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Diya Stub');
    await expect(headings).toHaveText(['WED 14 OCT 2026']);

    await page.getByLabel('Search appointments').fill('nobody by this name');
    await expect(rows).toHaveCount(0);
    await expect(page.getByText('No appointments match')).toBeVisible();
    await expectNoSidewaysScroll(page);
  });

  test('dark theme: page and row backgrounds stay dark', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLists(page, { theme: 'DARK' });
    await openPatients(page);
    await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', 'dark');

    const pageLum = await page.locator('body').evaluate(effectiveBgLuminance);
    const rowLum = await page.getByTestId('patient-row-link').first().evaluate(effectiveBgLuminance);
    expect(pageLum, 'patients page background').toBeLessThan(0.2);
    expect(rowLum, 'patient row background').toBeLessThan(0.2);

    await openAppointments(page);
    expect(await page.locator('body').evaluate(effectiveBgLuminance), 'appointments page background').toBeLessThan(0.2);
    expect(await page.locator('.mlist-row').first().evaluate(effectiveBgLuminance), 'appointment row background').toBeLessThan(0.2);
  });
});

test.describe('Patients and Appointments lists — desktop layout unchanged', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('at 1280px both pages keep the table, its columns and the desktop actions', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubLists(page);
    await openPatients(page);

    await expect(page.locator('.patients-table thead th')).toHaveText([
      'Patient', 'Patient ID', 'Date of Birth', 'Contact', 'Navigator', 'Last Visit', 'Plan', 'Status', 'Actions',
    ]);
    await expect(page.getByRole('button', { name: 'View →' })).toHaveCount(PATIENTS.length);
    await expect(page.getByRole('button', { name: /Export/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Import Patients' })).toBeVisible();
    await expect(page.getByRole('button', { name: '+ Add Patient' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'More patient actions' })).toBeHidden();
    await expect(page.getByText('Manage and monitor all registered patients')).toBeVisible();
    await expect(page.locator('.stat-card')).toHaveCount(4);
    await expect(page.getByText('2 pending')).toBeVisible();
    // Four separate cards on one row.
    const tops = await page.locator('.stat-card').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    await expect(page.locator('.patients-table .avatar:visible')).toHaveCount(0);

    await openAppointments(page);
    // The Appointments desktop table now follows Lab Tests — its details are
    // pinned in appointments-desktop.spec.js.
    await expect(page.locator('.appointments-table thead th')).toHaveText([
      'Date & Time', 'Patient', 'Doctor / Navigator', 'Type', 'Mode', 'Status', 'Actions',
    ]);
    await expect(page.getByRole('button', { name: 'Book appointment' })).toBeVisible();
    await expect(page.getByText('All scheduled appointments across patients')).toBeVisible();
    await expect(page.getByLabel('Search appointments')).toBeVisible();
    await expect(page.locator('.mlist-date-row:visible')).toHaveCount(0);
    await expect(page.locator('.appointments-table tbody tr:visible')).toHaveCount(APPOINTMENTS.length);
  });
});
