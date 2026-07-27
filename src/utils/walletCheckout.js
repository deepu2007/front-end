// src/utils/walletCheckout.js
//
// 25 Jul 2026 — new. Orchestrates the combined wallet+gateway checkout:
// ask the server how much of the total the wallet can cover → if there's a
// shortfall, open Razorpay Checkout for JUST that shortfall → complete the
// checkout intent (verifies gateway portion if any + debits wallet portion,
// atomically, server-side).
//
// Deliberately separate from labTestPayment.js/appointmentPayment.js rather
// than merged into either — same reasoning already used for keeping THOSE
// two files separate from each other (different request/response shapes for
// the final create-order step), but this orchestrator's first two steps
// (resolve split, maybe open Checkout) are identical for both, so they live
// here once instead of being duplicated twice.
//
// Returns { walletCheckoutIntentId, gatewayPaymentId, gatewaySignature }
// on success — gatewayPaymentId/gatewaySignature are null when the wallet
// covered the total amount fully (no Checkout ever opened).
// Returns null if the user dismissed the Razorpay modal (not an error).
// Throws on any other failure.

import { walletAPI } from '../services/api';
import { openRazorpayCheckout } from '../services/razorpay';

/**
 * @param {object} params
 * @param {string} params.patientId
 * @param {string} params.referenceType   'LAB_ORDER' | 'APPOINTMENT'
 * @param {(totalPatientId: string) => Promise<{data: object}>} params.createOrderCall
 *   The existing server call that ALSO resolves the real price server-side —
 *   e.g. paymentAPI.createLabTestOrder(...) or the appointment equivalent —
 *   called with paymentMode: 'WALLET_BALANCE' already set by the caller.
 *   Must resolve to a response shaped like PaymentController's wallet
 *   branch: { walletCheckoutIntentId, walletContributionMinorUnits,
 *             gatewayContributionMinorUnits, razorpayOrderId, provider }.
 * @param {object} [params.checkoutDisplay]  { name, description, prefill }
 *   passed through to openRazorpayCheckout when a gateway portion exists.
 */
export async function runWalletCheckout({ createOrderCall, checkoutDisplay = {} }) {
  const { data: split } = await createOrderCall();

  if (!split.gatewayContributionMinorUnits || split.gatewayContributionMinorUnits <= 0) {
    // Wallet covered everything — no Checkout modal needed at all.
    return {
      walletCheckoutIntentId: split.walletCheckoutIntentId,
      gatewayPaymentId: null,
      gatewaySignature: null,
    };
  }

  const result = await openRazorpayCheckout({
    amount: split.gatewayContributionMinorUnits,
    currency: 'INR',
    name: checkoutDisplay.name || 'Previu Health',
    description: checkoutDisplay.description || 'Payment',
    orderId: split.razorpayOrderId,
    prefill: checkoutDisplay.prefill || {},
  });

  if (!result) {
    // User dismissed the modal. The wallet portion was NOT debited yet —
    // completeIntent() (server-side) only runs after this returns, so
    // nothing needs to be rolled back here.
    return null;
  }

  return {
    walletCheckoutIntentId: split.walletCheckoutIntentId,
    gatewayPaymentId: result.razorpay_payment_id,
    gatewaySignature: result.razorpay_signature,
  };
}

/** Convenience re-export so callers don't also need to import walletAPI directly for a balance check. */
export const getWalletBalance = (patientId) => walletAPI.getBalance(patientId);
