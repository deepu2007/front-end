// src/context/PatientContext.js
// Mirrors AuthContext pattern but for patient sessions.
// Reads previu_patient + previu_token from localStorage (set by PatientLoginPage / WelcomePage).

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { patientAPI } from '../services/api';

const PatientContext = createContext(null);

// Derives the plan the shell displays. Kept here rather than in a component so
// the sidebar chip, the notification bell and the subscription page can never
// disagree about which plan a patient is on.
//
// 12 Aug 2026 — the plan NAME is no longer derived here. The backend resolves
// it once in PatientPlanCatalog.java (Guardian Dubai wins over any domestic
// tier; a null or lapsed subscription reads as "Record Vault Plan") and ships
// it as profile.planLabel / planCode / guardianDubai. This function now only
// decides what the shell does with that answer — whether to nudge an upgrade,
// and what secondary line to show beside it — so the navigator portal and the
// patient portal cannot end up calling the same patient two different things.
//
// Three states, in precedence order:
//   1. Covered by a subscriber — an NRI subscriber enrolled this patient, so
//      their care is paid for under the subscriber's plan and this patient must
//      not be sold one of their own. PatientPlanController is explicitly for a
//      patient paying for themselves; the two are separate systems by design
//      (see its Javadoc), and nothing reconciles a double purchase.
//   2. On a paid tier — subscriptionStatus ACTIVE and not past renewal.
//   3. Record Vault — everyone else. There is no "no plan" state in the
//      product: a patient without a subscription is on the baseline tier.
export function derivePlan(profile) {
  if (!profile) {
    return { loading: true, isPaid: false, coveredBySubscriber: false, label: '—' };
  }

  // planLabel is absent only on a payload that predates it; fall back to the
  // baseline name rather than rendering a blank chip.
  const label = profile.planLabel || 'Record Vault Plan';
  const guardianDubai = Boolean(profile.guardianDubai);

  if (profile.subscriberId || guardianDubai) {
    return {
      loading: false,
      // Covered counts as paid for prompting purposes — never nudge this
      // patient to buy a plan they already benefit from.
      isPaid: true,
      coveredBySubscriber: true,
      guardianDubai,
      subscriberName: profile.subscriberName || null,
      label,
      detail: profile.subscriberName ? `by ${profile.subscriberName}` : 'by a subscriber',
    };
  }

  const renewalAt = profile.subscriptionRenewalAt ? new Date(profile.subscriptionRenewalAt) : null;
  const active = profile.subscriptionStatus === 'ACTIVE' && (!renewalAt || renewalAt > new Date());

  if (active) {
    return {
      loading: false,
      isPaid: true,
      coveredBySubscriber: false,
      guardianDubai: false,
      label,
      detail: renewalAt
        ? `renews ${renewalAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
        : 'active',
      renewalAt,
    };
  }

  return {
    loading: false,
    isPaid: false,
    coveredBySubscriber: false,
    guardianDubai: false,
    label,
    detail: 'upgrade for more',
  };
}

export function PatientProvider({ children }) {
  const navigate = useNavigate();
  const [patient, setPatient] = useState(() => {
    try {
      const raw = localStorage.getItem('previu_patient');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });

  // The cached `patient` above comes from the login response, which is a thin
  // map (token/patientId/name/phone/email) carrying no subscription or
  // subscriber fields at all — and it would go stale the moment a patient
  // subscribes or a navigator links them to a subscriber. `profile` is the
  // live record from GET /api/patients/{id}, which a patient may read for
  // themselves (PatientAccessGuard.isSelfOrStaff).
  const [profile, setProfile] = useState(null);

  // Keep in sync if another tab logs in/out
  useEffect(() => {
    function onStorage(e) {
      if (e.key === 'previu_patient') {
        try {
          setPatient(e.newValue ? JSON.parse(e.newValue) : null);
        } catch { setPatient(null); }
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const patientId = patient?.id;

  const refreshProfile = useCallback(() => {
    if (!patientId) { setProfile(null); return; }
    patientAPI.get(patientId)
      .then(res => setProfile(res.data))
      // Silent by design: the shell falls back to the cached patient for name
      // and initials, and the plan chip simply doesn't render. A failed
      // profile fetch must not block the portal.
      .catch(() => { /* keep whatever we already had */ });
  }, [patientId]);

  useEffect(() => { refreshProfile(); }, [refreshProfile]);

  function logout() {
    localStorage.removeItem('previu_token');
    localStorage.removeItem('previu_patient');
    setPatient(null);
    setProfile(null);
    navigate('/login');
  }

  // Sprint 13 fix: same-tab localStorage writes don't fire the 'storage' event,
  // so PatientLoginPage.jsx must call refreshPatient() after writing previu_patient.
  // This re-reads the key and updates React state so child components (e.g.
  // PatientOnboardingPage) get a non-null patient.id immediately after login.
  function refreshPatient() {
    try {
      const raw = localStorage.getItem('previu_patient');
      setPatient(raw ? JSON.parse(raw) : null);
    } catch { setPatient(null); }
  }

  const plan = derivePlan(profile);

  return (
    <PatientContext.Provider
      value={{ patient, profile, plan, logout, refreshPatient, refreshProfile }}
    >
      {children}
    </PatientContext.Provider>
  );
}

export function usePatient() {
  return useContext(PatientContext);
}
