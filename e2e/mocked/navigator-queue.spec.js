// Navigator "Today's clinic" board — /clinic/queue (pages/ClinicQueuePage.jsx).
const { test, expect, shot } = require('./test');
const F = require('./fixtures');

test.use({ role: 'HEALTH_NAVIGATOR' });

const card = (page, name) => page.getByTestId('queue-card').filter({ hasText: name });
const column = (page, label) => page.locator('section.queue-col').filter({ has: page.getByText(label, { exact: true }).first() });
const toast = (page, text) => page.getByRole('alert').filter({ hasText: text });

test.describe('board', () => {
  test('renders the four columns with the right cards, badges and summary', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await expect(page.getByRole('heading', { name: /Today's clinic/ }).or(page.locator('.page-title', { hasText: "Today's clinic" }))).toBeVisible();

    for (const [label, names] of [
      ['Expected', ['Asha Menon', 'Bharat Kulkarni']],
      ['Waiting', ['Dev Malhotra', 'Chitra Rao']],
      ['In consultation', ['Ela Thomas']],
      ['Done', ['Farah Sheikh', 'Bharat Kulkarni']],
    ]) {
      const col = page.getByRole('region', { name: label, exact: true });
      await expect(col, `${label} column`).toBeVisible();
      await expect(col.getByTestId('queue-card')).toHaveCount(names.length);
      for (const n of names) await expect(col.getByTestId('queue-card').filter({ hasText: n })).toHaveCount(1);
    }

    // Longest-waiting first in Waiting.
    const waiting = page.getByRole('region', { name: 'Waiting', exact: true }).getByTestId('queue-card');
    await expect(waiting.first()).toContainText('Dev Malhotra');

    // Tokens, walk-in badge, vitals badge, closed states.
    await expect(card(page, 'Dev Malhotra')).toContainText('A01');
    await expect(card(page, 'Dev Malhotra').locator('.badge', { hasText: 'Walk-in' })).toBeVisible();
    await expect(card(page, 'Dev Malhotra').locator('.badge', { hasText: 'Vitals recorded' })).toBeVisible();
    await expect(card(page, 'Chitra Rao').locator('.badge', { hasText: 'Vitals recorded' })).toHaveCount(0);
    await expect(card(page, 'Farah Sheikh').locator('.badge', { hasText: 'Completed' })).toBeVisible();
    await expect(card(page, 'Bharat Kulkarni').and(page.locator('[data-status="NO_SHOW"]')).locator('.badge', { hasText: 'No show' })).toBeVisible();
    await expect(card(page, 'Asha Menon')).toContainText('10:30 AM');

    // Action buttons per state.
    await expect(page.getByRole('button', { name: 'Check in Asha Menon' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Record vitals for Chitra Rao' })).toHaveText('Record vitals');
    await expect(page.getByRole('button', { name: 'Record again, vitals for Dev Malhotra' })).toHaveText('Record again');

    // Summary badges (avg of 35, 8, 20, 20 -> 21).
    const summary = page.getByLabel('Queue summary');
    await expect(summary).toContainText('Avg wait: 21 min');
    await expect(summary).toContainText('Waiting over 20 min: 1');
    await expect(summary).toContainText('Waiting now: 2');
    await expect(summary).toContainText('No-shows: 1');
    await shot(page, 'nav-queue-board');
  });

  test('a wait over 20 minutes is highlighted with the red design token, a short one is not', async ({ page }) => {
    await page.goto('/clinic/queue');
    const long = card(page, 'Dev Malhotra');
    const short = card(page, 'Chitra Rao');
    await expect(long).toHaveClass(/queue-card--long-wait/);
    await expect(long).toContainText('over 20 min');
    await expect(short).not.toHaveClass(/queue-card--long-wait/);
    await expect(short).not.toContainText('over 20 min');

    // The highlight must resolve to the --red token, not a hardcoded colour.
    const { border, token, text } = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.color = 'var(--red)';
      document.body.appendChild(probe);
      const token = getComputedStyle(probe).color;
      probe.remove();
      const c = document.querySelector('.queue-card--long-wait');
      return { border: getComputedStyle(c).borderLeftColor, token, text: getComputedStyle(c.querySelector('.queue-card-wait--long')).color };
    });
    expect(border).toBe(token);
    expect(text).toBe(token);
  });

  test('empty state when nobody is expected', async ({ page, api }) => {
    api.state.queue.length = 0;
    await page.goto('/clinic/queue');
    await expect(page.getByText('No patients expected today')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Walk-in' })).toBeVisible();
    await shot(page, 'nav-queue-empty');
  });

  test('shows an error with "Try again" when the queue API returns 500, then recovers', async ({ page, api }) => {
    let fail = true;
    api.override('GET', /^\/clinic\/queue$/, () => (fail ? { status: 500, json: { message: 'Queue service unavailable' } } : undefined));
    await page.goto('/clinic/queue');
    const alert = page.locator('.alert-error[role="alert"]');
    await expect(alert).toContainText('Queue service unavailable');
    await shot(page, 'nav-queue-error');
    fail = false;
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('queue-card')).toHaveCount(7);
    await expect(alert).toHaveCount(0);
  });

  test('auto-refreshes every 30 seconds without a click', async ({ page, api }) => {
    await page.clock.install();
    await page.goto('/clinic/queue');
    await expect(card(page, 'Asha Menon')).toBeVisible();
    const before = api.callsTo('GET', /^\/clinic\/queue$/).length;
    // Another front-desk user checks Asha in.
    Object.assign(api.state.queue.find((e) => e.appointmentId === F.IDS.apptExpected), { status: 'ARRIVED', token: 'A55', arrivedAt: F.localDateTime(0), waitingMinutes: 0 });
    await page.clock.runFor(30500);
    await expect.poll(() => api.callsTo('GET', /^\/clinic\/queue$/).length).toBeGreaterThan(before);
    await expect(page.getByRole('region', { name: 'Waiting', exact: true }).getByTestId('queue-card').filter({ hasText: 'Asha Menon' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Expected', exact: true }).getByTestId('queue-card').filter({ hasText: 'Asha Menon' })).toHaveCount(0);
  });

  test('a failed background refresh keeps the board on screen', async ({ page, api }) => {
    await page.clock.install();
    await page.goto('/clinic/queue');
    await expect(card(page, 'Asha Menon')).toBeVisible();
    api.override('GET', /^\/clinic\/queue$/, () => ({ status: 500, json: { message: 'boom' } }));
    const before = api.callsTo('GET', /^\/clinic\/queue$/).length;
    await page.clock.runFor(30500);
    await expect.poll(() => api.callsTo('GET', /^\/clinic\/queue$/).length).toBeGreaterThan(before);
    await expect(card(page, 'Asha Menon')).toBeVisible();
    await expect(page.locator('.alert-error')).toHaveCount(0);
  });

  test('doctor filter sends doctorId and narrows the board', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await page.getByLabel('Doctor', { exact: true }).selectOption({ label: 'Dr. Rohan Iyer' });
    await expect(page.getByTestId('queue-card')).toHaveCount(1);
    await expect(card(page, 'Bharat Kulkarni')).toBeVisible();
    expect(api.callsTo('GET', /^\/clinic\/queue$/).at(-1).query.doctorId).toBe(F.IDS.doctorB);
  });
});

test.describe('check-in', () => {
  test('check-in moves the card Expected -> Waiting and shows a toast', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await expect(page.getByRole('region', { name: 'Expected', exact: true }).getByTestId('queue-card')).toHaveCount(2);
    await page.getByRole('button', { name: 'Check in Asha Menon' }).click();

    const hit = await api.waitForCall('POST', /^\/clinic\/queue\/check-in$/);
    expect(hit.body).toEqual({ appointmentId: F.IDS.apptExpected });
    await expect(toast(page, 'Asha Menon checked in — token A11')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Waiting', exact: true }).getByTestId('queue-card').filter({ hasText: 'Asha Menon' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Expected', exact: true }).getByTestId('queue-card')).toHaveCount(1);
    await expect(card(page, 'Asha Menon').getByRole('button', { name: /Record vitals/ })).toBeVisible();
    await shot(page, 'nav-queue-after-checkin');
  });

  test('check-in disables the button while in flight (no double submit)', async ({ page, api }) => {
    api.override('POST', /^\/clinic\/queue\/check-in$/, () => (api.callsTo('POST', /check-in/).length === 1 ? { delay: 600, status: 200, json: { token: 'A12' } } : undefined));
    await page.goto('/clinic/queue');
    const btn = page.getByRole('button', { name: 'Check in Asha Menon' });
    await btn.click();
    await expect(btn).toBeDisabled();
    await expect(btn).toHaveText('Checking in…');
    await page.waitForTimeout(100);
    expect(api.callsTo('POST', /check-in/)).toHaveLength(1);
  });

  test('a second check-in (409) shows an error and refreshes the board', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await expect(card(page, 'Asha Menon')).toHaveAttribute('data-status', 'CONFIRMED');
    // Someone else checks her in; this screen has not refreshed yet.
    Object.assign(api.state.queue.find((e) => e.appointmentId === F.IDS.apptExpected), { status: 'ARRIVED', token: 'A33', arrivedAt: F.localDateTime(1), waitingMinutes: 1 });
    const before = api.callsTo('GET', /^\/clinic\/queue$/).length;
    await page.getByRole('button', { name: 'Check in Asha Menon' }).click();

    await expect(toast(page, 'already checked in')).toBeVisible();
    await expect.poll(() => api.callsTo('GET', /^\/clinic\/queue$/).length).toBeGreaterThan(before);
    await expect(card(page, 'Asha Menon')).toHaveAttribute('data-status', 'ARRIVED');
    await expect(page.getByRole('region', { name: 'Waiting', exact: true }).getByTestId('queue-card').filter({ hasText: 'Asha Menon' })).toBeVisible();
    await shot(page, 'nav-queue-checkin-409');
  });

  test('a server error on check-in shows the server message and leaves the card in place', async ({ page, api }) => {
    api.override('POST', /^\/clinic\/queue\/check-in$/, () => ({ status: 500, json: { message: 'Token allocation failed' } }));
    await page.goto('/clinic/queue');
    await page.getByRole('button', { name: 'Check in Asha Menon' }).click();
    await expect(toast(page, 'Token allocation failed')).toBeVisible();
    await expect(card(page, 'Asha Menon')).toHaveAttribute('data-status', 'CONFIRMED');
    await expect(page.getByRole('button', { name: 'Check in Asha Menon' })).toBeEnabled();
  });
});

test.describe('walk-in', () => {
  test('search patient -> choose doctor + reason -> creates an entry in Waiting', async ({ page, api }) => {
    await page.goto('/clinic/queue');
    await page.getByRole('button', { name: 'Walk-in' }).click();

    const picker = page.getByRole('dialog', { name: 'Walk-in: find the patient' });
    await expect(picker).toBeVisible();
    await expect(picker.getByLabel('Search patients')).toBeFocused();
    await picker.getByLabel('Search patients').fill('zzz');
    await expect(picker.getByText('No patients found for "zzz".')).toBeVisible();
    await picker.getByLabel('Search patients').fill('Ela');
    await picker.getByRole('button', { name: /Ela Thomas/ }).click();

    const dlg = page.getByRole('dialog', { name: 'Walk-in' });
    await expect(dlg).toContainText('Ela Thomas will be checked in straight away.');
    await expect(dlg.getByLabel(/Doctor/)).toBeFocused();
    // Doctor is required.
    await dlg.getByRole('button', { name: 'Add to queue' }).click();
    await expect(dlg.getByRole('alert')).toHaveText('Choose a doctor.');
    expect(api.callsTo('POST', /walk-in/)).toHaveLength(0);

    await dlg.getByLabel(/Doctor/).selectOption({ label: 'Dr. Rohan Iyer' });
    await dlg.getByLabel('Reason for visit').fill('Fever since two days');
    await shot(page, 'nav-walkin-dialog');
    await dlg.getByRole('button', { name: 'Add to queue' }).click();

    const hit = await api.waitForCall('POST', /^\/clinic\/queue\/walk-in$/);
    expect(hit.body).toEqual({ patientId: F.IDS.patientEla, doctorId: F.IDS.doctorB, reason: 'Fever since two days' });
    await expect(toast(page, 'Ela Thomas added to the queue as A11')).toBeVisible();
    await expect(dlg).toHaveCount(0);
    const created = page.getByRole('region', { name: 'Waiting', exact: true }).getByTestId('queue-card').filter({ hasText: 'Ela Thomas' });
    await expect(created).toBeVisible();
    await expect(created.locator('.badge', { hasText: 'Walk-in' })).toBeVisible();
  });

  test('reason is optional and omitted from the body when blank; a server error keeps the dialog open', async ({ page, api }) => {
    let fail = true;
    api.override('POST', /^\/clinic\/queue\/walk-in$/, () => (fail ? { status: 500, json: { message: 'Doctor is not on duty' } } : undefined));
    await page.goto('/clinic/queue');
    await page.getByRole('button', { name: 'Walk-in' }).click();
    await page.getByLabel('Search patients').fill('Farah');
    await page.getByRole('button', { name: /Farah Sheikh/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Walk-in' });
    await dlg.getByLabel(/Doctor/).selectOption({ label: 'Dr. Priya Nair' });
    await dlg.getByRole('button', { name: 'Add to queue' }).click();
    await expect(dlg.getByRole('alert')).toHaveText('Doctor is not on duty');
    expect(api.callsTo('POST', /walk-in/)[0].body).toEqual({ patientId: F.IDS.patientFarah, doctorId: F.IDS.doctorA });
    fail = false;
    await dlg.getByRole('button', { name: 'Add to queue' }).click();
    await expect(dlg).toHaveCount(0);
  });
});
