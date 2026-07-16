// src/components/features/chat/LabTestPaymentCard.jsx
//
// 15 Jul 2026 — new. Renders when the chat's order_lab_test create_order
// action resolves — clicking the card opens Razorpay's standard Checkout
// modal (confirmed with Deepu: the actual generic Razorpay UI, not a custom
// panel or embedded screen — see toolRouter.js's handleOrderLabTest
// comments for why). The card itself, not the tool call, is what triggers
// payment; the actual Thyrocare order is only created after a verified
// payment succeeds (src/utils/labTestPayment.js).

import React, { useState } from 'react';
import { payAndCreateLabTestOrder } from '../../../utils/labTestPayment';

const C = {
  navy:       '#0d1e35',
  gold:       '#b8843a',
  goldLight:  '#f5ede0',
  goldBorder: '#e8d0aa',
  white:      '#ffffff',
  textPrimary:'#1a1a2e',
  textMuted:  '#9c9488',
  good:       '#1a7a4a',
  goodTint:   '#e8f5ee',
  bad:        '#9b2c2c',
  badTint:    '#eccfc5',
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

  const handleClick = async () => {
    if (status === 'processing' || status === 'success') return;
    setStatus('processing');
    setMessage('');

    const result = await payAndCreateLabTestOrder({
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

  return (
    <div style={{ maxWidth: 320 }}>
      <div
        role="button"
        tabIndex={clickable ? 0 : -1}
        onClick={clickable ? handleClick : undefined}
        onKeyDown={(e) => {
          if (clickable && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); handleClick(); }
        }}
        style={{
          border: `1.5px solid ${status === 'success' ? C.good : status === 'failed' ? C.bad : C.goldBorder}`,
          borderRadius: 12,
          overflow: 'hidden',
          cursor: clickable ? 'pointer' : 'default',
          background: C.white,
          boxShadow: '0 1px 3px rgba(13,30,53,0.08)',
        }}
      >
        <div style={{ background: C.navy, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16 }}>🧪</span>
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
            <div style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '8px 12px', borderRadius: 8,
              background: status === 'failed' ? C.badTint : C.goldLight,
              border: `1px solid ${status === 'failed' ? C.bad : C.goldBorder}`,
              fontSize: 12, fontWeight: 600,
              color: status === 'failed' ? C.bad : C.gold,
            }}>
              {status === 'processing' ? '⏳ Processing…' : status === 'failed' ? '⚠ Retry payment' : '💳 Pay & Book Test'}
            </div>
          )}
        </div>
      </div>

      {status === 'failed' && message && (
        <div style={{ marginTop: 6, fontSize: 11, color: C.bad }}>{message}</div>
      )}
    </div>
  );
}
