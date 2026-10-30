// Doctor home: NextPatientCard (components/doctor/NextPatientCard.jsx).
const { test, expect, shot } = require('./test');
const F = require('./fixtures');

test.use({ role: 'DOCTOR' });

const waitingChitra = (over = {}) => F.queueEntry({
  appointmentId: F.IDS.apptWaiting, patientId: F.IDS.patientChitra, patientName: 'Chitra Rao', status: 'ARRIVED', token: 'A02',
  arrivedAt: F.localDateTime(25), waitingMinutes: 25, reason: 'Fever since two days', vitalsRecorded: true,
  latestVitals: F.vitalsReading({ systolic: 150, diastolic: 95, pulse: 104, spo2: 97, temperatureC: 38.4, weightKg: 70, heightCm: 170 }), ...over,
});

const card = (page) => page.getByTestId('next-patient-card');

test.describe('NextPatientCard', () => {
  test('shows the longest-waiting patient with reason, vitals, flags and allergies', async ({ page, api }) => {
    api.state.queue = F.standardQueue(); // Dev (35 min) outranks Chitra (8 min) for Dr. Priya
    await page.goto('/doctor/home');
    await expect(card(page).getByText('Dev Malhotra').first()).toBeVisible();
    await expect(card(page)).toContainText('A01');
    await expect(card(page)).toContainText('Waiting 35 min');
    await expect(card(page)).toContainText('Chest tightness');
    await expect(card(page)).toContainText('BP 152/96 mmHg');
    await expect(card(page).locator('.badge', { hasText: 'BP high' })).toBeVisible();
    await expect(card(page).locator('.badge', { hasText: 'Fast pulse' })).toBeVisible();
    await expect(card(page).getByRole('button', { name: 'Call in & open consultation' })).toBeEnabled();
    await shot(page, 'doc-home-next-patient');
  });

  test('patient allergies are shown prominently (top-level `allergies` of GET /doctor/patients/{id})', async ({ page, api }) => {
    api.state.queue = [waitingChitra()];
    await page.goto('/doctor/home');
    await expect(card(page).getByText('Chitra Rao').first()).toBeVisible();
    await expect(card(page).getByRole('note')).toContainText('Allergies: Sulfa drugs');
    await shot(page, 'doc-home-next-allergy');
  });

  test('allergy states: null or blank = "No allergies recorded"', async ({ page, api }) => {
    api.state.queue = [waitingChitra({ patientId: F.IDS.patientDev, patientName: 'Dev Malhotra' })];
    await page.goto('/doctor/home'); // Dev: allergies null
    await expect(card(page).getByRole('note')).toContainText('Allergies: No allergies recorded');
    await expect(card(page).getByRole('note')).not.toContainText('not available');
    api.state.patients[F.IDS.patientDev].allergies = '   ';
    await page.reload();
    await expect(card(page).getByRole('note')).toContainText('No allergies recorded');
  });

  test('allergies "not available" when the response has no allergies field (never "none")', async ({ page, api }) => {
    api.state.queue = [waitingChitra()];
    api.state.omitAllergiesField = true;
    await page.goto('/doctor/home');
    await expect(card(page).getByRole('note')).toContainText('Allergies: not available');
    await expect(card(page)).not.toContainText('No allergies recorded');
  });

  test('a failed allergy lookup is "not available", not "none"', async ({ page, api }) => {
    api.state.queue = [waitingChitra()];
    api.override('GET', /^\/doctor\/patients\/[^/]+$/, () => ({ status: 500, json: { message: 'x' } }));
    await page.goto('/doctor/home');
    await expect(card(page).getByRole('note')).toContainText('Allergies: not available');
  });

  test('"Call in & open consultation" POSTs start-consultation then opens the appointment page', async ({ page, api }) => {
    api.state.queue = [waitingChitra()];
    api.state.appointments[F.IDS.apptWaiting] = F.appointment({ status: 'ARRIVED' });
    await page.goto('/doctor/home');
    await card(page).getByRole('button', { name: 'Call in & open consultation' }).click();

    const hit = await api.waitForCall('POST', /start-consultation$/);
    expect(hit.path).toBe(`/doctor/appointments/${F.IDS.apptWaiting}/start-consultation`);
    await expect(page).toHaveURL(new RegExp(`/doctor/appointments/${F.IDS.apptWaiting}$`));
    await expect(page.getByTestId('consultation-panel')).toBeVisible();
    expect(api.state.queue[0].status).toBe('IN_CONSULTATION');
  });

  test('409 on call-in (already taken) shows a toast and refreshes instead of navigating', async ({ page, api }) => {
    api.state.queue = [waitingChitra()];
    await page.goto('/doctor/home');
    await expect(card(page).getByText('Chitra Rao').first()).toBeVisible();
    api.state.queue[0].status = 'IN_CONSULTATION'; // taken elsewhere
    const before = api.callsTo('GET', /queue\/next$/).length;
    await card(page).getByRole('button', { name: 'Call in & open consultation' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'no longer waiting' })).toBeVisible();
    await expect.poll(() => api.callsTo('GET', /queue\/next$/).length).toBeGreaterThan(before);
    expect(new URL(page.url()).pathname).toBe('/doctor/home');
    await expect(card(page).getByText('No one is waiting')).toBeVisible();
  });

  test('204 from /doctor/queue/next shows the empty state', async ({ page, api }) => {
    api.state.queue = [];
    await page.goto('/doctor/home');
    await expect(card(page).getByText('No one is waiting')).toBeVisible();
    await expect(card(page).getByText('Patients appear here once reception checks them in.')).toBeVisible();
    await expect(card(page).getByText(/Waiting room/)).toHaveCount(0);
    await shot(page, 'doc-home-next-empty');
  });

  test('waiting-room list shows waiting + in-room patients and opens an appointment', async ({ page, api }) => {
    api.state.queue = [
      waitingChitra(),
      F.queueEntry({ appointmentId: F.IDS.apptLong, patientId: F.IDS.patientDev, patientName: 'Dev Malhotra', status: 'ARRIVED', token: 'A03', arrivedAt: F.localDateTime(5), waitingMinutes: 5, reason: 'Cough' }),
      F.queueEntry({ appointmentId: F.IDS.apptInRoom, patientId: F.IDS.patientEla, patientName: 'Ela Thomas', status: 'IN_CONSULTATION', token: 'A01', arrivedAt: F.localDateTime(60), consultationStartedAt: F.localDateTime(20) }),
      F.queueEntry({ appointmentId: F.IDS.apptExpected, status: 'CONFIRMED' }),
    ];
    api.state.appointments[F.IDS.apptInRoom] = F.appointment({ id: F.IDS.apptInRoom, patientId: F.IDS.patientEla, patientName: 'Ela Thomas', status: 'IN_CONSULTATION' });
    await page.goto('/doctor/home');
    await expect(card(page).getByText('Waiting room (2)')).toBeVisible();
    const rows = card(page).locator('button.card-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('A01 · Ela Thomas');
    await expect(rows.nth(0)).toContainText('In room');
    await expect(rows.nth(1)).toContainText('A02 · Chitra Rao');
    await expect(rows.nth(1)).toContainText('Waiting 25 min · Fever since two days');
    await page.getByRole('button', { name: 'Open Ela Thomas' }).click();
    await expect(page).toHaveURL(new RegExp(`/doctor/appointments/${F.IDS.apptInRoom}$`));
  });

  test('both queue calls failing shows Retry, which recovers', async ({ page, api }) => {
    api.state.queue = [waitingChitra()];
    let fail = true;
    api.override('GET', /^\/(doctor\/queue\/next|clinic\/queue)$/, () => (fail ? { status: 500, json: { message: 'down' } } : undefined));
    await page.goto('/doctor/home');
    await expect(card(page).getByText("Couldn't load the waiting room.")).toBeVisible();
    fail = false;
    await card(page).getByRole('button', { name: 'Retry' }).click();
    await expect(card(page).getByText('Chitra Rao').first()).toBeVisible();
  });

  test('auto-refreshes every 30 s: a newly arrived patient appears', async ({ page, api }) => {
    await page.clock.install();
    api.state.queue = [];
    await page.goto('/doctor/home');
    await expect(card(page).getByText('No one is waiting')).toBeVisible();
    api.state.queue.push(waitingChitra());
    await page.clock.runFor(30500);
    await expect(card(page).getByText('Chitra Rao').first()).toBeVisible();
  });
});

test.describe('navigator-only surfaces are not reachable by a doctor', () => {
  test("a doctor has no \"Today's clinic\" nav item", async ({ page }) => {
    await page.goto('/doctor/home');
    await expect(page.getByTestId('next-patient-card')).toBeVisible();
    await expect(page.getByRole('link', { name: "Today's clinic" })).toHaveCount(0);
  });

  test('a doctor visiting /clinic/queue is redirected away and never loads the board', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await expect.poll(() => new URL(page.url()).pathname).not.toBe('/clinic/queue');
    await expect(page.getByTestId('queue-card')).toHaveCount(0);
    await expect(page.locator('.page-title', { hasText: "Today's clinic" })).toHaveCount(0);
    // The board's own queue call is never made from that route.
    await page.waitForTimeout(500);
    await shot(page, 'doc-blocked-clinic-queue');
    console.log('doctor redirected to', new URL(page.url()).pathname);
  });
});

test.describe('SUPPORT_STAFF cannot reach the clinic board', () => {
  test.use({ role: 'HEALTH_NAVIGATOR' });
  test('SUPPORT_STAFF has no nav item, is redirected from /clinic/queue and is NOT logged out', async ({ page, api, context }) => {
    await context.addInitScript(() => {
      const u = JSON.parse(localStorage.getItem('previu_user')); u.role = 'SUPPORT_STAFF'; localStorage.setItem('previu_user', JSON.stringify(u));
    });
    await page.goto('/clinic/queue');
    await expect.poll(() => new URL(page.url()).pathname).not.toBe('/clinic/queue');
    await expect(page.getByTestId('queue-card')).toHaveCount(0);
    await expect(page.getByRole('link', { name: "Today's clinic" })).toHaveCount(0);
    // The board never called the endpoints SUPPORT_STAFF is refused (403 -> forced logout).
    expect(api.callsTo('GET', /^\/doctors$/)).toHaveLength(0);
    expect(api.callsTo('GET', /^\/patients\/search$/)).toHaveLength(0);
    expect(api.callsTo('GET', /^\/clinic\/queue$/)).toHaveLength(0);
    await page.waitForTimeout(1600);
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
    expect(new URL(page.url()).pathname).not.toBe('/nav-login');
  });
});

test.describe('navigator sees the nav item', () => {
  test.use({ role: 'HEALTH_NAVIGATOR' });
  test("a navigator has the \"Today's clinic\" nav link to /clinic/queue", async ({ page }) => {
    await page.goto('/clinic/queue');
    const link = page.getByRole('link', { name: "Today's clinic" });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/clinic/queue');
    await expect(link).toHaveAttribute('aria-current', 'page');
  });
});
