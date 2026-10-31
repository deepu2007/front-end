// e2e/mocked/test.js
//
// `test` for the mocked suite: gives each test an authenticated page wired to
// the stateful mock backend, and fails it if the app made an API call no
// handler claims. Options (override per describe with test.use):
//   role  — 'HEALTH_NAVIGATOR' | 'DOCTOR' | 'PATIENT'
//   seed  — passed to installMockApi (queue, vitals, appointments, theme, …)

const base = require('@playwright/test');
const { installMockApi, seedSession } = require('./mockApi');

const test = base.test.extend({
  role: ['HEALTH_NAVIGATOR', { option: true }],
  seed: [{}, { option: true }],
  authed: [true, { option: true }],

  api: [async ({ page, context, role, seed, authed }, use) => {
    if (authed) await seedSession(context, role);
    const api = await installMockApi(page, { role, ...seed });
    await use(api);
    base.expect(api.unmocked, 'every API request must be mocked').toEqual([]);
  }, { auto: true }],
});

const SHOT_DIR = process.env.MOCKED_SHOT_DIR
  || '/tmp/claude-0/-home-user/9cc80a68-522f-5d0c-b73b-24c4e6036c5b/scratchpad/shots';

/**
 * Screenshot named <prefix>-<name>.png (default prefix qa) in SHOT_DIR (outside the repo). The portals scroll inside
 * their shell rather than the document, so the viewport is temporarily grown to the full
 * content height (capped) to capture the whole screen.
 */
async function shot(page, name, prefix = 'qa') {
  require('fs').mkdirSync(SHOT_DIR, { recursive: true });
  const vp = page.viewportSize();
  const h = await page.evaluate(() => {
    let max = document.documentElement.scrollHeight;
    document.querySelectorAll('*').forEach((e) => {
      const o = getComputedStyle(e).overflowY;
      if ((o === 'auto' || o === 'scroll') && e.scrollHeight > e.clientHeight + 20) max = Math.max(max, e.getBoundingClientRect().top + e.scrollHeight);
    });
    return Math.ceil(max);
  }).catch(() => vp.height);
  const grown = Math.min(Math.max(h, vp.height), 5000);
  if (grown !== vp.height) { await page.setViewportSize({ width: vp.width, height: grown }); await page.waitForTimeout(150); }
  await page.screenshot({ path: `${SHOT_DIR}/${prefix}-${name}.png` });
  if (grown !== vp.height) await page.setViewportSize(vp);
}

/** True when the page has no horizontal scroll (document wider than the viewport). */
async function noHorizontalScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1
    && document.body.scrollWidth <= document.documentElement.clientWidth + 1);
}

module.exports = { test, expect: base.expect, shot, noHorizontalScroll };
