// e2e/navigator/authed/escalation-assignee.spec.js
//
// The assignee label on an escalation card (EscalationQueue.jsx, the esc-meta
// line). Three cases:
//   - a doctor handed the escalation to a navigator (assignedNavigatorId):
//     "Navigator: <assignedNavigatorName>", as before;
//   - no handoff, but the patient has a navigator (patientNavigatorId, from
//     backend PR #326): "Navigator: <patientNavigatorName>";
//   - neither: "Unassigned".
// The patient's own navigator is a label only. It is not an assignment in the
// doctor's workflow, so the doctor's button still reads "Assign to navigator"
// for that card; the doctor test pins that.
//
// The queue and every other GET the page makes are stubbed with page.route,
// unknown GETs get an empty list, and every write is aborted, so this changes
// nothing and does not depend on real data. The only clicks are on the queue's
// tabs and on a card's header (which expands it). Nothing here clicks
// Acknowledge, Resolve, Message or Assign.
//
// The navigator tests run with the session e2e/setup/navigator.setup.js saved.
// The doctor test needs a saved doctor session (e2e/.auth/doctor.json, written
// by e2e/setup/doctor.setup.js); playwright.config.js has no setup-doctor
// project yet (see e2e/doctor/authed/team-chat-directory.spec.js), so it skips
// unless that file is already there. Both skip without credentials.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const navTest = authedTest('navigator');
const doctorTest = authedTest('doctor');

const iso = minutesAgo => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const base = { status: 'NOTIFIED', riskLevel: 'CRITICAL', hasDoctor: true, notifiedAt: iso(30), createdAt: iso(30) };

const ESCALATIONS = [
  {
    ...base, id: 'e2e-esc-handoff', patientId: 'e2e-ep-1', patientName: 'Aarav Stub',
    acuteAlertDetail: 'Potassium 6.4 mmol/L',
    assignedNavigatorId: 'e2e-nav-1', assignedNavigatorName: 'Tanvi Ramdas',
    patientNavigatorId: 'e2e-nav-2', patientNavigatorName: 'Kavya Menon',
  },
  {
    ...base, id: 'e2e-esc-patient-nav', patientId: 'e2e-ep-2', patientName: 'Diya Stub',
    acuteAlertDetail: 'Troponin I 0.9 ng/mL',
    assignedNavigatorId: null, assignedNavigatorName: null,
    patientNavigatorId: 'e2e-nav-2', patientNavigatorName: 'Kavya Menon',
  },
  {
    ...base, id: 'e2e-esc-none', patientId: 'e2e-ep-3', patientName: 'Meera Stub',
    acuteAlertDetail: 'Glucose 32 mg/dL',
    assignedNavigatorId: null, assignedNavigatorName: null,
    patientNavigatorId: null, patientNavigatorName: null,
  },
];
const LABELS = ['Navigator: Tanvi Ramdas', 'Navigator: Kavya Menon', 'Unassigned'];
const ASSIGN_BUTTONS = ['Reassign navigator', 'Assign to navigator', 'Assign to navigator'];

function json(route, body) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

// Returns the writes that were attempted (and aborted).
async function stubQueue(page) {
  const writes = [];
  await page.route('**/*', (route) => {
    const req = route.request();
    if (!['xhr', 'fetch'].includes(req.resourceType())) return route.fallback();
    if (req.method() !== 'GET') {
      writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
      return route.abort();
    }
    const url = new URL(req.url());
    if (/\/doctor\/critical-escalations$/.test(url.pathname)) {
      const p = url.searchParams;
      if (p.get('view') === 'RESOLVED' || p.get('assignedToMe') === 'true') return json(route, []);
      return json(route, ESCALATIONS);
    }
    if (/\/navigators\/me$/.test(url.pathname)) return json(route, { theme: 'LIGHT' });
    return json(route, []);
  });
  return writes;
}

const cards = page => page.locator('.esc-item');

// The label is the esc-meta span that starts with "Navigator:" or is "Unassigned".
async function expectLabels(page) {
  await expect(cards(page)).toHaveCount(ESCALATIONS.length, { timeout: 15_000 });
  for (const [i, label] of LABELS.entries()) {
    const meta = cards(page).nth(i).locator('.esc-meta');
    await expect(meta.locator('> span', { hasText: /^(Navigator:|Unassigned$)/ })).toHaveText([label]);
  }
  // The patient-navigator card says nothing about being unassigned, and the
  // handoff card shows the handoff assignee, not the patient's navigator.
  await expect(cards(page).nth(1).locator('.esc-meta')).not.toContainText('Unassigned');
  await expect(cards(page).nth(0).locator('.esc-meta')).not.toContainText('Kavya Menon');
}

navTest.describe('Escalation assignee label — navigator queue', () => {
  navTest('handoff assignee, patient navigator, or Unassigned', async ({ page }) => {
    navTest.skip(!hasSavedSession('navigator'), 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable');
    const writes = await stubQueue(page);
    await page.goto('/escalations');
    await page.locator('.tab-btn', { hasText: /^Needs response/ }).click();
    await expectLabels(page);
    expect(writes).toEqual([]);
  });
});

doctorTest.describe('Escalation assignee label — doctor queue', () => {
  doctorTest('same labels; the assign button is unchanged', async ({ page }) => {
    doctorTest.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD and run setup-doctor to enable');
    const writes = await stubQueue(page);
    await page.goto('/doctor/escalations');
    await page.locator('.tab-btn', { hasText: /^Needs response/ }).click();
    await expectLabels(page);

    // Expand each card (the header toggles it; not a write) and read the
    // button without clicking it. A card showing the patient's navigator is
    // still unassigned for the doctor.
    for (const [i, label] of ASSIGN_BUTTONS.entries()) {
      const card = cards(page).nth(i);
      await card.locator('.esc-text').first().click();
      await expect(card.locator('.esc-actions').getByRole('button', { name: /navigator$/ })).toHaveText(label);
    }
    expect(writes).toEqual([]);
  });
});
