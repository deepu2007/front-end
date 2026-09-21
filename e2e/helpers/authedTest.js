// e2e/helpers/authedTest.js
//
// A `test` whose `storageState` fixture is resolved lazily, at fixture-setup
// time — which happens after the portal's *.setup.js dependency project has
// already run (playwright.config.js's `dependencies: ['setup-<portal>']`).
//
// The plain project-level `use: { storageState: 'e2e/.auth/<portal>.json' }`
// in playwright.config.js reads that path eagerly when building the
// browser context, and throws ENOENT if the file is missing — which it
// always is when the *.setup.js project was SKIPPED rather than run (no
// credentials configured for that portal), since a skip never writes the
// session file. That crash happened on every navigator-authed/
// subscriber-authed run once patient-authed's own module-scope skip check
// was fixed to actually run its test — nothing was left to stop Playwright
// from trying to load a storageState file that a skipped setup never wrote.
//
// Falling back to `undefined` (no stored state, a fresh context) instead of
// letting the fixture throw means the test body's own `test.skip(...)` gets
// a chance to run and skip cleanly, rather than the whole test erroring out
// on fixture setup before it ever starts.
const base = require('@playwright/test');
const { authFilePath, hasSavedSession } = require('./authFile');

function authedTest(portal) {
  return base.test.extend({
    storageState: async ({}, use) => {
      await use(hasSavedSession(portal) ? authFilePath(portal) : undefined);
    },
  });
}

module.exports = { authedTest };
