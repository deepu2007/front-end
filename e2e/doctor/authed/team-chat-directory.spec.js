// e2e/doctor/authed/team-chat-directory.spec.js
//
// Team Chat (TeamInboxPage.jsx) for a Doctor session, at /doctor/team-chat.
// Same stubs as the navigator spec (e2e/helpers/teamChatStubs.js): the
// directory, thread list and createOrGet are answered locally, every other
// write is aborted and counted.
//
// A doctor's directory holds staff only — no other doctors, since there is no
// doctor-to-doctor conversation type. The stub deliberately includes one
// doctor anyway, to check the page drops it rather than offering a thread
// that cannot be created. Doctors keep today's All / Doctors / Navigators
// filters: no Subscribers filter and no "Find a subscriber".
//
// NOTE: playwright.config.js has no doctor-authed project yet, so the default
// config does not pick this file up. It needs a project like navigator-authed
// with testMatch 'doctor/authed/**/*.spec.js' and a dependency on a
// setup-doctor project (e2e/setup/doctor.setup.js already exists and is used
// by playwright.walkthrough.config.js). Skips without DOCTOR_EMAIL/PASSWORD.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');
const { stubTeamChat, card, filterTab, skipIfLoggedOut } = require('../../helpers/teamChatStubs');

const test = authedTest('doctor');

const DIRECTORY = [
  { id: 'e2e-nav-1', name: 'Tanvi Ramdas', role: 'NAVIGATOR', staffRole: 'HEALTH_NAVIGATOR', conversationType: 'NAVIGATOR_DOCTOR', conversationId: 'e2e-conv-nav-1' },
  { id: 'e2e-adm-1', name: 'Rohan Pillai', role: 'NAVIGATOR', staffRole: 'ADMIN', conversationType: 'NAVIGATOR_DOCTOR', conversationId: null },
  { id: 'e2e-sup-1', name: 'Kavya Menon', role: 'NAVIGATOR', staffRole: 'SUPPORT_STAFF', conversationType: 'NAVIGATOR_DOCTOR', conversationId: null },
  // Should never come from the backend for a doctor caller; must not show.
  { id: 'e2e-doc-2', name: 'Dr. Meera Kalluri', role: 'DOCTOR', staffRole: 'DOCTOR', conversationType: 'NAVIGATOR_DOCTOR', conversationId: null },
];

const iso = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
const THREADS = [
  { id: 'e2e-conv-nav-1', conversationType: 'NAVIGATOR_DOCTOR', counterpartId: 'e2e-nav-1', counterpartName: 'Tanvi Ramdas', counterpartRole: 'NAVIGATOR', unreadCount: 1, lastMessageAt: iso(5), createdAt: iso(600) },
  { id: 'e2e-conv-patient', conversationType: 'PATIENT_DOCTOR', counterpartId: 'e2e-pat-1', counterpartName: 'Nikhil Patientson', counterpartRole: 'PATIENT', unreadCount: 1, lastMessageAt: iso(1), createdAt: iso(600) },
];

const STAFF = ['Tanvi Ramdas', 'Rohan Pillai', 'Kavya Menon'];

test.describe('Team Chat — Doctor', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('doctor'), 'No saved doctor session — set DOCTOR_EMAIL/DOCTOR_PASSWORD to enable');
  });

  test('shows staff only, with no Subscribers filter or subscriber search', async ({ page }) => {
    const calls = await stubTeamChat(page, { directory: DIRECTORY, threads: THREADS });
    await page.goto('/doctor/team-chat');
    await skipIfLoggedOut(test, page);
    await expect(card(page, 'Tanvi Ramdas')).toBeVisible({ timeout: 15_000 });

    for (const name of STAFF) {
      await expect(card(page, name), name).toBeVisible();
    }
    await expect(card(page, 'Dr. Meera Kalluri')).toHaveCount(0);
    await expect(card(page, 'Nikhil Patientson')).toHaveCount(0);

    await expect(filterTab(page, 'All')).toBeVisible();
    await expect(filterTab(page, 'Doctors')).toBeVisible();
    await expect(filterTab(page, 'Navigators')).toBeVisible();
    await expect(filterTab(page, 'Subscribers')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Find a subscriber' })).toHaveCount(0);

    await filterTab(page, 'Doctors').click();
    for (const name of STAFF) await expect(card(page, name), name).toHaveCount(0);
    await expect(page.getByText('Team Chat doesn’t include doctor-to-doctor messages.')).toBeVisible();

    await filterTab(page, 'Navigators').click();
    for (const name of STAFF) await expect(card(page, name), name).toBeVisible();

    expect(calls.createOrGet).toEqual([]);
  });

  test('one click on a staff member with no thread sends exactly one NAVIGATOR_DOCTOR createOrGet', async ({ page }) => {
    const calls = await stubTeamChat(page, { directory: DIRECTORY, threads: THREADS });
    await page.goto('/doctor/team-chat');
    await skipIfLoggedOut(test, page);
    await expect(card(page, 'Rohan Pillai')).toBeVisible({ timeout: 15_000 });

    await card(page, 'Rohan Pillai').click();
    await expect(page.getByText('Rohan Pillai', { exact: true })).toBeVisible();
    await page.waitForTimeout(1000);

    expect(calls.createOrGet).toEqual([{ conversationType: 'NAVIGATOR_DOCTOR', counterpartId: 'e2e-adm-1' }]);
    expect(calls.blockedWrites.filter(w => /\/messages$/.test(w))).toEqual([]);
  });
});
