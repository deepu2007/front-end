// src/services/stripe.js
// Vanilla Stripe.js v3 (https://js.stripe.com/v3), loaded as an external
// script — same pattern as services/razorpay.js's loadRazorpay(), rather
// than adding @stripe/stripe-js / @stripe/react-stripe-js as new
// dependencies. Used for Guardian Dubai (AED) subscriber plan purchases;
// Razorpay Checkout (existing razorpay.js) is unchanged and still used for
// INR.
//
// ── What to put in .env ──────────────────────────────────────────────────
//   REACT_APP_STRIPE_PUBLISHABLE_KEY = pk_test_... / pk_live_... from
//   https://dashboard.stripe.com/apikeys
//
// Usage (SubscriberCheckoutPage.jsx):
//   const stripe = await loadStripeJs();
//   const elements = stripe.elements({ clientSecret });
//   const paymentElement = elements.create('payment');
//   paymentElement.mount(containerRef.current);
//   ...
//   const { error, paymentIntent } = await stripe.confirmPayment({
//     elements, redirect: 'if_required',
//   });

const STRIPE_SCRIPT_URL = 'https://js.stripe.com/v3';

let stripeJsPromise = null;

/** @returns {Promise<boolean>} whether window.Stripe is available after load. */
export function loadStripeScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Stripe) return Promise.resolve(true);
  if (stripeJsPromise) return stripeJsPromise;

  stripeJsPromise = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = STRIPE_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => { stripeJsPromise = null; resolve(false); };
    document.body.appendChild(script);
  });
  return stripeJsPromise;
}

export function getStripePublishableKey() {
  const key = (process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY || '').trim();
  if (!key && process.env.NODE_ENV === 'development') {
    console.warn(
      '[Stripe] REACT_APP_STRIPE_PUBLISHABLE_KEY is not set. Add it from '
      + 'https://dashboard.stripe.com/apikeys to enable AED checkout.',
    );
  }
  return key;
}

/**
 * Loads Stripe.js and returns an initialised `stripe` instance, or throws if
 * the script failed to load or the publishable key is missing.
 */
export async function getStripe() {
  const ok = await loadStripeScript();
  if (!ok) throw new Error('Failed to load Stripe.js.');

  const key = getStripePublishableKey();
  if (!key) throw new Error('Stripe publishable key is not configured.');

  return window.Stripe(key);
}
