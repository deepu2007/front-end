import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGoogleLogin } from '@react-oauth/google';
import { useAuth } from '../context/AuthContext';


function PreviuLogo({ size = 64 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lg1" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0%" stopColor="#5ecf6e"/>
          <stop offset="100%" stopColor="#1a7a3c"/>
        </linearGradient>
        <linearGradient id="lg2" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
          <stop offset="0%" stopColor="#3db85a"/>
          <stop offset="100%" stopColor="#0f5a28"/>
        </linearGradient>
      </defs>
      <path d="M6 4 L6 96 L24 96 L24 58 C24 58 66 60 68 36 C70 14 46 4 24 4 Z" fill="url(#lg2)"/>
      <path d="M24 4 C44 4 64 12 64 36 C64 54 46 58 24 58 Z" fill="url(#lg1)"/>
      <polygon points="30,18 58,36 30,54" fill="white"/>
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
    </svg>
  );
}

const TABS = [
  { id: 'email',    label: 'Email & Password' },
  { id: 'otp',      label: 'WhatsApp' },
];

export default function LoginPage() {
  const { login, googleLogin, requestOTP, verifyOTP, loading, error, setError } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('email');

  // Email/password state
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');

  // WhatsApp OTP state
  const [phone, setPhone]     = useState('');
  const [otp, setOtp]         = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  function startResendTimer() {
    setResendTimer(30);
    const id = setInterval(() => setResendTimer(t => { if (t <= 1) { clearInterval(id); return 0; } return t - 1; }), 1000);
  }

  const handleGoogleLogin = useGoogleLogin({
    onSuccess: async (tokenResponse) => {
      const ok = await googleLogin(tokenResponse.access_token);
      if (ok) navigate('/dashboard');
    },
    onError: () => setError('Google sign-in failed. Please try again.'),
    hosted_domain: 'previu.health',
  });

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    const ok = await login(email, password);
    if (ok) navigate('/dashboard');
  };

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    const ok = await requestOTP(phone);
    if (ok) { setOtpSent(true); startResendTimer(); }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const ok = await verifyOTP(phone, otp);
    if (ok) navigate('/dashboard');
  };

  const handleResendOtp = async () => {
    if (resendTimer > 0) return;
    const ok = await requestOTP(phone);
    if (ok) startResendTimer();
  };

  const switchTab = (tab) => {
    setActiveTab(tab);
    setError('');
    setOtpSent(false);
    setOtp('');
  };

  return (
    <div className="login-page">
      <div className="login-card fade-in-up">

        {/* ── Branding ─────────────────────────────────────── */}
        <div className="login-logo-area">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 8 }}>
            <PreviuLogo size={52} />
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 28, fontWeight: 800,
              letterSpacing: 4, color: 'var(--brand-dark)', textTransform: 'uppercase' }}>
              PREVIU
            </div>
          </div>
          <div className="login-tagline">Patient Management Platform</div>
        </div>

        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          background: 'var(--amber-bg)', borderRadius: 99,
          padding: '5px 14px', fontSize: 12, color: 'var(--brand-accent)',
          fontWeight: 700, marginBottom: 20,
        }}>
          🧭 Navigator Portal
        </div> 

        <div className="login-title">Welcome back</div>
        <div className="login-sub">Sign in to access the platform</div>

        {error && (
          <div className="alert alert-error">
            ⚠️ {error}
          </div>
        )}

        {/* ── Tab switcher ─────────────────────────────────── */}
        <div style={{
          display: 'flex', borderRadius: 10, overflow: 'hidden',
          border: '1px solid var(--border)', marginBottom: 20,
        }}>
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => switchTab(tab.id)}
              style={{
                flex: 1, padding: '9px 4px', fontSize: 12, fontWeight: 600,
                border: 'none', cursor: 'pointer', transition: 'all 0.15s',
                background: activeTab === tab.id ? 'var(--brand-dark)' : 'var(--bg-canvas)',
                color: activeTab === tab.id ? '#fff' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── WhatsApp OTP tab ─────────────────────────────── */}
        {activeTab === 'otp' && (
          !otpSent ? (
            <form onSubmit={handleRequestOtp}>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">WhatsApp Number</label>
                <input
                  className="login-input"
                  type="tel"
                  placeholder="98765 43210"
                  value={phone}
                  onChange={e => { setPhone(e.target.value); setError(''); }}
                  required
                  autoComplete="tel"
                />
              </div>
              <button
                className="login-btn"
                type="submit"
                disabled={loading || !phone.trim()}
                style={{ background: 'linear-gradient(135deg, #25D366 0%, #128C7E 100%)' }}
              >
                {loading ? 'Sending…' : 'Send OTP on WhatsApp'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp}>
              <div style={{
                background: 'var(--bg-canvas)', borderRadius: 8, padding: '10px 14px',
                marginBottom: 16, fontSize: 13, color: 'var(--text-secondary)',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              }}>
                <span>OTP sent to <strong>{phone}</strong></span>
                <button
                  type="button"
                  onClick={() => { setOtpSent(false); setOtp(''); setError(''); }}
                  style={{ fontSize: 12, color: 'var(--brand-blue)', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Change
                </button>
              </div>
              <div className="form-group" style={{ marginBottom: 16 }}>
                <label className="form-label">Enter 6-digit OTP</label>
                <input
                  className="login-input"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="000000"
                  value={otp}
                  onChange={e => { setOtp(e.target.value.replace(/\D/g, '')); setError(''); }}
                  required
                  autoComplete="one-time-code"
                  style={{ letterSpacing: 6, fontSize: 22, textAlign: 'center' }}
                />
              </div>
              <button className="login-btn" type="submit" disabled={loading || otp.length !== 6}>
                {loading ? 'Verifying…' : 'Verify OTP →'}
              </button>
              <div style={{ marginTop: 14, textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
                Didn't receive it?{' '}
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendTimer > 0}
                  style={{ background: 'none', border: 'none', padding: 0, fontSize: 13, fontWeight: 600,
                    color: resendTimer > 0 ? 'var(--text-secondary)' : '#25D366',
                    cursor: resendTimer > 0 ? 'default' : 'pointer' }}
                >
                  {resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend code'}
                </button>
              </div>
            </form>
          )
        )}

        {/* ── Email & Password tab ─────────────────────────── */}
        {activeTab === 'email' && (
          <form onSubmit={handleEmailLogin} noValidate>
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label">Email Address</label>
              <input
                className="login-input"
                type="email"
                placeholder="navigator@previu.health"
                value={email}
                onChange={e => { setEmail(e.target.value); setError(''); }}
                required
                autoComplete="email"
              />
            </div>
            <div className="form-group" style={{ marginBottom: 20 }}>
              <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                Password
                <span style={{ color: 'var(--brand-blue)', cursor: 'pointer', textTransform: 'none', fontSize: 12 }}>
                  Forgot password?
                </span>
              </label>
              <input
                className="login-input"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={e => { setPassword(e.target.value); setError(''); }}
                required
                autoComplete="current-password"
              />
            </div>
            <button className="login-btn" type="submit" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign In →'}
            </button>
          </form>
        )}

        {/* ── Divider ──────────────────────────────────────── */}
        <div className="login-divider"><span>or</span></div>

        {/* ── Previu SSO ────────────────────────────────────── */}
        <button
          className="login-sso-btn"
          type="button"
          disabled={loading}
          onClick={() => handleGoogleLogin()}
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}
        >
          <GoogleIcon />
          Sign in with Previu SSO
        </button>
        <div style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center', marginTop: 5 }}>
          For @previu.health Google accounts only
        </div>

        <div style={{ marginTop: 20, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Are you a customer?{' '}
          <a href="/login" style={{ color: 'var(--brand-blue)', fontWeight: 600, textDecoration: 'none' }}>
            Customer login →
          </a>
        </div>

        <div style={{ marginTop: 8, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          Are you a subscriber?{' '}
          <a href="/subscriber-login" style={{ color: 'var(--brand-blue)', fontWeight: 600, textDecoration: 'none' }}>
            Subscriber login →
          </a>
        </div>

        <div style={{ textAlign: 'center', marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
          Secured by Previu Health · v2.0
        </div>
      </div>
    </div>
  );
}
