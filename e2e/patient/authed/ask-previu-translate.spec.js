// e2e/patient/authed/ask-previu-translate.spec.js
//
// Ask Previu (ChatPage, /patient/chat) in Malayalam and Hindi through the
// English pivot (useChat.js + services/chatTranslateAPI.js):
//   - a Malayalam / Hindi / Manglish / Hinglish message is translated "in"
//     once, and /api/chat/message receives the English — the bubble keeps
//     what the patient typed, with "See what Previu understood"
//   - each finished reply bubble is translated "out" once and shown in the
//     patient's language under "Translated by AI · See English"; flags show a
//     warning with the English already open
//   - an English message makes no translate call at all
//   - translation disabled, failing (fallback, 401, 403, 429, 500) or timing
//     out leaves the chat working in English, and never logs the patient out
//   - tool calls, tool results and cards are never translated
//   - nothing overflows sideways at 1280 and 390, light and dark
//
// ChatWidget.jsx runs the same useChat + MessageBubble, but nothing in the app
// mounts it today, so there is no page to drive it from.
//
// Every GET is stubbed, /api/chat/message answers with canned SSE events, and
// /api/chat/translate with whatever the test wants; every other non-GET is
// aborted and recorded, and the tests assert there were none. Only the saved
// session's patient identity is used, with a placeholder token, so nothing
// leaves the browser. Skips without a saved patient session.
//
// TRANSLATE_SHOT_DIR=<dir> writes the Malayalam screenshots and the English
// pixel-comparison captures there (otherwise into the test's output folder).
const fs = require('fs');
const path = require('path');
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const { authFilePath, hasSavedSession } = require('../../helpers/authFile');

const test = authedTest('patient');

const TOKEN = 'e2e-placeholder-token';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
const NOW = new Date('2026-10-28T10:30:00+05:30');

// Patient messages and the English the stub translates them to.
const ML_MSG = 'എനിക്ക് ഇന്നലെ മുതൽ നെഞ്ചുവേദന ഉണ്ട്';
const HI_MSG = 'मुझे कल से बुखार है';
const MANGLISH_MSG = 'enikku innale muthal pani und';
const HINGLISH_MSG = 'mujhe kal se bukhar hai';
const EN_MSG = 'What does my LDL result mean?';
const IN = {
  [ML_MSG]: 'I have had chest pain since yesterday',
  [HI_MSG]: 'I have had a fever since yesterday',
  [MANGLISH_MSG]: 'I have had a fever since yesterday',
  [HINGLISH_MSG]: 'I have had a fever since yesterday',
};

// Ask Previu's English replies, and what the stub translates them to.
const REPLY = 'Chest pain can be serious. Please call your doctor today.';
const NARRATION = 'Let me pull up your LDL trend.';
const AFTER_TOOL = 'Here is how it has changed over time.';
const OUT = {
  [REPLY]: { ml: 'നെഞ്ചുവേദന ഗുരുതരമാകാം. ഇന്ന് തന്നെ ഡോക്ടറെ വിളിക്കുക.', hi: 'सीने में दर्द गंभीर हो सकता है। आज ही डॉक्टर को फ़ोन करें।' },
  [NARRATION]: { ml: 'ഞാൻ നിങ്ങളുടെ LDL ട്രെൻഡ് എടുക്കാം.' },
  [AFTER_TOOL]: { ml: 'കാലക്രമേണ അത് എങ്ങനെ മാറി എന്ന് ഇതാ.' },
};

// src/constants/chatTranslationLabels.js
const LABELS = {
  ml: {
    translatedByAi: 'AI വിവർത്തനം ചെയ്തത്',
    seeEnglish: 'ഇംഗ്ലീഷിൽ കാണുക',
    hideEnglish: 'ഇംഗ്ലീഷ് മറയ്ക്കുക',
    seeUnderstood: 'Previu മനസ്സിലാക്കിയത് കാണുക',
    pleaseCheck: 'ദയവായി പരിശോധിക്കുക: ഇംഗ്ലീഷ് കാണുക',
    couldNotTranslate: 'ഈ മറുപടി വിവർത്തനം ചെയ്യാൻ കഴിഞ്ഞില്ല',
  },
  hi: {
    translatedByAi: 'AI द्वारा अनुवादित',
    seeEnglish: 'अंग्रेज़ी देखें',
    seeUnderstood: 'Previu ने क्या समझा, देखें',
  },
};

const MARKER = 'LDL Cholesterol';
const TOOL_INPUT = (patientId) => ({ patientId, markerName: MARKER });

function savedPatient() {
  if (!hasSavedSession('patient')) return null;
  const { origins = [] } = JSON.parse(fs.readFileSync(authFilePath('patient'), 'utf8'));
  for (const o of origins) {
    const entry = (o.localStorage || []).find(e => e.name === 'previu_patient');
    if (entry) return JSON.parse(entry.value);
  }
  return null;
}

// ── canned backend ────────────────────────────────────────────────────────────

const sse = (events) => events.map(e => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join('');
const textEvents = (text) => text.split(/(?<= )/).map(t => ({ type: 'text_delta', text: t }));
const textTurn = (text) => sse([...textEvents(text), { type: 'message_stop', stop_reason: 'end_turn' }, '[DONE]']);
const toolTurn = (narration, patientId) => sse([
  ...textEvents(narration),
  { type: 'tool_use', id: 'toolu_1', name: 'show_marker_trend', input: TOOL_INPUT(patientId) },
  { type: 'message_stop', stop_reason: 'tool_use' },
  '[DONE]',
]);

function triageHistory() {
  const draw = (date, value) => ({
    id: `tr-${date}`, drawDate: date, createdAt: `${date}T09:00:00Z`,
    consensusRiskLevel: 'MODERATE', consensusRiskScore: 42,
    claudeRawResponse: JSON.stringify({ markers: [{ name: MARKER, value, unit: 'mg/dL', status: 'high' }] }),
  });
  return [draw('2026-09-01', 142), draw('2026-03-01', 151)];
}

// The stub translator: ok, with the canned translation (and flags if asked).
const translated = (flags = []) => (body) => {
  if (body.direction === 'in') {
    const english = IN[body.text];
    return { status: 200, json: { ok: true, text: english, english, sourceLang: 'ml', targetLang: 'en', flags: [], fallback: false, reason: null } };
  }
  return { status: 200, json: { ok: true, text: OUT[body.text][body.targetLang], english: body.text, sourceLang: 'en', targetLang: body.targetLang, flags, fallback: false, reason: null } };
};

async function openChat(page, baseURL, { theme = 'LIGHT', width = 1280, height = 800, translate = translated(), turns } = {}) {
  const patient = savedPatient();
  test.skip(!patient?.id, 'No saved patient session — set PATIENT_PHONE/PATIENT_PASSWORD to enable');
  await page.setViewportSize({ width, height });
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([p, token]) => {
    // Once per tab, so a logout's redirect isn't logged straight back in.
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('previu_patient', p);
    localStorage.setItem('previu_token', token);
  }, [JSON.stringify(patient), TOKEN]);

  const log = { translate: [], chat: [], writes: [] };
  const queue = [...(turns ? turns(patient.id) : [textTurn(REPLY)])];
  const appOrigin = new URL(baseURL).origin;
  await page.route(() => true, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const isApi = url.pathname.includes('/api/');
    if (url.origin === appOrigin && !isApi) return route.fallback(); // the app's own bundle
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (method === 'POST' && url.pathname.endsWith('/api/chat/translate')) {
      const body = req.postDataJSON();
      log.translate.push(body);
      const answer = await translate(body);
      if (answer === 'hang') return; // never answered: the client's own timeout fires
      return route.fulfill({ status: answer.status, headers: CORS, contentType: 'application/json', body: JSON.stringify(answer.json ?? {}) });
    }
    if (method === 'POST' && url.pathname.endsWith('/api/chat/message')) {
      log.chat.push(req.postDataJSON());
      const body = queue.shift() ?? textTurn(REPLY);
      if (typeof body === 'number') return route.fulfill({ status: body, headers: CORS, contentType: 'application/json', body: '{}' });
      return route.fulfill({ status: 200, headers: CORS, contentType: 'text/event-stream', body });
    }
    if (method !== 'GET') {
      log.writes.push(`${method} ${url.pathname}`);
      return route.abort();
    }
    const json = (data, status = 200) => route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname.endsWith(`/patients/${patient.id}`)) {
      return json({ ...patient, theme, gender: 'FEMALE', onboardingSeenAt: '2026-01-01T00:00:00Z' });
    }
    if (url.pathname.endsWith('/triage-history')) return json(triageHistory());
    if (url.pathname.endsWith('/avatar')) return json({}, 404);
    if (isApi) return json([]);
    return route.fulfill({ status: 200, headers: CORS, body: '' }); // fonts, third-party scripts
  });

  await page.goto('/patient/chat');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-theme', theme === 'DARK' ? 'dark' : 'light');
  const box = page.getByRole('textbox', { name: 'Type your health question' });
  await expect(box).toBeEnabled({ timeout: 15_000 });
  return { log, box, patient };
}

async function send(page, box, text) {
  await box.fill(text);
  await box.press('Enter');
  // The turn is over — including any translations — once the input is back.
  await expect(box).toBeEnabled({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible();
}

const ins = (log) => log.translate.filter(t => t.direction === 'in');
const outs = (log) => log.translate.filter(t => t.direction === 'out');
// The newest plain-text user turn in a /api/chat/message body.
const lastUserText = (body) => [...body.messages].reverse().find(m => m.role === 'user' && typeof m.content === 'string')?.content;
const allChatJson = (log) => JSON.stringify(log.chat);

async function expectStillLoggedIn(page) {
  await expect(page).toHaveURL(/\/patient\/chat$/);
  const stored = await page.evaluate(() => ({ token: localStorage.getItem('previu_token'), patient: !!localStorage.getItem('previu_patient') }));
  expect(stored).toEqual({ token: TOKEN, patient: true });
}

async function noHorizontalOverflow(page) {
  const r = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('.chat-translation, .chat-translation *, [lang="ml"], [lang="hi"]')]
      .filter(el => el.getBoundingClientRect().right > vw + 0.5)
      .map(el => el.className || el.tagName);
    return { scrollWidth: document.documentElement.scrollWidth, clientWidth: vw, wide };
  });
  expect(r.scrollWidth).toBeLessThanOrEqual(r.clientWidth);
  expect(r.wide).toEqual([]);
}

function shotPath(testInfo, name) {
  const dir = process.env.TRANSLATE_SHOT_DIR;
  if (!dir) return testInfo.outputPath(name);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, name);
}

const replyBubble = (page, text) => page.getByText(text, { exact: true });

test.describe('Ask Previu — Malayalam / Hindi through English', () => {
  test('Malayalam: translated in once, Ask Previu gets the English, the bubble keeps the Malayalam', async ({ page, baseURL }) => {
    const { log, box } = await openChat(page, baseURL);
    await send(page, box, ML_MSG);

    expect(ins(log)).toEqual([{ text: ML_MSG, direction: 'in' }]);
    expect(log.chat).toHaveLength(1);
    expect(lastUserText(log.chat[0])).toBe(IN[ML_MSG]);
    expect(allChatJson(log)).not.toContain(ML_MSG);

    const mine = page.getByText(ML_MSG, { exact: true });
    await expect(mine).toBeVisible();
    await expect(mine).toHaveAttribute('lang', 'ml');
    await expect(page.getByText(IN[ML_MSG], { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: LABELS.ml.seeUnderstood }).click();
    await expect(page.getByText(IN[ML_MSG], { exact: true })).toBeVisible();
    expect(log.writes).toEqual([]);
  });

  test('reply: translated out once, shown in Malayalam under "Translated by AI · See English"', async ({ page, baseURL }) => {
    const { log, box } = await openChat(page, baseURL);
    await send(page, box, ML_MSG);

    expect(outs(log)).toEqual([{ text: REPLY, direction: 'out', targetLang: 'ml' }]);
    const reply = replyBubble(page, OUT[REPLY].ml);
    await expect(reply).toBeVisible();
    await expect(reply).toHaveAttribute('lang', 'ml');
    await expect(page.getByText(LABELS.ml.translatedByAi, { exact: true })).toBeVisible();
    await expect(page.getByText(REPLY, { exact: true })).toHaveCount(0);

    const toggle = page.getByRole('button', { name: LABELS.ml.seeEnglish });
    await toggle.click();
    await expect(page.getByText(REPLY, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: LABELS.ml.hideEnglish }).click();
    await expect(page.getByText(REPLY, { exact: true })).toHaveCount(0);

    // The history Ask Previu gets next turn is English only.
    await send(page, box, ML_MSG);
    const history = JSON.stringify(log.chat[1].messages);
    expect(history).toContain(REPLY);
    expect(history).toContain(IN[ML_MSG]);
    expect(history).not.toMatch(/[ഀ-ൿऀ-ॿ]/);
    expect(log.writes).toEqual([]);
  });

  // Safety-check flags (and any flag the browser doesn't know) warn, with the
  // English open; the backend's handling notes alone don't.
  for (const [name, flags] of [
    ['a safety flag', ['NUMBER missing 5']],
    ['an unknown flag', ['SOMETHING_NEW_FROM_THE_BACKEND']],
    ['a safety flag beside a handling note', ['ESCALATION_KEPT_IN_ENGLISH', 'MEAL TIMING source [after] vs translation [-]']],
  ]) {
    test(`flags, ${name}: a warning, with the English already showing`, async ({ page, baseURL }) => {
      const { log, box } = await openChat(page, baseURL, { translate: translated(flags) });
      await send(page, box, ML_MSG);

      await expect(page.getByText(LABELS.ml.pleaseCheck, { exact: true })).toBeVisible();
      await expect(page.getByText(REPLY, { exact: true })).toBeVisible();
      await expect(replyBubble(page, OUT[REPLY].ml)).toBeVisible();
      expect(log.writes).toEqual([]);
    });
  }

  test('flags, handling notes only: no warning, just "Translated by AI · See English"', async ({ page, baseURL }) => {
    const { log, box } = await openChat(page, baseURL, {
      translate: translated(['ESCALATION_KEPT_IN_ENGLISH', 'PLACEHOLDERS_DROPPED_RETRIED']),
    });
    await send(page, box, ML_MSG);

    await expect(replyBubble(page, OUT[REPLY].ml)).toBeVisible();
    await expect(page.getByText(LABELS.ml.translatedByAi, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: LABELS.ml.seeEnglish })).toBeVisible();
    await expect(page.getByText(LABELS.ml.pleaseCheck, { exact: true })).toHaveCount(0);
    await expect(page.getByText(REPLY, { exact: true })).toHaveCount(0);
    expect(log.writes).toEqual([]);
  });

  for (const [name, msg, replyLang] of [
    ['Hindi', HI_MSG, 'hi'],
    ['Manglish', MANGLISH_MSG, 'ml'],
    ['Hinglish', HINGLISH_MSG, 'hi'],
  ]) {
    test(`${name}: same as Malayalam, reply in ${replyLang}`, async ({ page, baseURL }) => {
      const { log, box } = await openChat(page, baseURL);
      await send(page, box, msg);

      expect(ins(log)).toEqual([{ text: msg, direction: 'in' }]);
      expect(lastUserText(log.chat[0])).toBe(IN[msg]);
      expect(allChatJson(log)).not.toContain(msg);
      await expect(page.getByText(msg, { exact: true })).toBeVisible();
      expect(outs(log)).toEqual([{ text: REPLY, direction: 'out', targetLang: replyLang }]);
      await expect(replyBubble(page, OUT[REPLY][replyLang])).toBeVisible();
      await expect(page.getByText(LABELS[replyLang].translatedByAi, { exact: true })).toBeVisible();
      expect(log.writes).toEqual([]);
    });
  }

  // The screenshot is the pixel comparison with main: run this on both builds
  // with TRANSLATE_SHOT_DIR set and compare the files.
  for (const [theme, width, height] of [['LIGHT', 1280, 800], ['DARK', 1280, 800], ['LIGHT', 390, 844], ['DARK', 390, 844]]) {
    test(`English, ${theme.toLowerCase()} ${width}: no translate call, nothing translation-related on screen`, async ({ page, baseURL }, testInfo) => {
      const { log, box } = await openChat(page, baseURL, { theme, width, height });
      await send(page, box, EN_MSG);

      expect(log.translate).toEqual([]);
      expect(lastUserText(log.chat[0])).toBe(EN_MSG);
      await expect(page.getByText(EN_MSG, { exact: true })).toBeVisible();
      await expect(page.getByText(EN_MSG, { exact: true })).not.toHaveAttribute('lang', /.*/);
      await expect(replyBubble(page, REPLY)).toBeVisible();
      await expect(page.locator('.chat-translation')).toHaveCount(0);
      expect(log.writes).toEqual([]);

      await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
      await page.waitForTimeout(600); // smooth scroll to the newest message
      await page.screenshot({ path: shotPath(testInfo, `english-${theme.toLowerCase()}-${width}.png`), animations: 'disabled', caret: 'hide' });
    });
  }

  test('translation disabled: no "out" call, the original goes as typed, the reply is English', async ({ page, baseURL }) => {
    const { log, box } = await openChat(page, baseURL, {
      translate: () => ({ status: 200, json: { ok: false, disabled: true } }),
    });
    await send(page, box, ML_MSG);

    expect(ins(log)).toHaveLength(1);
    expect(outs(log)).toEqual([]);
    expect(lastUserText(log.chat[0])).toBe(ML_MSG);
    await expect(replyBubble(page, REPLY)).toBeVisible();
    await expect(page.locator('.chat-translation')).toHaveCount(0);

    // Switched off is remembered: the next message makes no call at all.
    await send(page, box, ML_MSG);
    expect(log.translate).toHaveLength(1);
    expect(log.writes).toEqual([]);
  });

  const FAILURES = {
    fallback: () => ({ status: 200, json: { ok: false, fallback: true, reason: 'TIMEOUT', flags: [] } }),
    401: () => ({ status: 401, json: { message: 'Unauthorized' } }),
    403: () => ({ status: 403, json: { message: 'Forbidden' } }),
    429: () => ({ status: 429, json: { ok: false, fallback: true, reason: 'RATE_LIMITED' } }),
    500: () => ({ status: 500, json: { message: 'boom' } }),
    timeout: () => 'hang',
  };

  for (const [mode, fail] of Object.entries(FAILURES)) {
    test(`"out" ${mode}: the reply shows in English with the note, and the patient stays logged in`, async ({ page, baseURL }) => {
      const ok = translated();
      const { log, box } = await openChat(page, baseURL, { translate: (b) => (b.direction === 'out' ? fail(b) : ok(b)) });
      await send(page, box, ML_MSG);

      expect(outs(log)).toHaveLength(1);
      await expect(replyBubble(page, REPLY)).toBeVisible();
      await expect(page.getByText(LABELS.ml.couldNotTranslate, { exact: true })).toBeVisible();
      await expectStillLoggedIn(page);
      expect(log.writes).toEqual([]);
    });

    test(`"in" ${mode}: the original goes as typed, the reply is English, the patient stays logged in`, async ({ page, baseURL }) => {
      const { log, box } = await openChat(page, baseURL, { translate: fail });
      await send(page, box, ML_MSG);

      expect(ins(log)).toHaveLength(1);
      expect(outs(log)).toEqual([]);
      expect(lastUserText(log.chat[0])).toBe(ML_MSG);
      await expect(replyBubble(page, REPLY)).toBeVisible();
      await expect(page.locator('.chat-translation')).toHaveCount(0);
      await expectStillLoggedIn(page);
      expect(log.writes).toEqual([]);
    });
  }

  test('a real expired session is still caught by the chat request itself', async ({ page, baseURL }) => {
    const { log, box } = await openChat(page, baseURL, { turns: () => [401] });
    await box.fill(ML_MSG);
    await box.press('Enter');

    await expect.poll(() => log.chat.length).toBe(1);
    expect(ins(log)).toHaveLength(1);
    await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
    expect(await page.evaluate(() => localStorage.getItem('previu_token'))).toBeNull();
    expect(log.writes).toEqual([]);
  });

  test('tool turn: the card and the tool call stay untranslated; only the narration bubbles are translated', async ({ page, baseURL }) => {
    const { log, box, patient } = await openChat(page, baseURL, {
      turns: (patientId) => [toolTurn(NARRATION, patientId), textTurn(AFTER_TOOL)],
    });
    await send(page, box, ML_MSG);

    expect(outs(log).map(t => t.text)).toEqual([NARRATION, AFTER_TOOL]);
    const sentForTranslation = JSON.stringify(log.translate);
    for (const never of ['show_marker_trend', 'toolu_1', patient.id, '2026-09-01', '142']) {
      expect(sentForTranslation).not.toContain(never);
    }

    await expect(replyBubble(page, OUT[NARRATION].ml)).toBeVisible();
    await expect(replyBubble(page, OUT[AFTER_TOOL].ml)).toBeVisible();
    await expect(page.getByText(MARKER).first()).toBeVisible(); // the trend card, in English
    await expect(page.getByRole('button', { name: LABELS.ml.seeEnglish })).toHaveCount(2);

    // The tool round-trip went to Ask Previu untouched, narration in English.
    expect(log.chat).toHaveLength(2);
    const second = log.chat[1].messages;
    const toolUse = second.flatMap(m => (Array.isArray(m.content) ? m.content : [])).find(c => c.type === 'tool_use');
    expect(toolUse).toMatchObject({ name: 'show_marker_trend', input: TOOL_INPUT(patient.id) });
    expect(JSON.stringify(second)).toContain(NARRATION);
    expect(JSON.stringify(second)).not.toMatch(/[ഀ-ൿऀ-ॿ]/);
    expect(log.writes).toEqual([]);
  });

  for (const theme of ['LIGHT', 'DARK']) {
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      test(`no horizontal overflow, ${theme.toLowerCase()} ${width}`, async ({ page, baseURL }, testInfo) => {
        const { log, box } = await openChat(page, baseURL, { theme, width, height, translate: translated(['NUMBER missing 5']) });
        await send(page, box, ML_MSG);
        await page.getByRole('button', { name: LABELS.ml.seeUnderstood }).click();
        await expect(replyBubble(page, OUT[REPLY].ml)).toBeVisible();
        await expect(page.getByText(REPLY, { exact: true })).toBeVisible();

        await noHorizontalOverflow(page);
        await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
        await page.waitForTimeout(400);
        await page.screenshot({ path: shotPath(testInfo, `malayalam-${theme.toLowerCase()}-${width}.png`), animations: 'disabled', caret: 'hide' });
        expect(log.writes).toEqual([]);
      });
    }
  }
});
