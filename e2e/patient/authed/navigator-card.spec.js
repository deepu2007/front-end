// e2e/patient/authed/navigator-card.spec.js
//
// The sidebar's "Your navigator" card (PatientLayout.js NavigatorCard) links
// to /patient/care-team?navigator=1, and PatientCareTeamPage opens the
// navigator's thread for it — creating the thread through createOrGet when
// there isn't one yet — instead of its default of the most recently active
// conversation. The plain "Care Team" nav item keeps that default.
//
// The care team, the conversation list and every conversation endpoint are
// stubbed with page.route, and createOrGet is recorded rather than sent, so
// nothing is created for the real patient. Any other write to the API is
// aborted and recorded, and each test asserts there were none. Other reads
// (profile, plan, notifications) go to the real backend; the profile has its
// assistantMode pinned so a HEAVY account isn't redirected off the page.
//
// Runs with the session e2e/setup/patient.setup.js already saved — no login
// step here, same pattern as today.spec.js.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const CARE_TEAM_URL     = /\/api\/patients\/[^/]+\/care-team$/;
const PROFILE_URL       = /\/api\/patients\/[^/?]+$/;
const CONVERSATIONS_URL = /\/api\/conversations(\/.*)?(\?.*)?$/;
const ANY_API_URL       = /\/api\//;

const RAJESH = {
  id: 'e2e-doctor-rajesh', name: 'Dr. Rajesh Kumar', role: 'DOCTOR',
  specialty: 'Cardiology', conversationId: 'e2e-conv-rajesh', conversationType: 'PATIENT_DOCTOR',
};
const PRIYA = {
  id: 'e2e-doctor-priya', name: 'Dr. Priya Menon', role: 'DOCTOR',
  specialty: 'Endocrinology', conversationId: 'e2e-conv-priya', conversationType: 'PATIENT_DOCTOR',
};
const NAVIGATOR = {
  id: 'e2e-navigator-meera', name: 'Meera Nair', role: 'NAVIGATOR',
  specialty: null, conversationId: null, conversationType: 'PATIENT_NAVIGATOR',
};
const NEW_NAVIGATOR_CONVERSATION_ID = 'e2e-conv-navigator-new';

function thread(member, lastMessageAt) {
  return {
    id: member.conversationId,
    conversationType: member.conversationType,
    counterpartId: member.id,
    counterpartName: member.name,
    counterpartRole: member.role,
    unreadCount: 0,
    lastMessageAt,
  };
}

/**
 * Stubs the care team and every /conversations endpoint. `navigatorConversationId`
 * gives the navigator an existing thread (older than Dr. Rajesh's, so the
 * most-recent default would still pick him); `withNavigator: false` leaves the
 * patient with nobody assigned.
 *
 * Returns the createOrGet bodies the page sent and any other API writes it
 * attempted (aborted).
 */
async function stubCareTeam(page, { withNavigator = true, navigatorConversationId = null } = {}) {
  const createOrGet = [];
  const unexpectedWrites = [];

  const navigator = { ...NAVIGATOR, conversationId: navigatorConversationId };
  const team = withNavigator ? [RAJESH, PRIYA, navigator] : [RAJESH, PRIYA];
  const threads = [
    thread(RAJESH, '2026-10-06T09:00:00Z'),
    thread(PRIYA, '2026-09-20T09:00:00Z'),
    ...(withNavigator && navigatorConversationId ? [thread(navigator, '2026-09-01T09:00:00Z')] : []),
  ];

  // Registered first, so it is matched last (Playwright tries the most
  // recently registered route first): reads fall through to the real
  // backend, writes never leave the browser.
  await page.route(ANY_API_URL, async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    unexpectedWrites.push(`${route.request().method()} ${route.request().url()}`);
    await route.abort();
  });

  await page.route(PROFILE_URL, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const response = await route.fetch();
    const json = await response.json().catch(() => ({}));
    await route.fulfill({ response, json: { ...json, assistantMode: 'LIGHT' } });
  });

  // Once createOrGet has run, the navigator carries the new thread — as the
  // real endpoint would on the page's refetch.
  await page.route(CARE_TEAM_URL, (route) => route.fulfill({
    json: createOrGet.length === 0 ? team : team.map(m => (
      m.id === NAVIGATOR.id ? { ...m, conversationId: NEW_NAVIGATOR_CONVERSATION_ID } : m
    )),
  }));

  await page.route(CONVERSATIONS_URL, async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();

    if (/\/conversations$/.test(pathname) && method === 'POST') {
      createOrGet.push(request.postDataJSON());
      return route.fulfill({
        json: {
          id: NEW_NAVIGATOR_CONVERSATION_ID,
          conversationType: 'PATIENT_NAVIGATOR',
          counterpartId: NAVIGATOR.id,
          counterpartName: NAVIGATOR.name,
          counterpartRole: 'NAVIGATOR',
          unreadCount: 0,
          lastMessageAt: null,
        },
      });
    }
    if (/\/conversations$/.test(pathname) && method === 'GET') return route.fulfill({ json: threads });
    if (/\/eligible-counterparts$/.test(pathname)) return route.fulfill({ json: [] });
    if (/\/messages$/.test(pathname) && method === 'GET') {
      return route.fulfill({ json: { content: [], totalElements: 0 } });
    }
    if (/\/read$/.test(pathname)) return route.fulfill({ status: 204, body: '' });
    if (/\/stream$/.test(pathname)) {
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' });
    }
    unexpectedWrites.push(`${method} ${request.url()}`);
    return route.abort();
  });

  return { createOrGet, unexpectedWrites };
}

async function openPortal(page) {
  await page.goto('/patient/records');
  await expect(page).not.toHaveURL(/\/login$/);
}

const navigatorCard = (page) => page.locator('.sidebar .sidebar-person-card');
const threadHeader  = (page, name) => page.locator('.careteam-page').getByText(name, { exact: true });

test.describe('Patient sidebar — Your navigator card', () => {
  test.beforeEach(() => {
    test.skip(!hasSavedSession('patient'), 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  });

  test('opens the navigator\'s thread, creating it with one createOrGet', async ({ page }) => {
    const { createOrGet, unexpectedWrites } = await stubCareTeam(page);
    await openPortal(page);

    const card = navigatorCard(page);
    await expect(card).toContainText(NAVIGATOR.name);
    await expect(card).toHaveAttribute('href', '/patient/care-team?navigator=1');
    await card.click();

    await expect(threadHeader(page, NAVIGATOR.name)).toBeVisible({ timeout: 15_000 });
    await expect(threadHeader(page, RAJESH.name)).toHaveCount(0);
    await expect(page.locator('.tab-btn.active')).toHaveText('Navigators');
    // The parameter is dropped once handled, so a refresh doesn't re-apply it.
    await expect(page).toHaveURL(/\/patient\/care-team$/);

    expect(createOrGet).toEqual([{ conversationType: 'PATIENT_NAVIGATOR', counterpartId: NAVIGATOR.id }]);
    expect(unexpectedWrites).toEqual([]);
  });

  test('opens an existing navigator thread without creating one', async ({ page }) => {
    const { createOrGet, unexpectedWrites } = await stubCareTeam(page, {
      navigatorConversationId: 'e2e-conv-navigator-existing',
    });
    await openPortal(page);

    await navigatorCard(page).click();

    await expect(threadHeader(page, NAVIGATOR.name)).toBeVisible({ timeout: 15_000 });
    await expect(threadHeader(page, RAJESH.name)).toHaveCount(0);
    expect(createOrGet).toEqual([]);
    expect(unexpectedWrites).toEqual([]);
  });

  test('on Care Team already, the card switches from Dr. Rajesh to the navigator', async ({ page }) => {
    const { createOrGet, unexpectedWrites } = await stubCareTeam(page);
    await page.goto('/patient/care-team');
    await expect(page).not.toHaveURL(/\/login$/);
    await expect(threadHeader(page, RAJESH.name)).toBeVisible({ timeout: 15_000 });

    await navigatorCard(page).click();

    await expect(threadHeader(page, NAVIGATOR.name)).toBeVisible({ timeout: 15_000 });
    await expect(threadHeader(page, RAJESH.name)).toHaveCount(0);
    await expect(page.locator('.tab-btn.active')).toHaveText('Navigators');
    await expect(page).toHaveURL(/\/patient\/care-team$/);
    expect(createOrGet).toEqual([{ conversationType: 'PATIENT_NAVIGATOR', counterpartId: NAVIGATOR.id }]);
    expect(unexpectedWrites).toEqual([]);
  });

  test('the plain Care Team link still opens the most recent conversation', async ({ page }) => {
    const { createOrGet, unexpectedWrites } = await stubCareTeam(page);
    await openPortal(page);

    await page.locator('.sidebar a.nav-item', { hasText: 'Care Team' }).click();

    await expect(threadHeader(page, RAJESH.name)).toBeVisible({ timeout: 15_000 });
    await expect(threadHeader(page, NAVIGATOR.name)).toHaveCount(0);
    await expect(page.locator('.tab-btn.active')).toHaveText('All');
    expect(createOrGet).toEqual([]);
    expect(unexpectedWrites).toEqual([]);
  });

  test('with no navigator assigned, the card links to plain /patient/care-team', async ({ page }) => {
    const { createOrGet, unexpectedWrites } = await stubCareTeam(page, { withNavigator: false });
    await openPortal(page);

    const card = navigatorCard(page);
    await expect(card).toContainText('Being assigned');
    await expect(card).toHaveAttribute('href', '/patient/care-team');
    expect(createOrGet).toEqual([]);
    expect(unexpectedWrites).toEqual([]);
  });
});
