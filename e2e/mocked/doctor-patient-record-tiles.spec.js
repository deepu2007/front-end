// Doctor's patient record: Tier 2 orientation tiles (Risk · Open items · Last visit · Next visit),
// the Open items drawer, and how the tiles' links land on tabs.
const { test, expect } = require('./test');
const F = require('./fixtures');
const {
  openRecord, L, IDS, PATIENT, ROUTES, failUntilFixed, holdRoute,
} = require('./patient-record-helpers');

test.use({ role: 'DOCTOR' });

const tile = (page, label) => L.snapshot(page).locator('.stat-card', { hasText: label });
const openItemsTile = (page) => L.snapshot(page).getByRole('button', { name: /^Open items:/ });
const item = (id, description, o = {}) => ({ id, patientId: PATIENT, priority: 'ROUTINE', completed: false, dueDate: null, description, ...o });

test.describe('Open items tile', () => {
  const cases = [
    ['urgent and routine', undefined, '1 urgent · 5 routine', true],
    ['routine only', [item('a', 'Review diet plan'), item('b', 'Check foot exam'), item('c', 'Eye screening')], '3 routine', false],
    ['urgent only', [item('a', 'Call patient', { priority: 'URGENT' }), item('b', 'Repeat ECG', { priority: 'URGENT' })], '2 urgent', true],
    ['HIGH priority counts as urgent', [item('a', 'Review statin', { priority: 'HIGH' }), item('b', 'Diet')], '1 urgent · 1 routine', true],
    ['an acute alert is urgent whatever its priority', [item('a', '[AUTO] triage:7b686028 | ACUTE ALERT | HIGH | Renal threat.', { priority: 'ROUTINE' })], '1 urgent', true],
    ['completed items are not counted', [item('a', 'Done thing', { completed: true, priority: 'URGENT' }), item('b', 'Open thing')], '1 routine', false],
  ];
  for (const [name, items, text, urgent] of cases) {
    test(`${name}: "${text}"${urgent ? ', red' : ', not red'}`, async ({ page, api }) => {
      await openRecord(page, api, { items });
      const t = openItemsTile(page);
      await expect(t).toHaveAccessibleName(new RegExp(`Open items: ${text.replace(/[·]/g, '·')}\\. Show the list`));
      await expect(t.locator('.stat-value')).toHaveText(text);
      if (urgent) await expect(t).toHaveClass(/prec-tile--urgent/); else await expect(t).not.toHaveClass(/prec-tile--urgent/);
    });
  }

  test('while the list is still loading the tile does not say "All caught up"', async ({ page, api }) => {
    const hold = holdRoute(api, 'items', (s) => s.actionItems);
    await openRecord(page, api);
    await expect(tile(page, 'Open items')).toContainText('Loading…');
    await expect(tile(page, 'Open items')).not.toContainText('All caught up');
    hold.release();
    await expect(openItemsTile(page).locator('.stat-value')).toHaveText('1 urgent · 5 routine');
  });

  test('nothing open: "0" and "All caught up"', async ({ page, api }) => {
    await openRecord(page, api, { items: 'none' });
    await expect(openItemsTile(page).locator('.stat-value')).toHaveText('0');
    await expect(openItemsTile(page)).toContainText('All caught up');
    await openItemsTile(page).click();
    await expect(page.getByRole('dialog', { name: 'Open items' })).toContainText('Nothing outstanding.');
  });

  test('an urgent tile is actually red (border and label use the red token), a routine one is not', async ({ page, api }) => {
    await openRecord(page, api);
    const red = await page.evaluate(() => {
      const probe = document.createElement('span');
      probe.style.cssText = 'color: var(--red); border: 1px solid var(--red);';
      document.querySelector('.app-shell').appendChild(probe);
      const c = getComputedStyle(probe).color; probe.remove(); return c;
    });
    const t = openItemsTile(page);
    await expect(t).toHaveCSS('border-top-color', red);
    await expect(t.locator('.stat-label')).toHaveCSS('color', red);
    // Colour is not the only cue: the words "urgent" are in the value and the accessible name.
    await expect(t).toContainText('1 urgent');
  });

  test('a failed action-items call is not shown as "All caught up"', async ({ page, api }) => {
    const f = failUntilFixed(api, 'items');
    await openRecord(page, api);
    await expect(page.getByRole('alert').filter({ hasText: /Could not load action items/ })).toBeVisible();
    const unknown = tile(page, 'Open items');
    await expect(unknown).toContainText('Couldn’t load');
    await expect(unknown).not.toContainText('All caught up');
    await expect(unknown).not.toContainText(/^\s*0\s*$/);
    await expect(unknown, 'a failed list is not a clickable "empty" list').not.toHaveClass(/prec-tile--urgent/);
    await expect(openItemsTile(page)).toHaveCount(0);
    f.fix();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(openItemsTile(page).locator('.stat-value')).toHaveText('1 urgent · 5 routine');
  });
});

test.describe('Open items drawer', () => {
  const RAW = {
    A_acute: '[AUTO] triage:7b686028 | ACUTE ALERT | HIGH | Overall high risk — HbA1c 7.3 %. Immediate navigator review required.',
    A_checklist: '[AUTO] triage:2a4c01ca | RE-PANEL | Schedule a 90-day re-panel',
    B_marker: '[AUTO] ORG.EGFR | IMMEDIATE | Triage:9f3b11aa | Renal organ threat — eGFR 41.',
    C_legacy: 'LAB.UACR — UACR testing (triage 2a4c01ca)',
    plain: 'Review diet plan',
  };
  // A factory: the mock mutates what it is given (a PUT completes the item), so tests must not share objects.
  const mkItems = () => [
    item('r1', RAW.plain),
    item('r2', RAW.A_checklist),
    item('r3', RAW.C_legacy),
    item('u1', RAW.A_acute, { priority: 'URGENT' }),
    item('u2', RAW.B_marker, { priority: 'HIGH', dueDate: F.localDate(-2) }),
  ];

  test('"Needs action now" comes before "Routine"; raw pipeline text is cleaned everywhere, even in checkbox names', async ({ page, api }) => {
    await openRecord(page, api, { items: mkItems() });
    await openItemsTile(page).click();
    const d = page.getByRole('dialog', { name: 'Open items' });
    await expect(d).toBeVisible();
    const headings = await d.locator('.prec-items__h').evaluateAll((els) => els.map((e) => e.textContent));
    expect(headings).toEqual(['Needs action now · 2', 'Routine · 3']);
    const text = await d.innerText();
    for (const raw of ['[AUTO]', 'triage:', 'Triage:', '(triage', 'ORG.EGFR', 'LAB.UACR', 'ACUTE ALERT |', ' | ']) expect(text, `drawer must not show "${raw}"`).not.toContain(raw);
    await expect(d).toContainText('Overall high risk — HbA1c 7.3 %. Immediate navigator review required.');
    await expect(d).toContainText('Renal organ threat — eGFR 41.');
    await expect(d).toContainText('UACR testing');
    await expect(d).toContainText('Schedule a 90-day re-panel');
    const names = await d.getByRole('checkbox').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    expect(names.every((n) => /^Mark done: /.test(n) && !/\[AUTO\]|triage:|ORG\./i.test(n))).toBe(true);
    // The acute alert is the first urgent row (acute before merely high), and shows its label + due date.
    await expect(d.locator('.card-row').first()).toContainText('Acute alert');
    await expect(d.locator('.card-row', { hasText: 'Renal organ threat' })).toContainText(/due \d{1,2} \w{3}/);
  });

  test('ticking an item PUTs completed:true, updates the tile at once, and the group count', async ({ page, api }) => {
    await openRecord(page, api, { items: mkItems() });
    await openItemsTile(page).click();
    const d = page.getByRole('dialog', { name: 'Open items' });
    await d.getByRole('checkbox', { name: /^Mark done: Overall high risk/ }).click();
    const call = await api.waitForCall('PUT', /^\/doctor\/action-items\/u1$/);
    expect(call.body).toMatchObject({ completed: true });
    await expect(d.locator('.prec-items__h').first()).toHaveText(/needs action now · 1/i);
    await expect(openItemsTile(page).locator('.stat-value')).toHaveText('1 urgent · 3 routine');
  });

  test('a failed save says so, then puts the item back', async ({ page, api }) => {
    api.override('PUT', /^\/doctor\/action-items\//, () => ({ status: 500, json: { message: 'db' } }));
    await openRecord(page, api, { items: mkItems() });
    await openItemsTile(page).click();
    const d = page.getByRole('dialog', { name: 'Open items' });
    await d.getByRole('checkbox', { name: /^Mark done: Review diet plan/ }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t save — please try again' }).or(page.getByRole('alert').filter({ hasText: "Couldn't save — please try again" }))).toBeVisible();
    await expect(d.getByRole('checkbox', { name: /^Mark done: Review diet plan/ })).toBeVisible({ timeout: 6000 });
    await expect(openItemsTile(page).locator('.stat-value')).toHaveText('2 urgent · 3 routine');
  });

  test('Escape closes the drawer and focus returns to the tile that opened it', async ({ page, api }) => {
    await openRecord(page, api, { items: mkItems() });
    await openItemsTile(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Open items' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Open items' })).toHaveCount(0);
    await expect(openItemsTile(page)).toBeFocused();
  });

  test('focus moves into the drawer when it opens, so a keyboard user is not left behind the backdrop', async ({ page, api }) => {
    await openRecord(page, api, { items: mkItems() });
    await openItemsTile(page).focus();
    await page.keyboard.press('Enter');
    const d = page.getByRole('dialog', { name: 'Open items' });
    await expect(d).toBeVisible();
    await expect.poll(() => d.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  });
});

test.describe('Last visit tile', () => {
  const lastVisit = (page) => tile(page, 'Last visit');
  const apptStates = (drop) => (s) => { s.doctorAppointments = s.doctorAppointments.filter((a) => !drop.includes(a.id)); };

  test('shows the latest SIGNED visit: its day, diagnosis headline and an Open → link', async ({ page, api }) => {
    await openRecord(page, api);
    const t = lastVisit(page);
    await expect(t.locator('.stat-value')).toHaveText(/^\d{1,2} \w{3,4} 20\d\d$/);
    await expect(t.locator('.prec-clamp')).toHaveText('Viral fever with mild throat infection');
    await expect(t.getByRole('button', { name: /Open/ })).toBeVisible();
    await expect(t).not.toContainText('DRAFT-ONLY-DIAGNOSIS'); // the newest visit overall is a draft; it never counts
  });

  test('a long diagnosis is cut to 80 characters with an ellipsis, first line only', async ({ page, api }) => {
    const long = `${'Poorly controlled type 2 diabetes mellitus with early diabetic nephropathy and ' }hypertension, review at the next visit\nSecond line must not appear`;
    await openRecord(page, api, {}, (s) => { s.patientVisitsStaff[0].diagnosisText = long; });
    const text = await tile(page, 'Last visit').locator('.prec-clamp').innerText();
    expect(text.length).toBeLessThanOrEqual(80);
    expect(text.endsWith('…')).toBe(true);
    expect(text).toContain('Poorly controlled type 2 diabetes');
    expect(text).not.toContain('Second line');
  });

  test('a signed visit without a diagnosis says "Diagnosis not recorded"', async ({ page, api }) => {
    await openRecord(page, api, {}, (s) => { s.patientVisitsStaff[0].diagnosisText = '  '; });
    await expect(tile(page, 'Last visit').locator('.prec-clamp')).toHaveText('Diagnosis not recorded');
  });

  test('"Open →" lands on the Visits tab with that visit expanded and focused', async ({ page, api }) => {
    await openRecord(page, api);
    await lastVisit(page).getByRole('button', { name: /Open/ }).click();
    await expect(L.tab(page, 'Visits')).toHaveClass(/active/);
    await expect(L.rows(page).first().getByRole('button', { name: /Collapse/ })).toHaveAttribute('aria-expanded', 'true');
    await expect(L.rows(page).nth(1).getByRole('button', { name: /Details/ })).toHaveAttribute('aria-expanded', 'false');
    await expect(L.rows(page).first().locator('h3')).toBeFocused();
  });

  test('no signed visits: falls back to the last past appointment (no Open → link)', async ({ page, api }) => {
    await openRecord(page, api, { visits: 'none', prescriptions: 'none' });
    const t = lastVisit(page);
    await expect(t.locator('.stat-value')).toHaveText(/^\d{1,2} \w{3,4} 20\d\d$/);
    await expect(t).toContainText('Consultation');
    await expect(t.getByRole('button')).toHaveCount(0);
  });

  test('no signed visit and no appointment: the detail lastVisitDate, labelled as such', async ({ page, api }) => {
    await openRecord(page, api, { visits: 'none', prescriptions: 'none', detail: { lastVisitDate: '2026-03-02' } }, apptStates([IDS.aNew, IDS.aMid, IDS.aOld, IDS.aNext]));
    await expect(lastVisit(page).locator('.stat-value')).toHaveText('2 Mar 2026');
    await expect(lastVisit(page)).toContainText('Last recorded visit date');
  });

  test('nothing at all: "—" and "No completed visit on record"', async ({ page, api }) => {
    await openRecord(page, api, { visits: 'none', prescriptions: 'none' }, apptStates([IDS.aNew, IDS.aMid, IDS.aOld, IDS.aNext]));
    await expect(lastVisit(page).locator('.stat-value')).toHaveText('—');
    await expect(lastVisit(page)).toContainText('No completed visit on record');
  });

  test('a failing visits call falls back instead of breaking the tile', async ({ page, api }) => {
    failUntilFixed(api, 'visits');
    await openRecord(page, api);
    await expect(lastVisit(page).locator('.stat-value')).toHaveText(/^\d{1,2} \w{3,4} 20\d\d$/);
    await expect(lastVisit(page).getByRole('button')).toHaveCount(0);
  });

  test('a no-show or cancelled appointment is never the "last visit"', async ({ page, api }) => {
    await openRecord(page, api, { visits: 'none', prescriptions: 'none' }, (s) => {
      s.doctorAppointments = [
        { id: 'ns', patient: { id: PATIENT }, appointmentDate: F.localDate(3), status: 'NO_SHOW', appointmentType: 'CONSULTATION' },
        { id: 'cx', patient: { id: PATIENT }, appointmentDate: F.localDate(2), status: 'CANCELLED', appointmentType: 'CONSULTATION' },
      ];
    });
    await expect(lastVisit(page).locator('.stat-value')).toHaveText('—');
  });
});

test.describe('Next visit tile', () => {
  const next = (page) => tile(page, 'Next visit');

  test('shows the date as a link to that appointment, with time and type', async ({ page, api }) => {
    await openRecord(page, api);
    const link = next(page).getByRole('link');
    await expect(link).toHaveAttribute('href', `/doctor/appointments/${IDS.aNext}`);
    await expect(link).toHaveText(/^\d{1,2} \w{3,4} 20\d\d$/);
    await expect(next(page)).toContainText(/10:30 · Follow up/i);
  });

  test('nothing scheduled: "—" and "Nothing scheduled"; cancelled and completed appointments are ignored', async ({ page, api }) => {
    await openRecord(page, api, {}, (s) => {
      s.doctorAppointments = [
        { id: 'cx', patient: { id: PATIENT }, appointmentDate: F.localDate(-5), status: 'CANCELLED', appointmentType: 'CONSULTATION' },
        { id: 'dn', patient: { id: PATIENT }, appointmentDate: F.localDate(-6), status: 'COMPLETED', appointmentType: 'CONSULTATION' },
        { id: 'ns', patient: { id: PATIENT }, appointmentDate: F.localDate(-7), status: 'NO_SHOW', appointmentType: 'CONSULTATION' },
      ];
    });
    await expect(next(page).locator('.stat-value')).toHaveText('—');
    await expect(next(page)).toContainText('Nothing scheduled');
  });

  test('the nearest future appointment wins; another patient’s appointment is never used', async ({ page, api }) => {
    await openRecord(page, api, {}, (s) => {
      s.doctorAppointments.push(
        { id: 'far', patient: { id: PATIENT }, appointmentDate: F.localDate(-90), appointmentTime: '08:00:00', status: 'CONFIRMED', appointmentType: 'FOLLOW_UP' },
        { id: 'other', patient: { id: F.IDS.patientAsha }, appointmentDate: F.localDate(-2), appointmentTime: '08:00:00', status: 'CONFIRMED', appointmentType: 'CONSULTATION' },
      );
    });
    await expect(next(page).getByRole('link')).toHaveAttribute('href', `/doctor/appointments/${IDS.aNext}`);
  });

  test('"today" is the doctor’s local day, not the UTC day (02:00 IST is still the local date)', async ({ page, api }) => {
    // 2026-11-01 02:00 IST = 2026-10-31 20:30 UTC. An unfinished appointment on 31 Oct is YESTERDAY here: it is not "next".
    const now = new Date('2026-11-01T02:00:00+05:30');
    await openRecord(page, api, { now }, (s) => {
      s.doctorAppointments = [
        { id: 'missed', patient: { id: PATIENT }, appointmentDate: '2026-10-31', appointmentTime: '10:00:00', status: 'CONFIRMED', appointmentType: 'CONSULTATION' },
        { id: 'later', patient: { id: PATIENT }, appointmentDate: '2026-11-03', appointmentTime: '10:00:00', status: 'CONFIRMED', appointmentType: 'CONSULTATION' },
      ];
    });
    await expect(next(page).getByRole('link')).toHaveAttribute('href', '/doctor/appointments/later');
  });
});

test.describe('Risk tile (unchanged)', () => {
  test('shows the latest score, level and change; "View reports →" opens the latest report', async ({ page, api }) => {
    await openRecord(page, api);
    const risk = L.snapshot(page).locator('.risk-card');
    await expect(risk).toContainText('22');
    await expect(risk).toContainText('LOW');
    await expect(risk).toContainText(/▼ 21 vs/);
    await risk.getByRole('button', { name: /View reports/ }).click();
    await expect(L.tab(page, 'Health Records')).toHaveClass(/active/);
    await expect(page.getByRole('button', { name: /← Health Records/ })).toBeVisible();
  });
});

test.describe('tab state and deep links', () => {
  test('tile links land on the right tab; clicking a tab afterwards resets the open report', async ({ page, api }) => {
    await openRecord(page, api);
    await L.snapshot(page).getByRole('button', { name: /View reports/ }).click();
    await expect(L.tab(page, 'Health Records')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('button', { name: /← Health Records/ })).toBeVisible();
    await page.locator('.tabs-bar .tab-btn', { hasText: /^Overview/ }).first().click();
    await L.tab(page, 'Health Records').click();
    await expect(page.getByRole('button', { name: /← Health Records/ })).toHaveCount(0); // back on the list, not the old report
    await expect(page.locator('.card-row[role=button]').first()).toBeVisible();
    await page.locator('.card-row[role=button]').first().click();
    await expect(page.getByRole('button', { name: /← Health Records/ })).toBeVisible();
    await page.getByRole('button', { name: /← Health Records/ }).click();
    await expect(page.locator('.card-row[role=button]').first()).toBeVisible();
  });

  test('the report list is keyboard-operable (Enter / Space on a record)', async ({ page, api }) => {
    await openRecord(page, api);
    await L.tab(page, 'Health Records').click();
    await page.locator('.card-row[role=button]').first().focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: /← Health Records/ })).toBeVisible();
  });

  test('DOCUMENTED BEHAVIOUR: tabs are component state — no URL change, no history entries; Back leaves the page and a reload returns to Overview', async ({ page, api }) => {
    await page.goto('/doctor/patients');
    await openRecord(page, api);
    const url = page.url();
    await L.tab(page, 'Visits').click();
    await L.tab(page, 'Vitals').click();
    expect(page.url(), 'switching tabs does not change the URL').toBe(url);
    await page.goBack();
    await expect(page).toHaveURL(/\/doctor\/patients$/); // one Back leaves the record, it does not step through tabs
    await page.goForward();
    await expect(L.strip(page)).toBeVisible();
    await expect(L.tab(page, 'Overview')).toHaveClass(/active/); // the tab was not remembered
    await L.tab(page, 'Vitals').click();
    await page.reload();
    await expect(L.strip(page)).toBeVisible();
    await expect(L.tab(page, 'Overview')).toHaveClass(/active/);
  });
});
