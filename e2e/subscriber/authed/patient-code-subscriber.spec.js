// e2e/subscriber/authed/patient-code-subscriber.spec.js
//
// Subscriber portal: each beneficiary card on My Family
// (SubscriberDashboardPage) shows that family member's patient code —
// PRV-TEST01 — next to the risk badge and Previu Age; a beneficiary with no
// code shows none, and nothing built from the patient's id.
//
// Not covered here: the code in the enrol result (SubscriberAddBeneficiaryPage's
// success toast). Enrolling is a POST, and these specs abort every write.
//
// The subscriber portal has no dark theme (SubscriberLayout sets none), so the
// overflow checks run light only.
//
// Stubs and checks: e2e/helpers/patientCodeStubs.js. Every GET is stubbed and
// every write is aborted and asserted absent. Skips without a saved
// subscriber session.
const { expect } = require('@playwright/test');
const { authedTest } = require('../../helpers/authedTest');
const {
  CODE, BENEFICIARIES, PHONE, DESKTOP,
  adoptSavedSession, skipWithoutSession, stubApi,
  settle, expectNoBuiltIds, expectNoOverflow, open,
} = require('../../helpers/patientCodeStubs');

const test = authedTest('subscriber');

let writes;
test.beforeEach(async ({ page }) => {
  skipWithoutSession(test, 'subscriber');
  await adoptSavedSession(page, 'subscriber');
});
test.afterEach(() => {
  if (writes) expect(writes, 'no write was attempted').toEqual([]);
  writes = undefined;
});

const stub = page => stubApi(page, [
  [/^\/subscribers\/[^/]+\/beneficiaries$/, () => BENEFICIARIES],
]);

const card = (page, b) => page.locator('.card', { hasText: `${b.firstName} ${b.lastName}` });

async function openDashboard(page) {
  await open(test, page, '/subscriber/dashboard', 'subscriber');
  await expect(card(page, BENEFICIARIES[1])).toBeVisible({ timeout: 20_000 });
  await settle(page);
}

test.describe('Patient code — subscriber portal', () => {
  test('each beneficiary card shows its patientCode; one without a code shows none', async ({ page }) => {
    writes = await stub(page);
    await page.setViewportSize(DESKTOP);
    await openDashboard(page);
    await expect(card(page, BENEFICIARIES[0]).getByTestId('beneficiary-code')).toHaveText(CODE);
    await expect(card(page, BENEFICIARIES[1]).getByTestId('beneficiary-code')).toHaveCount(0);
    await expectNoBuiltIds(page);
  });

  for (const [label, viewport] of [['1280px', DESKTOP], ['390px', PHONE]]) {
    test(`no horizontal overflow — ${label}`, async ({ page }) => {
      writes = await stub(page);
      await page.setViewportSize(viewport);
      await openDashboard(page);
      await expect(card(page, BENEFICIARIES[0]).getByTestId('beneficiary-code')).toBeVisible();
      await expectNoOverflow(page);
      await expectNoBuiltIds(page);
    });
  }
});
