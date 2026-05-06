// SlotPicker.jsx
// Drop this into your React app and add a route: /book?phone=91XXXXXXXXXX
//
// Usage:
//   import SlotPicker from './SlotPicker';
//   <Route path="/book" element={<SlotPicker />} />
//
// URL params:
//   phone  — WhatsApp number to send confirmation to (e.g. 917030501008)
//
// Update the two constants below to match your Railway endpoints:
//   SLOTS_URL   — GET  → returns { slot1: '...', slot2: '...', ... }
//   CONFIRM_URL — POST → receives { phone, slotKey, slotValue }

import { useState, useEffect } from 'react';

const SLOTS_URL   = 'https://previuagenticplatform-production.up.railway.app/slots';
const CONFIRM_URL = 'https://previuagenticplatform-production.up.railway.app/webhook/confirm-booking';

// ─── Styles (scoped via className prefix "sp-") ───────────────────────────────
const css = `
  .sp-root {
    font-family: var(--font-body, 'DM Sans', sans-serif);
    background: linear-gradient(135deg, var(--brand-dark) 0%, #0a1a2e 60%, #152844 100%);
    min-height: 100vh;
    color: #ffffff;
    position: relative;
    overflow: hidden;
  }
  .sp-container {
    max-width: 440px;
    margin: 0 auto;
    padding: 32px 20px 48px;
    position: relative;
    z-index: 1;
  }
  .sp-header {
    text-align: center;
    margin-bottom: 36px;
    animation: sp-fadeDown 0.5s ease both;
  }
  .sp-logo {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 20px;
  }
  .sp-logo-icon {
    width: 36px; height: 36px;
    background: var(--brand-dark, #0d1e35);
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
  }
  .sp-logo-name {
    font-family: var(--font-body, 'DM Sans', sans-serif);
    font-size: 15px;
    font-weight: 800;
    color: var(--brand-dark, #0d1e35);
    letter-spacing: 3px;
    text-transform: uppercase;
  }
  .sp-header h1 {
    font-family: var(--font-display, 'Playfair Display', serif);
    font-size: 28px;
    font-weight: 700;
    line-height: 1.25;
    color: #ffffff;
    margin-bottom: 8px;
  }
  .sp-header h1 em { font-style: italic; color: var(--brand-green, #2d7a4f); }
  .sp-header p { font-size: 13px; color: rgba(255,255,255,0.6); font-weight: 400; }

  .sp-card * { color: #111111; }
  .sp-card {
    background: #ffffff;
    border-radius: var(--radius-md, 10px);
    box-shadow: var(--shadow-md, 0 4px 12px rgba(13,30,53,0.10));
    border: 1px solid var(--border, #ddd8cf);
    padding: 24px;
    animation: sp-fadeUp 0.5s ease 0.1s both;
  }
  .sp-card-label {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1.4px;
    text-transform: uppercase;
    color: #4a5568;
    margin-bottom: 16px;
  }
  .sp-slots { display: flex; flex-direction: column; gap: 10px; }

  .sp-slot-btn {
    width: 100%;
    background: #f7f4ef;
    border: 1px solid var(--border, #ddd8cf);
    border-radius: var(--radius-md, 10px);
    padding: 14px 16px;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 14px;
    text-align: left;
    transition: all 0.15s ease;
    animation: sp-fadeUp 0.3s ease both;
    font-family: var(--font-body, 'DM Sans', sans-serif);
  }
  .sp-slot-btn:hover {
    border-color: var(--brand-accent, #b8843a);
    background: var(--brand-light, #f5ead8);
    transform: translateY(-1px);
    box-shadow: var(--shadow-sm, 0 1px 3px rgba(13,30,53,0.06));
  }
  .sp-slot-btn:active { transform: scale(0.98); }
  .sp-slot-btn.selected {
    border-color: var(--brand-accent, #b8843a);
    background: var(--brand-light, #f5ead8);
    box-shadow: var(--shadow-sm);
  }

  .sp-slot-num {
    width: 30px; height: 30px;
    border-radius: 50%;
    background: var(--bg-hover, #ede8df);
    border: 1px solid var(--border, #ddd8cf);
    display: flex; align-items: center; justify-content: center;
    font-size: 12px;
    font-weight: 600;
    color: #1a1a2e;
    flex-shrink: 0;
    transition: all 0.15s;
  }
  .sp-slot-btn.selected .sp-slot-num {
    background: var(--brand-accent, #b8843a);
    color: white;
    border-color: var(--brand-accent, #b8843a);
  }

  .sp-slot-text {
    flex: 1;
    font-size: 14px;
    font-weight: 400;
    color: #ffffff;
    line-height: 1.3;
  }
  .sp-slot-btn.selected .sp-slot-text { color: var(--brand-dark, #0d1e35); font-weight: 500; }

  .sp-slot-check {
    width: 18px; height: 18px;
    border-radius: 50%;
    border: 1px solid var(--border, #ddd8cf);
    flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 10px;
    color: transparent;
    transition: all 0.15s;
  }
  .sp-slot-btn.selected .sp-slot-check {
    background: var(--brand-accent, #b8843a);
    border-color: var(--brand-accent, #b8843a);
    color: white;
  }

  .sp-confirm-wrap { margin-top: 18px; }
  .sp-confirm-btn {
    width: 100%;
    background: var(--brand-accent, #b8843a);
    color: white;
    border: 1px solid var(--brand-accent, #b8843a);
    border-radius: var(--radius-md, 10px);
    padding: 14px;
    font-family: var(--font-body, 'DM Sans', sans-serif);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;
    display: flex; align-items: center; justify-content: center; gap: 8px;
  }
  .sp-confirm-btn:hover:not(:disabled) {
    background: #a0722e;
    border-color: #a0722e;
    box-shadow: var(--shadow-md);
    transform: translateY(-1px);
  }
  .sp-confirm-btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .sp-confirm-btn:active:not(:disabled) { transform: scale(0.98); }

  .sp-loading { text-align: center; padding: 40px 0; }
  .sp-spinner {
    width: 36px; height: 36px;
    border: 3px solid var(--bg-hover, #ede8df);
    border-top-color: var(--brand-accent, #b8843a);
    border-radius: 50%;
    margin: 0 auto 16px;
    animation: sp-spin 0.8s linear infinite;
  }
  .sp-loading p { color: var(--text-secondary, #4a5568); font-size: 13px; }

  .sp-error {
    background: var(--red-bg, #fdecea);
    border: 1px solid var(--red, #c0392b);
    border-radius: var(--radius-sm, 6px);
    padding: 12px 14px;
    font-size: 13px;
    color: var(--red, #c0392b);
    margin-top: 12px;
  }

  .sp-success {
    text-align: center;
    padding: 32px 20px;
    animation: sp-fadeUp 0.4s ease both;
  }
  .sp-success-icon {
    width: 68px; height: 68px;
    background: var(--green-bg, #e8f5ee);
    border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 30px;
    margin: 0 auto 20px;
    animation: sp-pop 0.4s ease both;
  }
  .sp-success h2 {
    font-family: var(--font-display, 'Playfair Display', serif);
    font-size: 22px;
    font-weight: 700;
    margin-bottom: 8px;
    color: #ffffff;
  }
  .sp-success h2 em { color: var(--brand-green, #2d7a4f); font-style: italic; }
  .sp-success p { color: var(--text-secondary, #4a5568); font-size: 13px; line-height: 1.6; }
  .sp-success-slot {
    margin: 18px 0;
    background: var(--green-bg, #e8f5ee);
    border: 1px solid var(--green, #2d7a4f);
    border-radius: var(--radius-md, 10px);
    padding: 12px 16px;
    font-size: 14px;
    font-weight: 500;
    color: var(--green, #2d7a4f);
  }

  @keyframes sp-fadeDown {
    from { opacity: 0; transform: translateY(-16px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes sp-fadeUp {
    from { opacity: 0; transform: translateY(16px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes sp-spin { to { transform: rotate(360deg); } }
  @keyframes sp-pop {
    0%   { transform: scale(0.5); opacity: 0; }
    70%  { transform: scale(1.1); }
    100% { transform: scale(1); opacity: 1; }
  }
  .sp-slot-btn:nth-child(1) { animation-delay: 0.05s; }
  .sp-slot-btn:nth-child(2) { animation-delay: 0.10s; }
  .sp-slot-btn:nth-child(3) { animation-delay: 0.15s; }
  .sp-slot-btn:nth-child(4) { animation-delay: 0.20s; }
  .sp-slot-btn:nth-child(5) { animation-delay: 0.25s; }
`

// ─── Component ────────────────────────────────────────────────────────────────
export default function SlotPicker() {
  const [slots, setSlots]         = useState({});   // { slot1: '...', slot2: '...' }
  const [selected, setSelected]   = useState(null); // { key, value }
  const [status, setStatus]       = useState('loading'); // loading | ready | confirming | success | error
  const [errorMsg, setErrorMsg]   = useState('');

  // Read phone from URL: /book?phone=917030501008
  const token = new URLSearchParams(window.location.search).get('token') || '';
  const [phone, setPhone] = useState('');
  const [tokenError, setTokenError] = useState('');

  // Resolve token to phone on mount (before fetching slots)
  useEffect(() => {
    if (!token) { setTokenError('Invalid link. Please request a new one from WhatsApp.'); setStatus('error'); return; }
    fetch(`https://previuagenticplatform-production.up.railway.app/api/public/session/${token}`)
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(data => setPhone(data.phone))
      .catch(() => { setTokenError('This link has expired or is invalid.'); setStatus('error'); });
  }, [token]);

  // Inject scoped CSS once
  useEffect(() => {
    if (!document.getElementById('sp-styles')) {
      const tag = document.createElement('style');
      tag.id = 'sp-styles';
      tag.textContent = css;
      document.head.appendChild(tag);
    }
  }, []);

  // Fetch slots on mount
  useEffect(() => {
    (async () => {
      try {
        const res  = await fetch(SLOTS_URL);
        if (!res.ok) throw new Error('Server error');
        const data = await res.json();
        const filtered = Object.fromEntries(
          Object.entries(data).filter(([k, v]) => k.startsWith('slot') && v)
        );
        if (!Object.keys(filtered).length) throw new Error('No slots available right now.');
        setSlots(filtered);
        setStatus('ready');
      } catch (err) {
        setErrorMsg(err.message || 'Could not load slots. Please try again.');
        setStatus('error');
      }
    })();
  }, []);

  const handleConfirm = async () => {
    if (!selected) return;
    setStatus('confirming');
    try {
      const res = await fetch(CONFIRM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          slotKey:   selected.key,
          slotValue: selected.value,
        }),
      });
      if (!res.ok) throw new Error('Booking failed');
      setStatus('success');
    } catch (err) {
      setErrorMsg(err.message || 'Booking failed. Please try again.');
      setStatus('error');
    }
  };

  const slotEntries = Object.entries(slots);

  return (
    <div className="sp-root">
      <div className="sp-container">

        {/* Header */}
        <div className="sp-header">
          <div className="sp-logo">
            <div className="sp-logo-icon">
                <svg width="16" height="20" viewBox="0 0 80 100" fill="none">
                  <path d="M6 4 L6 96 L24 96 L24 58 C24 58 66 60 68 36 C70 14 46 4 24 4 Z" fill="#1a7a3c"/>
                  <path d="M24 4 C44 4 64 12 64 36 C64 54 46 58 24 58 Z" fill="#5ecf6e"/>
                  <polygon points="30,18 58,36 30,54" fill="white"/>
                </svg>
              </div>
            <span className="sp-logo-name">PREVIU</span>
          </div>
          <h1>Book your <em>appointment</em></h1>
          <p>Select a time that works best for you</p>
        </div>

        {/* Success screen */}
        {status === 'success' ? (
          <div className="sp-success">
            <div className="sp-success-icon">✅</div>
            <h2>You're <em>booked!</em></h2>
            <div className="sp-success-slot">{selected?.value}</div>
            <p>Your appointment is confirmed.<br />You'll receive a WhatsApp message shortly.</p>
          </div>
        ) : (
          <div className="sp-card">
            <div className="sp-card-label">Available Slots</div>

            {/* Loading */}
            {status === 'loading' && (
              <div className="sp-loading">
                <div className="sp-spinner" />
                <p>Fetching available slots…</p>
              </div>
            )}

            {/* Slots */}
            {(status === 'ready' || status === 'confirming') && (
              <>
                <div className="sp-slots">
                  {slotEntries.map(([key, value], i) => (
                    <button
                      key={key}
                      className={`sp-slot-btn${selected?.key === key ? ' selected' : ''}`}
                      style={{ animationDelay: `${i * 0.05 + 0.1}s` }}
                      onClick={() => setSelected({ key, value })}
                    >
                      <div className="sp-slot-num">{i + 1}</div>
                      <div className="sp-slot-text" style={{color:'#111111',fontSize:'14px'}}>{value}</div>
                      <div className="sp-slot-check">✓</div>
                    </button>
                  ))}
                </div>

                <div className="sp-confirm-wrap">
                  <button
                    className="sp-confirm-btn"
                    disabled={!selected || status === 'confirming'}
                    onClick={handleConfirm}
                  >
                    {status === 'confirming' ? 'Confirming…' : <>Confirm Booking <span>→</span></>}
                  </button>
                </div>
              </>
            )}

            {/* Error */}
            {status === 'error' && (
              <div className="sp-error">{tokenError || errorMsg}</div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
