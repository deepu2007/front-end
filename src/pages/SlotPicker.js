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
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap');

  .sp-root {
    font-family: 'Inter', system-ui, sans-serif;
    background: var(--color-background-tertiary, #f5f6fa);
    min-height: 100vh;
    color: #1a1a1a;
    position: relative;
    overflow: hidden;
  }
  .sp-root::before {
    content: '';
    position: fixed;
    top: -120px; right: -120px;
    width: 340px; height: 340px;
    border-radius: 50%;
    background: radial-gradient(circle, #B5D4F4 0%, transparent 70%);
    opacity: 0.5;
    pointer-events: none;
  }
  .sp-root::after {
    content: '';
    position: fixed;
    bottom: -80px; left: -80px;
    width: 250px; height: 250px;
    border-radius: 50%;
    background: radial-gradient(circle, #dbeafe 0%, transparent 70%);
    opacity: 0.4;
    pointer-events: none;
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
    background: #0C447C;
    border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    font-size: 18px;
  }
  .sp-logo-name {
    font-family: 'Inter', system-ui, sans-serif;
    font-size: 20px;
    font-weight: 500;
    color: #0C447C;
    letter-spacing: -0.3px;
  }
  .sp-header h1 {
    font-family: 'Inter', system-ui, sans-serif;
    font-size: 28px;
    font-weight: 300;
    line-height: 1.25;
    margin-bottom: 8px;
  }
  .sp-header h1 em { font-style: italic; color: #0C447C; }
  .sp-header p { font-size: 14px; color: #7a7a7a; font-weight: 300; }

  .sp-card {
    background: #fff;
    border-radius: 20px;
    padding: 24px;
    box-shadow: 0 4px 24px rgba(26,107,74,0.10);
    border: 1px solid #e2ddd6;
    animation: sp-fadeUp 0.5s ease 0.1s both;
  }
  .sp-card-label {
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 1.2px;
    text-transform: uppercase;
    color: #7a7a7a;
    margin-bottom: 16px;
  }
  .sp-slots { display: flex; flex-direction: column; gap: 10px; }

  .sp-slot-btn {
    width: 100%;
    background: #fff;
    border: 1.5px solid #e2ddd6;
    border-radius: 14px;
    padding: 16px 18px;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 14px;
    text-align: left;
    transition: all 0.2s ease;
    animation: sp-fadeUp 0.3s ease both;
  }
  .sp-slot-btn:hover {
    border-color: #378ADD;
    background: #E6F1FB;
    transform: translateY(-1px);
    box-shadow: 0 4px 16px rgba(26,107,74,0.12);
  }
  .sp-slot-btn:active { transform: scale(0.98); }
  .sp-slot-btn.selected {
    border-color: #0C447C;
    background: #E6F1FB;
  }

  .sp-slot-num {
    width: 32px; height: 32px;
    border-radius: 50%;
    background: #E6F1FB;
    border: 1.5px solid #e2ddd6;
    display: flex; align-items: center; justify-content: center;
    font-size: 13px;
    font-weight: 500;
    color: #0C447C;
    flex-shrink: 0;
    transition: all 0.2s;
  }
  .sp-slot-btn.selected .sp-slot-num {
    background: #0C447C;
    color: white;
    border-color: #0C447C;
  }

  .sp-slot-text {
    flex: 1;
    font-size: 15px;
    font-weight: 400;
    color: #1a1a1a;
    line-height: 1.3;
  }
  .sp-slot-btn.selected .sp-slot-text { color: #0C447C; font-weight: 500; }

  .sp-slot-check {
    width: 20px; height: 20px;
    border-radius: 50%;
    border: 1.5px solid #e2ddd6;
    flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 11px;
    color: transparent;
    transition: all 0.2s;
  }
  .sp-slot-btn.selected .sp-slot-check {
    background: #0C447C;
    border-color: #0C447C;
    color: white;
  }

  .sp-confirm-wrap { margin-top: 20px; }
  .sp-confirm-btn {
    width: 100%;
    background: #0C447C;
    color: white;
    border: none;
    border-radius: 14px;
    padding: 17px;
    font-family: 'Inter', system-ui, sans-serif;
    font-size: 16px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
    display: flex; align-items: center; justify-content: center; gap: 8px;
  }
  .sp-confirm-btn:hover:not(:disabled) {
    background: #2872c4;
    transform: translateY(-1px);
    box-shadow: 0 6px 20px rgba(26,107,74,0.25);
  }
  .sp-confirm-btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .sp-confirm-btn:active:not(:disabled) { transform: scale(0.98); }

  .sp-loading {
    text-align: center;
    padding: 40px 0;
  }
  .sp-spinner {
    width: 40px; height: 40px;
    border: 3px solid #E6F1FB;
    border-top-color: #0C447C;
    border-radius: 50%;
    margin: 0 auto 16px;
    animation: sp-spin 0.8s linear infinite;
  }
  .sp-loading p { color: #7a7a7a; font-size: 14px; }

  .sp-error {
    background: #fff0f0;
    border: 1px solid #fca5a5;
    border-radius: 10px;
    padding: 12px 16px;
    font-size: 13px;
    color: #b91c1c;
    margin-top: 12px;
  }

  .sp-success {
    text-align: center;
    padding: 32px 20px;
    animation: sp-fadeUp 0.4s ease both;
  }
  .sp-success-icon {
    width: 72px; height: 72px;
    background: #E6F1FB;
    border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 32px;
    margin: 0 auto 20px;
    animation: sp-pop 0.4s ease both;
  }
  .sp-success h2 {
    font-family: 'Inter', system-ui, sans-serif;
    font-size: 24px;
    font-weight: 300;
    margin-bottom: 8px;
  }
  .sp-success h2 em { color: #0C447C; font-style: italic; }
  .sp-success p { color: #7a7a7a; font-size: 14px; line-height: 1.6; }
  .sp-success-slot {
    margin: 20px 0;
    background: #E6F1FB;
    border: 1.5px solid #0C447C;
    border-radius: 12px;
    padding: 14px 18px;
    font-size: 15px;
    font-weight: 500;
    color: #0C447C;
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
`;

// ─── Component ────────────────────────────────────────────────────────────────
export default function SlotPicker() {
  const [slots, setSlots]         = useState({});   // { slot1: '...', slot2: '...' }
  const [selected, setSelected]   = useState(null); // { key, value }
  const [status, setStatus]       = useState('loading'); // loading | ready | confirming | success | error
  const [errorMsg, setErrorMsg]   = useState('');

  // Read phone from URL: /book?phone=917030501008
  // Strip non-numeric chars in case WATI passes template variable unresolved
  const phone = (new URLSearchParams(window.location.search).get('phone') || '').replace(/[^0-9]/g, '');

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
            <div className="sp-logo-icon">🏥</div>
            <span className="sp-logo-name">Previu Health</span>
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
                      <div className="sp-slot-text">{value}</div>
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
              <div className="sp-error">{errorMsg}</div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
