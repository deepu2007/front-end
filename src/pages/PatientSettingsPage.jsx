// src/pages/PatientSettingsPage.jsx
// Route: /patient/settings
// Patient can update name, email and set or change their password.
// Uses PUT /api/patients/{id}, GET /api/patient-auth/me and
// POST /api/patient-auth/change-password

import React, { useState } from 'react';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import api from '../services/api';
import HealthProfileForm from '../components/HealthProfileForm';
import SymptomLogSection from '../components/SymptomLogSection';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

const inputStyle = (extra = {}) => ({
  width: '100%', boxSizing: 'border-box',
  border: '1.5px solid var(--border)',
  borderRadius: 'var(--radius-md)',
  padding: '11px 14px', fontSize: 14,
  fontFamily: 'var(--font-body)',
  color: 'var(--text-primary)',
  background: 'var(--bg-subtle)',
  outline: 'none',
  transition: 'border-color 0.2s',
  ...extra,
});

const labelStyle = {
  fontSize: 13, fontWeight: 500,
  color: 'var(--text-secondary)',
  display: 'block', marginBottom: 6,
};

function Section({ title, children }) {
  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg)',
      padding: '24px 28px',
      marginBottom: 20,
      boxShadow: 'var(--shadow-sm)',
    }}>
      <div style={{
        fontSize: 15, fontWeight: 700,
        color: 'var(--text-primary)',
        marginBottom: 20,
        paddingBottom: 12,
        borderBottom: '1px solid var(--border)',
      }}>
        {title}
      </div>
      {children}
    </div>
  );
}

export default function PatientSettingsPage() {
  const { patient, refreshPatient, profile, refreshProfile } = usePatient();

  // Profile form
  const [profileForm, setProfileForm] = useState({
    firstName: patient?.firstName || '',
    lastName:  patient?.lastName  || '',
    email:     patient?.email     || '',
    // patient (login-cached) never carries gender at all; profile (the live
    // GET /api/patients/{id} record) is the real source of truth for it.
    gender:    profile?.gender    || patient?.gender || '',
  });

  // profile loads asynchronously after mount — backfill gender once it
  // arrives if the form doesn't already have a value from the line above.
  React.useEffect(() => {
    if (profile?.gender) {
      setProfileForm(f => (f.gender ? f : { ...f, gender: profile.gender }));
    }
  }, [profile]);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg,    setProfileMsg]    = useState({ type: '', text: '' });

  // Password form
  const [pwForm, setPwForm] = useState({
    newPassword:     '',
    confirmPassword: '',
  });
  const [showPw,   setShowPw]   = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg,    setPwMsg]    = useState({ type: '', text: '' });

  // Whether this patient has a password at all.
  //
  // null means "not known yet" — either still loading, or the request failed.
  // The copy below falls back to wording that is true in both cases when it is
  // null, so a failed request degrades to the old hedged text rather than
  // asserting something wrong.
  //
  // GET /api/patient-auth/me is the only way to know: password_hash is
  // deliberately absent from every patient DTO, and the endpoint answers only
  // for the holder of the token (asking about someone else's number would be an
  // account-enumeration oracle).
  const [hasPassword, setHasPassword] = useState(null);

  React.useEffect(() => {
    const token = localStorage.getItem('previu_token');
    if (!token) return;
    let cancelled = false;
    fetch(`${API_BASE}/patient-auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!cancelled && data && typeof data.hasPassword === 'boolean') {
          setHasPassword(data.hasPassword);
        }
      })
      .catch(() => { /* leave null — copy stays neutral */ });
    return () => { cancelled = true; };
  }, []);

  // ── Health profile data — loaded from API on mount ─────────────────────
  const [healthData,      setHealthData]      = useState(null);
  const [healthLoading,   setHealthLoading]   = useState(true);

  // Load current health data from backend
  React.useEffect(() => {
    if (!patient?.id) return;
    const token = localStorage.getItem('previu_token');
    fetch(`${API_BASE}/patients/${patient.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(r => r.json())
      .then(data => {
        setHealthData({
          medicalHistory:     data.medicalHistory     || '',
          allergies:          data.allergies           || '',
          currentMedications: data.currentMedications || '',
        });
      })
      .catch(() => setHealthData({}))
      .finally(() => setHealthLoading(false));
  }, [patient?.id]);

  const setProfile = k => e => setProfileForm(f => ({ ...f, [k]: e.target.value }));
  const setPw      = k => e => setPwForm(f => ({ ...f, [k]: e.target.value }));

  const initials = `${patient?.firstName?.[0] ?? ''}${patient?.lastName?.[0] ?? ''}`.toUpperCase();

  // ── Update profile ──────────────────────────────────────────────────────
  async function handleUpdateProfile(e) {
    e.preventDefault();
    if (!profileForm.firstName.trim() || !profileForm.lastName.trim()) {
      setProfileMsg({ type: 'error', text: 'First and last name are required.' }); return;
    }
    // DEF-023: gender is required on every current creation path — treat it
    // the same way here rather than letting a legacy record stay incomplete
    // forever because the save button never enforced it.
    if (!profileForm.gender) {
      setProfileMsg({ type: 'error', text: 'Gender is required.' }); return;
    }
    setProfileSaving(true); setProfileMsg({ type: '', text: '' });
    try {
      await api.put(`/patients/${patient.id}`, {
        firstName: profileForm.firstName.trim(),
        lastName:  profileForm.lastName.trim(),
        email:     profileForm.email.trim() || undefined,
        gender:    profileForm.gender,
      });
      // Update localStorage
      const updated = { ...patient,
        firstName: profileForm.firstName.trim(),
        lastName:  profileForm.lastName.trim(),
        email:     profileForm.email.trim(),
        gender:    profileForm.gender,
      };
      localStorage.setItem('previu_patient', JSON.stringify(updated));
      // Same-tab localStorage writes don't fire the 'storage' event, so without
      // this the context's `patient` stays stale for things like the header name.
      refreshPatient();
      // profile (not patient) is what the gender warnings actually check —
      // refetch it so this page and the shell's MissingGenderBanner drop the
      // warning immediately everywhere, without needing a reload.
      refreshProfile();
      setProfileMsg({ type: 'success', text: 'Profile updated successfully!' });
    } catch (err) {
      setProfileMsg({ type: 'error',
        text: err.response?.data?.message || 'Failed to update profile. Please try again.' });
    } finally { setProfileSaving(false); }
  }

  // ── Change password ─────────────────────────────────────────────────────
  async function handleChangePassword(e) {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) {
      setPwMsg({ type: 'error', text: 'Password must be at least 8 characters.' }); return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwMsg({ type: 'error', text: 'Passwords do not match.' }); return;
    }
    setPwSaving(true); setPwMsg({ type: '', text: '' });
    try {
      const token = localStorage.getItem('previu_token');
      const res = await fetch(`${API_BASE}/patient-auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ phone: patient.phone, newPassword: pwForm.newPassword }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || 'Failed to change password.');
      }
      setPwMsg({
        type: 'success',
        text: hasPassword === false
          ? 'Password set. You can now sign in with your phone and this password, '
            + 'or keep using the WhatsApp OTP.'
          : 'Password saved. You can now sign in with it.',
      });
      setPwForm({ newPassword: '', confirmPassword: '' });
      // They have one now, so the section stops offering to set a first password.
      setHasPassword(true);
    } catch (err) {
      setPwMsg({ type: 'error', text: err.message || 'Failed to change password.' });
    } finally { setPwSaving(false); }
  }

  return (
    <PatientAppShell breadcrumbs={[{ label: 'Settings' }]}>

      {/* Profile hero */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 16,
        marginBottom: 28,
        background: 'linear-gradient(135deg, var(--brand-dark) 0%, #1a3050 100%)',
        borderRadius: 'var(--radius-lg)', padding: '22px 28px',
      }}>
        <div style={{
          width: 56, height: 56, borderRadius: '50%', flexShrink: 0,
          background: 'linear-gradient(135deg, var(--brand-accent), #8a6020)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 22, fontWeight: 800, color: '#fff',
          boxShadow: '0 0 0 3px rgba(184,132,58,0.3)',
        }}>
          {initials}
        </div>
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 20,
            fontWeight: 700, color: '#fff', marginBottom: 3 }}>
            {patient?.firstName} {patient?.lastName}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
            {patient?.phone} {patient?.email ? `· ${patient.email}` : ''}
          </div>
        </div>
      </div>

      {/* ── Edit Profile ── */}
      <Section title="✏️ Edit Profile">
        {profileMsg.text && (
          <div style={{
            padding: '10px 14px', borderRadius: 8, fontSize: 13, marginBottom: 16,
            background: profileMsg.type === 'success' ? '#f0fdf4' : '#fee2e2',
            color:      profileMsg.type === 'success' ? '#166534' : '#c0392b',
            border:     `1px solid ${profileMsg.type === 'success' ? '#86efac' : '#fca5a5'}`,
          }}>
            {profileMsg.type === 'success' ? '✓ ' : '⚠️ '}{profileMsg.text}
          </div>
        )}
        <form onSubmit={handleUpdateProfile}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div>
              <label style={labelStyle}>First Name <span style={{ color: '#c0392b' }}>*</span></label>
              <input
                style={inputStyle()}
                type="text" value={profileForm.firstName}
                onChange={setProfile('firstName')}
                placeholder="First name" required
                onFocus={e => (e.target.style.borderColor = 'var(--brand-accent)')}
                onBlur={e  => (e.target.style.borderColor = 'var(--border)')}
              />
            </div>
            <div>
              <label style={labelStyle}>Last Name <span style={{ color: '#c0392b' }}>*</span></label>
              <input
                style={inputStyle()}
                type="text" value={profileForm.lastName}
                onChange={setProfile('lastName')}
                placeholder="Last name" required
                onFocus={e => (e.target.style.borderColor = 'var(--brand-accent)')}
                onBlur={e  => (e.target.style.borderColor = 'var(--border)')}
              />
            </div>
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>Email</label>
            <input
              style={inputStyle()}
              type="email" value={profileForm.email}
              onChange={setProfile('email')}
              placeholder="your@email.com"
              onFocus={e => (e.target.style.borderColor = 'var(--brand-accent)')}
              onBlur={e  => (e.target.style.borderColor = 'var(--border)')}
            />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>Gender <span style={{ color: '#c0392b' }}>*</span></label>
            <select
              className="form-select"
              style={inputStyle()}
              value={profileForm.gender}
              onChange={setProfile('gender')}
              required
              onFocus={e => (e.target.style.borderColor = 'var(--brand-accent)')}
              onBlur={e  => (e.target.style.borderColor = 'var(--border)')}
            >
              <option value="">Select gender</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
              <option value="OTHER">Other</option>
            </select>
            {!profile?.gender && (
              <div style={{ fontSize: 11, color: '#c0392b', marginTop: 4 }}>
                Missing from your profile — some health assessments rely on this. Please set it.
              </div>
            )}
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>Phone</label>
            <input
              style={inputStyle({ opacity: 0.6 })}
              type="tel" value={patient?.phone || ''} disabled
              title="Phone number cannot be changed — it is your login ID"
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              Phone number is your login ID and cannot be changed.
            </div>
          </div>
          <button
            type="submit"
            disabled={profileSaving}
            style={{
              padding: '11px 24px', borderRadius: 'var(--radius-md)',
              background: profileSaving ? 'var(--text-muted)' : 'var(--brand-accent)',
              border: 'none', color: '#fff', fontWeight: 600, fontSize: 14,
              cursor: profileSaving ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
            }}
          >
            {profileSaving ? 'Saving…' : '✓ Save Changes'}
          </button>
        </form>
      </Section>

      {/* ── Password ──
             A patient who registered themselves has never had a password
             (RegisterPage collects no password field) and signs in by WhatsApp
             OTP, so for them this form sets a FIRST password rather than
             changing anything — a different thing to explain.
             GET /api/patient-auth/me tells the two apart; until it answers,
             hasPassword is null and the copy stays true for both. */}
      <Section title={hasPassword === false ? '🔑 Set a Password' : '🔑 Password'}>
        {pwMsg.text && (
          <div style={{
            padding: '10px 14px', borderRadius: 8, fontSize: 13, marginBottom: 16,
            background: pwMsg.type === 'success' ? '#f0fdf4' : '#fee2e2',
            color:      pwMsg.type === 'success' ? '#166534' : '#c0392b',
            border:     `1px solid ${pwMsg.type === 'success' ? '#86efac' : '#fca5a5'}`,
          }}>
            {pwMsg.type === 'success' ? '✓ ' : '⚠️ '}{pwMsg.text}
          </div>
        )}
        <div style={{ fontSize: 13, color: 'var(--text-secondary)',
          fontFamily: 'var(--font-body)', marginBottom: 18, lineHeight: 1.6 }}>
          {hasPassword === false ? (
            <>
              You do not have a password yet — you have been signing in with a
              WhatsApp OTP. Set one here to use the <strong>Password</strong> tab
              on the login screen as well. The OTP keeps working either way, so
              this is an addition, not a replacement.
            </>
          ) : hasPassword === true ? (
            <>
              Change the password you sign in with. You will not be asked for your
              current one — you are already signed in. The WhatsApp OTP keeps
              working either way.
            </>
          ) : (
            <>
              Set or change the password you sign in with. If you have been signing
              in with a WhatsApp OTP, setting one here lets you use the Password
              tab on the login screen instead — the OTP keeps working either way.
            </>
          )}
        </div>
        <form onSubmit={handleChangePassword} style={{ maxWidth: 380 }}>
          <div style={{ marginBottom: 14 }}>
            <label style={labelStyle}>New Password <span style={{ color: '#c0392b' }}>*</span></label>
            <div style={{ position: 'relative' }}>
              <input
                style={inputStyle({ paddingRight: 56 })}
                type={showPw ? 'text' : 'password'}
                value={pwForm.newPassword}
                onChange={setPw('newPassword')}
                placeholder="Min 8 characters" required minLength={8}
                onFocus={e => (e.target.style.borderColor = 'var(--brand-accent)')}
                onBlur={e  => (e.target.style.borderColor = 'var(--border)')}
              />
              <button type="button" onClick={() => setShowPw(p => !p)}
                style={{
                  position: 'absolute', right: 12, top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer',
                  color: 'var(--text-muted)', fontSize: 13, fontWeight: 500,
                }}>
                {showPw ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>Confirm Password <span style={{ color: '#c0392b' }}>*</span></label>
            <input
              style={inputStyle()}
              type={showPw ? 'text' : 'password'}
              value={pwForm.confirmPassword}
              onChange={setPw('confirmPassword')}
              placeholder="Repeat password" required
              onFocus={e => (e.target.style.borderColor = 'var(--brand-accent)')}
              onBlur={e  => (e.target.style.borderColor = 'var(--border)')}
            />
            {pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword && (
              <div style={{ fontSize: 12, color: '#c0392b', marginTop: 4 }}>
                Passwords do not match
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={pwSaving || (pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword)}
            style={{
              padding: '11px 24px', borderRadius: 'var(--radius-md)',
              background: pwSaving ? 'var(--text-muted)' : 'var(--brand-dark)',
              border: 'none', color: '#fff', fontWeight: 600, fontSize: 14,
              cursor: pwSaving ? 'not-allowed' : 'pointer', fontFamily: 'inherit',
            }}
          >
            {pwSaving
              ? 'Saving…'
              : hasPassword === false ? '🔑 Set Password' : '🔑 Save Password'}
          </button>
        </form>
      </Section>

      {/* ── Health Profile ── */}
      <Section title="🩺 Health Profile">
        <div style={{ fontSize: 13, color: 'var(--text-secondary)',
          fontFamily: 'var(--font-body)', marginBottom: 20, lineHeight: 1.6 }}>
          Your conditions, family history, medications and allergies are used to personalise
          your triage thresholds and care recommendations. Updates take effect on your next report.
        </div>
        {healthLoading ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)', padding: '12px 0' }}>
            Loading your health profile…
          </div>
        ) : (
          <HealthProfileForm
            patient={patient}
            initialData={healthData}
            saveLabel="✓ Save health profile"
            onSave={() => {}}
            compact
          />
        )}
      </Section>

      <Section title="📋 Symptom Log">
        <SymptomLogSection patient={patient} />
      </Section>

    </PatientAppShell>
  );
}
