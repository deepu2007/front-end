// WelcomePage.js
// Route: /welcome?token={{sessionToken}}
// CHANGED: on successful session resolve, stores previu_patient + previu_token
// to localStorage so the ChatWidget can identify the patient without re-auth.

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import ChatWidget from '../components/features/chat/ChatWidget';

export default function WelcomePage() {
  const navigate = useNavigate();
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const [phone, setPhone]           = useState('');
  const [patientReady, setPatientReady] = useState(false); // NEW: controls ChatWidget visibility
  const [loading, setLoading]       = useState(true);
  const [tokenError, setTokenError] = useState('');

  useEffect(() => {
    if (!token) {
      setTokenError('Invalid link. Please request a new one from WhatsApp.');
      setLoading(false);
      return;
    }

    fetch(`https://previuagenticplatform-production.up.railway.app/api/public/session/${token}`)
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(data => {
        setPhone(data.phone);

        // ── NEW: persist patient identity + JWT for ChatWidget ──────────────
        // data now includes: phone, name, patientId, token (patient JWT)
        // These keys match what ChatWidget and chatService.js read.
        if (data.token) {
          localStorage.setItem('previu_token', data.token);
        }
        if (data.patientId) {
          const nameParts = (data.name || '').trim().split(' ');
          localStorage.setItem('previu_patient', JSON.stringify({
            id:        data.patientId,
            firstName: nameParts[0] || data.name || 'Patient',
            lastName:  nameParts.slice(1).join(' ') || '',
            phone:     data.phone,
            email:     data.email || '',   // included if backend adds it
          }));
          setPatientReady(true); // show chat bubble only once we have an identity
        }
        // ────────────────────────────────────────────────────────────────────

        setLoading(false);
      })
      .catch(() => {
        setTokenError('This link has expired or is invalid. Please message us on WhatsApp for a new one.');
        setLoading(false);
      });
  }, [token]);

  if (loading) return (
    <div style={{ minHeight:'100vh', background:'linear-gradient(135deg,#0d1e35 0%,#0a1a2e 60%,#152844 100%)', display:'flex', alignItems:'center', justifyContent:'center' }}>
      <div style={{ textAlign:'center', color:'rgba(255,255,255,0.6)', fontFamily:"'DM Sans',sans-serif" }}>
        <div style={{ width:36,height:36,border:'3px solid rgba(255,255,255,0.1)',borderTopColor:'#b8843a',borderRadius:'50%',margin:'0 auto 16px',animation:'spin 0.8s linear infinite' }}/>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
        <p style={{fontSize:14}}>Loading...</p>
      </div>
    </div>
  );

  if (tokenError) return (
    <div style={{ minHeight:'100vh', background:'linear-gradient(135deg,#0d1e35 0%,#0a1a2e 60%,#152844 100%)', display:'flex', alignItems:'center', justifyContent:'center', padding:24, fontFamily:"'DM Sans',sans-serif" }}>
      <div style={{ background:'#fff', borderRadius:16, padding:'36px 32px', maxWidth:380, textAlign:'center', boxShadow:'0 12px 32px rgba(13,30,53,0.14)' }}>
        <div style={{ fontSize:40, marginBottom:16 }}>🔗</div>
        <div style={{ fontFamily:"'Playfair Display',serif", fontSize:20, fontWeight:700, color:'#1a1a2e', marginBottom:8 }}>Link Expired</div>
        <div style={{ fontSize:13, color:'#4a5568', lineHeight:1.6 }}>{tokenError}</div>
      </div>
    </div>
  );

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, var(--brand-dark) 0%, #0a1a2e 60%, #152844 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px 16px',
      fontFamily: 'var(--font-body)',
      position: 'relative',
      overflow: 'hidden',
    }}>
      <div style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '40px 36px',
        width: '100%',
        maxWidth: '400px',
        boxShadow: 'var(--shadow-md)',
      }}>

        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <div style={{
            width: 40, height: 40,
            background: 'var(--brand-dark)',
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
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 800,
              color: 'var(--brand-dark)',
              letterSpacing: 3,
              textTransform: 'uppercase',
            }}>PREVIU</div>
            <div style={{
              fontSize: 10,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '1.2px',
              fontWeight: 500,
              marginTop: 1,
            }}>Patient Management</div>
          </div>
        </div>

        {/* Title */}
        <div style={{
          fontFamily: 'var(--font-display)',
          fontSize: 24,
          fontWeight: 700,
          color: 'var(--text-primary)',
          marginBottom: 6,
          lineHeight: 1.2,
        }}>Welcome!</div>
        <div style={{
          fontSize: 13,
          color: 'var(--text-secondary)',
          marginBottom: 28,
          lineHeight: 1.6,
        }}>How can we help you today? Choose an option to get started.</div>

        {/* Options */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

          {/* Book appointment — primary gold CTA */}
          <button
            onClick={() => navigate(`/book?token=${token}`)}
            style={{
              width: '100%',
              background: 'var(--brand-accent)',
              border: '1px solid var(--brand-accent)',
              borderRadius: 'var(--radius-md)',
              padding: '14px 18px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              textAlign: 'left',
              transition: 'all 0.15s ease',
              fontFamily: 'var(--font-body)',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#a0722e'; e.currentTarget.style.borderColor = '#a0722e'; e.currentTarget.style.boxShadow = 'var(--shadow-md)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--brand-accent)'; e.currentTarget.style.borderColor = 'var(--brand-accent)'; e.currentTarget.style.boxShadow = 'none'; }}
          >
            <div style={{
              width: 38, height: 38,
              borderRadius: 'var(--radius-sm)',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 18, flexShrink: 0,
            }}>📅</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', marginBottom: 2 }}>Book an appointment</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)' }}>View available slots and confirm your visit</div>
            </div>
            <div style={{ fontSize: 16, color: 'rgba(255,255,255,0.7)', transition: 'transform 0.15s' }}>→</div>
          </button>

          {/* Register — secondary outlined */}
          <button
            onClick={() => navigate(`/register?token=${token}`)}
            style={{
              width: '100%',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
              padding: '14px 18px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              textAlign: 'left',
              transition: 'all 0.15s ease',
              fontFamily: 'var(--font-body)',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'var(--bg-hover)'; e.currentTarget.style.borderColor = 'var(--border-strong)'; e.currentTarget.style.boxShadow = 'var(--shadow-sm)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'var(--bg-subtle)'; e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.boxShadow = 'none'; }}
          >
            <div style={{
              width: 38, height: 38,
              borderRadius: 'var(--radius-sm)',
              background: 'var(--brand-light)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 18, flexShrink: 0,
            }}>📋</div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>Register as a patient</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Create your health profile with Previu</div>
            </div>
            <div style={{ fontSize: 16, color: 'var(--text-muted)' }}>→</div>
          </button>

        </div>

        {/* Footer */}
        <div style={{
          marginTop: 28,
          textAlign: 'center',
          fontSize: 11,
          color: 'var(--text-muted)',
        }}>
          Previu Health · Care navigation made simple
        </div>

      </div>

      {/* ── NEW: Chat widget — only shown once patientId is resolved ── */}
      {patientReady && <ChatWidget />}
    </div>
  );
}
