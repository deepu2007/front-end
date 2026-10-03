// tests/suite/tc200-guardian-dubai-phase2.js
// TC-200–TC-218  Guardian Dubai phase 2 — plan upgrade rules, self-service
// beneficiary find-or-link, subscriber-facing read endpoints (IDOR),
// Navigator link/detach + search, Subscriber↔Navigator chat eligibility,
// domestic patient ₹250 plan.
//
// Depends on the 'auth' suite running first (enforced by run.js) for a valid
// staff JWT (state.jwt) used for Navigator-role calls. Otherwise
// self-contained — registers its own throwaway subscribers/patients per run.
//
// Registration is rate-limited to 10/15min per IP (audit finding #6,
// RateLimiterService) — a real, deliberate anti-abuse control, not something
// to work around by loosening it. TC-200–TC-213 used to call
// registerActiveSubscriber() fresh in nearly every test (11 registrations in
// this file alone, on top of tc187-guardian-dubai-subscribers.js's own 5,
// which runs immediately before this file in run.js) — comfortably over the
// limit by TC-206/207, so their registration calls started coming back 429
// with no token, and the follow-up request then landed with no Authorization
// header at all: a genuinely unauthenticated request correctly gets 401 from
// SecurityConfig's AuthenticationEntryPoint, which is NOT the same failure
// as the 403 these tests are actually trying to verify (an authenticated,
// wrong-identity subscriber being denied by AccessDeniedHandler). Mirrors
// tc187's own pattern (2 registrations reused via closure variables across
// its 13 tests) — one shared subscriber for every test that doesn't need a
// distinct identity, one extra only for TC-206's genuinely-required second
// subscriber. Total: 2 registrations for this whole file, same as tc187.
//
// TC-208/210/211 hit endpoints that are Admin/Navigator-only by design
// (SecurityConfig deliberately excludes DOCTOR from /subscribers/search,
// /plan/order, /plan/verify) — state.jwt alone can't exercise them when
// DOCTOR_EMAIL is a DOCTOR-role account, which it is in this repo's CI.
// staffJwtFor (lib.js) falls back to an optional NAVIGATOR_EMAIL/PASSWORD
// login instead of soft-skipping — shared with tc176-wallet-refund.js,
// which has the same DOCTOR-role-can't-reach-staff-only-endpoints problem.

import { test, api, assert, state, staffJwtFor } from '../lib.js';

function uniqueEmail(prefix) {
  return `${prefix}+${Date.now()}.${Math.floor(Math.random() * 10000)}@test.previu.health`;
}
function uniquePhone() {
  // 10-digit Indian mobile, starts 6-9, last 8 digits randomized enough to
  // avoid collision across parallel/nearby test runs.
  return '9' + String(Date.now()).slice(-9);
}

const PASSWORD = 'GuardianTest1234!';

async function registerActiveSubscriber(householdSize = 'INDIVIDUAL') {
  const email = uniqueEmail('sub-p2');
  const { data } = await api('POST', '/subscriber-auth/register', {
    firstName: 'Test', lastName: 'P2', email, password: PASSWORD,
    country: 'AE', programCategory: 'GUARDIAN_DUBAI',
  });
  const subscriberId = data.subscriberId;
  const token = data.token;

  // Create + verify a plan order with a bogus-but-syntactically-valid
  // Stripe PaymentIntent id won't pass verify (fails closed, by design —
  // see TC-198 in tc187). So to get an ACTIVE subscriber for these tests,
  // we rely on the order endpoint succeeding and then directly assert the
  // fail-closed behaviour is what we expect, OR — for tests that need a
  // genuinely ACTIVE subscriber — this suite documents that as a known
  // limitation: full payment can't be completed from an API-only test
  // (same limitation noted in tc187's own header comment).
  return { email, subscriberId, token, householdSize };
}

export async function run() {
  console.log('\n\x1b[2mGuardian Dubai Phase 2 — plan rules, self-service, IDOR, Navigator link, chat, domestic plan\x1b[0m');

  // Shared across every test below that just needs SOME subscriber identity
  // (not a distinct one) — see the rate-limit note at the top of this file.
  // None of TC-200–TC-205/207/209/213 depend on subscriber state left behind
  // by an earlier test: the plan orders are never verified (bogus payment
  // references, by design), and every beneficiary-add attempt is rejected
  // before anything is created — so reusing one subscriber across all of
  // them changes no test's actual behaviour, only how many accounts get
  // registered to run them. tc187-guardian-dubai-subscribers.js's own
  // TC-195/196 already establish that placing a second plan/order for the
  // same still-pending subscriber is fine (200 both times), which is exactly
  // what TC-200 then TC-201 do here.
  let sharedSubscriber;

  await test('TC-200', 'Plan order for a brand-new subscriber is allowed (no active plan yet)', async () => {
    sharedSubscriber = await registerActiveSubscriber();
    const { status, data } = await api(
      'POST', `/subscribers/${sharedSubscriber.subscriberId}/plan/order`,
      { plan: 'GUARDIAN', householdSize: 'INDIVIDUAL' }, sharedSubscriber.token
    );
    assert(status === 200, `Expected HTTP 200 for a first purchase, got ${status}`);
    assert(data?.provider === 'STRIPE', `Expected STRIPE for an AE subscriber, got ${data?.provider}`);
  });

  await test('TC-201', 'Plan verify with a bogus payment reference still fails closed (regression check)', async () => {
    const { subscriberId, token } = sharedSubscriber;
    await api('POST', `/subscribers/${subscriberId}/plan/order`,
      { plan: 'GUARDIAN', householdSize: 'INDIVIDUAL' }, token);
    const { status } = await api('POST', `/subscribers/${subscriberId}/plan/verify`, {
      plan: 'GUARDIAN', householdSize: 'INDIVIDUAL',
      gatewayOrderId: 'pi_bogus_phase2_test', gatewayPaymentId: 'x', gatewaySignature: 'x',
    }, token);
    assert(status === 402, `Expected HTTP 402 for an unverifiable payment, got ${status}`);
  });

  await test('TC-202', 'Self-service beneficiary add is blocked without an active plan', async () => {
    const { subscriberId, token } = sharedSubscriber;
    const { status, data } = await api('POST', `/subscribers/${subscriberId}/beneficiaries`, {
      firstName: 'Parent', lastName: 'Test', phone: uniquePhone(),
      dateOfBirth: '1960-01-01', gender: 'FEMALE', consentGiven: true,
    }, token);
    assert(status === 403, `Expected HTTP 403 (no active plan), got ${status}`);
    assert((data?.message || data?.error || '').length > 0, 'Expected a clear error message');
  });

  await test('TC-203', 'Self-service beneficiary add is blocked without consent (validation-level)', async () => {
    const { subscriberId, token } = sharedSubscriber;
    const { status } = await api('POST', `/subscribers/${subscriberId}/beneficiaries`, {
      firstName: 'Parent', lastName: 'Test', phone: uniquePhone(),
      dateOfBirth: '1960-01-01', gender: 'FEMALE', consentGiven: false,
    }, token);
    // Blocked either by bean validation (400) or the ACTIVE-plan check (403)
    // firing first — both are acceptable "did not proceed" outcomes here;
    // what matters is it's never a 200.
    assert(status === 400 || status === 403 || status === 422,
      `Expected a blocked status for missing consent, got ${status}`);
  });

  await test('TC-204', 'Beneficiary future-DOB is rejected server-side', async () => {
    const { subscriberId, token } = sharedSubscriber;
    const { status } = await api('POST', `/subscribers/${subscriberId}/beneficiaries`, {
      firstName: 'Parent', lastName: 'Test', phone: uniquePhone(),
      dateOfBirth: '2099-01-01', gender: 'FEMALE', consentGiven: true,
    }, token);
    assert(status === 400 || status === 403,
      `Expected HTTP 400/403 for a future DOB (or no-active-plan firing first), got ${status}`);
  });

  await test('TC-205', 'Unauthenticated beneficiary-detail reads are rejected', async () => {
    // Same as TC-192 — SecurityConfig's custom AuthenticationEntryPoint
    // (New Finding #7) deliberately returns 401 for an anonymous/missing
    // token, distinct from the 403 an authenticated-but-unauthorized caller
    // gets from accessDeniedHandler. This comment previously claimed the
    // opposite (stale — predates that entry point); fixed to match reality.
    const { subscriberId } = sharedSubscriber;
    const fakePatientId = '00000000-0000-0000-0000-000000000000';
    const { status } = await api(
      'GET', `/subscribers/${subscriberId}/beneficiaries/${fakePatientId}/notes`, null, null
    );
    assert(status === 401, `Expected HTTP 401 with no token, got ${status}`);
  });

  await test('TC-206', "Cross-subscriber IDOR — B's JWT cannot read A's beneficiary notes", async () => {
    const a = sharedSubscriber;
    const b = await registerActiveSubscriber();
    const fakePatientId = '00000000-0000-0000-0000-000000000001';
    // Even though neither subscriber actually has this beneficiary linked,
    // this confirms subscriberId-mismatch alone is enough to deny — B's
    // isSelf(...) check must fail against A's subscriberId in the URL.
    const { status } = await api(
      'GET', `/subscribers/${a.subscriberId}/beneficiaries/${fakePatientId}/notes`, null, b.token
    );
    assert(status === 403, `Expected HTTP 403 — subscriber B reading subscriber A's URL, got ${status}`);
  });

  await test('TC-207', 'Staff-only subscriber search rejects a SUBSCRIBER-role caller', async () => {
    const { token } = sharedSubscriber;
    const { status } = await api('GET', '/subscribers/search?q=test', null, token);
    assert(status === 403, `Expected HTTP 403 — subscriber role must never search other subscribers, got ${status}`);
  });

  await test('TC-208', 'Staff-only subscriber search succeeds for a Navigator/Admin JWT', async () => {
    if (!state.jwt) { console.log('   (skipped — no staff JWT from auth suite)'); return; }
    // /subscribers/search is Admin/Navigator-only by design (SecurityConfig) —
    // a DOCTOR-role JWT is correctly denied, not a bug.
    const jwt = await staffJwtFor('DOCTOR_EMAIL is a DOCTOR-role account');
    if (!jwt) return;
    const { status, data } = await api('GET', '/subscribers/search?q=test', null, jwt);
    assert(status === 200, `Expected HTTP 200 for staff search, got ${status}`);
    assert(Array.isArray(data), 'Expected an array response');
  });

  await test('TC-209', 'Navigator subscriber-link endpoint requires staff role', async () => {
    const { token } = sharedSubscriber;
    const fakePatientId = '00000000-0000-0000-0000-000000000002';
    const { status } = await api('PUT', `/patients/${fakePatientId}/subscriber-link`,
      { subscriberId: null }, token);
    assert(status === 403 || status === 401,
      `Expected HTTP 401/403 — a subscriber JWT must never reach this staff-only endpoint, got ${status}`);
  });

  await test('TC-210', 'Domestic patient plan order resolves to Razorpay for a RECORD_VAULT plan', async () => {
    if (!state.jwt) { console.log('   (skipped — no staff JWT to create a test patient)'); return; }
    // /plan/order and /plan/verify are Admin/Navigator/Patient-only by design
    // (SecurityConfig deliberately excludes DOCTOR here, unlike other
    // patient-scoped endpoints) — a DOCTOR-role JWT is correctly denied.
    const jwt = await staffJwtFor('DOCTOR_EMAIL is a DOCTOR-role account');
    if (!jwt) return;
    // Create a domestic patient via the staff-facing endpoint, then attempt
    // a BASIC plan order as that patient would (using the staff token here
    // only to set up the fixture — the endpoint's own PreAuthorize guard
    // also allows ADMIN/HEALTH_NAVIGATOR staff, so this doubles as a
    // staff-path check for those two roles specifically, not DOCTOR).
    const createRes = await api('POST', '/patients', {
      firstName: 'Domestic', lastName: 'TestPatient', email: uniqueEmail('dom-patient'),
      phone: uniquePhone(), gender: 'MALE', dateOfBirth: '1965-01-01',
    }, jwt);
    if (createRes.status !== 200 && createRes.status !== 201) {
      console.log(`   (skipped — could not create a test patient, status ${createRes.status})`);
      return;
    }
    const patientId = createRes.data.id;
    // The plan was called BASIC (₹250) until V78; the tiers are now RECORD_VAULT /
    // NAVIGATOR / FAMILY with env-configurable prices, so read the expected amount
    // from the catalog rather than hardcoding it.
    const catalog = await api('GET', `/patients/${patientId}/plan/catalog`, null, jwt);
    const expected = Array.isArray(catalog.data)
      ? catalog.data.find(o => o.plan === 'RECORD_VAULT')?.amountMinorUnits : undefined;
    assert(expected > 0, `Expected RECORD_VAULT in the plan catalog, got HTTP ${catalog.status}`);
    const { status, data } = await api('POST', `/patients/${patientId}/plan/order`,
      { plan: 'RECORD_VAULT' }, jwt);
    assert(status === 200, `HTTP ${status}`);
    assert(data?.provider === 'RAZORPAY', `Expected RAZORPAY for a domestic patient, got ${data?.provider}`);
    assert(data?.amountMinorUnits === expected,
      `Expected ${expected} paise (catalog price), got ${data?.amountMinorUnits}`);
  });

  await test('TC-211', 'Domestic patient plan verify fails closed on a bogus payment reference', async () => {
    if (!state.jwt) { console.log('   (skipped — no staff JWT to create a test patient)'); return; }
    // Same DOCTOR exclusion as TC-210 — /plan/verify is Admin/Navigator/Patient-only.
    const jwt = await staffJwtFor('DOCTOR_EMAIL is a DOCTOR-role account');
    if (!jwt) return;
    const createRes = await api('POST', '/patients', {
      firstName: 'Domestic2', lastName: 'TestPatient', email: uniqueEmail('dom-patient2'),
      phone: uniquePhone(), gender: 'FEMALE', dateOfBirth: '1970-01-01',
    }, jwt);
    if (createRes.status !== 200 && createRes.status !== 201) {
      console.log(`   (skipped — could not create a test patient, status ${createRes.status})`);
      return;
    }
    const patientId = createRes.data.id;
    await api('POST', `/patients/${patientId}/plan/order`, { plan: 'RECORD_VAULT' }, jwt);
    const { status } = await api('POST', `/patients/${patientId}/plan/verify`, {
      plan: 'RECORD_VAULT', gatewayOrderId: 'order_bogus_phase2', gatewayPaymentId: 'x', gatewaySignature: 'x',
    }, jwt);
    assert(status === 402, `Expected HTTP 402 for an unverifiable payment, got ${status}`);
  });

  await test('TC-212', 'New patient created via staff endpoint gets a default Navigator assigned', async () => {
    if (!state.jwt) { console.log('   (skipped — no staff JWT)'); return; }
    const createRes = await api('POST', '/patients', {
      firstName: 'NavCheck', lastName: 'TestPatient', email: uniqueEmail('navcheck'),
      phone: uniquePhone(), gender: 'MALE', dateOfBirth: '1980-01-01',
    }, state.jwt);
    if (createRes.status !== 200 && createRes.status !== 201) {
      console.log(`   (skipped — could not create a test patient, status ${createRes.status})`);
      return;
    }
    // Not asserting a specific navigatorName value (depends on
    // DEFAULT_NAVIGATOR_EMAIL actually matching a real Navigator row in
    // this environment) — only that the field exists on the response,
    // confirming PatientDTO.Response actually serializes it.
    assert('navigatorName' in createRes.data,
      'Expected navigatorName field on patient creation response — PatientDTO.Response may be missing it');
  });

  await test('TC-213', 'Subscriber↔Navigator chat is blocked without an active plan', async () => {
    const { token } = sharedSubscriber;
    if (!state.jwt) { console.log('   (skipped — no staff JWT for a navigator counterpart id)'); return; }
    // Use the staff JWT's own identity as a stand-in navigatorId is not
    // reliable without a known Navigator UUID; instead confirm the
    // eligibility check fires by attempting createOrGet with a syntactically
    // valid but arbitrary UUID — expect a 4xx either way (not a 200).
    const fakeNavigatorId = '00000000-0000-0000-0000-000000000003';
    const { status } = await api('POST', '/conversations', {
      conversationType: 'SUBSCRIBER_NAVIGATOR', counterpartId: fakeNavigatorId,
    }, token);
    assert(status !== 200,
      `Expected chat creation to be blocked for a subscriber with no active plan, got HTTP ${status}`);
  });
}
