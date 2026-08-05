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
//   - auth suite (TC-01) must run first — populates state.jwt.
//   - TEST_PATIENT_ZERO_BAL / TEST_PATIENT_FUNDED / TEST_DOCTOR_ID are honored
//     if set (e.g. to point at real, known-state data), but this suite
//     self-provisions all three by default so it can run in any environment
//     without manual fixture setup:
//       - a brand-new patient starts at ₹0 by construction — no wallet row
//         exists until the first credit (WalletService.getBalance), so a
//         freshly-registered throwaway patient IS the zero-balance fixture.
//       - funding one just needs the same Group C manual-refund endpoint
//         TC-183 already exercises (POST /lab-test-orders/refund-request).
//       - a doctor id comes from GET /doctors (any active doctor works).
//     Funding a wallet requires ADMIN/HEALTH_NAVIGATOR (refund-request is
//     staff-only) — see staffJwtFor in lib.js for the DOCTOR_EMAIL fallback
//     (optional NAVIGATOR_EMAIL/NAVIGATOR_PASSWORD). Without a resolvable
//     staff JWT, provisioning can't happen and the whole suite soft-skips.
//   - Optional — TC-177/178/179 soft-skip individually if not set:
//       PATIENT_JWT             a JWT for a logged-in patient (any patient)
//   - Optional — TC-184 soft-skips if not set (needs a REAL cancellable Thyrocare
//     sandbox order; there's no way to fabricate one from this side):
//       THYROCARE_TEST_ORDER_ID
//       THYROCARE_TEST_ORDER_PATIENT_ID

import { test, skip, api, assert, staffJwtFor } from '../lib.js';

const TEST_APPOINTMENT_TYPE = process.env.TEST_APPOINTMENT_TYPE || 'CONSULTATION';
const PATIENT_JWT = process.env.PATIENT_JWT;
const THYROCARE_TEST_ORDER_ID = process.env.THYROCARE_TEST_ORDER_ID;
const THYROCARE_TEST_ORDER_PATIENT_ID = process.env.THYROCARE_TEST_ORDER_PATIENT_ID;

function uniqueEmail(prefix) {
  return `${prefix}+${Date.now()}.${Math.floor(Math.random() * 10000)}@test.previu.health`;
}
function uniquePhone() {
  // 10-digit Indian mobile, starts 6-9, last 8 digits randomized enough to
  // avoid collision across parallel/nearby test runs.
  return '9' + String(Date.now()).slice(-9);
}

async function walletBalance(jwt, patientId) {
  const { status, data } = await api('GET', `/wallet/${patientId}/balance`, null, jwt);
  assert(status === 200, `Balance fetch returned HTTP ${status}`);
  return data.balanceMinorUnits;
}

function tomorrowISO() {
  return new Date(Date.now() + 86400000).toISOString().slice(0, 10);
}

async function registerThrowawayPatient(jwt, label) {
  const { status, data } = await api('POST', '/patients', {
    firstName: 'WalletTest', lastName: label,
    email: uniqueEmail(`wallet-${label.toLowerCase()}`),
    phone: uniquePhone(), gender: 'OTHER', dateOfBirth: '1990-01-01',
  }, jwt);
  if ((status !== 200 && status !== 201) || !data?.id) return null;
  return data.id;
}

export async function run() {
  console.log('\n\x1b[2mWallet refund — navigator bookings, refund-on-cancel, Group C\x1b[0m');

  const jwt = await staffJwtFor('DOCTOR_EMAIL is a DOCTOR-role account — needed to fund a test wallet');
  if (!jwt) {
    skip('TC-176–186', 'Wallet refund suite', 'no ADMIN/HEALTH_NAVIGATOR JWT available to provision fixtures');
    return;
  }

  let doctorId = process.env.TEST_DOCTOR_ID;
  if (!doctorId) {
    const { status, data } = await api('GET', '/doctors', null, jwt);
    if (status === 200 && Array.isArray(data) && data.length > 0) doctorId = data[0].id;
  }

  let zeroBalPatientId = process.env.TEST_PATIENT_ZERO_BAL;
  if (!zeroBalPatientId) {
    zeroBalPatientId = await registerThrowawayPatient(jwt, 'ZeroBal');
  }

  let fundedPatientId = process.env.TEST_PATIENT_FUNDED;
  if (!fundedPatientId) {
    const candidateId = await registerThrowawayPatient(jwt, 'Funded');
    if (candidateId) {
      const refundRes = await api('POST', '/lab-test-orders/refund-request', {
        patientId: candidateId, walletRefundAmountMinorUnits: 100000, amount: 1000,
        currency: 'INR', reason: 'Integration test fixture — wallet-refund suite',
      }, jwt);
      if (refundRes.status === 201) fundedPatientId = candidateId;
    }
  }

  if (!doctorId || !zeroBalPatientId || !fundedPatientId) {
    const missing = [];
    if (!doctorId) missing.push('no doctor found via GET /doctors, and TEST_DOCTOR_ID not set');
    if (!zeroBalPatientId) missing.push('could not provision a throwaway patient, and TEST_PATIENT_ZERO_BAL not set');
    if (!fundedPatientId) missing.push('could not fund a throwaway patient, and TEST_PATIENT_FUNDED not set');
    skip('TC-176–186', 'Wallet refund suite', missing.join('; '));
    return;
  }

  let appointmentId;
  let balanceBeforeBooking;

  await test('TC-176', 'Insufficient balance blocks navigator appointment booking, zero debit', async () => {
    const before = await walletBalance(jwt, zeroBalPatientId);
    assert(before === 0, 'zero-balance test patient must actually have a ₹0 balance before this test runs');

    const { status, data } = await api('POST', '/appointments/navigator/book', {
      patientId: zeroBalPatientId,
      doctorId,
      appointmentDate: tomorrowISO(),
      appointmentTime: '10:00',
      appointmentType: TEST_APPOINTMENT_TYPE,
    }, jwt);

    assert(status === 400, `Expected 400, got ${status}`);
    assert(/insufficient/i.test(data?.message || ''), `Expected an insufficient-balance message, got: ${data?.message}`);

    const after = await walletBalance(jwt, zeroBalPatientId);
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
        patientId: zeroBalPatientId, walletRefundAmountMinorUnits: 100, amount: 1, reason: 'test',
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
    balanceBeforeBooking = await walletBalance(jwt, fundedPatientId);
    assert(balanceBeforeBooking >= 25000, 'funded test patient needs at least ₹250 balance for this test');

    const { status, data } = await api('POST', '/appointments/navigator/book', {
      patientId: fundedPatientId,
      doctorId,
      appointmentDate: tomorrowISO(),
      appointmentTime: '11:00',
      appointmentType: TEST_APPOINTMENT_TYPE,
    }, jwt);

    assert(status === 201, `Booking failed: HTTP ${status} ${JSON.stringify(data)}`);
    assert(data?.id, 'Response did not include an appointment id');
    appointmentId = data.id;

    const after = await walletBalance(jwt, fundedPatientId);
    assert(after < balanceBeforeBooking, 'Wallet balance should have decreased after booking');
  });

  await test('TC-181', 'Cancelling that appointment refunds exactly the debited amount', async () => {
    assert(appointmentId, 'TC-180 must pass first to produce an appointmentId');

    const { status } = await api('DELETE', `/appointments/${appointmentId}`, null, jwt);
    assert([200, 204].includes(status), `Cancel failed: HTTP ${status}`);

    const after = await walletBalance(jwt, fundedPatientId);
    assert(after === balanceBeforeBooking,
      `Balance after cancelling (${after}) should exactly match balance before booking (${balanceBeforeBooking})`);
  });

  await test('TC-182', 'Cancelling the same appointment again is a no-op (idempotency)', async () => {
    const before = await walletBalance(jwt, fundedPatientId);
    const { status } = await api('DELETE', `/appointments/${appointmentId}`, null, jwt);
    assert([200, 204].includes(status), 'Second cancel call should not error');

    const after = await walletBalance(jwt, fundedPatientId);
    assert(after === before, 'A second cancel must NOT credit the wallet again');
  });

  await test('TC-183', 'Manual refund-request (Group C) credits exactly the requested wallet amount', async () => {
    const before = await walletBalance(jwt, fundedPatientId);
    const refundMinorUnits = 50000; // ₹500

    const { status, data } = await api('POST', '/lab-test-orders/refund-request', {
      patientId: fundedPatientId,
      walletRefundAmountMinorUnits: refundMinorUnits,
      amount: 500,
      currency: 'INR',
      reason: 'Integration test — TC-183 Group C wallet refund',
    }, jwt);

    assert(status === 201, `Refund request failed: HTTP ${status} ${JSON.stringify(data)}`);
    assert(/wallet/i.test(data?.message || ''), `Expected a wallet-credit message, got: ${data?.message}`);

    const after = await walletBalance(jwt, fundedPatientId);
    assert(after === before + refundMinorUnits,
      `Expected balance ${before + refundMinorUnits}, got ${after}`);
  });

  if (!THYROCARE_TEST_ORDER_ID) {
    skip('TC-184', 'Lab order cancel — Thyrocare + wallet refund', 'THYROCARE_TEST_ORDER_ID not set — needs a real cancellable sandbox order');
  } else {
    await test('TC-184', 'Navigator cancels a wallet-paid lab order — Thyrocare cancel + wallet refund', async () => {
      assert(THYROCARE_TEST_ORDER_PATIENT_ID, 'THYROCARE_TEST_ORDER_PATIENT_ID must be set alongside THYROCARE_TEST_ORDER_ID');
      const before = await walletBalance(jwt, THYROCARE_TEST_ORDER_PATIENT_ID);

      const { status } = await api('DELETE', `/labtest/orders/${THYROCARE_TEST_ORDER_ID}/cancel`, null, jwt);
      assert(status === 204, `Cancel failed: HTTP ${status}`);

      const after = await walletBalance(jwt, THYROCARE_TEST_ORDER_PATIENT_ID);
      assert(after > before, 'Wallet balance should have increased after a wallet-paid order was cancelled');
    });
  }

  await test('TC-185', 'Cancelling a garbage Thyrocare order id fails closed (not 204)', async () => {
    const { status } = await api('DELETE', '/labtest/orders/NOT-A-REAL-ORDER-ID/cancel', null, jwt);
    assert(status !== 204, 'A garbage order id must not report success');
  });

  await test('TC-186', 'Wallet ledger integrity — balance equals sum of its own transaction history', async () => {
    const { status: balStatus, data: balData } = await api(
      'GET', `/wallet/${fundedPatientId}/balance`, null, jwt
    );
    assert(balStatus === 200, `Balance fetch HTTP ${balStatus}`);

    const { status: txnStatus, data: txnData } = await api(
      'GET', `/wallet/${fundedPatientId}/transactions?size=100`, null, jwt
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
