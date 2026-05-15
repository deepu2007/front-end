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
 * }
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
      modal: {
        ondismiss: () => resolve(null),
      },
      handler: (response) => resolve(response),
    });

    rzp.on('payment.failed', (resp) => {
      reject(new Error(resp?.error?.description || 'Payment failed.'));
    });

    rzp.open();
  });
}
