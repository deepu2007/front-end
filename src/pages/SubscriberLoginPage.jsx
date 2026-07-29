// src/pages/SubscriberLoginPage.jsx
// Route: /subscriber-login  (and /subscriber-register via the toggle below)
//
// No Figma frame exists for this screen (confirmed with Deepu, 29 Jul 2026) —
// styling follows PatientLoginPage.jsx's existing conventions exactly
// (inputStyle/primaryBtn objects referencing CSS vars, ErrorMsg pattern)
// rather than inventing a new visual language. Flagged per
// FIGMA_TO_CODE_CHECKLIST Section 1/8.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSubscriber } from '../context/SubscriberContext';
import { subscriberAPI } from '../services/api';
import { useToast } from '../context/ToastContext';

// ── Shared styles — copied verbatim from PatientLoginPage.jsx for visual
// consistency across the two login screens. ──────────────────────────────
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

const labelStyle = {
  display: 'block', fontSize: 13, fontWeight: 600,
  color: 'var(--text-secondary)', marginBottom: 6, fontFamily: 'var(--font-body)',
};

function ErrorMsg({ msg }) {
  if (!msg) return null;
  return <div role="alert" style={{ fontSize: 13, color: 'var(--red)', marginTop: 8 }}>{msg}</div>;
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
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--bg-canvas)', fontFamily: 'var(--font-body)', padding: 16,
    }}>
      <div style={{
        width: '100%', maxWidth: 420, background: 'var(--bg-surface)',
        borderRadius: 12, padding: 32, boxShadow: '0 4px 24px rgba(13,30,53,0.08)',
      }}>
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700,
          color: 'var(--brand-dark)', margin: '0 0 4px 0',
        }}>
          Guardian
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '0 0 24px 0' }}>
          {mode === 'login' ? 'Sign in to view your family\u2019s health.' : 'Create your Guardian account.'}
        </p>

        <form onSubmit={mode === 'login' ? handleLogin : handleRegister}>
          {mode === 'register' && (
            <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
              <div style={{ flex: 1 }}>
                <label style={labelStyle} htmlFor="sub-first-name">First name</label>
                <input id="sub-first-name" style={inputStyle} value={firstName}
                  onChange={e => setFirstName(e.target.value)} required />
              </div>
              <div style={{ flex: 1 }}>
                <label style={labelStyle} htmlFor="sub-last-name">Last name</label>
                <input id="sub-last-name" style={inputStyle} value={lastName}
                  onChange={e => setLastName(e.target.value)} required />
              </div>
            </div>
          )}

          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle} htmlFor="sub-email">Email</label>
            <input id="sub-email" type="email" style={inputStyle} value={email}
              onChange={e => setEmail(e.target.value)} required autoComplete="email" />
          </div>

          {mode === 'register' && (
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle} htmlFor="sub-phone">Phone (optional)</label>
              <input id="sub-phone" style={inputStyle} value={phone}
                onChange={e => setPhone(e.target.value)} />
            </div>
          )}

          {mode === 'register' && (
            <div style={{ marginBottom: 16 }}>
              <label style={labelStyle} htmlFor="sub-country">Country</label>
              <select id="sub-country" style={inputStyle} value={country}
                onChange={e => setCountry(e.target.value)}>
                {SUPPORTED_COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </div>
          )}

          <div style={{ marginBottom: 8 }}>
            <label style={labelStyle} htmlFor="sub-password">Password</label>
            <input id="sub-password" type="password" style={inputStyle} value={password}
              onChange={e => setPassword(e.target.value)} required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </div>

          <ErrorMsg msg={error} />

          <button type="submit" disabled={loading} style={primaryBtn(loading)}>
            {loading ? 'Please wait\u2026' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <p style={{ fontSize: 13, color: 'var(--text-secondary)', textAlign: 'center', marginTop: 20 }}>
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
        </p>
      </div>
    </div>
  );
}
