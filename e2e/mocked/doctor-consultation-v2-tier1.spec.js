// Doctor appointment page v2 — TIER 1: the sticky header and the glance strip (always visible).
const { test, expect, shot } = require('./test');
const F = require('./fixtures');
const { openConsult, L, visitPuts } = require('./consult-helpers');

test.use({ role: 'DOCTOR' });

test.describe('header', () => {
  test('stays pinned at the top (position: sticky) while the page content scrolls', async ({ page, api }) => {
    await page.setViewportSize({ width: 1280, height: 600 });
    await openConsult(page, api);
    const header = L.header(page);
    expect(await header.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
    const before = await header.boundingBox();
    // Whatever scrolls in this shell (document or .main-content), scroll it to the bottom.
    const scrolled = await page.evaluate(() => {
      const main = document.querySelector('.main-content');
      const targets = [document.scrollingElement, main].filter(Boolean);
      let moved = 0;
      targets.forEach((t) => { const b = t.scrollTop; t.scrollTop = 99999; moved = Math.max(moved, t.scrollTop - b); });
      return moved;
    });
    expect(scrolled, 'the page must actually scroll for this test to mean anything').toBeGreaterThan(150);
    await page.waitForTimeout(150);
    const after = await header.boundingBox();
    expect(after.y, 'header still at the top of the viewport').toBeGreaterThanOrEqual(0);
    expect(after.y).toBeLessThan(100);
    expect(Math.abs(after.y - before.y), 'header did not move with the content').toBeLessThan(80);
    await expect(header).toBeInViewport();
    await expect(L.signHeader(page), 'the primary action stays reachable').toBeInViewport();
    await shot(page, 'v2-header-sticky-scrolled');
  });

  test('status badge shows the queue token, the status and the minutes in consultation', async ({ page, api }) => {
    await openConsult(page, api, { startedMinsAgo: 14, token: 'A02' });
    await expect(L.badge(page)).toHaveText(/^A02 · In consultation · 1[45] min$/);
  });

  test('an ARRIVED patient shows the token and status but no minutes; no token = no token text', async ({ page, api }) => {
    // The gate shows before the visit (and the queue entry) is loaded, so the token comes from the appointment itself.
    await openConsult(page, api, { status: 'ARRIVED', appointment: { queueToken: 'A02' }, wait: false });
    await expect(L.badge(page)).toHaveText('A02 · Arrived');
  });

  test('header says who and when: name, age/sex, type, date, time, doctor, location', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.header(page).getByRole('heading', { level: 1 })).toContainText('Chitra Rao');
    await expect(L.header(page).getByRole('heading', { level: 1 })).toContainText('41 F');
    await expect(L.header(page)).toContainText('Consultation');
    await expect(L.header(page)).toContainText('10:30');
    await expect(L.header(page)).toContainText('Dr. Priya Nair');
    await expect(L.header(page)).toContainText('Previu Clinic, Indiranagar');
  });

  test('autosave indicator moves Saved -> Unsaved changes -> Saving… -> Saved <time>', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.save(page)).toHaveText(/^✓ Saved$/);
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, async () => { await new Promise((r) => setTimeout(r, 900)); return undefined; });
    await L.dx(page).fill('Viral fever');
    await expect(L.save(page)).toHaveText('Unsaved changes');
    await expect(L.save(page)).toHaveText('Saving…');
    await expect(L.signHeader(page), 'no signing mid-save').toBeDisabled();
    await expect(L.save(page)).toHaveText(/Saved \d{1,2}:\d{2}/);
    await expect(L.signHeader(page)).toBeEnabled();
  });

  test('"Not saved" appears with a Retry button when the PUT fails, and goes away once Retry works', async ({ page, api }) => {
    await openConsult(page, api);
    let fail = true;
    api.override('PUT', /^\/doctor\/visits\/[^/]+$/, () => (fail ? { status: 500, json: { message: 'db down' } } : undefined));
    await L.dx(page).fill('Migraine');
    await expect(L.save(page)).toContainText('Not saved');
    await shot(page, 'v2-header-not-saved');
    fail = false;
    await L.save(page).getByRole('button', { name: 'Retry' }).click();
    await expect(L.save(page)).toContainText('Saved');
    await expect(L.save(page).getByRole('button', { name: 'Retry' })).toHaveCount(0);
    expect(visitPuts(api).length).toBeGreaterThanOrEqual(2);
  });

  test('Sign & complete is disabled until a diagnosis exists, says why, and enables as soon as one is typed', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.signHeader(page)).toBeDisabled();
    const hint = L.header(page).getByText('Add a diagnosis to enable signing');
    await expect(hint).toBeVisible();
    // The hint is exposed to assistive tech as the button's description.
    await expect(L.signHeader(page)).toHaveAttribute('aria-describedby', 'consult-sign-hint');
    await expect(L.signHeader(page)).toHaveAccessibleDescription('Add a diagnosis to enable signing');
    await L.dx(page).fill('   ');
    await expect(L.signHeader(page), 'whitespace is not a diagnosis').toBeDisabled();
    await L.dx(page).fill('Viral fever');
    await expect(L.signHeader(page)).toBeEnabled();
    await expect(hint).toHaveCount(0);
    await expect(L.signHeader(page)).not.toHaveAttribute('aria-describedby', /.+/);
    await L.dx(page).fill('');
    await expect(L.signHeader(page)).toBeDisabled();
  });

  test('the "Required to sign" tag marks the diagnosis field and the heading order is h1 > h2', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(page.locator('.consult-field', { has: page.locator('label[for="visit-dx"]') }).locator('.consult-tag')).toHaveText(['Visible to patient', 'Required to sign']);
    const levels = await page.evaluate(() => Array.from(document.querySelectorAll('main h1, main h2, main h3, .main-content h1, .main-content h2, .main-content h3')).map((h) => Number(h.tagName[1])));
    expect(levels[0]).toBe(1);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    levels.forEach((l, i) => { if (i > 0) expect(l - levels[i - 1], `heading jump in ${levels}`).toBeLessThanOrEqual(1); });
  });
});

test.describe('glance strip', () => {
  test('is a labelled region with the four tiles', async ({ page, api }) => {
    await openConsult(page, api);
    await expect(L.glance(page)).toBeVisible();
    for (const t of ['reason', 'allergies', 'vitals', 'attention']) await expect(L.tile(page, t)).toBeVisible();
    await shot(page, 'v2-glance-desktop');
  });

  test('Reason tile: the visit complaint, else the appointment reason, else "Not recorded"; shows who took the intake', async ({ page, api }) => {
    await openConsult(page, api, { visit: { chiefComplaint: 'Persistent dry cough' } });
    await expect(L.tile(page, 'reason')).toContainText('Reason for visit');
    await expect(L.tile(page, 'reason')).toContainText('Persistent dry cough');
    await expect(L.tile(page, 'reason')).toContainText('Intake by Nina Navigator · 08:05');
  });

  test('Reason tile falls back to the appointment reason, then to "Not recorded"', async ({ page, api }) => {
    await openConsult(page, api, { visit: { chiefComplaint: null }, appointment: { reason: 'Follow-up on labs' } });
    await expect(L.tile(page, 'reason')).toContainText('Follow-up on labs');
  });

  test('Reason tile says "Not recorded" when neither exists', async ({ page, api }) => {
    await openConsult(page, api, { visit: { chiefComplaint: null }, appointment: { reason: null } });
    await expect(L.tile(page, 'reason')).toContainText('Not recorded');
  });

  test('Vitals tile: "Vitals today · time" when measured on the appointment date, with every reading', async ({ page, api }) => {
    await openConsult(page, api);
    const t = L.tile(page, 'vitals');
    await expect(t).toContainText('Vitals today · 08:05');
    await expect(t).not.toContainText('Last recorded');
    for (const s of ['BP 150/95', 'Temp 38.4', 'Pulse 104', 'SpO₂ 97%', '70 kg · BMI 24.2']) await expect(t).toContainText(s);
    await shot(page, 'v2-vitals-today');
  });

  test('Vitals tile: an older reading is "Last recorded · <date>", never "today"', async ({ page, api }) => {
    await openConsult(page, api, { vitals: 'old' });
    const t = L.tile(page, 'vitals');
    await expect(t).toContainText(/Last recorded · \d{1,2} \w{3} \d{4}/);
    await expect(t).not.toContainText('Vitals today');
    await expect(t).not.toContainText('Intake by'); // the intake line is for today's reading only
    await expect(L.tile(page, 'reason')).not.toContainText('Intake by');
  });

  test('Vitals tile: a reading from 23:50 the night before the appointment is NOT today', async ({ page, api }) => {
    await openConsult(page, api, { vitals: { measuredAt: `${F.localDate(1)}T23:50:00`, systolic: 120, diastolic: 80 } });
    await expect(L.tile(page, 'vitals')).toContainText('Last recorded');
    await expect(L.tile(page, 'vitals')).not.toContainText('Vitals today');
  });

  test('Vitals tile: a reading stamped with a zone is compared in local time (not UTC)', async ({ page, api }) => {
    // 23:00Z yesterday is 04:30 IST today: measured today in the browser's zone (Asia/Kolkata).
    await openConsult(page, api, { vitals: { measuredAt: `${F.localDate(1)}T23:00:00Z`, systolic: 120, diastolic: 80 } });
    await expect(L.tile(page, 'vitals')).toContainText('Vitals today · 04:30');
  });

  test('Vitals tile: abnormal readings carry an arrow AND words, not colour alone', async ({ page, api }) => {
    await openConsult(page, api);
    const t = L.tile(page, 'vitals');
    const bp = t.locator('.consult-chip', { hasText: 'BP 150/95' });
    await expect(bp).toHaveClass(/consult-chip--flag/);
    await expect(bp).toContainText('↑');
    await expect(bp.locator('.sr-only')).toHaveText(' (BP high)');
    const temp = t.locator('.consult-chip', { hasText: 'Temp 38.4' });
    await expect(temp).toContainText('↑');
    await expect(temp.locator('.sr-only')).toContainText('Fever');
    // A normal reading has neither colour nor arrow.
    const spo2 = t.locator('.consult-chip', { hasText: 'SpO₂ 97%' });
    await expect(spo2).not.toHaveClass(/consult-chip--flag/);
    await expect(spo2).not.toContainText(/[↑↓]/);
    await expect(spo2.locator('.sr-only')).toHaveCount(0);
  });

  test('Vitals tile: low readings point down (BP low, SpO₂ low, slow pulse)', async ({ page, api }) => {
    await openConsult(page, api, { vitals: { systolic: 85, diastolic: 55, spo2: 91, pulse: 45, temperatureC: 36.6 } });
    const t = L.tile(page, 'vitals');
    for (const [chip, words] of [['BP 85/55', 'BP low'], ['SpO₂ 91%', 'SpO₂ low'], ['Pulse 45', 'Slow pulse']]) {
      const c = t.locator('.consult-chip', { hasText: chip });
      await expect(c, chip).toContainText('↓');
      await expect(c.locator('.sr-only'), chip).toContainText(words);
    }
  });

  test('Vitals tile: all-normal vitals show no flags at all', async ({ page, api }) => {
    await openConsult(page, api, { vitals: { systolic: 118, diastolic: 76, pulse: 72, spo2: 98, temperatureC: 36.8 } });
    await expect(L.tile(page, 'vitals').locator('.consult-chip--flag')).toHaveCount(0);
    await expect(L.tile(page, 'vitals')).not.toContainText(/[↑↓]/);
  });

  test('Vitals tile: "No vitals recorded yet" when there are none', async ({ page, api }) => {
    await openConsult(page, api, { vitals: 'none' });
    await expect(L.tile(page, 'vitals')).toContainText('No vitals recorded yet');
    await expect(L.tile(page, 'vitals').locator('.consult-tile__k')).toHaveText('Vitals');
    await shot(page, 'v2-vitals-none');
  });

  test('Allergies tile, state 1: the recorded text, as a warning', async ({ page, api }) => {
    await openConsult(page, api);
    const t = L.tile(page, 'allergies');
    await expect(t).toContainText('Sulfa drugs');
    await expect(t).toHaveClass(/consult-tile--warn/);
    await expect(t).toHaveAttribute('role', 'note');
  });

  test('Allergies tile, state 2: "No allergies recorded" when the field is empty or null (not styled as a warning)', async ({ page, api }) => {
    await openConsult(page, api, { allergies: '' });
    await expect(L.tile(page, 'allergies')).toContainText('No allergies recorded');
    await expect(L.tile(page, 'allergies')).not.toHaveClass(/consult-tile--warn/);
  });

  test('Allergies tile, state 2b: null allergies read as none recorded too', async ({ page, api }) => {
    await openConsult(page, api, { allergies: null });
    await expect(L.tile(page, 'allergies')).toContainText('No allergies recorded');
  });

  test('Allergies tile, state 3: "not available" when the backend sends no allergies field — never "none"', async ({ page, api }) => {
    await openConsult(page, api, { allergies: 'omit' });
    const t = L.tile(page, 'allergies');
    await expect(t).toContainText('Not available — check the patient record before prescribing');
    await expect(t).not.toContainText('No allergies recorded');
    await expect(t).toHaveClass(/consult-tile--warn/);
    await shot(page, 'v2-allergies-unavailable');
  });

  test('Allergies tile, state 3b: also "not available" when the patient lookup fails', async ({ page, api }) => {
    api.override('GET', /^\/doctor\/patients\/[^/]+$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api);
    await expect(L.tile(page, 'allergies')).toContainText('Not available');
  });

  test('Needs attention tile: counts open URGENT/HIGH items only, shows the latest report risk', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    const t = L.tile(page, 'attention');
    await expect(t).toContainText('2 urgent open items'); // a1 URGENT + a2 HIGH; MEDIUM/LOW/completed do not count
    await expect(t).toContainText('Report risk 65 HIGH');
    await expect(t).toHaveClass(/consult-tile--bad/);
    await expect(t).toHaveAccessibleName(/Needs attention: 2 urgent open items\. Report risk 65 HIGH\. Open details/);
  });

  test('Needs attention tile: singular, none, and no-report wording', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    api.state.actionItems = [{ id: 'x1', priority: 'HIGH', completed: false, description: 'Review ECG' }, { id: 'x2', priority: 'LOW', completed: false, description: 'Diet chart' }];
    await page.reload();
    await expect(L.tile(page, 'attention')).toContainText('1 urgent open item');
    await expect(L.tile(page, 'attention')).not.toContainText('1 urgent open items');
    api.state.actionItems = [{ id: 'x2', priority: 'LOW', completed: false, description: 'Diet chart' }];
    api.state.triageReports = [];
    await page.reload();
    await expect(L.tile(page, 'attention')).toContainText('Nothing urgent');
    await expect(L.tile(page, 'attention')).toContainText('No triage report yet');
    await expect(L.tile(page, 'attention')).not.toHaveClass(/consult-tile--bad/);
  });

  test('Needs attention tile: says so when the context cannot be loaded (never a false "Nothing urgent")', async ({ page, api }) => {
    api.override('GET', /^\/doctor\/(triage-reports|action-items)$/, () => ({ status: 500, json: { message: 'x' } }));
    await openConsult(page, api);
    await expect(L.tile(page, 'attention')).toContainText('Couldn’t load');
    await expect(L.tile(page, 'attention')).not.toContainText('Nothing urgent');
  });

  test('clicking Needs attention opens the drawer on the Attention tab (even if another tab was last used)', async ({ page, api }) => {
    await openConsult(page, api, { context: true });
    await expect(L.drawer(page)).toHaveCount(0);
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toBeVisible();
    await expect(L.drawer(page).getByRole('tab', { name: /Attention/ })).toHaveAttribute('aria-selected', 'true');
    await L.drawer(page).getByRole('tab', { name: 'Report' }).click();
    await L.drawer(page).getByRole('button', { name: 'Close context' }).click();
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page).getByRole('tab', { name: /Attention/ })).toHaveAttribute('aria-selected', 'true');
    // Clicking it again while open on Attention closes it.
    await L.tile(page, 'attention').click();
    await expect(L.drawer(page)).toHaveCount(0);
  });
});
