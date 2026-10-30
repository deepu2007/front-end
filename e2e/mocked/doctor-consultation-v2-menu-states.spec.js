// Doctor appointment page v2 — TIER 4 (the ⋯ menu, appointment details, close-out confirmations) and the page STATES
// (arrived gate, completed, signed, loading, error, forbidden).
const { test, expect, shot } = require('./test');
const F = require('./fixtures');
const {
  APPT, PATIENT, openConsult, L,
} = require('./consult-helpers');

test.use({ role: 'DOCTOR', viewport: { width: 1280, height: 900 } });

const menu = (page) => page.getByRole('menu', { name: 'Appointment actions' });
const item = (page, name) => page.getByRole('menuitem', { name });
const openMenu = async (page) => { await L.menuBtn(page).click(); await expect(menu(page)).toBeVisible(); };
const confirm = (page, name) => page.getByRole('alertdialog', { name });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const patchCalls = (api) => api.callsTo('PATCH', /^\/doctor\/appointments\/[^/]+\/status$/);

test.describe('the ⋯ menu', () => {
  test('is a named menu button with the four actions while the visit is open', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.menuBtn(page)).toHaveAttribute('aria-haspopup', 'menu');
    await expect(L.menuBtn(page)).toHaveAttribute('aria-expanded', 'false');
    await openMenu(page);
    await expect(L.menuBtn(page)).toHaveAttribute('aria-expanded', 'true');
    expect(await menu(page).getByRole('menuitem').allTextContents()).toEqual([
      'Appointment details', 'View patient record', 'Mark complete without a summary', "Patient didn't show",
    ]);
    await shot(page, 'v2-menu-desktop');
  });

  test('a closed appointment only offers details and the patient record', async ({ page, api }) => {
    await openConsult(page, api, { status: 'NO_SHOW', wait: false });
    await openMenu(page);
    expect(await menu(page).getByRole('menuitem').allTextContents()).toEqual(['Appointment details', 'View patient record']);
  });

  test('keyboard: focus enters on the first item, arrows cycle, Esc closes and returns focus, Tab closes', async ({ page, api }) => {
    await openConsult(page, api);
    await L.menuBtn(page).focus();
    await page.keyboard.press('Enter');
    await expect(item(page, 'Appointment details')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'View patient record')).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp'); // wraps to the last
    await expect(item(page, "Patient didn't show")).toBeFocused();
    await page.keyboard.press('ArrowDown'); // wraps to the first
    await expect(item(page, 'Appointment details')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(L.menuBtn(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(menu(page)).toHaveCount(0);
  });

  test('clicking elsewhere closes it', async ({ page, api }) => {
    await openConsult(page, api);
    await openMenu(page);
    await page.getByRole('heading', { level: 2, name: 'Assessment' }).click();
    await expect(menu(page)).toHaveCount(0);
  });

  test('Appointment details: every booking detail is in the dialog, read-only; Esc closes it and focus returns to ⋯', async ({ page, api }) => {
    await openConsult(page, api, { appointment: { notes: 'Prefers a morning call', patient: { phone: '+919800000003' } } });
    await openMenu(page);
    await item(page, 'Appointment details').click();
    const dlg = page.getByRole('dialog', { name: 'Appointment details' });
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('Chitra Rao · +919800000003');
    const field = (label) => dlg.locator('.field-group', { has: page.locator('.field-label', { hasText: new RegExp(`^${label}$`) }) }).locator('.field-text');
    await expect(field('Date')).toContainText(/^\w+day, \d{1,2} \w+ \d{4}$/);
    await expect(field('Time')).toHaveText('10:30');
    await expect(field('Type')).toHaveText('Consultation');
    await expect(field('Mode')).toHaveText('In person');
    await expect(field('Location')).toHaveText('Previu Clinic, Indiranagar');
    await expect(field('Status')).toHaveText('In consultation');
    await expect(dlg.getByRole('heading', { level: 3, name: 'Care team' })).toBeVisible();
    await expect(field('Doctor')).toHaveText('Dr. Priya Nair');
    await expect(field('Specialty')).toHaveText('General Medicine');
    await expect(dlg.getByRole('heading', { level: 3, name: 'Reason & notes' })).toBeVisible();
    await expect(field('Reason for visit')).toHaveText('Fever since two days');
    await expect(field('Notes')).toHaveText('Prefers a morning call');
    await expect(dlg).toContainText(/Booked \d{1,2} \w{3} \d{4}/);
    await expect(dlg.locator('input, textarea, select')).toHaveCount(0); // read-only
    await expect(dlg.getByRole('button', { name: 'Close' })).toBeFocused();
    await shot(page, 'v2-details-dialog');
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Tab'); expect(await dlg.evaluate((d) => d.contains(document.activeElement))).toBe(true); }
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(L.menuBtn(page)).toBeFocused();
    expect(api.calls.filter((c) => c.method !== 'GET' && !/doctor\/visits$/.test(c.path))).toHaveLength(0);
  });

  test('Appointment details with nothing recorded says so', async ({ page, api }) => {
    await openConsult(page, api, { visit: {}, appointment: { reason: null, notes: null } });
    await openMenu(page);
    await item(page, 'Appointment details').click();
    await expect(page.getByRole('dialog', { name: 'Appointment details' })).toContainText('No reason or notes recorded for this appointment.');
  });

  test('View patient record (menu) opens the patient record', async ({ page, api }) => {
    await openConsult(page, api);
    await openMenu(page);
    await item(page, 'View patient record').click();
    await expect(page).toHaveURL(new RegExp(`/doctor/patients/${PATIENT}$`));
  });

  test('View patient record (from the details dialog) opens the patient record', async ({ page, api }) => {
    await openConsult(page, api);
    await openMenu(page);
    await item(page, 'Appointment details').click();
    await page.getByRole('dialog', { name: 'Appointment details' }).getByRole('button', { name: 'View patient record →' }).click();
    await expect(page).toHaveURL(new RegExp(`/doctor/patients/${PATIENT}$`));
  });
});

test.describe('closing out without a summary', () => {
  test('Mark complete: confirm dialog (focus on Cancel, Esc cancels), then PATCH COMPLETED; the badge and the page go read-only', async ({ page, api }) => {
    await openConsult(page, api);
    await openMenu(page);
    await item(page, 'Mark complete without a summary').click();
    const dlg = confirm(page, 'Mark complete without a summary?');
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText('no diagnosis, advice or prescription is signed or sent to the patient');
    await expect(dlg.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await shot(page, 'v2-close-confirm');
    await page.keyboard.press('Escape');
    await expect(dlg).toHaveCount(0);
    await expect(L.menuBtn(page)).toBeFocused();
    expect(patchCalls(api)).toHaveLength(0);
    // Cancel button also works.
    await openMenu(page);
    await item(page, 'Mark complete without a summary').click();
    await confirm(page, 'Mark complete without a summary?').getByRole('button', { name: 'Cancel' }).click();
    await expect(dlg).toHaveCount(0);
    expect(patchCalls(api)).toHaveLength(0);
    // Confirm.
    await openMenu(page);
    await item(page, 'Mark complete without a summary').click();
    await confirm(page, 'Mark complete without a summary?').getByRole('button', { name: 'Mark complete' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Visit marked complete' })).toBeVisible();
    expect(patchCalls(api)).toHaveLength(1);
    expect(patchCalls(api)[0].body).toEqual({ status: 'COMPLETED' });
    expect(patchCalls(api)[0].path).toBe(`/doctor/appointments/${APPT}/status`);
    await expect(L.badge(page)).toContainText('Completed');
    await expect(page.getByText('This visit was closed without a summary, so nothing was signed or sent to the patient.')).toBeVisible();
    await expect(L.signHeader(page)).toHaveCount(0);
    await expect(L.stepper(page)).toHaveCount(0); // nothing left to edit
    await expect(L.dx(page)).toHaveCount(0);
    await openMenu(page);
    expect(await menu(page).getByRole('menuitem').allTextContents()).toEqual(['Appointment details', 'View patient record']);
    await shot(page, 'v2-closed-without-summary');
  });

  test('Patient didn\'t show (a patient who has not arrived): PATCH NO_SHOW; the badge says No show and the page offers no consultation', async ({ page, api }) => {
    await openConsult(page, api, { status: 'CONFIRMED' });
    await expect(L.badge(page)).toContainText('Confirmed');
    await openMenu(page);
    await item(page, "Patient didn't show").click();
    const dlg = confirm(page, 'Mark the patient as a no-show?');
    await expect(dlg).toBeVisible();
    await dlg.getByRole('button', { name: 'Mark as no-show' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Marked as no-show' })).toBeVisible();
    expect(patchCalls(api)[0].body).toEqual({ status: 'NO_SHOW' });
    await expect(L.badge(page)).toContainText('No show');
    await expect(page.getByText('marked as a no-show')).toBeVisible();
    await expect(L.panel(page)).toHaveCount(0);
    await expect(L.header(page)).toBeVisible();
  });

  test('a server 409 for NO_SHOW on an ARRIVED/in-room patient: the server\'s message appears INSIDE the dialog and the dialog stays open', async ({ page, api }) => {
    await openConsult(page, api);
    await openMenu(page);
    await item(page, "Patient didn't show").click();
    const dlg = confirm(page, 'Mark the patient as a no-show?');
    await dlg.getByRole('button', { name: 'Mark as no-show' }).click();
    await expect(dlg.getByRole('alert')).toHaveText('A patient who has already arrived cannot be marked as a no-show.');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Mark as no-show' })).toBeEnabled();
    await expect(dlg.getByRole('button', { name: 'Cancel' })).toBeEnabled();
    await expect(L.badge(page)).toContainText('In consultation'); // nothing changed
    await shot(page, 'v2-noshow-409');
    // Cancelling and re-opening clears the old message.
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await openMenu(page);
    await item(page, "Patient didn't show").click();
    await expect(confirm(page, 'Mark the patient as a no-show?').getByRole('alert')).toHaveCount(0);
  });

  test('a 403 says "You can only close out your own appointments" in the dialog and does NOT log the doctor out', async ({ page, api }) => {
    api.override('PATCH', /^\/doctor\/appointments\/[^/]+\/status$/, () => ({ status: 403, json: { message: 'Forbidden' } }));
    await openConsult(page, api);
    await openMenu(page);
    await item(page, 'Mark complete without a summary').click();
    const dlg = confirm(page, 'Mark complete without a summary?');
    await dlg.getByRole('button', { name: 'Mark complete' }).click();
    await expect(dlg.getByRole('alert')).toHaveText('You can only close out your own appointments');
    await expect(dlg).toBeVisible();
    await page.waitForTimeout(1600); // a session-expiry redirect is delayed; give it time to (wrongly) happen
    expect(new URL(page.url()).pathname).toBe(`/doctor/appointments/${APPT}`);
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
    expect(await page.evaluate(() => localStorage.getItem('previu_user'))).toBeTruthy();
    await dlg.getByRole('button', { name: 'Cancel' }).click();
    await expect(L.panel(page)).toBeVisible();
    await expect(L.dx(page)).toBeEnabled(); // the page is still usable
  });

  test('any other failure shows a generic retryable message; the button is busy and Esc is ignored while it runs', async ({ page, api }) => {
    let fail = true;
    api.override('PATCH', /^\/doctor\/appointments\/[^/]+\/status$/, async () => { await sleep(700); return fail ? { status: 500, json: {} } : undefined; });
    await openConsult(page, api);
    await openMenu(page);
    await item(page, 'Mark complete without a summary').click();
    const dlg = confirm(page, 'Mark complete without a summary?');
    await dlg.getByRole('button', { name: 'Mark complete' }).click();
    await expect(dlg.getByRole('button', { name: 'Closing…' })).toBeDisabled();
    await expect(dlg.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dlg).toBeVisible();
    await expect(dlg.getByRole('alert')).toHaveText("Couldn't update the visit — please try again");
    fail = false;
    await dlg.getByRole('button', { name: 'Mark complete' }).click();
    await expect(L.badge(page)).toContainText('Completed');
  });
});

test.describe('page states', () => {
  test('ARRIVED: the gate offers one primary action; starting then opens the visit, with the token in the header', async ({ page, api }) => {
    await openConsult(page, api, { status: 'ARRIVED', wait: false });
    await expect(L.header(page)).toBeVisible();
    await expect(L.stepper(page)).toHaveCount(0);
    await expect(L.signHeader(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Call in & start consultation' }).click();
    await expect(L.panel(page)).toBeVisible();
    await expect(L.badge(page)).toContainText('In consultation');
    await expect(L.badge(page)).toContainText('A02');
    expect(api.callsTo('POST', /start-consultation$/)).toHaveLength(1);
    expect(api.callsTo('POST', /^\/doctor\/visits$/)).toHaveLength(1);
  });

  test('ARRIVED but the patient is no longer waiting (409): says so and offers Retry', async ({ page, api }) => {
    api.override('POST', /start-consultation$/, () => ({ status: 409, json: { message: 'Patient is not waiting' } }));
    await openConsult(page, api, { status: 'ARRIVED', wait: false });
    await page.getByRole('button', { name: 'Call in & start consultation' }).click();
    await expect(page.getByText('This patient is no longer waiting to be called in.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    expect(api.callsTo('POST', /^\/doctor\/visits$/)).toHaveLength(0); // never opened a visit for a patient who wasn't called in
  });

  test('COMPLETED with a signed visit: "Open visit summary" opens it read-only WITHOUT creating or changing anything', async ({ page, api }) => {
    api.state.visits.vSigned = F.visit({ id: 'vSigned', appointmentId: APPT, patientId: PATIENT, status: 'SIGNED', diagnosisText: 'Viral fever', adviceForPatient: 'Rest', signedAt: F.localDateTime(60) });
    await openConsult(page, api, { status: 'COMPLETED', wait: false });
    expect(api.callsTo('POST', /^\/doctor\/visits$/)).toHaveLength(0); // the gate alone creates nothing
    await page.getByRole('button', { name: 'Open visit summary' }).click();
    await expect(L.panel(page)).toBeVisible();
    await expect(L.dx(page)).toHaveValue('Viral fever');
    expect(Object.keys(api.state.visits)).toEqual(['vSigned']); // no draft was created
    expect(api.state.visits.vSigned.status).toBe('SIGNED');
    await page.waitForTimeout(1300);
    expect(api.calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
    await expect(L.header(page).getByText('Signed', { exact: true })).toBeVisible();
    await expect(L.save(page)).toHaveCount(0); // no autosave indicator on a signed visit
    await expect(L.header(page)).not.toContainText('Add a diagnosis to enable signing');
  });

  test('COMPLETED with no signed visit (closed without a summary): the summary view says so', async ({ page, api }) => {
    await openConsult(page, api, { status: 'COMPLETED', wait: false });
    await page.getByRole('button', { name: 'Open visit summary' }).click();
    await expect(page.getByText('This visit was closed without a summary, so nothing was signed or sent to the patient.')).toBeVisible();
    await expect(L.dx(page)).toHaveCount(0);
  });

  test('signed: header shows "Signed" instead of the save indicator and the primary action; nothing is editable', async ({ page, api }) => {
    await openConsult(page, api, { visit: { diagnosisText: 'Viral fever' } });
    await L.signHeader(page).click();
    await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
    await expect(L.header(page).getByText('Signed', { exact: true })).toBeVisible();
    await expect(L.save(page)).toHaveCount(0);
    await expect(L.signHeader(page)).toHaveCount(0);
    await expect(L.badge(page)).toContainText('Completed');
    await expect(L.menuBtn(page)).toBeVisible();
    await openMenu(page);
    expect(await menu(page).getByRole('menuitem').allTextContents()).toEqual(['Appointment details', 'View patient record']);
  });

  test('loading: a skeleton shows while the appointment loads, then the page', async ({ page, api }) => {
    api.override('GET', /^\/appointments\/[^/]+$/, async () => { await sleep(1200); return undefined; });
    await openConsult(page, api, { wait: false });
    await expect(page.locator('.skeleton').first()).toBeVisible();
    await expect(L.header(page)).toHaveCount(0);
    await shot(page, 'v2-loading-appointment');
    await expect(L.panel(page)).toBeVisible();
  });

  test('loading: the header is already there while the visit opens; a skeleton stands in for the work', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/visits$/, async () => { await sleep(1200); return undefined; });
    await openConsult(page, api, { wait: false });
    await expect(L.header(page)).toBeVisible();
    await expect(L.panel(page)).toHaveCount(0);
    await expect(page.locator('.skeleton--body')).toBeVisible();
    await expect(L.signHeader(page)).toHaveCount(0);
    await shot(page, 'v2-loading-visit');
    await expect(L.panel(page)).toBeVisible();
  });

  test('500 opening the visit: an error with Retry; Retry opens it', async ({ page, api }) => {
    let fail = true;
    api.override('POST', /^\/doctor\/visits$/, () => (fail ? { status: 500, json: { message: 'x' } } : undefined));
    await openConsult(page, api, { wait: false });
    await expect(page.getByText("Couldn't open the consultation.")).toBeVisible();
    await expect(L.header(page)).toBeVisible();
    await shot(page, 'v2-error-visit');
    fail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(L.panel(page)).toBeVisible();
  });

  test('403 opening the visit: "belongs to another doctor", Retry, and the doctor stays logged in', async ({ page, api }) => {
    api.override('POST', /^\/doctor\/visits$/, () => ({ status: 403, json: { message: 'no' } }));
    await openConsult(page, api, { wait: false });
    await expect(page.getByText('This appointment belongs to another doctor.')).toBeVisible();
    await page.waitForTimeout(1600);
    expect(new URL(page.url()).pathname).toBe(`/doctor/appointments/${APPT}`);
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  });

  test('the appointment itself failing to load (500) or missing (404) shows a message and a way back', async ({ page, api }) => {
    api.override('GET', /^\/appointments\/[^/]+$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api, { wait: false });
    await expect(page.getByText('Could not load this appointment. Please try again.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to appointments' })).toBeVisible();
    api.override('GET', /^\/appointments\/[^/]+$/, () => ({ status: 404, json: { message: 'x' } }));
    await page.reload();
    await expect(page.getByText('That appointment no longer exists.')).toBeVisible();
  });
});
