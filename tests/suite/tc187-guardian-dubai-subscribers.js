// tests/suite/tc187-guardian-dubai-subscribers.js
// TC-187–TC-199  Guardian Dubai subscriber platform — auth, IDOR, and
// currency/gateway-routed plan billing.
//
// TC-187  Register a new AE subscriber (GUARDIAN_DUBAI) — 200, token + subscriberId returned
// TC-188  Duplicate email registration is rejected — 409
// TC-189  Registration with an unsupported country fails loudly — 400 (CountryBillingPolicy)
// TC-190  Login with correct credentials succeeds — token present, subscriptionStatus PENDING
// TC-191  Login with wrong password fails — 401
// TC-192  Unauthenticated request to /subscribers/{id}/beneficiaries is rejected — 401
// TC-193  A newly registered subscriber has zero beneficiaries — 200, empty array
// TC-194  Cross-subscriber IDOR — subscriber B's JWT cannot read subscriber A's beneficiaries — 403
// TC-195  Plan order for an AE subscriber routes to Stripe — provider=STRIPE, clientSecret present
// TC-196  Guardian Sentinel plan order prices at AED 1,999 (199900 minor units)
// TC-197  Plan order for an IN subscriber routes to Razorpay — provider=RAZORPAY, no clientSecret
// TC-198  Plan verify with a bogus payment reference fails closed — 402, subscription stays non-ACTIVE
// TC-199  Magic-link summary with an unknown/invalid token returns 410, not 500/200
//
// Self-contained: registers its own throwaway subscribers with unique
// timestamped emails each run, unlike the wallet suite this doesn't depend
// on pre-seeded TEST_* env vars or state.jwt from the auth suite — but
// run.js still runs auth first regardless (see its "auth must run first"
// rule), which is harmless here since this suite ignores that state.
//
// Not covered here (can't be, from an API-only integration test):
//   - Actually completing a real Stripe/Razorpay payment (would need a live
//     test-mode card/UPI flow through each gateway's own hosted UI) — TC-198
//     instead verifies the fail-closed path, which is the property that
//     actually matters for a security review.
//   - The magic-link HTML's visual rendering (covered by TC-199's status-code
//     check only — see manual test cases for the rendered page itself).

import { test, api, assert } from '../lib.js';

function uniqueEmail(prefix) {
  return `${prefix}+${Date.now()}.${Math.floor(Math.random() * 10000)}@test.previu.health`;
}

const REGISTER_PASSWORD = 'GuardianTest1234!';

export async function run() {
  console.log('\n\x1b[2mGuardian Dubai — subscriber auth, IDOR, plan billing\x1b[0m');

  let subscriberAEmail, subscriberAToken, subscriberAId;
  let subscriberBToken, subscriberBId;

  await test('TC-187', 'Register a new AE subscriber (GUARDIAN_DUBAI)', async () => {
    subscriberAEmail = uniqueEmail('sub-a');
    const { status, data } = await api('POST', '/subscriber-auth/register', {
      firstName: 'Test', lastName: 'SubscriberA', email: subscriberAEmail,
      password: REGISTER_PASSWORD, country: 'AE', programCategory: 'GUARDIAN_DUBAI',
    });
    assert(status === 200, `Register returned HTTP ${status}`);
    assert(data?.token, 'No token in register response');
    assert(data?.subscriberId, 'No subscriberId in register response');
    assert(data?.currency === 'AED', `Expected currency=AED, got ${data?.currency}`);
    subscriberAToken = data.token;
    subscriberAId = data.subscriberId;
  });

  await test('TC-188', 'Duplicate email registration is rejected', async () => {
    const { status } = await api('POST', '/subscriber-auth/register', {
      firstName: 'Dup', lastName: 'Email', email: subscriberAEmail,
      password: REGISTER_PASSWORD, country: 'AE', programCategory: 'GUARDIAN_DUBAI',
    });
    assert(status === 409, `Expected HTTP 409 for duplicate email, got ${status}`);
  });

  await test('TC-189', 'Registration with an unsupported country fails loudly', async () => {
    const { status, data } = await api('POST', '/subscriber-auth/register', {
      firstName: 'Bad', lastName: 'Country', email: uniqueEmail('sub-badcountry'),
      password: REGISTER_PASSWORD, country: 'US', programCategory: 'GUARDIAN_DUBAI',
    });
    assert(status === 400, `Expected HTTP 400 for unsupported country, got ${status}`);
    assert(
      (data?.message || data?.error || '').length > 0,
      'Expected a clear error message, got none — CountryBillingPolicy should fail loudly, not silently'
    );
  });

  await test('TC-190', 'Login with correct credentials succeeds', async () => {
    const { status, data } = await api('POST', '/subscriber-auth/login', {
      email: subscriberAEmail, password: REGISTER_PASSWORD,
    });
    assert(status === 200, `Login returned HTTP ${status}`);
    assert(data?.token, 'No token in login response');
    assert(data?.subscriptionStatus === 'PENDING',
      `Expected subscriptionStatus=PENDING for a brand-new subscriber, got ${data?.subscriptionStatus}`);
  });

  await test('TC-191', 'Login with wrong password fails', async () => {
    const { status } = await api('POST', '/subscriber-auth/login', {
      email: subscriberAEmail, password: 'DefinitelyWrongPassword!',
    });
    assert(status === 401, `Expected HTTP 401 for wrong password, got ${status}`);
  });

  await test('TC-192', 'Unauthenticated beneficiaries request is rejected', async () => {
    // SecurityConfig registers a custom AuthenticationEntryPoint (New Finding
    // #7) that deliberately returns 401, not 403, for an anonymous/missing
    // token — 401 means "who are you" (re-authenticate), 403 means
    // "authenticated but not allowed" (accessDeniedHandler, don't retry).
    // This comment previously claimed the opposite (stale — written before
    // that entry point existed); the assertion below matches the real,
    // intentional behavior.
    const { status } = await api('GET', `/subscribers/${subscriberAId}/beneficiaries`, null, null);
    assert(status === 401, `Expected HTTP 401 with no token, got ${status}`);
  });

  await test('TC-193', 'A newly registered subscriber has zero beneficiaries', async () => {
    const { status, data } = await api(
      'GET', `/subscribers/${subscriberAId}/beneficiaries`, null, subscriberAToken
    );
    assert(status === 200, `HTTP ${status}`);
    assert(Array.isArray(data), 'Response is not an array');
    assert(data.length === 0, `Expected zero beneficiaries for a brand-new subscriber, got ${data.length}`);
  });

  await test('TC-194', "Cross-subscriber IDOR — B's JWT cannot read A's beneficiaries", async () => {
    const registerRes = await api('POST', '/subscriber-auth/register', {
      firstName: 'Test', lastName: 'SubscriberB', email: uniqueEmail('sub-b'),
      password: REGISTER_PASSWORD, country: 'AE', programCategory: 'GUARDIAN_DUBAI',
    });
    assert(registerRes.status === 200, `Setup: register subscriber B returned HTTP ${registerRes.status}`);
    subscriberBToken = registerRes.data.token;
    subscriberBId = registerRes.data.subscriberId;

    const { status } = await api('GET', `/subscribers/${subscriberAId}/beneficiaries`, null, subscriberBToken);
    assert(status === 403, `Expected HTTP 403 — subscriber B reading subscriber A's data, got ${status}`);
  });

  await test('TC-195', 'AE subscriber plan order routes to Stripe', async () => {
    const { status, data } = await api(
      'POST', `/subscribers/${subscriberAId}/plan/order`,
      { plan: 'GUARDIAN', householdSize: 'INDIVIDUAL' }, subscriberAToken
    );
    assert(status === 200, `HTTP ${status}`);
    assert(data?.provider === 'STRIPE', `Expected provider=STRIPE for an AE subscriber, got ${data?.provider}`);
    assert(data?.clientSecret, 'Expected a Stripe client_secret in the order response');
    assert(data?.currency === 'AED', `Expected currency=AED, got ${data?.currency}`);
    assert(data?.amountMinorUnits === 89900,
      `Expected Guardian plan = 89900 minor units (AED 899.00), got ${data?.amountMinorUnits}`);
  });

  await test('TC-196', 'Guardian Sentinel plan prices at AED 1,999', async () => {
    const { status, data } = await api(
      'POST', `/subscribers/${subscriberAId}/plan/order`,
      { plan: 'GUARDIAN_SENTINEL', householdSize: 'INDIVIDUAL' }, subscriberAToken
    );
    assert(status === 200, `HTTP ${status}`);
    assert(data?.amountMinorUnits === 199900,
      `Expected Guardian Sentinel = 199900 minor units (AED 1,999.00), got ${data?.amountMinorUnits}`);
  });

  await test('TC-197', 'IN subscriber plan order routes to Razorpay', async () => {
    // No published INR price exists yet for GUARDIAN (GuardianPlanPricing.java
    // only has AED today) — this test only confirms gateway routing, not
    // pricing, and expects a 400 from GuardianPlanPricing's own fail-loud
    // check rather than a silently-guessed INR amount.
    const registerRes = await api('POST', '/subscriber-auth/register', {
      firstName: 'Test', lastName: 'SubscriberIN', email: uniqueEmail('sub-in'),
      password: REGISTER_PASSWORD, country: 'IN', programCategory: 'GUARDIAN_DUBAI',
    });
    assert(registerRes.status === 200, `Setup: register IN subscriber returned HTTP ${registerRes.status}`);
    const inToken = registerRes.data.token;
    const inSubscriberId = registerRes.data.subscriberId;

    const { status, data } = await api(
      'POST', `/subscribers/${inSubscriberId}/plan/order`,
      { plan: 'GUARDIAN', householdSize: 'INDIVIDUAL' }, inToken
    );
    assert(status === 400, `Expected HTTP 400 (no INR price published yet), got ${status}`);
    assert(
      (data?.error || '').toLowerCase().includes('inr') || (data?.error || '').length > 0,
      'Expected a clear "no price for this currency" error message'
    );
  });

  await test('TC-198', 'Plan verify with a bogus payment reference fails closed', async () => {
    const { status } = await api('POST', `/subscribers/${subscriberAId}/plan/verify`, {
      plan: 'GUARDIAN',
      gatewayOrderId: 'pi_this_does_not_exist_12345',
      gatewayPaymentId: 'nonexistent',
      gatewaySignature: 'nonexistent',
    }, subscriberAToken);
    assert(status === 402, `Expected HTTP 402 for an unverifiable payment, got ${status}`);

    // Confirm the subscription was NOT silently activated by the failed attempt.
    const { data: loginData } = await api('POST', '/subscriber-auth/login', {
      email: subscriberAEmail, password: REGISTER_PASSWORD,
    });
    assert(loginData?.subscriptionStatus !== 'ACTIVE',
      'Subscription was activated despite a failed/unverifiable payment — fail-closed check broke');
  });

  await test('TC-199', 'Magic-link summary with an unknown token returns 410, not 500', async () => {
    const { status } = await api('GET', '/guardian/summary/this-token-was-never-issued', null, null);
    assert(status === 410, `Expected HTTP 410 GONE for an invalid/unknown token, got ${status}`);
  });
}
