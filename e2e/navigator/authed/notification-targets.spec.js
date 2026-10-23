// e2e/navigator/authed/notification-targets.spec.js
//
// Where each staff bell notification goes when clicked, per role — see
// src/utils/notificationTarget.js. Also covers the Read tab's handling of
// snapshots saved before items had a `kind` (they only carried a `to` string),
// and "Mark all read" past the old 300-marker limit.
//
// Every API GET is stubbed so the bell shows exactly one item of every kind the
// role can get. Every non-GET is aborted and recorded with the page it came
// from: the bell must never send one. The pages a click lands on may (a chat
// inbox marks the opened thread read) — those are aborted too, and listed as
// test annotations rather than failed, since they are not the bell's.
// Sessions are read from e2e/.auth/<file>.json (see SESSIONS) — the real
// e2e/.auth/navigator.json covers whichever role it was saved as — and seeded
// into localStorage on whatever origin the app is served from. The token never
// reaches a real backend. A role with no session file skips.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

test.use({ serviceWorkers: 'block' });

const POLL_INTERVAL_MS = 60_000; // useNotifications.js

const SESSIONS = {
  DOCTOR:           'doctor',
  HEALTH_NAVIGATOR: 'health-navigator',
  ADMIN:            'admin',
  SUPPORT_STAFF:    'support-staff',
};

const LANDING = {
  DOCTOR:           '/doctor/home',
  HEALTH_NAVIGATOR: '/dashboard',
  ADMIN:            '/dashboard',
  SUPPORT_STAFF:    '/dashboard',
};

// What the real backend 403s for each role among the bell's sources — served
// as 403 here too, so a regression in PR #546's gating would also show up as a
// sign-out.
const FORBIDDEN = {
  DOCTOR:           [/\/api\/navigator\//],
  HEALTH_NAVIGATOR: [],
  ADMIN:            [/\/api\/report-reviews\//, /\/api\/navigator\//],
  SUPPORT_STAFF:    [/\/api\/doctor\//, /\/api\/report-reviews\//, /\/api\/navigator\//],
};

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();

const CONVERSATIONS = [
  { id: 'conv-patient', unreadCount: 1, counterpartName: 'Patient Thread', conversationType: 'PATIENT_NAVIGATOR', lastMessageAt: minutesAgo(5) },
  { id: 'conv-team', unreadCount: 2, counterpartName: 'Team Thread', conversationType: 'NAVIGATOR_DOCTOR', lastMessageAt: minutesAgo(6) },
];
const ESCALATION = { id: 'esc-1', patientId: 'pat-esc', status: 'OPEN', notifiedAt: minutesAgo(10), acuteAlertDetail: 'Open escalation item' };
const ASSIGNED = { id: 'esc-2', patientId: 'pat-assigned', status: 'ACKNOWLEDGED', patientName: 'Assigned Patient', acuteAlertDetail: 'handed over', assignedAt: minutesAgo(11) };
const FOLLOW_UP = { id: 'fu-1', patientId: 'pat-followup', level: 'FIRST_NOTICE', patientName: 'Followup Patient', firstNotifiedAt: minutesAgo(12) };
const REVIEW = { triageResultId: 'tri-1', patientId: 'pat-review', patientName: 'Review Patient', keyFindings: 'findings', createdAt: minutesAgo(13) };

// Bell item (matched by its text) → exact URL the click must land on.
const EXPECTED_TARGETS = {
  DOCTOR: [
    ['From Patient Thread',    '/doctor/patient-messages?conversationId=conv-patient'],
    ['From Team Thread',       '/doctor/team-chat?conversationId=conv-team'],
    ['Open escalation item',   '/doctor/patients/pat-esc'],
    ['Review Patient',         '/doctor/home#report-reviews'],
  ],
  HEALTH_NAVIGATOR: [
    ['From Patient Thread',    '/patient-messages?conversationId=conv-patient'],
    ['From Team Thread',       '/team-chat?conversationId=conv-team'],
    ['Open escalation item',   '/patients/pat-esc'],
    ['Assigned Patient',       '/patients/pat-assigned'],
    ['With Followup Patient',  '/patients/pat-followup?tab=Appointments'],
    ['Review Patient',         '/escalations?tab=ai'],
  ],
  ADMIN: [
    ['From Patient Thread',    '/patient-messages?conversationId=conv-patient'],
    ['From Team Thread',       '/team-chat?conversationId=conv-team'],
    ['Open escalation item',   '/patients/pat-esc'],
    ['Assigned Patient',       '/patients/pat-assigned'],
  ],
  SUPPORT_STAFF: [
    ['From Patient Thread',    '/patient-messages?conversationId=conv-patient'],
    ['From Team Thread',       '/team-chat?conversationId=conv-team'],
  ],
};

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

// { token, user } for a role, or null when no session for it is saved.
function sessionFor(role) {
  for (const file of [SESSIONS[role], 'navigator']) {
    if (!hasSavedSession(file)) continue;
    const state = JSON.parse(fs.readFileSync(authFilePath(file), 'utf8'));
    for (const origin of state.origins || []) {
      const get = (name) => origin.localStorage.find(e => e.name === name)?.value;
      const token = get('previu_token');
      const user = get('previu_user');
      if (token && user && JSON.parse(user).role === role) return { token, user };
    }
  }
  return null;
}

function tokenSubject(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')).sub || '';
}

function apiPath(url) {
  const u = new URL(url);
  return u.pathname.slice(u.pathname.indexOf('/api/')) + u.search;
}

// `sources` overrides the default bell payloads; mutate it to change what the
// next poll returns.
async function stubApi(page, role, sources = {}) {
  const log = { forbiddenGets: [], nonGets: [] };
  const bodies = {
    conversations: CONVERSATIONS,
    escalations: [ESCALATION],
    assigned: [ASSIGNED],
    followUps: [FOLLOW_UP],
    reviews: [REVIEW],
    ...sources,
  };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = apiPath(req.url());
    if (method !== 'GET') {
      log.nonGets.push({ request: `${method} ${path}`, from: currentPath(page) });
      return route.abort();
    }
    if (FORBIDDEN[role].some(re => re.test(path))) {
      log.forbiddenGets.push(path);
      return route.fulfill({ status: 403, headers: CORS, contentType: 'application/json', body: '{"message":"Forbidden"}' });
    }
    let body = [];
    if (/^\/api\/conversations(\?|$)/.test(path)) body = bodies.conversations;
    else if (/^\/api\/doctor\/critical-escalations\?.*assignedToMe=true/.test(path)) body = bodies.assigned;
    else if (/^\/api\/doctor\/critical-escalations(\?|$)/.test(path)) body = bodies.escalations;
    else if (/^\/api\/navigator\/follow-up-escalations(\?|$)/.test(path)) body = bodies.followUps;
    else if (/^\/api\/report-reviews\/pending(\?|$)/.test(path)) body = bodies.reviews;
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return { log, bodies };
}

// Seeds the session (and anything else in `extra`) once per tab — re-seeding
// on every navigation would put the token straight back after a sign-out.
async function seedSession(page, { token, user }, extra = {}) {
  await page.addInitScript(({ token, user, extra }) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_token', token);
    localStorage.setItem('previu_user', user);
    Object.entries(extra).forEach(([k, v]) => localStorage.setItem(k, v));
  }, { token, user, extra });
}

async function openBell(page) {
  const bell = page.locator('.notif-btn');
  await expect(bell).toBeVisible({ timeout: 15_000 });
  await bell.click();
  const panel = page.getByRole('dialog', { name: 'Notifications' });
  await expect(panel).toBeVisible();
  return panel;
}

function currentPath(page) {
  const u = new URL(page.url());
  return u.pathname + u.search + u.hash;
}

// `allowedFrom`: destination pages whose own writes are tolerated (aborted).
async function expectStillSignedIn(page, log, allowedFrom = []) {
  expect(log.forbiddenGets, 'requested endpoints this role is forbidden').toEqual([]);
  const fromDestinations = log.nonGets.filter(n => allowedFrom.includes(n.from));
  expect(log.nonGets.filter(n => !fromDestinations.includes(n)), 'non-GET requests attempted').toEqual([]);
  fromDestinations.forEach(n => test.info().annotations.push({
    type: 'aborted destination-page write', description: `${n.request} (on ${n.from})`,
  }));
  expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeTruthy();
  await expect(page).not.toHaveURL(/\/nav-login/);
}

for (const role of Object.keys(SESSIONS)) {
  test(`${role}: every bell item goes to its role's target`, async ({ page }) => {
    const session = sessionFor(role);
    test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

    const { log } = await stubApi(page, role);
    await seedSession(page, session);

    const expected = EXPECTED_TARGETS[role];
    await page.goto(LANDING[role]);
    const panel = await openBell(page);
    // One item per kind the role can get, and nothing else (support staff: chat only).
    await expect(panel.locator('.notif-item:not(.notif-item--read)')).toHaveCount(expected.length);

    for (const [text, path] of expected) {
      await page.goto(LANDING[role]);
      const open = await openBell(page);
      await open.locator('.notif-item-main', { hasText: text }).click();
      // Soft, so one wrong target doesn't hide the rest.
      await expect.soft.poll(() => currentPath(page), `"${text}" goes to ${path}`).toBe(path);
      if (role === 'DOCTOR') expect.soft(currentPath(page), 'a doctor never leaves /doctor/').toMatch(/^\/doctor\//);
    }

    await expectStillSignedIn(page, log, expected.map(([, path]) => path).filter(p => p !== LANDING[role]));
  });
}

test('Read tab: an old snapshot without a kind follows its `to` only inside the portal', async ({ page }) => {
  const role = 'HEALTH_NAVIGATOR';
  const session = sessionFor(role);
  test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

  const now = Date.now();
  const legacy = {
    readAt: { 'legacy-ok': now, 'legacy-bad': now },
    history: [
      { id: 'legacy-ok', severity: 'INFO', icon: '💬', title: 'Legacy valid target', body: null, at: minutesAgo(30), to: '/patients/pat-legacy', readAt: now },
      { id: 'legacy-bad', severity: 'INFO', icon: '💬', title: 'Legacy wrong portal', body: null, at: minutesAgo(31), to: '/doctor/patients/pat-legacy', readAt: now },
    ],
  };
  const { log } = await stubApi(page, role, { conversations: [], escalations: [], assigned: [], followUps: [], reviews: [] });
  await seedSession(page, session, {
    [`previu_notif_read_v1:NAVIGATOR:${tokenSubject(session.token)}`]: JSON.stringify(legacy),
  });

  await page.goto(LANDING[role]);
  let panel = await openBell(page);
  await panel.getByRole('tab', { name: /Read/ }).click();
  await panel.locator('.notif-item--read', { hasText: 'Legacy valid target' }).click();
  await expect.poll(() => currentPath(page)).toBe('/patients/pat-legacy');

  await page.goto(LANDING[role]);
  panel = await openBell(page);
  await panel.getByRole('tab', { name: /Read/ }).click();
  await panel.locator('.notif-item--read', { hasText: 'Legacy wrong portal' }).click();
  await expect(page.getByText('This item is no longer available')).toBeVisible();
  expect(currentPath(page)).toBe(LANDING[role]);
  await expect(panel).toBeHidden();

  await expectStillSignedIn(page, log);
});

test('Mark all read clears 400 items, they stay read after a poll, and a newer item is unread', async ({ page }) => {
  const role = 'HEALTH_NAVIGATOR';
  const session = sessionFor(role);
  test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

  const followUps = Array.from({ length: 400 }, (_, i) => ({
    id: `bulk-${i}`, patientId: `pat-bulk-${i}`, level: 'FIRST_NOTICE',
    patientName: `Bulk ${i}`, firstNotifiedAt: minutesAgo(60 + i),
  }));
  const { log, bodies } = await stubApi(page, role, { conversations: [], escalations: [], assigned: [], reviews: [], followUps });
  await seedSession(page, session);
  await page.clock.install();

  await page.goto(LANDING[role]);
  const panel = await openBell(page);
  const unreadTab = panel.getByRole('tab', { name: /Unread/ });
  await expect(unreadTab).toHaveText(/Unread\s*400/);

  await panel.getByRole('button', { name: 'Mark all read' }).click();
  await expect(unreadTab).toHaveText(/Unread\s*0/);

  // Through one full poll: still read.
  await page.clock.runFor(POLL_INTERVAL_MS + 1_000);
  await page.clock.runFor(1_000);
  await expect(unreadTab).toHaveText(/Unread\s*0/);
  await expect(page.locator('.notif-badge')).toHaveCount(0);

  // A follow-up raised after the click comes in as unread.
  const pageNow = await page.evaluate(() => Date.now());
  bodies.followUps = [...followUps, {
    id: 'bulk-new', patientId: 'pat-bulk-new', level: 'FIRST_NOTICE',
    patientName: 'Brand New', firstNotifiedAt: new Date(pageNow - 1_000).toISOString(),
  }];
  await page.clock.runFor(POLL_INTERVAL_MS + 1_000);
  await expect(unreadTab).toHaveText(/Unread\s*1/);
  await expect(panel.locator('.notif-item-main', { hasText: 'With Brand New' })).toBeVisible();

  await expectStillSignedIn(page, log);
});

const hoursAgo = (h) => minutesAgo(h * 60);
const readStateKeyFor = (session) => `previu_notif_read_v1:NAVIGATOR:${tokenSubject(session.token)}`;

async function clickReadItem(page, role, title) {
  await page.goto(LANDING[role]);
  const panel = await openBell(page);
  await panel.getByRole('tab', { name: /Read/ }).click();
  await panel.locator('.notif-item--read', { hasText: title }).click();
  return panel;
}

test('Mark all read is per kind and taken from item times: a newer item of each kind is unread even if behind this clock', async ({ page }) => {
  const role = 'HEALTH_NAVIGATOR';
  const session = sessionFor(role);
  test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

  // Chat times arrive ~5.5h behind in an IST browser (zone-less server
  // LocalDateTime), so everything here is well before Date.now() - 6h — except
  // an escalation stamped just now, which a single shared watermark would let
  // hide the rest.
  const chatThread = { id: 'conv-lag', unreadCount: 1, counterpartName: 'Lagging Thread', conversationType: 'PATIENT_NAVIGATOR', lastMessageAt: hoursAgo(8) };
  const olderThread = { id: 'conv-older', unreadCount: 1, counterpartName: 'Older Thread', conversationType: 'PATIENT_NAVIGATOR', lastMessageAt: hoursAgo(9) };
  const followUps = [
    { id: 'fu-a', patientId: 'pat-a', level: 'FIRST_NOTICE', patientName: 'Followup A', firstNotifiedAt: hoursAgo(9) },
    { id: 'fu-b', patientId: 'pat-b', level: 'FIRST_NOTICE', patientName: 'Followup B', firstNotifiedAt: hoursAgo(8) },
  ];
  const { log, bodies } = await stubApi(page, role, {
    conversations: [chatThread, olderThread],
    escalations: [{ ...ESCALATION, notifiedAt: new Date().toISOString() }],
    assigned: [], reviews: [], followUps,
  });
  await seedSession(page, session);

  await page.goto(LANDING[role]);
  let panel = await openBell(page);
  const unreadTab = () => page.getByRole('dialog', { name: 'Notifications' }).getByRole('tab', { name: /Unread/ });
  await expect(unreadTab()).toHaveText(/Unread\s*5/);
  await panel.getByRole('button', { name: 'Mark all read' }).click();
  await expect(unreadTab()).toHaveText(/Unread\s*0/);

  // One minute after the newest of each kind, and still more than 6h ago.
  const newest = (iso) => new Date(new Date(iso).getTime() + 60_000).toISOString();
  bodies.conversations = [{ ...chatThread, unreadCount: 2, lastMessageAt: newest(chatThread.lastMessageAt) }, olderThread];
  bodies.followUps = [...followUps, {
    id: 'fu-new', patientId: 'pat-new', level: 'FIRST_NOTICE', patientName: 'Followup New', firstNotifiedAt: newest(followUps[1].firstNotifiedAt),
  }];
  for (const iso of [bodies.conversations[0].lastMessageAt, bodies.followUps[2].firstNotifiedAt]) {
    expect(new Date(iso).getTime()).toBeLessThan(Date.now() - 6 * 3_600_000);
  }

  // Reopening the bell refreshes it.
  await page.keyboard.press('Escape');
  panel = await openBell(page);
  await expect(unreadTab()).toHaveText(/Unread\s*2/);
  await expect(panel.locator('.notif-item-main', { hasText: 'From Lagging Thread' })).toBeVisible();
  await expect(panel.locator('.notif-item-main', { hasText: 'With Followup New' })).toBeVisible();

  await expectStillSignedIn(page, log);
});

const CORRUPT_READ_STATES = {
  'invalid JSON':                 '{"readAt": {',
  'an array':                     '[1, 2, 3]',
  'allReadUpTo as a string':      JSON.stringify({ readAt: { x: 'bad' }, allReadUpTo: 'yesterday', history: 'nope' }),
  'an old single-number allReadUpTo': JSON.stringify({ readAt: {}, allReadUpTo: Date.now() + 86_400_000, history: [] }),
};

for (const [label, stored] of Object.entries(CORRUPT_READ_STATES)) {
  test(`bell loads and shows items with ${label} in its read-state storage`, async ({ page }) => {
    const role = 'HEALTH_NAVIGATOR';
    const session = sessionFor(role);
    test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const { log } = await stubApi(page, role);
    await seedSession(page, session, { [readStateKeyFor(session)]: stored });

    await page.goto(LANDING[role]);
    const panel = await openBell(page);
    // Every default item is unread — the single number is dropped, not applied.
    await expect(panel.getByRole('tab', { name: /Unread/ })).toHaveText(new RegExp(`Unread\\s*${EXPECTED_TARGETS[role].length}`));
    await expect(panel.locator('.notif-item:not(.notif-item--read)')).toHaveCount(EXPECTED_TARGETS[role].length);
    await panel.getByRole('tab', { name: /Read/ }).click();
    await expect(panel.getByText('No read notifications yet')).toBeVisible();

    expect(errors, 'uncaught page errors').toEqual([]);
    await expectStillSignedIn(page, log);
  });
}

test('Read tab for support staff: an old chat snapshot navigates, an old patient-page one is no longer available', async ({ page }) => {
  const role = 'SUPPORT_STAFF';
  const session = sessionFor(role);
  test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

  const now = Date.now();
  const { log } = await stubApi(page, role, { conversations: [] });
  await seedSession(page, session, {
    [readStateKeyFor(session)]: JSON.stringify({
      readAt: {},
      history: [
        { id: 'legacy-chat', severity: 'INFO', icon: '💬', title: 'Legacy team chat', at: minutesAgo(30), to: '/team-chat?conversationId=x', readAt: now },
        { id: 'legacy-patient', severity: 'CRITICAL', icon: '🚨', title: 'Legacy patient page', at: minutesAgo(31), to: '/patients/abc', readAt: now },
      ],
    }),
  });

  await clickReadItem(page, role, 'Legacy team chat');
  await expect.poll(() => currentPath(page)).toBe('/team-chat?conversationId=x');

  const panel = await clickReadItem(page, role, 'Legacy patient page');
  await expect(page.getByText('This item is no longer available')).toBeVisible();
  expect(currentPath(page)).toBe(LANDING[role]);
  await expect(panel).toBeHidden();

  await expectStillSignedIn(page, log, ['/team-chat?conversationId=x']);
});

test('Read tab: an old navigator AI-review snapshot (/dashboard#report-reviews) goes to /escalations?tab=ai', async ({ page }) => {
  const role = 'HEALTH_NAVIGATOR';
  const session = sessionFor(role);
  test.skip(!session, `No saved ${role} session — save one as e2e/.auth/${SESSIONS[role]}.json to enable`);

  const { log } = await stubApi(page, role, { conversations: [], escalations: [], assigned: [], followUps: [], reviews: [] });
  await seedSession(page, session, {
    [readStateKeyFor(session)]: JSON.stringify({
      readAt: {},
      history: [{ id: 'review-old', severity: 'INFO', icon: '🧠', title: 'Legacy AI review', at: minutesAgo(30), to: '/dashboard#report-reviews', readAt: Date.now() }],
    }),
  });

  await clickReadItem(page, role, 'Legacy AI review');
  await expect.poll(() => currentPath(page)).toBe('/escalations?tab=ai');

  await expectStillSignedIn(page, log);
});
