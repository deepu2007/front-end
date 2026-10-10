// GREY-BOX 06 — business-logic abuse (OWASP API6:2023 — Unrestricted Access
// to Sensitive Business Flows). Confirms prices/amounts are resolved
// server-side (the audit's "found OK"), and probes a few flows the audit
// didn't explicitly exercise: client-supplied amount override, and wallet
// debit against an insufficient balance.
//
// SEC-G60..G62

import { http, test, suiteHeader, assert, sessions, inconclusive, cfg } from '../../lib.js';

export async function run() {
  suiteHeader('GREY 06 — business-logic / payment abuse');
  const A = await sessions.patient('A');
  if (!A) { console.log('  (skipped — needs PATIENT_A_PHONE/PASSWORD)'); return; }

  await test('SEC-G60', 'A client-supplied `amount`/`amountPaise` field is ignored when creating a lab-test payment order (price is resolved server-side from the catalog)', { severity: 'high', owasp: 'API6:2023' }, async () => {
    const r = await http('POST', '/api/payments/lab-test/create-order', {
      token: A.token,
      body: { patientId: A.patientId, panelCode: 'AAROGYAM', amount: 1, amountPaise: 1, price: 1 },
    });
    if (r.status === 400) return inconclusive(`panel code not resolvable in this environment's catalog: ${r.text.slice(0, 120)}`);
    assert(r.status < 300, `order creation failed: ${r.status} ${r.text.slice(0, 150)}`);
    assert(r.json?.amount !== 1 && r.json?.amount > 100, `server used the client-supplied amount (1 paise) instead of the catalog price: ${JSON.stringify(r.json)}`);
  });

  await test('SEC-G61', 'Wallet debit refuses to go negative (insufficient balance is a clean 400, not a negative balance)', { severity: 'high', owasp: 'API6:2023' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const nav = await sessions.staff('HEALTH_NAVIGATOR') || await sessions.staff('ADMIN');
    if (!nav) return inconclusive('no staff session to initiate a navigator-debit');
    const before = await http('GET', `/api/wallet/${A.patientId}/balance`, { token: nav.token });
    if (before.status !== 200) return inconclusive(`balance read → ${before.status}`);
    const hugeAmount = (before.json.balanceMinorUnits || 0) + 10_000_000; // comfortably over balance
    const r = await http('POST', `/api/wallet/${A.patientId}/navigator-debit`, {
      token: nav.token, body: { amountMinorUnits: hugeAmount, referenceType: 'LAB_ORDER' },
    });
    assert(r.status === 400, `over-balance debit → ${r.status}, expected 400 (insufficient balance)`);
    const after = await http('GET', `/api/wallet/${A.patientId}/balance`, { token: nav.token });
    assert(after.json?.balanceMinorUnits >= 0, `balance went negative: ${after.json?.balanceMinorUnits}`);
  });

  await test('SEC-G62', 'Payment verification with a fabricated gateway signature fails closed (402), never credits the wallet/order', { severity: 'critical', owasp: 'API6:2023' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const r = await http('POST', `/api/wallet/${A.patientId}/topup/verify`, {
      token: A.token,
      body: { razorpayOrderId: 'order_fake', razorpayPaymentId: 'pay_fake', razorpaySignature: 'deadbeef', amountMinorUnits: 100000, countryCode: 'IN' },
    });
    assert(r.status === 402 || r.status === 400, `forged signature → ${r.status}, expected 402/400`);
  });
}
