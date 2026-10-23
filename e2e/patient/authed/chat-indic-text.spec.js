// e2e/patient/authed/chat-indic-text.spec.js
//
// Malayalam and Hindi in the human chat (HumanChatWindow.jsx), on the patient
// Care Team page:
//   - a message's text carries lang="ml" / lang="hi" from the script it is
//     written in (utils/textLang.js), and English text carries none
//   - Noto Sans Malayalam / Noto Sans Devanagari actually load for it
//     (--font-body lists them after DM Sans)
//   - Enter while an IME/phonetic keyboard is composing commits the word and
//     does NOT send; a plain Enter sends once
//
// Every API GET is stubbed; every non-GET is aborted and recorded, so a "send"
// is observed as an aborted POST and nothing reaches a backend. The saved
// e2e/.auth/patient.json session is seeded into localStorage on whatever
// origin the app is served from. Skips without that session.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

test.use({ serviceWorkers: 'block' });

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const MALAYALAM = 'നമസ്കാരം! നിങ്ങളുടെ രക്തപരിശോധനാ ഫലങ്ങൾ വന്നിട്ടുണ്ട്.';
const HINDI = 'नमस्ते, कृपया कल सुबह खाली पेट आइए।';
const ENGLISH = 'Please come in tomorrow morning on an empty stomach.';
const NAVIGATOR = 'അനിത മേനോൻ';

const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();

function patientSession() {
  if (!hasSavedSession('patient')) return null;
  const state = JSON.parse(fs.readFileSync(authFilePath('patient'), 'utf8'));
  for (const origin of state.origins || []) {
    const get = (name) => origin.localStorage.find(e => e.name === name)?.value;
    const token = get('previu_token');
    const patient = get('previu_patient');
    if (token && patient) return { token, patient, patientId: JSON.parse(patient).id };
  }
  return null;
}

function apiPath(url) {
  const u = new URL(url);
  return u.pathname.slice(u.pathname.indexOf('/api/')) + u.search;
}

async function stubApi(page, patientId) {
  const log = { nonGets: [] };
  // Newest first, as the backend pages them.
  const messages = { content: [
    { id: 'msg-en', conversationId: 'conv-1', senderId: 'nav-1', senderName: NAVIGATOR, body: ENGLISH, createdAt: minutesAgo(1) },
    { id: 'msg-hi', conversationId: 'conv-1', senderId: 'nav-1', senderName: NAVIGATOR, body: HINDI, createdAt: minutesAgo(2) },
    { id: 'msg-ml', conversationId: 'conv-1', senderId: 'nav-1', senderName: NAVIGATOR, body: MALAYALAM, createdAt: minutesAgo(3) },
  ] };
  const bodies = [
    [new RegExp(`^/api/patients/${patientId}/care-team(\\?|$)`), [
      { id: 'nav-1', name: NAVIGATOR, role: 'NAVIGATOR', specialty: null, conversationId: 'conv-1' },
    ]],
    [/^\/api\/conversations(\?|$)/, [
      { id: 'conv-1', conversationType: 'PATIENT_NAVIGATOR', counterpartId: 'nav-1', counterpartName: NAVIGATOR, counterpartRole: 'NAVIGATOR', unreadCount: 0, lastMessageAt: minutesAgo(1) },
    ]],
    [/^\/api\/conversations\/conv-1\/messages(\?|$)/, messages],
  ];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = apiPath(req.url());
    if (method !== 'GET') {
      log.nonGets.push(`${method} ${path}`);
      return route.abort();
    }
    if (/\/stream(\?|$)/.test(path)) return route.fulfill({ status: 200, headers: CORS, contentType: 'text/event-stream', body: '' });
    const hit = bodies.find(([re]) => re.test(path));
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(hit ? hit[1] : []) });
  });
  return log;
}

async function seedSession(page, { token, patient }) {
  await page.addInitScript(({ token, patient }) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_token', token);
    localStorage.setItem('previu_patient', patient);
  }, { token, patient });
}

async function openChat(page) {
  const session = patientSession();
  test.skip(!session, 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  const log = await stubApi(page, session.patientId);
  await seedSession(page, session);
  await page.goto('/patient/care-team?conversationId=conv-1');
  await expect(page.getByText(ENGLISH)).toBeVisible({ timeout: 15_000 });
  return log;
}

const sends = (log) => log.nonGets.filter(r => /^POST \/api\/conversations\/conv-1\/messages/.test(r));

test.describe('Human chat — Malayalam and Hindi', () => {
  test('Malayalam and Hindi messages get lang and render in Noto', async ({ page }) => {
    await openChat(page);

    await expect(page.getByText(MALAYALAM, { exact: true })).toHaveAttribute('lang', 'ml');
    await expect(page.getByText(HINDI, { exact: true })).toHaveAttribute('lang', 'hi');

    await page.evaluate(() => document.fonts.ready);
    // document.fonts.check() is also true when no face of that family is
    // declared at all, so require a loaded face as well.
    const fonts = await page.evaluate(() => {
      const loaded = (family) => [...document.fonts].some(f => f.family.replace(/"/g, '') === family && f.status === 'loaded');
      return {
        ml: loaded('Noto Sans Malayalam') && document.fonts.check('13.5px "Noto Sans Malayalam"', 'നമസ്കാരം'),
        hi: loaded('Noto Sans Devanagari') && document.fonts.check('13.5px "Noto Sans Devanagari"', 'नमस्ते'),
      };
    });
    expect(fonts).toEqual({ ml: true, hi: true });
  });

  test('English messages have no lang attribute', async ({ page }) => {
    await openChat(page);
    await expect(page.getByText(ENGLISH, { exact: true })).not.toHaveAttribute('lang', /.*/);
  });

  test('Enter while composing does not send; a plain Enter sends once', async ({ page }) => {
    const log = await openChat(page);
    const box = page.getByRole('textbox', { name: 'Type a message' });
    await box.fill('നമസ്');

    // An IME commits the composed word on this keydown — isComposing is set,
    // and some browsers report keyCode 229 instead.
    await box.evaluate((el) => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true, bubbles: true, cancelable: true }));
      const legacy = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      Object.defineProperty(legacy, 'keyCode', { get: () => 229 });
      el.dispatchEvent(legacy);
    });
    await page.waitForTimeout(500);
    expect(sends(log), 'send attempted while composing').toEqual([]);
    await expect(box).toHaveValue('നമസ്');

    await box.press('Enter');
    await expect.poll(() => sends(log).length).toBe(1);
    await page.waitForTimeout(500);
    expect(sends(log)).toHaveLength(1);
  });
});
