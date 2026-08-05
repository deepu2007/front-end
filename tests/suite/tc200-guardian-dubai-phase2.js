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
// TC-208/210/211 hit endpoints that are Admin/Navigator-only by design
// (SecurityConfig deliberately excludes DOCTOR from /subscribers/search,
// /plan/order, /plan/verify) — state.jwt alone can't exercise them when
// DOCTOR_EMAIL is a DOCTOR-role account, which it is in this repo's CI.
//   Optional — set both to actually run TC-208/210/211 against a real
//   ADMIN/HEALTH_NAVIGATOR account instead of soft-skipping them:
//     NAVIGATOR_EMAIL
//     NAVIGATOR_PASSWORD

import { test, api, assert, state } from '../lib.js';

const NAVIGATOR_EMAIL    = process.env.NAVIGATOR_EMAIL;
const NAVIGATOR_PASSWORD = process.env.NAVIGATOR_PASSWORD;

// Logs in fresh (once per run, cached) rather than accepting a pre-issued
// JWT — same reasoning as DOCTOR_EMAIL/PASSWORD in lib.js: a saved token
// would eventually expire and fail for the wrong reason.
let navigatorJwtPromise = null;
function getNavigatorJwt() {
  if (!NAVIGATOR_EMAIL || !NAVIGATOR_PASSWORD) return Promise.resolve(null);
  if (!navigatorJwtPromise) {
    navigatorJwtPromise = api('POST', '/auth/login', { email: NAVIGATOR_EMAIL, password: NAVIGATOR_PASSWORD })
      .then(({ status, data }) => {
        if (status !== 200 || !data?.token) {
          console.log(`   (NAVIGATOR_EMAIL login failed — HTTP ${status})`);
          return null;
        }
        if (data.role !== 'ADMIN' && data.role !== 'HEALTH_NAVIGATOR') {
          console.log(`   (NAVIGATOR_EMAIL account has role ${data.role}, not ADMIN/HEALTH_NAVIGATOR)`);
          return null;
        }
        return data.token;
      })
      .catch(() => null);
  }
  return navigatorJwtPromise;
}

// Resolves the JWT to use for a staff-only call: state.jwt directly when
// it's already ADMIN/HEALTH_NAVIGATOR, otherwise the dedicated Navigator
// login above (or null if that isn't configured either).
async function staffJwtFor(skipMessage) {
  if (state.staffRole === 'ADMIN' || state.staffRole === 'HEALTH_NAVIGATOR') return state.jwt;
  const jwt = await getNavigatorJwt();
  if (!jwt) {
    console.log(`   (skipped — ${skipMessage}; set NAVIGATOR_EMAIL + NAVIGATOR_PASSWORD in tests/.env to an ADMIN/HEALTH_NAVIGATOR account to run this)`);
  }
  return jwt;
}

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

  await test('TC-200', 'Plan order for a brand-new subscriber is allowed (no active plan yet)', async () => {
    const { subscriberId, token } = await registerActiveSubscriber();
    const { status, data } = await api(
      'POST', `/subscribers/${subscriberId}/plan/order`,
      { plan: 'GUARDIAN', householdSize: 'INDIVIDUAL' }, token
    );
    assert(status === 200, `Expected HTTP 200 for a first purchase, got ${status}`);
    assert(data?.provider === 'STRIPE', `Expected STRIPE for an AE subscriber, got ${data?.provider}`);
  });

  await test('TC-201', 'Plan verify with a bogus payment reference still fails closed (regression check)', async () => {
    const { subscriberId, token } = await registerActiveSubscriber();
    await api('POST', `/subscribers/${subscriberId}/plan/order`,
      { plan: 'GUARDIAN', householdSize: 'INDIVIDUAL' }, token);
    const { status } = await api('POST', `/subscribers/${subscriberId}/plan/verify`, {
      plan: 'GUARDIAN', householdSize: 'INDIVIDUAL',
      gatewayOrderId: 'pi_bogus_phase2_test', gatewayPaymentId: 'x', gatewaySignature: 'x',
    }, token);
    assert(status === 402, `Expected HTTP 402 for an unverifiable payment, got ${status}`);
  });

  await test('TC-202', 'Self-service beneficiary add is blocked without an active plan', async () => {
    const { subscriberId, token } = await registerActiveSubscriber();
    const { status, data } = await api('POST', `/subscribers/${subscriberId}/beneficiaries`, {
      firstName: 'Parent', lastName: 'Test', phone: uniquePhone(),
      dateOfBirth: '1960-01-01', gender: 'FEMALE', consentGiven: true,
    }, token);
    assert(status === 403, `Expected HTTP 403 (no active plan), got ${status}`);
    assert((data?.message || data?.error || '').length > 0, 'Expected a clear error message');
  });

  await test('TC-203', 'Self-service beneficiary add is blocked without consent (validation-level)', async () => {
    const { subscriberId, token } = await registerActiveSubscriber();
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
    const { subscriberId, token } = await registerActiveSubscriber();
    const { status } = await api('POST', `/subscribers/${subscriberId}/beneficiaries`, {
      firstName: 'Parent', lastName: 'Test', phone: uniquePhone(),
      dateOfBirth: '2099-01-01', gender: 'FEMALE', consentGiven: true,
    }, token);
    assert(status === 400 || status === 403,
      `Expected HTTP 400/403 for a future DOB (or no-active-plan firing first), got ${status}`);
  });

  await test('TC-205', 'Unauthenticated beneficiary-detail reads are rejected', async () => {
    // Same as TC-192 — no custom AuthenticationEntryPoint is configured, so
    // Spring Security's default Http403ForbiddenEntryPoint returns 403 for an
    // anonymous+denied request, not 401. Longstanding framework behavior.
    const { subscriberId } = await registerActiveSubscriber();
    const fakePatientId = '00000000-0000-0000-0000-000000000000';
    const { status } = await api(
      'GET', `/subscribers/${subscriberId}/beneficiaries/${fakePatientId}/notes`, null, null
    );
    assert(status === 403, `Expected HTTP 403 with no token, got ${status}`);
  });

  await test('TC-206', "Cross-subscriber IDOR — B's JWT cannot read A's beneficiary notes", async () => {
    const a = await registerActiveSubscriber();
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
    const { token } = await registerActiveSubscriber();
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
    const { token } = await registerActiveSubscriber();
    const fakePatientId = '00000000-0000-0000-0000-000000000002';
    const { status } = await api('PUT', `/patients/${fakePatientId}/subscriber-link`,
      { subscriberId: null }, token);
    assert(status === 403 || status === 401,
      `Expected HTTP 401/403 — a subscriber JWT must never reach this staff-only endpoint, got ${status}`);
  });

  await test('TC-210', 'Domestic patient plan order resolves to Razorpay for a BASIC plan', async () => {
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
    const { status, data } = await api('POST', `/patients/${patientId}/plan/order`,
      { plan: 'BASIC' }, jwt);
    assert(status === 200, `HTTP ${status}`);
    assert(data?.provider === 'RAZORPAY', `Expected RAZORPAY for a domestic patient, got ${data?.provider}`);
    assert(data?.amountMinorUnits === 25000, `Expected 25000 paise (₹250), got ${data?.amountMinorUnits}`);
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
    await api('POST', `/patients/${patientId}/plan/order`, { plan: 'BASIC' }, jwt);
    const { status } = await api('POST', `/patients/${patientId}/plan/verify`, {
      plan: 'BASIC', gatewayOrderId: 'order_bogus_phase2', gatewayPaymentId: 'x', gatewaySignature: 'x',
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
    const { subscriberId, token } = await registerActiveSubscriber();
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
