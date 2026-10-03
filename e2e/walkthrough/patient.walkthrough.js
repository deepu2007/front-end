// e2e/walkthrough/patient.walkthrough.js
// Patient-portal screens in the walkthrough deck, captured on a phone-sized
// viewport. Read-only. Skipped without PATIENT_PHONE / PATIENT_PASSWORD.
const { shoot, requireVisible, portalTest } = require('./helpers');

const test = portalTest('patient', 'PATIENT_PHONE and PATIENT_PASSWORD');
// Independent tests: a screen that fails must not stop the ones after it.

async function open(page, path) {
  await page.goto(path);
  await page.waitForLoadState('networkidle').catch(() => {});
}

test('04a Today screen', async ({ page }) => {
  await open(page, '/patient/today');
  await requireVisible(test, page.locator('.app-shell, main').first(), 'Today did not load');
  await shoot(page, '04a_today', [], 1500);
});

test('04b Items that need attention', async ({ page }) => {
  await open(page, '/patient/today');
  const banner = page.getByRole('button', { name: /need(s)? attention|items?/i }).first();
  await requireVisible(test, banner, 'No attention banner on Today for this account');
  await banner.click();
  await shoot(page, '04b_today_attention', [{ n: 1, at: banner }]);
});

test('03a Results', async ({ page }) => {
  await open(page, '/patient/results');
  await requireVisible(test, page.getByText(/what this means|what to do next/i), 'No result for this account');
  await shoot(page, '03a_results', [], 1200);
});

test('40d Care plan', async ({ page }) => {
  await open(page, '/patient/care-plan');
  await requireVisible(test, page.locator('.page-shell').first(), 'Care plan did not load');
  await shoot(page, '40d_pat_careplan', [{ n: 1, at: page.getByText(/order these tests/i) }]);
});

test('30b My appointments', async ({ page }) => {
  await open(page, '/patient/appointments');
  await requireVisible(test, page.locator('.page-shell').first(), 'Appointments did not load');
  await shoot(page, '30b_pat_appts');
});

test('34 Lab test orders', async ({ page }) => {
  await open(page, '/patient/lab-tests');
  // An order is a card with role=button and an aria-label like "Panel name — status"
  // (PatientLabTestsPage OrderCard); the carousel's scroll arrows are plain buttons.
  const first = page.locator('[role="button"][aria-label*="—"]').first();
  await requireVisible(test, first, 'No lab-test orders for this account');
  await shoot(page, '34a_pat_lab_orders');
  // Open the order: the card handles click and Enter. The order id route is /patient/lab-tests/<id>
  // (not /order, which is the new-order form). Wait for the page itself, not for particular words.
  const onDetail = () => page.waitForURL(/\/patient\/lab-tests\/(?!order(\/|$))[^/?#]+$/, { timeout: 8000 }).then(() => true, () => false);
  await first.click();
  let opened = await onDetail();
  if (!opened) { await first.focus(); await page.keyboard.press('Enter'); opened = await onDetail(); }
  test.skip(!opened, `Clicking the order did not open its detail page (still on ${page.url()})`);
  await requireVisible(test, page.getByRole('heading', { level: 1 }), 'Order detail did not load');
  await shoot(page, '34b_pat_lab_detail', [], 1500);
});

test('60a Documents', async ({ page }) => {
  await open(page, '/patient/records');
  await requireVisible(test, page.locator('.page-shell').first(), 'Records did not load');
  await shoot(page, '60a_pat_documents_tab');
});

test('05 Ask Previu (empty chat)', async ({ page }) => {
  await open(page, '/patient/chat');
  await requireVisible(test, page.locator('textarea, input[type=text]').first(), 'Chat did not load');
  await shoot(page, '05a_ask_empty');
});
