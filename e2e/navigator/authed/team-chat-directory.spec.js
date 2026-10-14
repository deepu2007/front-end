// e2e/navigator/authed/team-chat-directory.spec.js
//
// Team Chat (TeamInboxPage.jsx) for an Admin or Health Navigator session.
// The strip is built from GET /conversations/team-directory merged with the
// existing threads from GET /conversations; both are stubbed here (see
// e2e/helpers/teamChatStubs.js), as is createOrGet — it is recorded and
// answered locally, never sent. Every other write is aborted and counted, so
// running this against a real environment creates nothing.
//
// Checks:
//   - every directory person shows, plus threads whose person isn't in the
//     directory (a subscriber, a doctor hidden from it); a patient thread doesn't
//   - the All / Doctors / Navigators / Subscribers filters
//   - one click on a person with no thread sends exactly one createOrGet,
//     with the directory's conversationType, and sends no message
//   - "Find a subscriber" opens SubscriberSearchPicker, and a subscriber whose
//     plan isn't ACTIVE is disabled there with a note
//   - a missing directory endpoint (404) falls back to existing threads only
//
// Runs with the session e2e/setup/navigator.setup.js saved; skips without it.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');
const { stubTeamChat, card, filterTab, skipIfLoggedOut } = require('../../helpers/teamChatStubs');

const test = authedTest('navigator');

const SKIP_REASON = 'No saved navigator session — set NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD to enable';

const DIRECTORY = [
  { id: 'e2e-doc-1', name: 'Dr. Ishaan Varghese', role: 'DOCTOR', staffRole: 'DOCTOR', conversationType: 'NAVIGATOR_DOCTOR', conversationId: 'e2e-conv-doc-1' },
  { id: 'e2e-doc-2', name: 'Dr. Meera Kalluri', role: 'DOCTOR', staffRole: 'DOCTOR', conversationType: 'NAVIGATOR_DOCTOR', conversationId: null },
  { id: 'e2e-nav-1', name: 'Tanvi Ramdas', role: 'NAVIGATOR', staffRole: 'HEALTH_NAVIGATOR', conversationType: 'NAVIGATOR_NAVIGATOR', conversationId: null },
  { id: 'e2e-adm-1', name: 'Rohan Pillai', role: 'NAVIGATOR', staffRole: 'ADMIN', conversationType: 'NAVIGATOR_NAVIGATOR', conversationId: null },
  { id: 'e2e-sup-1', name: 'Kavya Menon', role: 'NAVIGATOR', staffRole: 'SUPPORT_STAFF', conversationType: 'NAVIGATOR_NAVIGATOR', conversationId: null },
];

const iso = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const THREADS = [
  { id: 'e2e-conv-doc-1', conversationType: 'NAVIGATOR_DOCTOR', counterpartId: 'e2e-doc-1', counterpartName: 'Dr. Ishaan Varghese', counterpartRole: 'DOCTOR', unreadCount: 2, lastMessageAt: iso(5), createdAt: iso(600) },
  // Not in the directory: subscribers never are, and a doctor without an
  // active login is hidden from it — both threads must still show.
  { id: 'e2e-conv-sub-1', conversationType: 'SUBSCRIBER_NAVIGATOR', counterpartId: 'e2e-sub-1', counterpartName: 'Leila Montrose', counterpartRole: 'SUBSCRIBER', unreadCount: 0, lastMessageAt: iso(60), createdAt: iso(600) },
  { id: 'e2e-conv-doc-gone', conversationType: 'NAVIGATOR_DOCTOR', counterpartId: 'e2e-doc-gone', counterpartName: 'Dr. Arjun Thackeray', counterpartRole: 'DOCTOR', unreadCount: 0, lastMessageAt: iso(120), createdAt: iso(600) },
  // A patient thread belongs on Patient Messages, not here.
  { id: 'e2e-conv-patient', conversationType: 'PATIENT_NAVIGATOR', counterpartId: 'e2e-pat-1', counterpartName: 'Nikhil Patientson', counterpartRole: 'PATIENT', unreadCount: 1, lastMessageAt: iso(1), createdAt: iso(600) },
];

const SUBSCRIBERS = [
  { id: 'e2e-sub-active', firstName: 'Omar', lastName: 'Fenwhistle', email: 'omar.fenwhistle@example.com', subscriptionStatus: 'ACTIVE' },
  { id: 'e2e-sub-pending', firstName: 'Omar', lastName: 'Pendleton', email: 'omar.pendleton@example.com', subscriptionStatus: 'PENDING' },
];

const ALL_NAMES = [...DIRECTORY.map(p => p.name), 'Leila Montrose', 'Dr. Arjun Thackeray'];

async function openTeamChat(page) {
  await page.goto('/team-chat');
  await skipIfLoggedOut(test, page);
  await expect(card(page, 'Dr. Ishaan Varghese')).toBeVisible({ timeout: 15_000 });
}

async function sessionRole(page) {
  return page.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('previu_user') || '{}').role || null; } catch { return null; }
  });
}

test.describe('Team Chat — Admin / Navigator', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('navigator'), SKIP_REASON);
  });

  test('every directory person shows, plus threads outside the directory', async ({ page }) => {
    const calls = await stubTeamChat(page, { directory: DIRECTORY, threads: THREADS });
    await openTeamChat(page);

    for (const name of ALL_NAMES) {
      await expect(card(page, name), name).toBeVisible();
    }
    await expect(card(page, 'Nikhil Patientson')).toHaveCount(0);
    await expect(card(page, 'Dr. Ishaan Varghese')).toHaveAccessibleName('Dr. Ishaan Varghese, Doctor, 2 unread');
    await expect(card(page, 'Rohan Pillai')).toHaveAccessibleName('Rohan Pillai, Admin');

    // The most recent existing thread opens on load — without creating anything.
    await expect(page.getByText('Loading conversation…')).toHaveCount(0, { timeout: 10_000 });
    expect(calls.createOrGet).toEqual([]);
    expect(calls.blockedWrites.filter(w => !/\/read$/.test(w))).toEqual([]);
  });

  test('the filters narrow the strip', async ({ page }) => {
    const calls = await stubTeamChat(page, { directory: DIRECTORY, threads: THREADS });
    await openTeamChat(page);

    const expectOnly = async (visible) => {
      for (const name of ALL_NAMES) {
        if (visible.includes(name)) await expect(card(page, name), name).toBeVisible();
        else await expect(card(page, name), name).toHaveCount(0);
      }
    };

    await filterTab(page, 'Doctors').click();
    await expectOnly(['Dr. Ishaan Varghese', 'Dr. Meera Kalluri', 'Dr. Arjun Thackeray']);

    await filterTab(page, 'Navigators').click();
    await expectOnly(['Tanvi Ramdas', 'Rohan Pillai', 'Kavya Menon']);

    await filterTab(page, 'Subscribers').click();
    await expectOnly(['Leila Montrose']);

    await filterTab(page, 'All').click();
    await expectOnly(ALL_NAMES);

    // Switching tabs opens existing threads only; it never creates one.
    expect(calls.createOrGet).toEqual([]);
  });

  for (const [name, counterpartId, conversationType] of [
    ['Dr. Meera Kalluri', 'e2e-doc-2', 'NAVIGATOR_DOCTOR'],
    ['Tanvi Ramdas', 'e2e-nav-1', 'NAVIGATOR_NAVIGATOR'],
  ]) {
    test(`one click on ${name} (no thread) sends exactly one ${conversationType} createOrGet`, async ({ page }) => {
      const calls = await stubTeamChat(page, { directory: DIRECTORY, threads: THREADS });
      await openTeamChat(page);

      await card(page, name).click();

      // The new thread opens: the chat window header carries their full name
      // (the strip card shows the first name only).
      await expect(page.getByText(name, { exact: true })).toBeVisible();
      // Let any stray second request land before counting.
      await page.waitForTimeout(1000);
      expect(calls.createOrGet).toEqual([{ conversationType, counterpartId }]);
      // Creating a thread sends no message.
      expect(calls.blockedWrites.filter(w => /\/messages$/.test(w))).toEqual([]);

      // Clicking again opens the same thread instead of creating another.
      await card(page, name).click();
      await page.waitForTimeout(500);
      expect(calls.createOrGet).toHaveLength(1);
    });
  }

  test('"Find a subscriber" opens the picker; a non-ACTIVE plan is disabled with a note', async ({ page }) => {
    const calls = await stubTeamChat(page, { directory: DIRECTORY, threads: THREADS });
    await page.route(/\/api\/subscribers\/search(\?|$)/, (route) => route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify(SUBSCRIBERS),
    }));
    await openTeamChat(page);

    const role = await sessionRole(page);
    test.skip(role !== 'ADMIN' && role !== 'HEALTH_NAVIGATOR', `Session role ${role} doesn't get "Find a subscriber"`);

    const button = page.getByRole('button', { name: 'Find a subscriber' });
    await expect(button).toHaveCount(1);
    await button.click();

    const dialog = page.getByRole('dialog', { name: 'Find a subscriber' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Search subscribers' }).fill('Omar');

    const active = dialog.locator('.picker-row').filter({ hasText: 'Omar Fenwhistle' });
    const pending = dialog.locator('.picker-row').filter({ hasText: 'Omar Pendleton' });
    await expect(active).toBeEnabled();
    await expect(pending).toBeDisabled();
    await expect(pending).toContainText('Plan not active yet');

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    expect(calls.createOrGet).toEqual([]);
  });

  test('without the directory endpoint (404) the strip falls back to existing threads', async ({ page }) => {
    const calls = await stubTeamChat(page, { directory: 404, threads: THREADS });
    await openTeamChat(page);

    for (const name of ['Dr. Ishaan Varghese', 'Leila Montrose', 'Dr. Arjun Thackeray']) {
      await expect(card(page, name), name).toBeVisible();
    }
    await expect(card(page, 'Dr. Meera Kalluri')).toHaveCount(0);
    await expect(page.locator('.toast-stack').getByText(/directory|went wrong|failed/i)).toHaveCount(0);
    await expect(page).toHaveURL(/\/team-chat/);
    expect(calls.createOrGet).toEqual([]);
  });
});
