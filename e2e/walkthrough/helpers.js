// e2e/walkthrough/helpers.js
//
// Shared by the walkthrough specs. `shoot` draws the deck's red numbered
// call-outs over the live page, then saves a PNG named after the deck's slide
// image (for example 04a_today.png), so a captured file can replace the
// simulated-backend one with the same name.
//
// A screen the account has no data for (no appointment, no pending report)
// is skipped with the reason, never failed: the walkthrough captures what the
// QA data supports and says what it could not.

const fs = require('fs');
const path = require('path');
const { authedTest } = require('../helpers/authedTest');
const { hasSavedSession } = require('../helpers/authFile');

const OUT = path.join(__dirname, 'screenshots');

async function annotate(page, marks) {
  const boxes = [];
  const vp = page.viewportSize();
  for (const m of marks) {
    const loc = typeof m.at === 'string' ? page.locator(m.at).first() : m.at;
    // A short timeout: boundingBox() otherwise waits for the element until the whole
    // test times out, so one missing call-out target would lose the screenshot.
    let b = await loc.boundingBox({ timeout: 3000 }).catch(() => null);
    if (b && !m.noScroll && (b.y < 0 || b.y + b.height > vp.height)) {
      await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
      b = await loc.boundingBox({ timeout: 3000 }).catch(() => null);
    }
    if (!b) { console.log(`  note: call-out ${m.n} not found, left out`); continue; }
    boxes.push({ n: m.n, b, pad: m.pad ?? 4 });
  }
  await page.evaluate((list) => {
    document.querySelectorAll('.__ann').forEach(e => e.remove());
    for (const { n, b, pad } of list) {
      const o = document.createElement('div'); o.className = '__ann';
      Object.assign(o.style, { position: 'fixed', left: (b.x - pad) + 'px', top: (b.y - pad) + 'px', width: (b.width + pad * 2) + 'px', height: (b.height + pad * 2) + 'px',
        border: '3px solid #E11D48', borderRadius: '12px', zIndex: 99998, pointerEvents: 'none', boxShadow: '0 0 0 2px rgba(255,255,255,.85)' });
      document.body.appendChild(o);
      const c = document.createElement('div'); c.className = '__ann'; c.textContent = n;
      Object.assign(c.style, { position: 'fixed', left: Math.max(4, b.x - 12) + 'px', top: Math.max(4, b.y - 12) + 'px', width: '28px', height: '28px', borderRadius: '50%',
        background: '#E11D48', color: '#fff', font: '700 15px sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 99999,
        border: '2px solid #fff', boxShadow: '0 2px 6px rgba(0,0,0,.35)', pointerEvents: 'none' });
      document.body.appendChild(c);
    }
  }, boxes);
}

/** Save `name.png` (with optional numbered call-outs) and record it in the run's manifest. */
async function shoot(page, name, marks = [], settleMs = 900) {
  await page.waitForTimeout(settleMs);
  if (marks.length) await annotate(page, marks);
  fs.mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await page.evaluate(() => document.querySelectorAll('.__ann').forEach(e => e.remove()));
  console.log(`  captured ${name}`);
}

/** Skip this screen (with the reason in the report) unless `locator` shows up. */
async function requireVisible(test, locator, reason, timeout = 15000) {
  const ok = await locator.first().waitFor({ state: 'visible', timeout }).then(() => true, () => false);
  if (!ok) await recordSkip(locator.page(), reason);
  test.skip(!ok, reason);
}

/** Leave the reason, the URL and a picture of the page in the artifact, so a skipped screen can be diagnosed. */
async function recordSkip(page, reason) {
  try {
    fs.mkdirSync(path.join(OUT, '_skipped'), { recursive: true });
    const slug = reason.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 60);
    await page.screenshot({ path: path.join(OUT, '_skipped', `${slug}.png`) });
    fs.appendFileSync(path.join(OUT, '_skipped.txt'), `${reason}\n  at ${page.url()}\n`);
  } catch { /* diagnostics must never fail a test */ }
}

/** A `test` that reuses a portal's saved session and skips cleanly without one. */
function portalTest(portal, envHint) {
  const test = authedTest(portal);
  test.beforeEach(() => {
    test.skip(!hasSavedSession(portal), `No saved ${portal} session. Set ${envHint}.`);
  });
  return test;
}

module.exports = { shoot, requireVisible, portalTest, OUT };
