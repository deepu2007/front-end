// tests/suite/tc176-wallet-refund.js
// TC-176–TC-186  Wallet refund — navigator wallet-only bookings, automatic
// appointment/lab-order refund-on-cancel, and the manual Group C refund-request flow.
//
// TC-176  Insufficient balance blocks navigator appointment booking — zero debit occurs
// TC-177  PATIENT JWT rejected (403) on DELETE /labtest/orders/{id}/cancel
// TC-178  PATIENT JWT rejected (403) on POST /lab-test-orders/refund-request
// TC-179  PATIENT JWT rejected (403) on PUT /lab-test-orders/{id}
// TC-180  Navigator books an appointment for a funded patient — wallet is debited
// TC-181  Cancelling that appointment refunds exactly the debited amount
// TC-182  Cancelling the same appointment again is a no-op (idempotency)
// TC-183  Manual refund-request (Group C) credits exactly the requested wallet amount
// TC-184  Lab order cancellation — Thyrocare cancel + wallet refund (needs a real sandbox order)
// TC-185  Cancelling a garbage/invalid Thyrocare order id fails closed (not 204)
// TC-186  Wallet ledger integrity — stored balance equals sum of its own transaction history
//
// Prerequisites:
//   - auth suite (TC-01) must run first — populates state.jwt. That JWT must have
//     ADMIN or HEALTH_NAVIGATOR role for TC-176/180-186 to run (not soft-skipped —
//     these hard-assert the role, since a DOCTOR-only JWT can't book/cancel/refund
//     at all and silently soft-skipping the whole suite would hide real regressions).
//   - Additional required env vars beyond lib.js's own (PREVIU_API_URL/DOCTOR_EMAIL/
//     DOCTOR_PASSWORD) — checked at the top of run(); the whole suite soft-skips
//     with a clear reason if any are missing, rather than throwing (a missing
//     wallet-specific var must not abort other suites sharing this same process):
//       TEST_PATIENT_ZERO_BAL   patient UUID with ₹0 wallet balance right now
//       TEST_PATIENT_FUNDED     patient UUID with >= ₹1000 wallet balance right now
//       TEST_DOCTOR_ID          any active doctor UUID
//   - Optional — TC-177/178/179 soft-skip individually if not set:
//       PATIENT_JWT             a JWT for a logged-in patient (any patient)
//   - Optional — TC-184 soft-skips if not set (needs a REAL cancellable Thyrocare
//     sandbox order; there's no way to fabricate one from this side):
//       THYROCARE_TEST_ORDER_ID
//       THYROCARE_TEST_ORDER_PATIENT_ID

import { test, skip, api, assert, state } from '../lib.js';

const TEST_PATIENT_ZERO_BAL = process.env.TEST_PATIENT_ZERO_BAL;
const TEST_PATIENT_FUNDED = process.env.TEST_PATIENT_FUNDED;
const TEST_DOCTOR_ID = process.env.TEST_DOCTOR_ID;
const TEST_APPOINTMENT_TYPE = process.env.TEST_APPOINTMENT_TYPE || 'CONSULTATION';
const PATIENT_JWT = process.env.PATIENT_JWT;
const THYROCARE_TEST_ORDER_ID = process.env.THYROCARE_TEST_ORDER_ID;
const THYROCARE_TEST_ORDER_PATIENT_ID = process.env.THYROCARE_TEST_ORDER_PATIENT_ID;

async function walletBalance(patientId) {
  const { status, data } = await api('GET', `/wallet/${patientId}/balance`, null, state.jwt);
  assert(status === 200, `Balance fetch returned HTTP ${status}`);
  return data.balanceMinorUnits;
}

function tomorrowISO() {
  return new Date(Date.now() + 86400000).toISOString().slice(0, 10);
}

export async function run() {
  console.log('\n\x1b[2mWallet refund — navigator bookings, refund-on-cancel, Group C\x1b[0m');

  const missingEnv = ['TEST_PATIENT_ZERO_BAL', 'TEST_PATIENT_FUNDED', 'TEST_DOCTOR_ID']
    .filter(name => !process.env[name]);
  if (missingEnv.length > 0) {
    skip('TC-176–186', 'Wallet refund suite', `missing env vars: ${missingEnv.join(', ')}`);
    return;
  }

  let appointmentId;
  let balanceBeforeBooking;

  await test('TC-176', 'Insufficient balance blocks navigator appointment booking, zero debit', async () => {
    const before = await walletBalance(TEST_PATIENT_ZERO_BAL);
    assert(before === 0, 'TEST_PATIENT_ZERO_BAL must actually have a ₹0 balance before this test runs');

    const { status, data } = await api('POST', '/appointments/navigator/book', {
      patientId: TEST_PATIENT_ZERO_BAL,
      doctorId: TEST_DOCTOR_ID,
      appointmentDate: tomorrowISO(),
      appointmentTime: '10:00',
      appointmentType: TEST_APPOINTMENT_TYPE,
    }, state.jwt);

    assert(status === 400, `Expected 400, got ${status}`);
    assert(/insufficient/i.test(data?.message || ''), `Expected an insufficient-balance message, got: ${data?.message}`);

    const after = await walletBalance(TEST_PATIENT_ZERO_BAL);
    assert(after === before, 'A rejected booking must never debit the wallet');
  });

  if (!PATIENT_JWT) {
    skip('TC-177', 'PATIENT rejected on lab order cancel', 'PATIENT_JWT not set');
    skip('TC-178', 'PATIENT rejected on refund-request', 'PATIENT_JWT not set');
    skip('TC-179', 'PATIENT rejected on PUT lab-test-orders', 'PATIENT_JWT not set');
  } else {
    await test('TC-177', 'PATIENT JWT rejected (403) on lab order cancel', async () => {
      const { status } = await api('DELETE', '/labtest/orders/SOME-ORDER-ID/cancel', null, PATIENT_JWT);
      assert(status === 403, `Expected 403, got ${status} — navigator-only rule may be missing`);
    });

    await test('TC-178', 'PATIENT JWT rejected (403) on refund-request', async () => {
      const { status } = await api('POST', '/lab-test-orders/refund-request', {
        patientId: TEST_PATIENT_ZERO_BAL, walletRefundAmountMinorUnits: 100, amount: 1, reason: 'test',
      }, PATIENT_JWT);
      assert(status === 403, `Expected 403, got ${status} — navigator-only rule may be missing`);
    });

    await test('TC-179', 'PATIENT JWT rejected (403) on PUT lab-test-orders/{id}', async () => {
      const { status } = await api(
        'PUT', '/lab-test-orders/00000000-0000-0000-0000-000000000000', {}, PATIENT_JWT
      );
      assert(status === 403, `Expected 403, got ${status} — navigator-only rule may be missing`);
    });
  }

  await test('TC-180', 'Navigator books an appointment for a funded patient — wallet is debited', async () => {
    balanceBeforeBooking = await walletBalance(TEST_PATIENT_FUNDED);
    assert(balanceBeforeBooking >= 25000, 'TEST_PATIENT_FUNDED needs at least ₹250 balance for this test');

    const { status, data } = await api('POST', '/appointments/navigator/book', {
      patientId: TEST_PATIENT_FUNDED,
      doctorId: TEST_DOCTOR_ID,
      appointmentDate: tomorrowISO(),
      appointmentTime: '11:00',
      appointmentType: TEST_APPOINTMENT_TYPE,
    }, state.jwt);

    assert(status === 201, `Booking failed: HTTP ${status} ${JSON.stringify(data)}`);
    assert(data?.id, 'Response did not include an appointment id');
    appointmentId = data.id;

    const after = await walletBalance(TEST_PATIENT_FUNDED);
    assert(after < balanceBeforeBooking, 'Wallet balance should have decreased after booking');
  });

  await test('TC-181', 'Cancelling that appointment refunds exactly the debited amount', async () => {
    assert(appointmentId, 'TC-180 must pass first to produce an appointmentId');

    const { status } = await api('DELETE', `/appointments/${appointmentId}`, null, state.jwt);
    assert([200, 204].includes(status), `Cancel failed: HTTP ${status}`);

    const after = await walletBalance(TEST_PATIENT_FUNDED);
    assert(after === balanceBeforeBooking,
      `Balance after cancelling (${after}) should exactly match balance before booking (${balanceBeforeBooking})`);
  });

  await test('TC-182', 'Cancelling the same appointment again is a no-op (idempotency)', async () => {
    const before = await walletBalance(TEST_PATIENT_FUNDED);
    const { status } = await api('DELETE', `/appointments/${appointmentId}`, null, state.jwt);
    assert([200, 204].includes(status), 'Second cancel call should not error');

    const after = await walletBalance(TEST_PATIENT_FUNDED);
    assert(after === before, 'A second cancel must NOT credit the wallet again');
  });

  await test('TC-183', 'Manual refund-request (Group C) credits exactly the requested wallet amount', async () => {
    const before = await walletBalance(TEST_PATIENT_FUNDED);
    const refundMinorUnits = 50000; // ₹500

    const { status, data } = await api('POST', '/lab-test-orders/refund-request', {
      patientId: TEST_PATIENT_FUNDED,
      walletRefundAmountMinorUnits: refundMinorUnits,
      amount: 500,
      currency: 'INR',
      reason: 'Integration test — TC-183 Group C wallet refund',
    }, state.jwt);

    assert(status === 201, `Refund request failed: HTTP ${status} ${JSON.stringify(data)}`);
    assert(/wallet/i.test(data?.message || ''), `Expected a wallet-credit message, got: ${data?.message}`);

    const after = await walletBalance(TEST_PATIENT_FUNDED);
    assert(after === before + refundMinorUnits,
      `Expected balance ${before + refundMinorUnits}, got ${after}`);
  });

  if (!THYROCARE_TEST_ORDER_ID) {
    skip('TC-184', 'Lab order cancel — Thyrocare + wallet refund', 'THYROCARE_TEST_ORDER_ID not set — needs a real cancellable sandbox order');
  } else {
    await test('TC-184', 'Navigator cancels a wallet-paid lab order — Thyrocare cancel + wallet refund', async () => {
      assert(THYROCARE_TEST_ORDER_PATIENT_ID, 'THYROCARE_TEST_ORDER_PATIENT_ID must be set alongside THYROCARE_TEST_ORDER_ID');
      const before = await walletBalance(THYROCARE_TEST_ORDER_PATIENT_ID);

      const { status } = await api('DELETE', `/labtest/orders/${THYROCARE_TEST_ORDER_ID}/cancel`, null, state.jwt);
      assert(status === 204, `Cancel failed: HTTP ${status}`);

      const after = await walletBalance(THYROCARE_TEST_ORDER_PATIENT_ID);
      assert(after > before, 'Wallet balance should have increased after a wallet-paid order was cancelled');
    });
  }

  await test('TC-185', 'Cancelling a garbage Thyrocare order id fails closed (not 204)', async () => {
    const { status } = await api('DELETE', '/labtest/orders/NOT-A-REAL-ORDER-ID/cancel', null, state.jwt);
    assert(status !== 204, 'A garbage order id must not report success');
  });

  await test('TC-186', 'Wallet ledger integrity — balance equals sum of its own transaction history', async () => {
    const { status: balStatus, data: balData } = await api(
      'GET', `/wallet/${TEST_PATIENT_FUNDED}/balance`, null, state.jwt
    );
    assert(balStatus === 200, `Balance fetch HTTP ${balStatus}`);

    const { status: txnStatus, data: txnData } = await api(
      'GET', `/wallet/${TEST_PATIENT_FUNDED}/transactions?size=100`, null, state.jwt
    );
    assert(txnStatus === 200, `Transactions fetch HTTP ${txnStatus}`);

    const computed = (txnData.transactions || []).reduce((sum, t) => {
      const isCredit = t.type.startsWith('CREDIT');
      return sum + (isCredit ? t.amountMinorUnits : -t.amountMinorUnits);
    }, 0);

    // NOTE: only exact if size=100 covers this patient's FULL history — bump
    // the size param for a patient with heavier transaction volume.
    assert(computed === balData.balanceMinorUnits,
      `Ledger sum (${computed}) does not match stored balance (${balData.balanceMinorUnits})`);
  });
}
