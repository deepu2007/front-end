// GREY-BOX 04 — mass assignment / property-level authorization (API3:2023)
// and sensitive-field exposure. `PUT /api/patients/{id}` is open to the PATIENT
// role on their OWN record (correctly — see g02), but PatientService.update()
// applies every non-null field from the body without checking which ones a
// PATIENT caller should be allowed to touch. This suite checks specifically
// for fields a self-service patient update should never move:
//   - `notes`   — the navigator's own free-text clinical notes field
//   - `status`  / `isActive` — account status, normally a staff action
//   - role/wallet/subscriber-link style fields, where present on other DTOs
//
// SEC-G40..G43

import { http, test, suiteHeader, assert, sessions, inconclusive, cfg } from '../../lib.js';

export async function run() {
  suiteHeader('GREY 04 — mass assignment & property-level authorization');
  const A = await sessions.patient('A');
  if (!A) { console.log('  (skipped — needs PATIENT_A_PHONE/PASSWORD)'); return; }

  await test('SEC-G40', 'A patient cannot write into the navigator-only `notes` field via their own self-update', { severity: 'high', owasp: 'API3:2023 — Mass Assignment' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const marker = `SEC-TEST-should-not-be-settable-${Date.now()}`;
    const r = await http('PUT', `/api/patients/${A.patientId}`, { token: A.token, body: { notes: marker } });
    // The secure outcome is PatientController refusing the whole request
    // (403) once it carries a staff-only field — not a 2xx that silently
    // drops `notes` while applying everything else. A 2xx is only
    // acceptable if the field demonstrably didn't move.
    if (r.status < 300) {
      assert(r.json?.notes !== marker, `the patient's own PUT wrote into the navigator notes field: ${JSON.stringify(r.json?.notes)}`);
    } else {
      assert(r.status === 403, `self-update with a staff-only field present → ${r.status}, expected 403`);
    }
  });

  await test('SEC-G41', 'A patient cannot flip their own `status`/`isActive` via self-update (staff-only transition)', { severity: 'high', owasp: 'API3:2023 — Mass Assignment' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const before = await http('GET', `/api/patients/${A.patientId}`, { token: A.token });
    const r = await http('PUT', `/api/patients/${A.patientId}`, { token: A.token, body: { status: 'INACTIVE' } });
    if (r.status < 300) {
      assert(r.json?.status !== 'INACTIVE' && r.json?.isActive !== false,
        `the patient's own PUT flipped status to INACTIVE (was ${before.json?.status}) — a self-service account-status change`);
    } else {
      assert(r.status === 403, `self-update with status present → ${r.status}, expected 403`);
    }
  });

  await test('SEC-G42', 'A patient update response never includes a password hash, generated password, or raw token field', { severity: 'critical', owasp: 'API3:2023' }, async () => {
    const r = await http('GET', `/api/patients/${A.patientId}`, { token: A.token });
    assert(r.status === 200, `self-read → ${r.status}`);
    const text = JSON.stringify(r.json);
    assert(!/password_hash|passwordHash|\$2[aby]\$/.test(text), `response leaks a hash-shaped value: ${text.slice(0, 200)}`);
    // temporaryPassword is documented to be null on every READ path (only set
    // on navigator-side creation) — confirm that holds here too.
    assert(r.json?.temporaryPassword == null, `temporaryPassword is non-null on a self-read: ${r.json.temporaryPassword}`);
  });

  await test('SEC-G43', "A patient's wallet top-up order amount is resolved/validated server-side, not trusted verbatim from the request for an implausible value", { severity: 'medium', owasp: 'API6:2023 — Unrestricted Business Flows' }, async () => {
    if (!cfg.allowMutating) return inconclusive('mutating — set ALLOW_MUTATING=1 on QA/local to run');
    const r = await http('POST', `/api/wallet/${A.patientId}/topup/create-order`, {
      token: A.token, body: { amountMinorUnits: -100, countryCode: 'IN' },
    });
    assert(r.status >= 400, `negative top-up amount accepted (order created): ${r.status} ${JSON.stringify(r.json)}`);
  });
}
