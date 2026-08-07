// src/pages/PatientSubscriptionPage.jsx
// Route: /patient/subscription
//
// Enhancement #3, 30 Jul 2026: domestic (non-Dubai) patients get their own
// ₹250/year BASIC plan. Deliberately built as a patient-facing page (not
// routed through the Subscriber/beneficiary system) — this is a patient
// paying for themselves, not an NRI paying for someone else. See
// PatientPlanController.java's Javadoc for the backend side of this
// distinction.
//
// No Figma frame exists for this screen — single-plan layout matching the
// simpler shape of what's actually being offered (one plan, one currency,
// one gateway), rather than reusing SubscriberPlanPage's household-size/
// multi-currency machinery which doesn't apply here.

import { useState } from 'react';
import { usePatient } from '../context/PatientContext';
import { PatientAppShell } from '../components/PatientLayout';
import WalletBillingTabs from '../components/WalletBillingTabs';
import { patientPlanAPI } from '../services/api';
import { useToast } from '../context/ToastContext';
import { openRazorpayCheckout } from '../services/razorpay';

async function handleDownloadPlanInvoice(patientId, toast, setDownloading) {
  if (!patientId) return;
  setDownloading(true);
  try {
    const res = await patientPlanAPI.downloadInvoice(patientId);
    const win = window.open(res.data.downloadUrl, '_blank', 'noopener');
    if (!win) toast.error('Pop-up blocked — please allow pop-ups for this site and try again.');
  } catch (err) {
    toast.error(err.response?.data?.message || 'Could not generate an invoice for your plan.');
  } finally {
    setDownloading(false);
  }
}

function isStillActive(patient) {
  if (patient?.subscriptionStatus !== 'ACTIVE' || !patient?.subscriptionRenewalAt) return false;
  return new Date(patient.subscriptionRenewalAt) > new Date();
}

export default function PatientSubscriptionPage() {
  const { patient, plan, refreshPatient, refreshProfile } = usePatient();
  const { toast } = useToast();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);

  const active = isStillActive(patient);

  async function handleSubscribe() {
    if (submitting || !patient?.id) return;
    setSubmitting(true); setError('');
    try {
      const orderRes = await patientPlanAPI.createOrder(patient.id, 'BASIC');
      const order = orderRes.data;

      const response = await openRazorpayCheckout({
        amount: order.amountMinorUnits,
        currency: order.currency,
        name: 'Previu Health',
        description: 'Previu BASIC plan',
        orderId: order.gatewayOrderId,
        prefill: {
          name: `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
          contact: patient.phone,
        },
        themeColor: '#0d1e35',
      });
      if (!response) { setSubmitting(false); return; } // user dismissed checkout

      await patientPlanAPI.verifyOrder(patient.id, {
        plan: 'BASIC',
        gatewayOrderId: response.razorpay_order_id,
        gatewayPaymentId: response.razorpay_payment_id,
        gatewaySignature: response.razorpay_signature,
      });

      // refreshPatient() only re-reads localStorage — it doesn't re-fetch
      // from the API — so update the cached patient object first, same
      // pattern SubscriberCheckoutPage.jsx already uses for this exact
      // "refresh() doesn't refetch" gotcha.
      const renewalAt = new Date();
      renewalAt.setFullYear(renewalAt.getFullYear() + 1);
      const updated = {
        ...patient,
        subscriptionStatus: 'ACTIVE',
        subscriptionPlan: 'BASIC',
        subscriptionRenewalAt: renewalAt.toISOString(),
      };
      localStorage.setItem('previu_patient', JSON.stringify(updated));
      refreshPatient?.();
      // Also re-read the server record, which is what the sidebar plan chip
      // and the notification bell derive from — without this they keep
      // showing "Free" until the next page load.
      refreshProfile?.();

      toast.success('Your plan is active!');
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not complete your subscription.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PatientAppShell breadcrumbs={[{ label: 'Wallet & Billing', to: '/patient/wallet' }, { label: 'Subscription' }]}>
      <div style={{ padding: 24, maxWidth: 480, margin: '0 auto' }}>
        <WalletBillingTabs />
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700,
          color: 'var(--brand-dark)', margin: '0 0 4px 0',
        }}>
          My Plan
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '0 0 20px 0' }}>
          Billed in INR, once a year.
        </p>

        {plan?.coveredBySubscriber ? (
          /* A patient enrolled by a subscriber is already covered under that
             subscriber's plan. PatientPlanController exists for a patient
             paying for themselves and is a deliberately separate system from
             the Subscriber one (see its Javadoc) — nothing reconciles a double
             purchase, so selling a second plan here would just take money for
             cover the patient already has. */
          <div className="card" style={{ borderLeft: '3px solid var(--green)' }}>
            <div className="card-title" style={{ marginBottom: 8 }}>Covered by your subscriber</div>
            <div className="field-text">
              Your Previu membership is paid for
              {plan.subscriberName ? <> by <strong>{plan.subscriberName}</strong></> : ' by your subscriber'}.
              There's nothing for you to buy — and any change to the plan is made
              from their account.
            </div>
          </div>
        ) : active ? (
          <div style={{
            border: '1px solid var(--border, #e5e1d8)', borderRadius: 12, padding: 24,
            background: 'var(--green-bg)', color: 'var(--green)',
          }}>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 6 }}>Plan: BASIC — Active</div>
            <div style={{ fontSize: 13 }}>
              Renews on {new Date(patient.subscriptionRenewalAt).toLocaleDateString(undefined, {
                year: 'numeric', month: 'long', day: 'numeric',
              })}
            </div>
            <button
              type="button"
              onClick={() => handleDownloadPlanInvoice(patient.id, toast, setDownloadingInvoice)}
              disabled={downloadingInvoice}
              style={{
                marginTop: 14, background: 'none', border: '1px solid var(--green)',
                borderRadius: 'var(--radius-sm)', padding: '7px 14px', fontSize: 13, fontWeight: 600,
                color: 'var(--green)', cursor: downloadingInvoice ? 'not-allowed' : 'pointer',
              }}
            >
              {downloadingInvoice ? 'Generating…' : '⬇ Download Invoice'}
            </button>
          </div>
        ) : (
          <div style={{
            border: '2px solid var(--brand-accent)', borderRadius: 12, padding: 24,
            background: 'var(--bg-surface)',
          }}>
            <div style={{
              fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700,
              color: 'var(--brand-accent)', marginBottom: 6,
            }}>
              BASIC
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, color: 'var(--brand-dark)' }}>
              ₹250
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 20 }}>per year</div>

            {error && (
              <div role="alert" style={{ color: 'var(--red)', fontSize: 13, marginBottom: 16 }}>
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleSubscribe}
              disabled={submitting}
              style={{
                width: '100%', border: 'none', borderRadius: 'var(--radius-md)', padding: '13px 18px',
                fontSize: 15, fontWeight: 600, color: 'var(--text-inverse)', fontFamily: 'var(--font-body)',
                background: submitting ? 'var(--text-muted)' : 'var(--brand-accent)',
                cursor: submitting ? 'not-allowed' : 'pointer',
              }}
            >
              {submitting ? 'Please wait…' : 'Subscribe — ₹250'}
            </button>
          </div>
        )}
      </div>
    </PatientAppShell>
  );
}
