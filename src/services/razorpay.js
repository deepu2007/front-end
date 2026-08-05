// Razorpay Standard Checkout (https://checkout.razorpay.com/v1/checkout.js)
//
// ── What to put in .env ──────────────────────────────────────────────────
//   REACT_APP_RAZORPAY_KEY_ID = your **Key ID** from the Razorpay Dashboard:
//   https://dashboard.razorpay.com/app/keys
//   It always starts with `rzp_test_` (test) or `rzp_live_` (live).
//
//   This is NOT the "Merchant ID" string shown on the dashboard home — that
//   value is not passed into Checkout. Only the Key ID goes in the `key` field.
//
// ── If you see: "No appropriate payment method found" ────────────────────
//   1. Use Key ID from YOUR account (Test mode toggle matches your env).
//   2. In Dashboard → Settings → Payment methods — enable Card, UPI, Wallets,
//      Netbanking, etc. for the account linked to that key.
//   3. Wrong key (another merchant, or live key in test UI) often triggers this.
//
// Usage:
//   await openRazorpayCheckout({ amount: 90000, name: 'Previu', ... });
//   // amount = subunits in paise (₹900 → 90000)

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';

/** Docs sample key; may not work for all accounts — prefer REACT_APP_RAZORPAY_KEY_ID. */
const LEGACY_DOCS_TEST_KEY = 'rzp_test_1DP5mmOlF5G5ag';

let razorpayPromise = null;
let warnedMissingEnvKey = false;

export function loadRazorpay() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayPromise) return razorpayPromise;

  razorpayPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => { razorpayPromise = null; resolve(false); };
    document.body.appendChild(script);
  });
  return razorpayPromise;
}

export function getRazorpayKey() {
  const fromEnv = (process.env.REACT_APP_RAZORPAY_KEY_ID || '').trim();
  if (fromEnv) return fromEnv;

  if (process.env.NODE_ENV === 'development' && !warnedMissingEnvKey) {
    warnedMissingEnvKey = true;
    console.warn(
      '[Razorpay] REACT_APP_RAZORPAY_KEY_ID is not set. Using a fallback test key; '
      + 'if Checkout shows "No appropriate payment method found", add your Key ID from '
      + 'https://dashboard.razorpay.com/app/keys and enable payment methods on that account.',
    );
  }
  return LEGACY_DOCS_TEST_KEY;
}

/**
 * Checkout session window, in seconds — DEF-035.
 *
 * 10 minutes: long enough for a UPI collect request to reach the patient's bank
 * app, be approved, and settle back (the slowest common path in India), without
 * leaving a payment window open indefinitely against an order whose amount was
 * fixed server-side at creation time.
 *
 * Passing this explicitly is the point. Razorpay Checkout shows a countdown
 * either way; previously it counted down from an unstated default, so the number
 * on screen was not one anybody here had chosen.
 */
export const CHECKOUT_TIMEOUT_SECONDS = 600;

/**
 * Open Razorpay Checkout and resolve with payment response on success,
 * resolve null on user-dismiss, reject on payment failure.
 *
 * options: {
 *   amount,          // paise (integer, required)
 *   currency,        // default 'INR'
 *   name,            // merchant / brand name
 *   description,
 *   prefill: { name, email, contact },
 *   notes:  { ... },
 *   orderId,         // optional server-created order id (recommended for prod)
 *   themeColor,
 *   timeoutSeconds,  // checkout session window; see CHECKOUT_TIMEOUT_SECONDS
 * }
 *
 * Resolves:
 *   { razorpay_payment_id, ... }  — paid
 *   null                          — the user closed the modal
 * Rejects:
 *   Error('…')                    — payment failed, or the session expired
 *                                   (err.expired === true, see DEF-035)
 */
export async function openRazorpayCheckout(options = {}) {
  const ok = await loadRazorpay();
  if (!ok) throw new Error('Failed to load Razorpay Checkout script.');

  const key = getRazorpayKey();
  if (!key.startsWith('rzp_')) {
    throw new Error(
      'Invalid REACT_APP_RAZORPAY_KEY_ID: must start with rzp_test_ or rzp_live_. '
      + 'Copy the Key ID from https://dashboard.razorpay.com/app/keys',
    );
  }

  const amount = Math.round(Number(options.amount));
  if (!Number.isFinite(amount) || amount < 100) {
    throw new Error('Razorpay amount must be at least 100 paise (₹1.00) as a whole number.');
  }

  // DEF-035 — "Razorpay payment timer shows during top-up. Expired session
  // handling unclear."
  //
  // The timer the tester saw is Razorpay Checkout's own session countdown. It was
  // appearing on whatever default Razorpay chose, because `timeout` was never
  // passed — so neither the patient nor this code knew how long the window
  // actually was.
  //
  // Two things are fixed. The window is now EXPLICIT, so the countdown shown is
  // one we chose. And expiry is now DISTINGUISHABLE from the patient closing the
  // modal: Razorpay fires modal.ondismiss for both, with no reason attached, so
  // this compares elapsed time against the configured timeout. Slightly
  // indirect, and marked as such — but the alternative was reporting an expired
  // session as a deliberate cancellation, which is what made the handling
  // "unclear": the patient saw a timer run out and then nothing explaining it.
  const timeoutSeconds = Number(options.timeoutSeconds) > 0
    ? Math.round(Number(options.timeoutSeconds))
    : CHECKOUT_TIMEOUT_SECONDS;
  const openedAt = Date.now();

  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key,
      amount,
      currency: (options.currency || 'INR').toUpperCase(),
      name:     options.name        || 'Previu',
      description: options.description || 'Lab Test Payment',
      image:    options.image,
      order_id: options.orderId,
      prefill:  options.prefill  || {},
      notes:    options.notes    || {},
      theme:    { color: options.themeColor || '#1a7a3a' },
      timeout:  timeoutSeconds,
      modal: {
        ondismiss: () => {
          // Razorpay closes the modal on expiry too, via this same callback and
          // with no reason. If we are at or past the window we configured, it
          // expired; anything sooner is the patient closing it.
          const elapsedSeconds = (Date.now() - openedAt) / 1000;
          // 2s of slack for the modal's own close animation and clock skew.
          if (elapsedSeconds >= timeoutSeconds - 2) {
            const expiredError = new Error(
              'The payment window timed out before the payment completed. '
              + 'Nothing was charged — please try again.',
            );
            expiredError.expired = true;
            reject(expiredError);
            return;
          }
          resolve(null);
        },
      },
      handler: (response) => resolve(response),
    });

    rzp.on('payment.failed', (resp) => {
      reject(new Error(resp?.error?.description || 'Payment failed.'));
    });

    rzp.open();
  });
}
