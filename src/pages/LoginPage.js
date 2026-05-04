import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';


function PreviuLogo({ size = 64 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="plg1" x1="20" y1="10" x2="80" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5dd172"/>
          <stop offset="100%" stopColor="#1a7a3a"/>
        </linearGradient>
        <linearGradient id="plg2" x1="10" y1="10" x2="60" y2="80" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3db85a"/>
          <stop offset="100%" stopColor="#156b30"/>
        </linearGradient>
      </defs>
      <path d="M20 10 L20 90 L38 90 L38 62 Q55 68 65 58 Q82 48 82 35 Q82 15 62 10 Z" fill="url(#plg2)"/>
      <path d="M38 10 Q80 10 80 35 Q80 55 50 60 L38 58 Z" fill="url(#plg1)" opacity="0.9"/>
      <path d="M44 28 L62 38 L44 48 Z" fill="white"/>
      <path d="M20 10 L38 10 L38 90 L20 90 Z" fill="#156b30" opacity="0.3"/>
    </svg>
  );
}

export default function LoginPage() {
  const { login, loading, error, setError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    const ok = await login(email, password);
    if (ok) navigate('/dashboard');
  };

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
          <div className="login-tagline">Patient Management Platform</div>
        </div>

        <div
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            background: 'var(--amber-bg)', borderRadius: 99,
            padding: '5px 14px', fontSize: 12, color: 'var(--brand-accent)',
            fontWeight: 700, marginBottom: 20,
          }}
        >
          🧭 Navigator Portal
        </div>

        <div className="login-title">Welcome back</div>
        <div className="login-sub">Sign in to access the platform</div>

        {error && (
          <div className="alert alert-error">
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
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

          <div className="form-group">
            <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              Password
              <span
                style={{ color: 'var(--brand-blue)', cursor: 'pointer', textTransform: 'none', fontSize: 12 }}
              >Forgot password?</span>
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

        <div className="login-divider"><span>or</span></div>

        <button className="login-sso-btn" type="button">
          <span style={{ fontSize: 18 }}>🏥</span> Sign in with Hospital SSO
        </button>

        <div style={{ textAlign: 'center', marginTop: 24, fontSize: 12, color: 'var(--text-muted)' }}>
          Secured by Previu Health · v2.0
        </div>
      </div>
    </div>
  );
}
