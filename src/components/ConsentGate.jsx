// src/components/ConsentGate.jsx
// Wraps the patient portal. A patient with no consent on file (a navigator-created, imported or CTC patient, before
// their first sign-in) sees the consent screen first, and gets into the app only after accepting (DPDP Act 2023 §6,
// audit F-23 tasks D4/D5). Everyone else passes straight through.
//
// The check uses GET /patients/{id}/consents (consentAPI.list): coreConsentStatus NOT_RECORDED means "ask". ACTIVE and
// WITHDRAWN pass (a withdrawn patient manages consent in Settings, and the server blocks processing). If the check
// itself fails the patient is NOT locked out: the server-side processing gate still protects the data.
//
// Accepting calls consentAPI.grant(patientId, 'CORE_SERVICE'). The optional layers (lab results, research) are not
// offered here yet: the server records CORE_SERVICE only until D4 adds their consent text.
//
// Styling: shared index.css classes only (.login-*, .invite-*, .alert-*).

import React, { useEffect, useState } from 'react';
import { consentAPI } from '../services/api';
import { CORE_CONSENT_TEXT } from './ConsentCapture';

// Patients already confirmed this session, so moving between pages does not re-check.
const confirmed = new Set();

export default function ConsentGate({ patientId, children }) {
  const [state, setState]   = useState(confirmed.has(patientId) ? 'ok' : 'checking');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy]     = useState(false);
  const [error, setError]   = useState('');

  useEffect(() => {
    if (!patientId || confirmed.has(patientId)) { setState('ok'); return undefined; }
    let cancelled = false;
    consentAPI.list(patientId)
      .then(res => {
        if (cancelled) return;
        if (res.data?.coreConsentStatus === 'NOT_RECORDED') { setState('needed'); return; }
        confirmed.add(patientId);
        setState('ok');
      })
      .catch(() => { if (!cancelled) setState('ok'); });   // never lock a patient out because the check failed
    return () => { cancelled = true; };
  }, [patientId]);

  async function accept() {
    setBusy(true);
    setError('');
    try {
      await consentAPI.grant(patientId, 'CORE_SERVICE');
      confirmed.add(patientId);
      setState('ok');
    } catch (e) {
      setError(e?.response?.data?.message || 'Could not record your consent. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    ['previu_patient', 'previu_token'].forEach(k => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
    window.location.assign('/login');
  }

  if (state === 'checking') return <div className="skeleton skeleton--row" aria-label="Loading" />;
  if (state === 'ok') return children;

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-sub" style={{ marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 700 }}>
          Your data, your choice
        </div>
        <div className="login-title">Before we continue</div>
        <div className="login-sub">Previu handles sensitive health information. Please read and choose below.</div>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <div className="invite-consent" tabIndex={0} aria-label="Consent text">{CORE_CONSENT_TEXT}</div>

        <label className="invite-check">
          <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
          <span>I agree to Previu processing my health data as described above. <b>(Required)</b></span>
        </label>

        <button type="button" className="login-btn" disabled={!agreed || busy} onClick={accept}>
          {busy ? 'Saving…' : 'Continue'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" style={{ display: 'block', margin: '14px auto 0' }} onClick={signOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}
