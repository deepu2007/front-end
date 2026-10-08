// src/components/features/chat/LabTestPaymentCard.jsx
//
// 15 Jul 2026 — new. Renders when the chat's order_lab_test create_order
// action resolves — clicking the card opens Razorpay's standard Checkout
// modal (confirmed with Deepu: the actual generic Razorpay UI, not a custom
// panel or embedded screen — see toolRouter.js's handleOrderLabTest
// comments for why). The card itself, not the tool call, is what triggers
// payment; the actual Thyrocare order is only created after a verified
// payment succeeds (src/utils/labTestPayment.js).
//
// 27 Jul 2026 — added a wallet payment option alongside the existing full
// button. Fetches the patient's wallet balance on mount (walletAPI, the
// axios instance from services/api.js — never raw fetch, per
// FIGMA_TO_CODE_CHECKLIST.md); if it's above 0, shows a second button that
// runs the wallet-combined checkout instead of a straight Razorpay charge.

import React, { useState, useEffect } from 'react';
import { payAndCreateLabTestOrder, payAndCreateLabTestOrderWithWallet } from '../../../utils/labTestPayment';
import { walletAPI } from '../../../services/api';
import Icon from '../../Icon';

const C = {
  navy:       'var(--brand-dark)',
  gold:       'var(--amber-text)',
  goldLight:  'var(--amber-bg)',
  goldBorder: 'var(--amber)',
  white:      'var(--bg-surface)',
  textPrimary:'var(--text-primary)',
  textMuted:  'var(--text-muted)',
  good:       'var(--green)',
  goodTint:   'var(--green-bg)',
  bad:        'var(--red)',
  badTint:    'var(--red-bg)',
};

function formatRupees(paise) {
  if (paise == null) return '—';
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}

export default function LabTestPaymentCard({
  patient, panelName, panelCode, testCode, amountPaise, orderPayload,
}) {
  const [status, setStatus]   = useState('idle'); // idle | processing | success | failed
  const [message, setMessage] = useState('');
  const [orderRef, setOrderRef] = useState(null);
  const [walletBalanceMinorUnits, setWalletBalanceMinorUnits] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (patient?.id) {
      walletAPI.getBalance(patient.id)
        .then((res) => { if (!cancelled) setWalletBalanceMinorUnits(res.data.balanceMinorUnits || 0); })
        .catch(() => { /* silent — wallet option just won't show if this fails */ });
    }
    return () => { cancelled = true; };
  }, [patient?.id]);

  const runPayment = async (usingWallet) => {
    if (status === 'processing' || status === 'success') return;
    setStatus('processing');
    setMessage('');

    const payFn = usingWallet ? payAndCreateLabTestOrderWithWallet : payAndCreateLabTestOrder;
    const result = await payFn({
      patientId:    patient?.id,
      panelCode,
      testCode,
      panelName,
      patientName:  `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim(),
      patientEmail: patient?.email,
      patientPhone: patient?.phone,
      orderPayload,
    });

    if (result.success) {
      setStatus('success');
      setOrderRef(result.order?.orderId || result.order?.refOrderNo || null);
      return;
    }

    setStatus('failed');
    if (result.reason === 'payment_cancelled') {
      setMessage('Payment was not completed. Click to try again.');
    } else if (result.reason === 'payment_failed') {
      setMessage(`Payment failed: ${result.message || 'please try again.'}`);
    } else if (result.reason === 'order_creation_failed') {
      // Payment DID succeed here — do not invite the patient to just click
      // and pay again. See labTestPayment.js's own comment on this case.
      setMessage(result.message);
    } else {
      setMessage(result.message || 'Something went wrong. Click to try again.');
    }
  };

  const clickable = status === 'idle' || status === 'failed';
  const showWalletOption = clickable && walletBalanceMinorUnits > 0;

  return (
    <div style={{ maxWidth: 320 }}>
      <div
        style={{
          border: `1.5px solid ${status === 'success' ? C.good : status === 'failed' ? C.bad : C.goldBorder}`,
          borderRadius: 12,
          overflow: 'hidden',
          background: C.white,
          boxShadow: '0 1px 3px rgba(13,30,53,0.08)',
        }}
      >
        <div style={{ background: C.navy, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="vial" size={16} />
          <span style={{ color: C.white, fontSize: 12, fontWeight: 600, letterSpacing: 0.3 }}>
            LAB TEST ORDER
          </span>
        </div>

        <div style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.textPrimary, marginBottom: 4 }}>
            {panelName || panelCode || 'Lab Panel'}
          </div>
          <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 12 }}>
            {formatRupees(amountPaise)}
          </div>

          {status === 'success' ? (
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '8px 12px', borderRadius: 8, background: C.goodTint,
              fontSize: 12, fontWeight: 600, color: C.good,
            }}>
              ✅ Order confirmed{orderRef ? ` — Ref ${orderRef}` : ''}
            </div>
          ) : (
            <>
              <div
                role="button"
                tabIndex={clickable ? 0 : -1}
                onClick={clickable ? () => runPayment(false) : undefined}
                onKeyDown={(e) => {
                  if (clickable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); runPayment(false); }
                }}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  padding: '8px 12px', borderRadius: 8,
                  background: status === 'failed' ? C.badTint : C.goldLight,
                  border: `1px solid ${status === 'failed' ? C.bad : C.goldBorder}`,
                  fontSize: 12, fontWeight: 600,
                  color: status === 'failed' ? C.bad : C.gold,
                  cursor: clickable ? 'pointer' : 'default',
                }}
              >
                {status === 'processing' ? '⏳ Processing…' : status === 'failed' ? '⚠ Retry payment' : '💳 Pay & Book Test'}
              </div>

              {showWalletOption && (
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => runPayment(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); runPayment(true); }
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    padding: '8px 12px', borderRadius: 8, marginTop: 8,
                    background: C.white, border: `1px solid ${C.navy}`,
                    fontSize: 12, fontWeight: 600, color: C.navy, cursor: 'pointer',
                  }}
                >
                  👛 Pay with wallet ({formatRupees(walletBalanceMinorUnits)} available)
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {status === 'failed' && message && (
        <div style={{ marginTop: 6, fontSize: 11, color: C.bad }}>{message}</div>
      )}
    </div>
  );
}
