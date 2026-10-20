// e2e/navigator/authed/dashboard-lists-mobile.spec.js
//
// Covers the phone layout of the navigator Dashboard's Recent Patients and
// Upcoming Appointments lists (DashboardPage.js, the "Dashboard lists — phone
// layout" block in index.css). Below 768px each row is a compact card: name
// and sentence-case gender, then phone, then the email on one clipped line,
// with a status chip only on non-active patients; the whole patient row opens
// the patient. Appointment rows show name, date · doctor and a status chip,
// and stay non-clickable. Above 768px both desktop tables are unchanged, and
// the last test pins that.
//
// Every dashboard request (and the patient detail page's) is stubbed with
// page.route, unknown GETs get an empty list, and every write is aborted, so
// this changes nothing and does not depend on real data.
//
// Runs with the session e2e/setup/navigator.setup.js already saved — no
// login step here, same pattern as mobile-lists.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('navigator');
const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const LONG_EMAIL = 'diya.ramakrishnan.with.a.deliberately.long.address@long-hospital-domain.example.co.in';
const PATIENTS = [
  { id: 'e2e-dash-1', firstName: 'Aarav', lastName: 'Stub', gender: 'MALE', phone: '+91 98765 43210', email: 'aarav@example.com', status: 'ACTIVE' },
  { id: 'e2e-dash-2', firstName: 'Diya', lastName: 'Stub', gender: 'FEMALE', phone: '+91 91234 56789', email: LONG_EMAIL, status: 'PENDING' },
  { id: 'e2e-dash-3', firstName: 'Venkataraghavan Subramaniam', lastName: 'Chandrasekharan-Iyer', gender: 'MALE', phone: '+91 99887 76655', email: 'v.c@example.com', status: 'INACTIVE' },
  { id: 'e2e-dash-4', firstName: 'Meera', lastName: 'Stub', gender: 'FEMALE', phone: '+91 90000 11111', email: 'meera@example.com', status: 'ACTIVE' },
  { id: 'e2e-dash-5', firstName: 'Kabir', lastName: 'Stub', gender: 'OTHER', phone: '+91 92222 33333', email: 'kabir@example.com', status: 'ACTIVE' },
];
const NON_ACTIVE = PATIENTS.filter(p => p.status !== 'ACTIVE').length;

const APPOINTMENTS = [
  { id: 'e2e-dash-ap-1', appointmentDate: '2026-10-14', patientId: 'e2e-dash-1', patientName: 'Aarav Stub', doctorName: 'Dr. Stub One', status: 'SCHEDULED' },
  { id: 'e2e-dash-ap-2', appointmentDate: '2026-10-15', patientId: 'e2e-dash-3', patientName: 'Venkataraghavan Subramaniam Chandrasekharan-Iyer', doctorName: 'Dr. Rajagopalan Krishnamurthy Venkatesan', status: 'CONFIRMED' },
  { id: 'e2e-dash-ap-3', appointmentDate: '2026-10-16', patientId: 'e2e-dash-2', patientName: 'Diya Stub', doctorName: null, status: 'PENDING' },
];

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the list of GET paths seen, so a test can assert a request was made.
async function stubDashboard(page, { theme = 'LIGHT' } = {}) {
  const seen = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') return route.abort();
    const path = new URL(req.url()).pathname;
    seen.push(path);
    if (/\/patients$/.test(path)) return json(route, { content: PATIENTS, totalPages: 1, totalElements: PATIENTS.length });
    const one = path.match(/\/patients\/(e2e-dash-\d+)$/);
    if (one) return json(route, PATIENTS.find(p => p.id === one[1]) || {});
    if (/\/stats\/dashboard$/.test(path)) return json(route, { totalPatients: PATIENTS.length, totalActive: 3 });
    if (/\/appointments$/.test(path)) return json(route, APPOINTMENTS);
    if (/\/navigators\/me$/.test(path)) return json(route, { theme });
    return json(route, []);
  });
  return seen;
}

const patientRows = page => page.locator('.dash-mlist--patients tbody tr.dash-mlist-row');
const apptRows = page => page.locator('.dash-mlist--appts tbody tr.dash-mlist-row');

async function openDashboard(page, theme = 'LIGHT') {
  await page.goto('/dashboard');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme.toLowerCase());
  await expect(page.locator('.loading-state')).toHaveCount(0, { timeout: 15_000 });
  await expect(patientRows(page)).toHaveCount(PATIENTS.length);
  await expect(apptRows(page)).toHaveCount(APPOINTMENTS.length);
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

// Every visible text-bearing element in a row: its box, and whether it sits
// inside the row's box.
function rowLayout(row) {
  const r = row.getBoundingClientRect();
  const parts = [...row.querySelectorAll('div, span, td')]
    .filter(el => el.offsetParent !== null && el.textContent.trim() && getComputedStyle(el).display !== 'contents')
    .map((el) => {
      const b = el.getBoundingClientRect();
      return { cls: el.className, left: b.left, right: b.right, inside: b.left >= r.left - 0.5 && b.right <= r.right + 0.5 };
    });
  return { height: r.height, parts };
}

// WCAG contrast of el's text against its background: every painted layer from
// the first opaque one down to el, blended (the dark-theme chip backgrounds
// are translucent tokens).
function contrastOf(el) {
  const parse = c => c.match(/rgba?\(([^)]+)\)/)[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  const lum = ([r, g, b]) => {
    const lin = [r, g, b].map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const layers = [];
  for (let n = el; n; n = n.parentElement) {
    const c = parse(getComputedStyle(n).backgroundColor);
    if ((c[3] ?? 1) === 0) continue;
    layers.push(c);
    if ((c[3] ?? 1) === 1) break;
  }
  let bg = [255, 255, 255]; // nothing opaque: the browser's white canvas
  for (const [r, g, b, a = 1] of layers.reverse()) bg = [r, g, b].map((v, i) => v * a + bg[i] * (1 - a));
  const fg = lum(parse(getComputedStyle(el).color));
  const b = lum(bg);
  return { ratio: (Math.max(fg, b) + 0.05) / (Math.min(fg, b) + 0.05), bgLum: b };
}

test.describe('Dashboard lists — phone layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('patient rows: phone over a one-line email, sentence-case gender, chips only when not active', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubDashboard(page);
    await openDashboard(page);

    for (const [i, p] of PATIENTS.entries()) {
      const row = patientRows(page).nth(i);
      const phone = row.locator('.dash-mlist-phone');
      const email = row.locator('.dash-mlist-email');
      const name = row.locator('.dash-mlist-name');

      await expect(phone).toHaveText(p.phone);
      await expect(email).toHaveText(p.email);
      await expect(email).toHaveAttribute('title', p.email);
      await expect(row.locator('.dash-mlist-gender')).toHaveText(p.gender.charAt(0) + p.gender.slice(1).toLowerCase(), { useInnerText: true });

      const [nb, pb, eb] = [await name.boundingBox(), await phone.boundingBox(), await email.boundingBox()];
      expect(eb.y, `row ${i + 1}: email below phone`).toBeGreaterThan(pb.y);
      // Name, phone and email share one left edge.
      expect(Math.round(pb.x), `row ${i + 1}: phone left edge`).toBe(Math.round(nb.x));
      expect(Math.round(eb.x), `row ${i + 1}: email left edge`).toBe(Math.round(nb.x));
      // One line: no taller than 1.5 line-heights.
      const lineHeight = await email.evaluate(el => parseFloat(getComputedStyle(el).lineHeight));
      expect(eb.height, `row ${i + 1}: email is one line`).toBeLessThan(lineHeight * 1.5);

      const layout = await row.evaluate(rowLayout);
      expect(layout.height, `row ${i + 1} height`).toBeGreaterThanOrEqual(64);
      for (const part of layout.parts) expect(part.inside, `row ${i + 1}: ${part.cls} stays inside the card`).toBe(true);
    }

    // The long email is clipped with an ellipsis, not wrapped; the long name too.
    const clipped = el => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis';
    expect(await patientRows(page).nth(1).locator('.dash-mlist-email').evaluate(clipped)).toBe(true);
    expect(await patientRows(page).nth(2).locator('.dash-mlist-name').evaluate(clipped)).toBe(true);

    // A sentence-case chip only on the non-active rows, as on the Patients list.
    const chips = patientRows(page).locator('.badge:visible');
    await expect(chips).toHaveCount(NON_ACTIVE);
    await expect(chips).toHaveText(['Pending', 'Inactive'], { useInnerText: true });
    // The desktop "→" button is not shown on phones.
    await expect(patientRows(page).locator('button:visible')).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  test('tapping a patient row opens /patients/:id', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    const seen = await stubDashboard(page);
    await openDashboard(page);

    const links = page.getByTestId('dashboard-patient-link');
    await expect(links).toHaveCount(PATIENTS.length);
    // The link covers the whole row: a tap target well over 44px.
    const row = patientRows(page).nth(1);
    const [rb, lb] = [await row.boundingBox(), await links.nth(1).boundingBox()];
    expect(lb.height).toBeGreaterThanOrEqual(44);
    expect(Math.round(lb.width)).toBe(Math.round(rb.width));
    // inset: 0 covers the padding box, so the 1px bottom border is outside it.
    expect(rb.height - lb.height).toBeLessThanOrEqual(1);
    await expect(links.nth(1)).toHaveAccessibleName('Open Diya Stub');

    // Visible focus ring for keyboard users.
    await links.nth(1).focus();
    expect(await links.nth(1).evaluate(el => getComputedStyle(el).outlineStyle)).not.toBe('none');

    await row.tap();
    await expect(page).toHaveURL(/\/patients\/e2e-dash-2$/);
    expect(seen.some(p => /\/patients\/e2e-dash-2$/.test(p)), 'patient detail request').toBe(true);
  });

  test('appointment rows: name, date · doctor, a sentence-case chip, not clickable', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubDashboard(page);
    await openDashboard(page);

    const expected = ['Scheduled', 'Confirmed', 'Pending'];
    for (const [i, a] of APPOINTMENTS.entries()) {
      const row = apptRows(page).nth(i);
      const chip = row.locator('.badge');
      await expect(chip).toBeVisible();
      await expect(chip).toHaveText(expected[i], { useInnerText: true });
      await expect(row.locator('.dash-mlist-c-date')).toHaveText(/^\d{2} Oct$/);
      await expect(row.locator('.dash-mlist-c-doctor')).toHaveText(a.doctorName || '—');

      const [nb, db] = [await row.locator('.dash-mlist-name').boundingBox(), await row.locator('.dash-mlist-c-date').boundingBox()];
      expect(db.y, `appointment ${i + 1}: date under name`).toBeGreaterThan(nb.y);
      expect(Math.round(db.x), `appointment ${i + 1}: same left edge`).toBe(Math.round(nb.x));

      const layout = await row.evaluate(rowLayout);
      expect(layout.height, `appointment ${i + 1} height`).toBeGreaterThanOrEqual(64);
      for (const part of layout.parts) expect(part.inside, `appointment ${i + 1}: ${part.cls} stays inside the card`).toBe(true);
    }
    await expect(apptRows(page).locator('a, button')).toHaveCount(0);
    await expectNoSidewaysScroll(page);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    test(`${theme.toLowerCase()} theme: row backgrounds and text contrast`, async ({ page }) => {
      test.skip(!hasSavedSession('navigator'), SKIP_REASON);
      await stubDashboard(page, { theme });
      await openDashboard(page, theme);

      const texts = page.locator([
        '.dash-mlist-name', '.dash-mlist-gender .mlist-phone-only', '.dash-mlist-phone', '.dash-mlist-email',
        '.dash-mlist-c-date', '.dash-mlist-c-doctor', '.dash-mlist-row .badge',
      ].join(', ')).filter({ visible: true });
      expect(await texts.count()).toBeGreaterThan(PATIENTS.length * 3);
      for (const el of await texts.all()) {
        const { ratio, bgLum } = await el.evaluate(contrastOf);
        const label = `${theme} "${(await el.innerText()).trim().slice(0, 30)}"`;
        expect(ratio, `${label} contrast`).toBeGreaterThanOrEqual(4.5);
        if (theme === 'DARK') expect(bgLum, `${label} background is dark`).toBeLessThan(0.2);
        else expect(bgLum, `${label} background is light`).toBeGreaterThan(0.5);
      }
    });
  }
});

test.describe('Dashboard lists — desktop layout unchanged', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('at 1280px both tables keep their columns, raw values and the "→" button', async ({ page }) => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
    await stubDashboard(page);
    await openDashboard(page);

    await expect(page.locator('.dash-mlist--patients thead th')).toHaveText(['Patient', 'Contact', 'Status', '']);
    await expect(page.locator('.dash-mlist--appts thead th')).toHaveText(['Patient', 'Date', 'Doctor', 'Status']);
    for (const row of [...await patientRows(page).all(), ...await apptRows(page).all()]) {
      expect(await row.evaluate(el => getComputedStyle(el).display)).toBe('table-row');
    }

    // Raw values, a chip on every row (active included), uppercase as before.
    await expect(patientRows(page).first().locator('.dash-mlist-gender')).toHaveText('MALE', { useInnerText: true });
    await expect(patientRows(page).locator('.badge:visible')).toHaveCount(PATIENTS.length);
    await expect(apptRows(page).locator('.badge:visible')).toHaveCount(APPOINTMENTS.length);
    expect(await patientRows(page).first().locator('.badge').evaluate(el => getComputedStyle(el).textTransform)).toBe('uppercase');

    // The phone-only row link is hidden; the "→" button is there and still opens the patient.
    await expect(page.getByTestId('dashboard-patient-link').filter({ visible: true })).toHaveCount(0);
    const arrows = patientRows(page).getByRole('button', { name: '→' });
    await expect(arrows).toHaveCount(PATIENTS.length);
    await arrows.nth(2).click();
    await expect(page).toHaveURL(/\/patients\/e2e-dash-3$/);
  });
});
