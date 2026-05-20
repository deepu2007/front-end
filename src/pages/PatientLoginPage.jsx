// src/pages/PatientLoginPage.jsx
// Route: /login  (patients)
// Two-step: phone entry → OTP entry
// On success stores previu_token + previu_patient → redirects to /chat
// Styled to match WelcomePage (same dark gradient, white card, Previu brand)

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

export default function PatientLoginPage() {
  const navigate = useNavigate();

  // 'phone' | 'otp'
  const [step, setStep]         = useState('phone');
  const [phone, setPhone]       = useState('');
  const [otp, setOtp]           = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');
  const [resendTimer, setResendTimer] = useState(0);

  // ── Step 1: send OTP ────────────────────────────────────────────────────
  async function handleSendOtp(e) {
    e.preventDefault();
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length < 10) {
      setError('Please enter a valid phone number.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/patient-auth/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Phone number not found. Please check and try again.');
        return;
      }
      setStep('otp');
      startResendTimer();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // ── Step 2: verify OTP ──────────────────────────────────────────────────
  async function handleVerifyOtp(e) {
    e.preventDefault();
    if (otp.length !== 6) {
      setError('Please enter the 6-digit code sent to your WhatsApp.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const cleaned = phone.replace(/\D/g, '');
      const res = await fetch(`${API_BASE}/patient-auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned, otp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Incorrect code. Please try again.');
        return;
      }
      // Same storage shape as WelcomePage session resolve
      localStorage.setItem('previu_token', data.token);
      const nameParts = (data.name || '').trim().split(' ');
      localStorage.setItem('previu_patient', JSON.stringify({
        id:        data.patientId,
        firstName: nameParts[0] || 'Patient',
        lastName:  nameParts.slice(1).join(' ') || '',
        phone:     data.phone,
        email:     data.email || '',
      }));
      navigate('/chat');
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // ── Resend timer ────────────────────────────────────────────────────────
  function startResendTimer() {
    setResendTimer(30);
    const interval = setInterval(() => {
      setResendTimer(t => {
        if (t <= 1) { clearInterval(interval); return 0; }
        return t - 1;
      });
    }, 1000);
  }

  async function handleResend() {
    if (resendTimer > 0) return;
    setError('');
    setLoading(true);
    try {
      const cleaned = phone.replace(/\D/g, '');
      await fetch(`${API_BASE}/patient-auth/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleaned }),
      });
      startResendTimer();
    } catch {
      setError('Could not resend. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // ── Shared styles ────────────────────────────────────────────────────────
  const cardStyle = {
    background: 'var(--bg-surface)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    padding: '40px 36px',
    width: '100%',
    maxWidth: 400,
    boxShadow: 'var(--shadow-md)',
  };

  const inputStyle = {
    width: '100%',
    border: '1.5px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    padding: '12px 14px',
    fontSize: 15,
    fontFamily: 'var(--font-body)',
    color: 'var(--text-primary)',
    background: 'var(--bg-subtle)',
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'border-color 0.2s',
  };

  const primaryBtn = {
    width: '100%',
    background: loading ? 'var(--brand-accent-muted, #c9963a)' : 'var(--brand-accent)',
    border: 'none',
    borderRadius: 'var(--radius-md)',
    padding: '13px 18px',
    fontSize: 15,
    fontWeight: 600,
    color: '#fff',
    cursor: loading ? 'not-allowed' : 'pointer',
    fontFamily: 'var(--font-body)',
    transition: 'background 0.15s',
    marginTop: 8,
  };

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, var(--brand-dark) 0%, #0a1a2e 60%, #152844 100%)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px 16px',
      fontFamily: 'var(--font-body)',
    }}>
      <div style={cardStyle}>

        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{
            width: 40, height: 40, background: 'var(--brand-dark)',
            borderRadius: 'var(--radius-sm)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <svg width="22" height="28" viewBox="0 0 80 100" fill="none">
              <path d="M6 4 L6 96 L24 96 L24 58 C24 58 66 60 68 36 C70 14 46 4 24 4 Z" fill="#1a7a3c"/>
              <path d="M24 4 C44 4 64 12 64 36 C64 54 46 58 24 58 Z" fill="#5ecf6e"/>
              <polygon points="30,18 58,36 30,54" fill="white"/>
            </svg>
          </div>
          <div>
            <div style={{
              fontSize: 15, fontWeight: 800, color: 'var(--brand-dark)',
              letterSpacing: 3, textTransform: 'uppercase',
            }}>PREVIU</div>
            <div style={{
              fontSize: 10, color: 'var(--text-muted)',
              textTransform: 'uppercase', letterSpacing: '1.2px',
              fontWeight: 500, marginTop: 1,
            }}>Patient Portal</div>
          </div>
        </div>

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp}>
            <div style={{
              fontSize: 22, fontWeight: 700, color: 'var(--text-primary)',
              fontFamily: 'var(--font-display)', marginBottom: 6,
            }}>Welcome back</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 24, lineHeight: 1.6 }}>
              Enter your registered phone number and we'll send you a one-time code on WhatsApp.
            </div>

            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              Phone number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              style={inputStyle}
              onFocus={e => (e.target.style.borderColor = '#1a7a3c')}
              onBlur={e => (e.target.style.borderColor = 'var(--border)')}
              autoFocus
              required
            />

            {error && (
              <div style={{ fontSize: 13, color: '#c0392b', marginTop: 8 }}>{error}</div>
            )}

            <button type="submit" style={primaryBtn} disabled={loading}>
              {loading ? 'Sending code…' : 'Send OTP on WhatsApp →'}
            </button>

            {/* Nav login link */}
            <div style={{ marginTop: 24, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
              Are you a navigator or doctor?{' '}
              <a href="/nav-login" style={{ color: 'var(--brand-dark)', fontWeight: 600, textDecoration: 'none' }}>
                Staff login →
              </a>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp}>
            <button
              type="button"
              onClick={() => { setStep('phone'); setOtp(''); setError(''); }}
              style={{
                background: 'none', border: 'none', color: 'var(--text-muted)',
                fontSize: 13, cursor: 'pointer', padding: 0, marginBottom: 16,
                display: 'flex', alignItems: 'center', gap: 4,
              }}
            >
              ← Back
            </button>

            <div style={{
              fontSize: 22, fontWeight: 700, color: 'var(--text-primary)',
              fontFamily: 'var(--font-display)', marginBottom: 6,
            }}>Enter your code</div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 24, lineHeight: 1.6 }}>
              We sent a 6-digit code to your WhatsApp at{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{phone}</strong>.
            </div>

            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', display: 'block', marginBottom: 6 }}>
              6-digit code
            </label>
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={otp}
              onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="— — — — — —"
              style={{ ...inputStyle, fontSize: 22, letterSpacing: 8, textAlign: 'center' }}
              onFocus={e => (e.target.style.borderColor = '#1a7a3c')}
              onBlur={e => (e.target.style.borderColor = 'var(--border)')}
              autoFocus
              required
            />

            {error && (
              <div style={{ fontSize: 13, color: '#c0392b', marginTop: 8 }}>{error}</div>
            )}

            <button type="submit" style={primaryBtn} disabled={loading || otp.length !== 6}>
              {loading ? 'Verifying…' : 'Verify & continue →'}
            </button>

            <div style={{ marginTop: 16, textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>
              Didn't receive it?{' '}
              <button
                type="button"
                onClick={handleResend}
                disabled={resendTimer > 0}
                style={{
                  background: 'none', border: 'none', padding: 0,
                  color: resendTimer > 0 ? 'var(--text-muted)' : '#1a7a3c',
                  fontWeight: 600, cursor: resendTimer > 0 ? 'default' : 'pointer',
                  fontSize: 13,
                }}
              >
                {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend code'}
              </button>
            </div>
          </form>
        )}

        <div style={{ marginTop: 28, textAlign: 'center', fontSize: 11, color: 'var(--text-muted)' }}>
          Previu Health · Care navigation made simple
        </div>
      </div>
    </div>
  );
}
