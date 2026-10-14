// e2e/helpers/teamChatStubs.js
//
// page.route stubs for Team Chat (TeamInboxPage.jsx), shared by the
// navigator/admin and doctor specs. Everything the page reads to build its
// strip is stubbed, so the specs never depend on who exists in the
// environment, and nothing is written:
//
//   - GET  /conversations/team-directory  → the given directory (or a status)
//   - GET  /conversations                 → the given thread list
//   - POST /conversations (createOrGet)   → recorded and answered locally,
//                                            never sent to the backend
//   - GET  /conversations/{id}/messages   → [] (stub ids don't exist server-side;
//     and /stream                            a real 403 there would log the
//                                            session out)
//   - every other write to the API        → recorded and aborted
//
// Playwright tries the most recently registered matching route first, so the
// catch-all write blocker is registered before the specific stubs and they
// fall back to it only for what they don't handle.

const API = /\/api\//;
const DIRECTORY = /\/api\/conversations\/team-directory(\?|$)/;
const CONVERSATIONS = /\/api\/conversations(\?|$)/;
const MESSAGES = /\/api\/conversations\/[^/]+\/messages(\?|$)/;
const STREAM = /\/api\/conversations\/[^/]+\/stream(\?|$)/;

const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });

/**
 * @param page
 * @param {object} opts
 * @param {Array|number} opts.directory  directory items, or an HTTP status to answer with instead
 * @param {Array} opts.threads           GET /conversations response
 * @returns {{ createOrGet: Array<{conversationType, counterpartId}>, blockedWrites: string[] }}
 */
async function stubTeamChat(page, { directory, threads }) {
  const calls = { createOrGet: [], blockedWrites: [] };

  await page.route(API, (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fallback();
    calls.blockedWrites.push(`${req.method()} ${new URL(req.url()).pathname}`);
    return route.abort();
  });

  await page.route(DIRECTORY, (route) => (
    typeof directory === 'number'
      ? route.fulfill(json({ message: 'Not Found' }, directory))
      : route.fulfill(json(directory))
  ));

  await page.route(CONVERSATIONS, (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fulfill(json(threads));
    if (req.method() === 'POST') {
      const body = req.postDataJSON();
      calls.createOrGet.push(body);
      return route.fulfill(json({
        id: `e2e-created-${calls.createOrGet.length}`,
        conversationType: body.conversationType,
        counterpartId: body.counterpartId,
        unreadCount: 0,
        lastMessageAt: null,
        createdAt: new Date().toISOString(),
      }));
    }
    return route.fallback();
  });

  await page.route(MESSAGES, (route) => (
    route.request().method() === 'GET' ? route.fulfill(json([])) : route.fallback()
  ));
  await page.route(STREAM, (route) => route.fulfill({ status: 200, contentType: 'text/event-stream', body: '' }));

  return calls;
}

// A strip card's accessible name is "<full name>, <role label>[, N unread]".
function card(page, name) {
  return page.getByRole('button', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `) });
}

function filterTab(page, label) {
  return page.getByRole('button', { name: label, exact: true });
}

// The saved session lands on /login when it has expired; say so instead of
// failing on a missing strip.
async function skipIfLoggedOut(test, page) {
  await page.waitForLoadState('domcontentloaded');
  test.skip(/\/login/.test(page.url()), 'Saved session has expired — re-run the setup project');
}

module.exports = { stubTeamChat, card, filterTab, skipIfLoggedOut };
