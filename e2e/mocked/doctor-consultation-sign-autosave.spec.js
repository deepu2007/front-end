// Regression for the flaky "Sign & complete" clicks: the header button used to be disabled while an autosave was in
// flight, so a click that straddled the autosave starting (mouse down on an enabled button, autosave begins, mouse up on a
// now-disabled one) produced no click at all: no toast, no dialog. Found from a Playwright trace (see the PR notes).
// Saves are now serialised and the button stays enabled.
const { test, expect } = require('./test');
const { openConsult, L, visitPuts } = require('./consult-helpers');

test.use({ role: 'DOCTOR' });

const PUT_VISIT = /^\/doctor\/visits\/[^/]+$/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Slow every visit PUT (so "Saving…" lasts) and record how many ran at once. */
function slowAutosave(api, ms = 900) {
  const stats = { inflight: 0, max: 0, starts: [], ends: [] };
  api.override('PUT', PUT_VISIT, async () => {
    stats.inflight += 1; stats.max = Math.max(stats.max, stats.inflight); stats.starts.push(Date.now());
    await sleep(ms);
    stats.inflight -= 1; stats.ends.push(Date.now());
    return undefined; // fall through to the stateful handler
  });
  return stats;
}

test('Sign & complete stays enabled while the draft is being saved', async ({ page, api }) => {
  slowAutosave(api);
  await openConsult(page, api);
  await L.dx(page).fill('Viral fever');
  await expect(L.save(page)).toHaveText('Saving…'); // the autosave timer fired and the PUT is in flight
  await expect(L.signHeader(page)).toBeEnabled();
});

test('a click that starts before the autosave and ends during it still opens the confirmation (not swallowed)', async ({ page, api }) => {
  slowAutosave(api);
  await openConsult(page, api);
  await L.dx(page).fill('Viral fever');
  await expect(L.save(page)).toHaveText('Unsaved changes');
  const b = await L.signHeader(page).boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect(L.save(page)).toHaveText('Saving…'); // the autosave begins while the button is held down
  await page.mouse.up();
  await expect(L.signDialog(page)).toBeVisible();
});

test('signing while an autosave is running waits for it: PUTs never overlap and the signed text is the newest', async ({ page, api }) => {
  const stats = slowAutosave(api, 700);
  await openConsult(page, api);
  await L.dx(page).fill('Viral fever');
  await expect(L.save(page)).toHaveText('Saving…');
  await L.dx(page).fill('Viral fever with cough'); // typed while the first save is still in flight
  await L.signHeader(page).click();
  await expect(L.signDialog(page)).toBeVisible();
  await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
  expect(stats.max, 'at most one visit PUT at a time').toBe(1);
  const visit = Object.values(api.state.visits)[0];
  expect(visit.status).toBe('SIGNED');
  expect(visit.diagnosisText).toBe('Viral fever with cough');
  expect(visitPuts(api).at(-1).body.diagnosisText).toBe('Viral fever with cough');
  const sign = api.callsTo('POST', /^\/doctor\/visits\/[^/]+\/sign$/)[0];
  expect(sign.at, 'signed only after the last save finished').toBeGreaterThanOrEqual(Math.max(...stats.ends));
});

test('signing right after the autosave finished sends no redundant PUT', async ({ page, api }) => {
  await openConsult(page, api);
  await L.dx(page).fill('Viral fever');
  await expect.poll(() => visitPuts(api).length).toBeGreaterThan(0); // the autosave ran
  await expect(L.save(page)).toContainText('Saved');
  const before = visitPuts(api).length;
  await L.signHeader(page).click();
  await L.signDialog(page).getByRole('button', { name: 'Sign & complete' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Visit signed and completed' })).toBeVisible();
  expect(visitPuts(api).length).toBe(before);
});
