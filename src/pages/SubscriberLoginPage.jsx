// src/pages/SubscriberLoginPage.jsx
// Route: /subscriber-login  (and /subscriber-register via the toggle below)
//
// No Figma frame exists for this screen. Previously styled as a flat card on
// a plain background with bespoke inline input/button styles — restyled to
// use the same .login-page/.login-card/.form-*/.login-input/.login-btn
// classes as the Navigator portal's LoginPage.js, so the two login screens
// share one visual language instead of drifting apart.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSubscriber } from '../context/SubscriberContext';
import { subscriberAPI } from '../services/api';
import { useToast } from '../context/ToastContext';

function PreviuLogo({ size = 52 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="slg1" x1="20" y1="10" x2="80" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5dd172"/>
          <stop offset="100%" stopColor="#1a7a3a"/>
        </linearGradient>
        <linearGradient id="slg2" x1="10" y1="10" x2="60" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3db85a"/>
          <stop offset="100%" stopColor="#156b30"/>
        </linearGradient>
      </defs>
      <path d="M20 10 L20 90 L38 90 L38 62 Q55 68 65 58 Q82 48 82 35 Q82 15 62 10 Z" fill="url(#slg2)"/>
      <path d="M38 10 Q80 10 80 35 Q80 55 50 60 L38 58 Z" fill="url(#slg1)" opacity="0.9"/>
      <path d="M44 28 L62 38 L44 48 Z" fill="white"/>
      <path d="M20 10 L38 10 L38 90 L20 90 Z" fill="#156b30" opacity="0.3"/>
    </svg>
  );
}

// Only AE/IN are wired end-to-end today (CountryBillingPolicy.java) —
// no Figma frame specifies the full country list, so this is deliberately
// restricted rather than offering countries the backend would reject.
const SUPPORTED_COUNTRIES = [
  { code: 'AE', label: 'United Arab Emirates' },
  { code: 'IN', label: 'India' },
];

export default function SubscriberLoginPage() {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const navigate = useNavigate();
  const { storeSession } = useSubscriber();
  const { toast } = useToast();

  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName]   = useState('');
  const [phone, setPhone]         = useState('');
  const [country, setCountry]     = useState('AE');
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');

  async function handleLogin(e) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await subscriberAPI.login({ email, password });
      storeSession(res.data);
      toast.success('Welcome back!');
      navigate('/subscriber/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    if (password.length < 8) { setError('Password must be at least 8 characters.'); return; }
    setError(''); setLoading(true);
    try {
      const res = await subscriberAPI.register({
        firstName, lastName, email, phone, password,
        country, programCategory: 'GUARDIAN_DUBAI',
      });
      storeSession(res.data);
      toast.success('Account created!');
      navigate('/subscriber/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Could not create account.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card fade-in-up">
        <div className="login-logo-area">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, marginBottom: 8 }}>
            <PreviuLogo size={52} />
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 28, fontWeight: 800,
              letterSpacing: 4, color: 'var(--brand-dark)', textTransform: 'uppercase' }}>
              PREVIU
            </div>
          </div>
          <div className="login-tagline">Guardian Dubai</div>
        </div>

        <div style={{
          display: 'inline-flex', alignItems: 'center', gap: 6,
          background: 'var(--amber-bg)', borderRadius: 99,
          padding: '5px 14px', fontSize: 12, color: 'var(--brand-accent)',
          fontWeight: 700, marginBottom: 20,
        }}>
          🛡️ Subscriber Portal
        </div>

        <div className="login-title">{mode === 'login' ? 'Welcome back' : 'Create your account'}</div>
        <div className="login-sub">
          {mode === 'login' ? 'Sign in to view your family’s health.' : 'Join Guardian Dubai to enroll your family.'}
        </div>

        {error && (
          <div className="alert alert-error">
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={mode === 'login' ? handleLogin : handleRegister}>
          {mode === 'register' && (
            <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label" htmlFor="sub-first-name">First name</label>
                <input id="sub-first-name" className="login-input" value={firstName}
                  onChange={e => setFirstName(e.target.value)} required />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label className="form-label" htmlFor="sub-last-name">Last name</label>
                <input id="sub-last-name" className="login-input" value={lastName}
                  onChange={e => setLastName(e.target.value)} required />
              </div>
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 16 }}>
            <label className="form-label" htmlFor="sub-email">Email</label>
            <input id="sub-email" type="email" className="login-input" value={email}
              onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          </div>

          {mode === 'register' && (
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label" htmlFor="sub-phone">Phone (optional)</label>
              <input id="sub-phone" className="login-input" value={phone}
                onChange={e => setPhone(e.target.value)} />
            </div>
          )}

          {mode === 'register' && (
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label" htmlFor="sub-country">Country</label>
              <select id="sub-country" className="login-input" value={country}
                onChange={e => setCountry(e.target.value)}>
                {SUPPORTED_COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 8 }}>
            <label className="form-label" htmlFor="sub-password">Password</label>
            <input id="sub-password" type="password" className="login-input" value={password}
              onChange={e => setPassword(e.target.value)} required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </div>

          <button className="login-btn" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center', marginTop: 20 }}>
          {mode === 'login' ? (
            <>New to Guardian?{' '}
              <button type="button" onClick={() => { setMode('register'); setError(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--brand-accent)', fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-body)' }}>
                Create an account
              </button>
            </>
          ) : (
            <>Already have an account?{' '}
              <button type="button" onClick={() => { setMode('login'); setError(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--brand-accent)', fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-body)' }}>
                Sign in
              </button>
            </>
          )}
        </div>

        <div style={{ textAlign: 'center', marginTop: 12, fontSize: 12, color: 'var(--text-muted)' }}>
          Secured by Previu Health
        </div>
      </div>
    </div>
  );
}
