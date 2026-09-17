// src/pages/PatientLoginPage.jsx
// Route: /login
// Two tabs: OTP (WhatsApp) and Password
// After password login with mustChangePassword=true, shows change-password screen
//
// Sprint 13 changes:
//   1. First-login onboarding redirect — handleAuthSuccess checks
//      localStorage.previu_onboarding_complete and routes accordingly.
//      Also applied in ChangePasswordScreen.onDone.
//   2. Register link added below Staff login link.
//   3. Hardcoded hex (#1a7a3c) replaced with var(--green) throughout.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePatient } from '../context/PatientContext';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// A patient on the HEAVY assistant setting (PatientSettingsPage) skips the
// in-app assistant screen entirely and goes straight to the full external
// chat experience instead.
const HEAVY_CHAT_URL = 'https://qa.previu.health/patient/chat';

// ── Shared styles ────────────────────────────────────────────────────────────
const inputStyle = {
  width: '100%', boxSizing: 'border-box',
  border: '1.5px solid var(--border)',
  borderRadius: 'var(--radius-md)',
  padding: '12px 14px', fontSize: 15,
  fontFamily: 'var(--font-body)',
  color: 'var(--text-primary)',
  background: 'var(--bg-subtle)',
  outline: 'none', transition: 'border-color 0.2s',
};

const primaryBtn = (disabled) => ({
  width: '100%', border: 'none',
  borderRadius: 'var(--radius-md)',
  padding: '13px 18px', fontSize: 15, fontWeight: 600,
  color: 'var(--text-inverse)', cursor: disabled ? 'not-allowed' : 'pointer',
  fontFamily: 'var(--font-body)', marginTop: 8,
  background: disabled ? 'var(--text-muted)' : 'var(--brand-accent)',
  transition: 'background 0.15s',
});

function ErrorMsg({ msg }) {
  if (!msg) return null;
  return <div style={{ fontSize: 13, color: 'var(--red)', marginTop: 8 }}>{msg}</div>;
}

// ── Post-login navigation ────────────────────────────────────────────────────
//
// DEF-046 / TC-P002 — "postLoginRoute not working correctly. All accounts land
// on the same patient dashboard regardless of onboarding state."
//
// The old implementation read the answer out of localStorage:
//
//     const onboardingDone = localStorage.getItem('previu_onboarding_complete');
//
// Onboarding state is a property of the PATIENT, not of the browser. Reading it
// from localStorage means:
//   - a patient logging in on a new device or a cleared browser looks brand new,
//     however much onboarding they have completed
//   - a patient on a shared device inherits whoever used it last
//   - the flags are written by PatientOnboardingPage and HealthProfileForm, so
//     any patient who completed onboarding through a path that does not write
//     them is invisible to this check
// which is why every account landed in the same place.
//
// It also collapsed two of the three states TC-P002 specifies: "skipped" and
// "never started" both routed to /patient/onboarding, when skipped is supposed
// to reach chat with a nudge.
//
// The symptom questionnaire IS the onboarding intake (Constitution §VIII, 20
// questions), and GET /api/patients/{id}/symptoms already reports how many are
// answered. That is the server-side source of truth, so ask it.

/**
 * Resolves the post-login route.
 *
 * ONBOARDING IS SHOWN EXACTLY ONCE — on the first login of a patient who has
 * never seen it. The condition is patients.onboarding_seen_at being null, which
 * the onboarding screen itself stamps when it renders.
 *
 * It used to be inferred from the symptom answer count:
 *
 *     if (answered === 0) return '/patient/onboarding';
 *
 * Answer count is a proxy for "has been onboarded", and a bad one: a patient
 * who reached the screen and skipped it looks identical to one who has never
 * seen it, so they were sent back to a first-run screen on every single login.
 * Before that the check read a localStorage flag, which this file's own history
 * records as wrong for a different reason — onboarding state belongs to the
 * patient, not the browser.
 *
 * The answers that a skipper never gave are now collected by the portal's
 * profile gate (PatientLayout.ProfileCompletionGate), which names what is
 * missing and links to it, instead of by a redirect the patient has already
 * declined once.
 *
 * @returns {Promise<string>} HEAVY_CHAT_URL for a patient on the HEAVY
 *          assistant setting, '/patient/onboarding' on a true first login
 *          otherwise, '/patient/chat' every time after. A caller must send an
 *          `http`-prefixed result to `window.location.href`, not `navigate()`
 *          — it is a different origin, outside this app's router.
 */
async function resolvePostLoginRoute(patientId) {
  if (!patientId) return '/patient/onboarding';

  try {
    const res = await fetch(`${API_BASE}/patients/${patientId}`, {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('previu_token')}`,
      },
    });
    if (!res.ok) throw new Error(`patient → ${res.status}`);

    const data = await res.json();
    if (data?.assistantMode === 'HEAVY') return HEAVY_CHAT_URL;
    return data?.onboardingSeenAt ? '/patient/chat' : '/patient/onboarding';
  } catch {
    // Fail towards the portal, not towards onboarding. A returning patient
    // seeing a first-run screen because one request failed is the exact defect
    // this replaced; an onboarded patient reaching chat is harmless, and the
    // profile gate still holds them if their intake is genuinely incomplete.
    return '/patient/chat';
  }
}

// A patient route is a same-origin path this app's router handles; anything
// else (HEAVY_CHAT_URL today) is a different origin that needs a real
// navigation, not react-router's navigate().
function goToPostLoginRoute(navigate, route) {
  if (/^https?:\/\//.test(route)) {
    window.location.href = route;
  } else {
    navigate(route);
  }
}

// ── Change Password screen ───────────────────────────────────────────────────
function ChangePasswordScreen({ phone, onDone }) {
  const [pw, setPw]           = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    if (pw.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (pw !== confirm) { setError('Passwords do not match.'); return; }
    setError(''); setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient-auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('previu_token')}`,
        },
        body: JSON.stringify({ phone, newPassword: pw }),
      });
      if (!res.ok) { setError('Could not update password. Please try again.'); return; }
      onDone();
    } catch { setError('Something went wrong.'); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-display)', marginBottom: 6 }}>
        Set your password
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 24, lineHeight: 1.6 }}>
        Your account was set up by a navigator. Please set a new password to continue.
      </div>
      <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>New password</label>
      <input type="password" value={pw} onChange={e => setPw(e.target.value)}
        placeholder="Min. 8 characters" style={inputStyle} required
        onFocus={e => (e.target.style.borderColor = 'var(--green)')}
        onBlur={e => (e.target.style.borderColor = 'var(--border)')} />
      <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginTop: 14, marginBottom: 6 }}>Confirm password</label>
      <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)}
        placeholder="Repeat password" style={inputStyle} required
        onFocus={e => (e.target.style.borderColor = 'var(--green)')}
        onBlur={e => (e.target.style.borderColor = 'var(--border)')} />
      <ErrorMsg msg={error} />
      <button type="submit" style={primaryBtn(loading || pw.length < 8)} disabled={loading || pw.length < 8}>
        {loading ? 'Saving…' : 'Save password & continue →'}
      </button>
    </form>
  );
}

// ── OTP tab ──────────────────────────────────────────────────────────────────

/**
 * Turns a failed send-otp response into something the patient can act on.
 *
 * The server's own message is preferred — it is written for the patient and
 * knows which of the two failures happened. These are the fallbacks for when it
 * is missing, and they must not claim the number is unregistered unless the
 * server actually said 404: "not registered" sends the patient to their
 * navigator, and for a delivery failure that is the wrong door.
 */
function sendOtpError(status, data) {
  if (data && (data.message || data.error)) return data.message || data.error;
  if (status === 404) return 'Phone number not registered. Please contact your navigator.';
  if (status >= 500) {
    return 'We could not send the code on WhatsApp just now. '
      + 'Please try again, or sign in with your password.';
  }
  return 'Could not send the code. Please try again.';
}

function OtpTab({ onSuccess }) {
  const [step, setStep]       = useState('phone'); // 'phone' | 'otp'
  const [phone, setPhone]     = useState('');
  const [otp, setOtp]         = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState('');
  const [resend, setResend]   = useState(0);

  function startTimer() {
    setResend(30);
    const id = setInterval(() => setResend(t => { if (t <= 1) { clearInterval(id); return 0; } return t - 1; }), 1000);
  }

  // POST /patient-auth/send-otp answers with three outcomes, and the difference
  // between them is the whole content of the error message:
  //
  //   200 — code on its way
  //   404 — no patient with this number
  //   502 — the patient exists; WhatsApp would not take the message
  //
  // The old code read only `data.message` and fell back to "Phone number not
  // found. Please try again." for everything else, so a delivery failure — the
  // account being fine, the WhatsApp hop not — read as an unknown number. That
  // is a dead end for the patient: nothing about their number is wrong, and the
  // Password tab would have let them straight in. Both keys are read (the API
  // uses `message` here and `error` elsewhere) and the fallback no longer
  // asserts a cause it does not know.
  async function sendOtp(e) {
    e.preventDefault();
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length < 10) { setError('Please enter a valid phone number.'); return; }
    setError(''); setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient-auth/send-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(sendOtpError(res.status, data)); return; }
      setStep('otp'); startTimer();
    } catch { setError('Something went wrong. Please try again.'); }
    finally { setLoading(false); }
  }

  async function verifyOtp(e) {
    e.preventDefault();
    if (otp.length !== 6) { setError('Please enter the 6-digit code.'); return; }
    setError(''); setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient-auth/verify-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.replace(/\D/g, ''), otp }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Incorrect code. Please try again.'); return; }
      onSuccess(data);
    } catch { setError('Something went wrong. Please try again.'); }
    finally { setLoading(false); }
  }

  // Resend used to ignore the response entirely and start the cooldown timer
  // whichever way it went, so a patient whose code was never sent watched a
  // 30-second countdown and had no idea anything had failed.
  async function resendOtp() {
    if (resend > 0) return;
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient-auth/send-otp`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.replace(/\D/g, '') }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(sendOtpError(res.status, data));
        return;
      }
      setError(''); startTimer();
    } catch { setError('Could not resend. Please try again.'); }
    finally { setLoading(false); }
  }

  if (step === 'phone') return (
    <form onSubmit={sendOtp} noValidate>
      <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Phone number</label>
      <input type="tel" value={phone} onChange={e => setPhone(e.target.value)}
        placeholder="e.g. 9876543210" style={inputStyle} autoFocus required
        onFocus={e => (e.target.style.borderColor = 'var(--green)')}
        onBlur={e => (e.target.style.borderColor = 'var(--border)')} />
      <ErrorMsg msg={error} />
      <button type="submit" style={primaryBtn(loading)} disabled={loading}>
        {loading ? 'Sending…' : 'Send OTP on WhatsApp →'}
      </button>
    </form>
  );

  return (
    <form onSubmit={verifyOtp} noValidate>
      <button type="button" onClick={() => { setStep('phone'); setOtp(''); setError(''); }}
        style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 13, cursor: 'pointer', padding: 0, marginBottom: 16 }}>
        ← Back
      </button>
      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.6 }}>
        Code sent to <strong style={{ color: 'var(--text-primary)' }}>{phone}</strong> on WhatsApp.
      </div>
      <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>6-digit code</label>
      <input type="text" inputMode="numeric" pattern="[0-9]*" maxLength={6}
        value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
        placeholder="— — — — — —"
        style={{ ...inputStyle, fontSize: 22, letterSpacing: 8, textAlign: 'center' }}
        autoFocus required
        onFocus={e => (e.target.style.borderColor = 'var(--green)')}
        onBlur={e => (e.target.style.borderColor = 'var(--border)')} />
      <ErrorMsg msg={error} />
      <button type="submit" style={primaryBtn(loading || otp.length !== 6)} disabled={loading || otp.length !== 6}>
        {loading ? 'Verifying…' : 'Verify & continue →'}
      </button>
      <div style={{ marginTop: 14, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
        Didn't receive it?{' '}
        <button type="button" onClick={resendOtp} disabled={resend > 0}
          style={{ background: 'none', border: 'none', padding: 0, fontSize: 13, fontWeight: 600,
            color: resend > 0 ? 'var(--text-muted)' : 'var(--green)',
            cursor: resend > 0 ? 'default' : 'pointer' }}>
          {resend > 0 ? `Resend in ${resend}s` : 'Resend code'}
        </button>
      </div>
    </form>
  );
}

// ── Password tab ─────────────────────────────────────────────────────────────
function PasswordTab({ onSuccess, onUseOtp }) {
  const [phone, setPhone]       = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length < 10) { setError('Please enter a valid phone number.'); return; }
    if (!password) { setError('Please enter your password.'); return; }
    setError(''); setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient-auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned, password }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || 'Incorrect phone or password.'); return; }
      onSuccess(data);
    } catch { setError('Something went wrong. Please try again.'); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>Phone number</label>
      <input type="tel" value={phone} onChange={e => setPhone(e.target.value)}
        placeholder="e.g. 9876543210" style={inputStyle} autoFocus required
        onFocus={e => (e.target.style.borderColor = 'var(--green)')}
        onBlur={e => (e.target.style.borderColor = 'var(--border)')} />

      <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginTop: 14, marginBottom: 6 }}>Password</label>
      <div style={{ position: 'relative' }}>
        <input type={showPw ? 'text' : 'password'} value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Your password" style={{ ...inputStyle, paddingRight: 44 }} required
          onFocus={e => (e.target.style.borderColor = 'var(--green)')}
          onBlur={e => (e.target.style.borderColor = 'var(--border)')} />
        <button type="button" onClick={() => setShowPw(s => !s)}
          style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)',
            background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 13 }}>
          {showPw ? 'Hide' : 'Show'}
        </button>
      </div>

      <ErrorMsg msg={error} />
      <button type="submit" style={primaryBtn(loading)} disabled={loading}>
        {loading ? 'Signing in…' : 'Sign in →'}
      </button>

      {/* Not every patient has a password. Someone who registered themselves
          never chose one — RegisterPage has no password field — and they sign in
          by OTP. Without this line the Password tab answered them with
          "Incorrect phone or password", which is true but unhelpful: it reads as
          a wrong password rather than "you do not have one", and there was no
          visible route to getting one.

          Stated unconditionally rather than detected. Asking the server whether
          a number has a password would answer "does this account exist?" to
          anyone who asked, so the hint is shown to everyone and reveals nothing
          about any particular number. */}
      <div style={{ marginTop: 16, fontSize: 12.5, color: 'var(--text-muted)',
        lineHeight: 1.6, textAlign: 'center' }}>
        No password yet?{' '}
        <button type="button" onClick={onUseOtp}
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer',
            color: 'var(--green)', fontWeight: 600, fontSize: 12.5,
            fontFamily: 'inherit', textDecoration: 'underline' }}>
          Sign in with WhatsApp OTP
        </button>
        {' '}— you can set one afterwards under Settings.
      </div>
    </form>
  );
}

// ── Main page ────────────────────────────────────────────────────────────────
export default function PatientLoginPage() {
  const navigate = useNavigate();
  const { refreshPatient } = usePatient();
  const [tab, setTab]       = useState('otp'); // 'otp' | 'password'
  const [screen, setScreen] = useState('login'); // 'login' | 'change-password'
  const [pendingPhone, setPendingPhone] = useState('');

  async function handleAuthSuccess(data) {
    localStorage.setItem('previu_token', data.token);
    const nameParts = (data.name || '').trim().split(' ');
    localStorage.setItem('previu_patient', JSON.stringify({
      id:        data.patientId,
      firstName: nameParts[0] || 'Patient',
      lastName:  nameParts.slice(1).join(' ') || '',
      phone:     data.phone,
      email:     data.email || '',
    }));

    // Sprint 13 fix: same-tab localStorage writes don't trigger the 'storage' event,
    // so PatientContext.patient would remain null until a page reload.
    // refreshPatient() re-reads localStorage and updates React state immediately,
    // ensuring patient.id is non-null when PatientOnboardingPage mounts.
    refreshPatient();

    if (data.mustChangePassword) {
      setPendingPhone(data.phone);
      setScreen('change-password');
    } else {
      // Onboarding state comes from the server now — see resolvePostLoginRoute
      // (DEF-046). Awaited so the patient lands in one place rather than being
      // redirected out from under themselves.
      goToPostLoginRoute(navigate, await resolvePostLoginRoute(data.patientId));
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, var(--brand-dark) 0%, #0a1a2e 60%, #152844 100%)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px 16px', fontFamily: 'var(--font-body)',
    }}>
      <div style={{
        background: 'var(--bg-surface)', border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)', padding: '40px 36px',
        width: '100%', maxWidth: 400, boxShadow: 'var(--shadow-md)',
      }}>
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{ width: 40, height: 40, background: 'var(--brand-dark)', borderRadius: 'var(--radius-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="22" height="28" viewBox="0 0 80 100" fill="none">
              <path d="M6 4 L6 96 L24 96 L24 58 C24 58 66 60 68 36 C70 14 46 4 24 4 Z" fill="var(--green)"/>
              <path d="M24 4 C44 4 64 12 64 36 C64 54 46 58 24 58 Z" fill="#5ecf6e"/>
              <polygon points="30,18 58,36 30,54" fill="white"/>
            </svg>
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--brand-dark)', letterSpacing: 3, textTransform: 'uppercase' }}>PREVIU</div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '1.2px', fontWeight: 500, marginTop: 1 }}>Patient Portal</div>
          </div>
        </div>

        {screen === 'change-password' ? (
          <ChangePasswordScreen
            phone={pendingPhone}
            // After setting password, apply same first-login check
            // Reads the id back from the record handleAuthSuccess just stored —
            // this screen is only reachable after a successful auth.
            onDone={async () => {
              let patientId = null;
              try {
                patientId = JSON.parse(localStorage.getItem('previu_patient') || '{}').id || null;
              } catch { /* malformed — resolvePostLoginRoute handles a null id */ }
              goToPostLoginRoute(navigate, await resolvePostLoginRoute(patientId));
            }}
          />
        ) : (
          <>
            <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-display)', marginBottom: 20 }}>
              Welcome back
            </div>

            {/* Tabs */}
            <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 24 }}>
              {[{ id: 'otp', label: 'WhatsApp OTP' }, { id: 'password', label: 'Password' }].map(t => (
                <button key={t.id} type="button" onClick={() => setTab(t.id)}
                  style={{
                    flex: 1, background: 'none', border: 'none',
                    borderBottom: tab === t.id ? '2px solid var(--green)' : '2px solid transparent',
                    padding: '10px 0', fontSize: 14, fontWeight: tab === t.id ? 600 : 400,
                    color: tab === t.id ? 'var(--green)' : 'var(--text-muted)',
                    cursor: 'pointer', marginBottom: -1, transition: 'all 0.15s',
                    fontFamily: 'var(--font-body)',
                  }}>
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'otp'
              ? <OtpTab      onSuccess={handleAuthSuccess} />
              : <PasswordTab onSuccess={handleAuthSuccess} onUseOtp={() => setTab('otp')} />
            }

            {/* Footer links */}
            <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'center' }}>

              {/* New patient register link — Sprint 13 */}
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                New to Previu?{' '}
                <a href="/register"
                  style={{ color: 'var(--brand-accent)', fontWeight: 600, textDecoration: 'none' }}>
                  Create your account →
                </a>
              </div>

              {/* Staff link */}
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Are you a navigator or doctor?{' '}
                <a href="/nav-login"
                  style={{ color: 'var(--brand-dark)', fontWeight: 600, textDecoration: 'none' }}>
                  Staff login →
                </a>
              </div>

            </div>
          </>
        )}

        <div style={{ marginTop: 28, textAlign: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
          Previu Health · Care navigation made simple
        </div>
      </div>
    </div>
  );
}
