// e2e/navigator/authed/clinic-queue.spec.js
//
// "Today's clinic" board (pages/ClinicQueuePage.jsx, route /clinic/queue):
// four columns, Check in on Expected cards, Record vitals on Waiting cards,
// the vitals form's client validation / BMI / BP hint, and the nav item.
//
// Every API call is stubbed with page.route (queue, doctors, vitals, intake,
// the caller's profile for the theme) and anything else that reaches the
// network is answered with an empty body — nothing here talks to a real
// backend or changes real data. Check-in / vitals POSTs are recorded so the
// tests can assert what the UI sent.
//
// Runs with the session e2e/setup/navigator.setup.js already saved, like the
// other navigator-authed specs, so it skips without NAVIGATOR_EMAIL/PASSWORD.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const minutesAgo = (m) => {
  const d = new Date(Date.now() - m * 60000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

const base = { doctorId: 'doc-1', doctorName: 'Dr. Stub One', appointmentType: 'CONSULTATION', vitalsRecorded: false, latestVitals: null };
const entries = () => [
  { ...base, appointmentId: 'ap-1', patientId: 'pt-1', patientName: 'Aarav Stub', status: 'CONFIRMED', token: null, scheduledTime: '11:30:00' },
  { ...base, appointmentId: 'ap-2', patientId: 'pt-2', patientName: 'Diya Stub', status: 'ARRIVED', token: 'A07', arrivedAt: minutesAgo(32), waitingMinutes: 32 },
  { ...base, appointmentId: 'ap-3', patientId: 'pt-3', patientName: 'Kabir Stub', status: 'ARRIVED', token: 'A08', arrivedAt: minutesAgo(4), appointmentType: 'WALK_IN' },
  { ...base, appointmentId: 'ap-4', patientId: 'pt-4', patientName: 'Meera Stub', status: 'IN_CONSULTATION', token: 'A05', arrivedAt: minutesAgo(40), consultationStartedAt: minutesAgo(25) },
  { ...base, appointmentId: 'ap-5', patientId: 'pt-5', patientName: 'Rohan Stub', status: 'COMPLETED', token: 'A03', arrivedAt: minutesAgo(90), consultationStartedAt: minutesAgo(80) },
  { ...base, appointmentId: 'ap-6', patientId: 'pt-6', patientName: 'Isha Stub', status: 'NO_SHOW', token: null },
];

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function stubApi(page, { queueStatus = 200 } = {}) {
  const sent = { checkIns: [], vitals: [], intake: [] };
  let queue = entries();
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    const { pathname } = new URL(req.url());
    const method = req.method();
    if (/\/clinic\/queue$/.test(pathname) && method === 'GET') {
      return queueStatus === 200 ? json(route, queue) : json(route, { message: 'Queue unavailable' }, queueStatus);
    }
    if (/\/clinic\/queue\/check-in$/.test(pathname)) {
      const { appointmentId } = req.postDataJSON();
      sent.checkIns.push(appointmentId);
      queue = queue.map((e) => (e.appointmentId === appointmentId
        ? { ...e, status: 'ARRIVED', token: 'A09', arrivedAt: minutesAgo(0) } : e));
      return json(route, queue.find((e) => e.appointmentId === appointmentId), 200);
    }
    if (/\/clinic\/patients\/[^/]+\/vitals$/.test(pathname)) {
      if (method === 'POST') { sent.vitals.push(req.postDataJSON()); return json(route, { bmi: 22.9 }, 201); }
      return json(route, [{ measuredAt: '2026-09-01T10:00:00', systolic: 118, diastolic: 76, pulse: 70, bmi: 22.1 }]);
    }
    if (/\/intake$/.test(pathname)) { sent.intake.push(req.postDataJSON()); return json(route, {}); }
    if (/\/doctors$/.test(pathname)) return json(route, [{ id: 'doc-1', firstName: 'Stub', lastName: 'One' }]);
    if (/\/navigators\/me$/.test(pathname)) return json(route, { theme: 'LIGHT' });
    return json(route, method === 'GET' ? [] : {});
  });
  return sent;
}

async function openBoard(page) {
  await page.goto('/clinic/queue');
  await expect(page.getByTestId('queue-card').first()).toBeVisible({ timeout: 15_000 });
}

test.describe("Today's clinic", () => {
  test('shows the four columns with each card in the right one, and the summary', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubApi(page);
    await openBoard(page);

    const col = (name) => page.getByRole('region', { name });
    await expect(col('Expected').getByText('Aarav Stub')).toBeVisible();
    await expect(col('Waiting').getByText('Diya Stub')).toBeVisible();
    await expect(col('Waiting').getByText('A07')).toBeVisible();
    await expect(col('Waiting').getByText('Walk-in')).toBeVisible();
    await expect(col('In consultation').getByText('Meera Stub')).toBeVisible();
    await expect(col('Done').getByText('Rohan Stub')).toBeVisible();
    await expect(col('Done').getByText('Isha Stub')).toBeVisible();

    await expect(page.getByText('Waiting over 20 min: 1')).toBeVisible();
    await expect(page.getByText('No-shows: 1')).toBeVisible();
    await expect(page.getByText(/Avg wait: \d+ min/)).toBeVisible();
  });

  test('Check in moves an expected patient to Waiting', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const sent = await stubApi(page);
    await openBoard(page);

    await page.getByRole('button', { name: 'Check in Aarav Stub' }).click();
    await expect(page.getByRole('region', { name: 'Waiting' }).getByText('Aarav Stub')).toBeVisible();
    expect(sent.checkIns).toEqual(['ap-1']);
  });

  test('vitals form: validation, BMI, BP hint, then saves vitals and intake', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const sent = await stubApi(page);
    await openBoard(page);

    await page.getByRole('button', { name: 'Record vitals for Diya Stub' }).click();
    const dialog = page.getByRole('dialog', { name: 'Record vitals' });
    // The label ("Previous reading") and the numbers are separate elements inside .vitals-prev.
    await expect(dialog.locator('.vitals-prev')).toContainText('Previous reading');
    await expect(dialog.locator('.vitals-prev')).toContainText('118/76');

    // Systolic alone is an error; out of range is an error.
    await dialog.getByLabel(/Systolic BP/).fill('150');
    await dialog.getByLabel(/Pulse/).fill('300');
    await dialog.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dialog.getByText(/systolic and diastolic go together/)).toBeVisible();
    await expect(dialog.getByText('Pulse must be between 20 and 250 bpm')).toBeVisible();
    expect(sent.vitals).toHaveLength(0);

    await dialog.getByLabel(/Diastolic BP/).fill('95');
    await dialog.getByLabel(/Pulse/).fill('78');
    await expect(dialog.getByText(/Blood pressure is in the high range/)).toBeVisible();
    await dialog.getByLabel(/Weight/).fill('70');
    await dialog.getByLabel(/Height/).fill('175');
    await expect(dialog.getByText('22.9')).toBeVisible();
    await dialog.getByLabel('Chief complaint').fill('Fever and cough');

    await dialog.getByRole('button', { name: 'Save vitals' }).click();
    await expect(dialog).toHaveCount(0);
    expect(sent.vitals).toEqual([{ appointmentId: 'ap-2', systolic: 150, diastolic: 95, pulse: 78, weightKg: 70, heightCm: 175 }]);
    expect(sent.intake).toEqual([{ chiefComplaint: 'Fever and cough' }]);
  });

  test('shows an error state with Try again when the queue fails to load', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubApi(page, { queueStatus: 500 });
    await page.goto('/clinic/queue');
    await expect(page.getByRole('alert').filter({ hasText: 'Queue unavailable' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('phone: one stacked column and no sideways scroll; nav item is present', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await page.setViewportSize({ width: 390, height: 844 });
    await stubApi(page);
    await openBoard(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Toggle navigation menu' }).click();
    await expect(page.getByRole('link', { name: "Today's clinic" })).toBeVisible();
  });
});
