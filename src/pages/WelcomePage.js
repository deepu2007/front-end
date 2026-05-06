// WelcomePage.js
// Route: /welcome?phone={{phone}}
// "Book appointment" → /book?phone=...
// "Register as patient" → /register?phone=... (future)

import { useNavigate } from 'react-router-dom';

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap');

  .wp-root {
    font-family: 'Inter', system-ui, sans-serif;
    background: var(--color-background-tertiary, #f5f6fa);
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 16px;
  }

  .wp-card {
    background: var(--color-background-primary, #ffffff);
    border: 0.5px solid var(--color-border-tertiary, #e2e8f0);
    border-radius: 16px;
    padding: 40px 36px;
    width: 100%;
    max-width: 380px;
    box-shadow: 0 4px 24px rgba(0,0,0,0.06);
  }

  .wp-logo {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 28px;
  }
  .wp-logo-icon {
    width: 38px; height: 38px;
    background: #E6F1FB;
    border-radius: 10px;
    display: flex; align-items: center; justify-content: center;
    font-size: 18px;
    border: 0.5px solid #B5D4F4;
  }
  .wp-logo-name {
    font-size: 18px;
    font-weight: 600;
    color: #0C447C;
    letter-spacing: -0.3px;
  }

  .wp-title {
    font-size: 20px;
    font-weight: 500;
    color: var(--color-text-primary, #1a1a1a);
    margin: 0 0 6px;
  }
  .wp-subtitle {
    font-size: 13px;
    color: var(--color-text-secondary, #6b7280);
    margin: 0 0 28px;
    line-height: 1.5;
  }

  .wp-options {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .wp-option {
    width: 100%;
    border-radius: 10px;
    padding: 14px 16px;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 14px;
    text-align: left;
    transition: all 0.15s ease;
    font-family: 'Inter', system-ui, sans-serif;
  }

  .wp-option.primary {
    background: #378ADD;
    border: 0.5px solid #378ADD;
    color: #fff;
  }
  .wp-option.primary:hover {
    background: #2872c4;
    border-color: #2872c4;
    transform: translateY(-1px);
    box-shadow: 0 4px 16px rgba(55,138,221,0.3);
  }

  .wp-option.secondary {
    background: var(--color-background-secondary, #f8fafc);
    border: 0.5px solid var(--color-border-secondary, #cbd5e1);
    color: var(--color-text-primary, #1a1a1a);
  }
  .wp-option.secondary:hover {
    background: #E6F1FB;
    border-color: #378ADD;
    transform: translateY(-1px);
    box-shadow: 0 4px 16px rgba(55,138,221,0.1);
  }

  .wp-option:active { transform: scale(0.98) !important; }

  .wp-opt-icon {
    width: 36px; height: 36px;
    border-radius: 8px;
    display: flex; align-items: center; justify-content: center;
    font-size: 18px;
    flex-shrink: 0;
  }
  .wp-option.primary .wp-opt-icon { background: rgba(255,255,255,0.2); }
  .wp-option.secondary .wp-opt-icon { background: #E6F1FB; }

  .wp-opt-info { flex: 1; }
  .wp-opt-title {
    font-size: 14px;
    font-weight: 500;
    margin-bottom: 2px;
    line-height: 1.3;
  }
  .wp-option.primary .wp-opt-title { color: #fff; }
  .wp-option.secondary .wp-opt-title { color: var(--color-text-primary, #1a1a1a); }

  .wp-opt-desc { font-size: 12px; line-height: 1.4; }
  .wp-option.primary .wp-opt-desc { color: rgba(255,255,255,0.75); }
  .wp-option.secondary .wp-opt-desc { color: var(--color-text-secondary, #6b7280); }

  .wp-opt-arrow {
    font-size: 16px;
    flex-shrink: 0;
    transition: transform 0.15s;
  }
  .wp-option.primary .wp-opt-arrow { color: rgba(255,255,255,0.8); }
  .wp-option.secondary .wp-opt-arrow { color: var(--color-text-secondary, #6b7280); }
  .wp-option:hover .wp-opt-arrow { transform: translateX(3px); }

  .wp-footer {
    margin-top: 28px;
    text-align: center;
    font-size: 11px;
    color: var(--color-text-secondary, #6b7280);
  }

  @keyframes wp-fadeIn {
    from { opacity: 0; transform: translateY(12px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  .wp-card { animation: wp-fadeIn 0.3s ease both; }
`;

export default function WelcomePage() {
  const navigate = useNavigate();
  const phone = (new URLSearchParams(window.location.search).get('phone') || '').replace(/[^0-9]/g, '');

  if (!document.getElementById('wp-styles')) {
    const tag = document.createElement('style');
    tag.id = 'wp-styles';
    tag.textContent = css;
    document.head.appendChild(tag);
  }

  return (
    <div className="wp-root">
      <div className="wp-card">

        <div className="wp-logo">
          <div className="wp-logo-icon">🏥</div>
          <span className="wp-logo-name">Previu Health</span>
        </div>

        <h2 className="wp-title">Welcome! How can we help?</h2>
        <p className="wp-subtitle">Choose an option below to get started with your healthcare journey.</p>

        <div className="wp-options">

          <button className="wp-option primary" onClick={() => navigate(`/book?phone=${phone}`)}>
            <div className="wp-opt-icon">📅</div>
            <div className="wp-opt-info">
              <div className="wp-opt-title">Book an appointment</div>
              <div className="wp-opt-desc">View available slots and confirm your visit</div>
            </div>
            <div className="wp-opt-arrow">→</div>
          </button>

          <button className="wp-option secondary" onClick={() => navigate(`/register?phone=${phone}`)}>
            <div className="wp-opt-icon">📋</div>
            <div className="wp-opt-info">
              <div className="wp-opt-title">Register as a patient</div>
              <div className="wp-opt-desc">Create your health profile with Previu</div>
            </div>
            <div className="wp-opt-arrow">→</div>
          </button>

        </div>

        <div className="wp-footer">
          Previu Health · Care navigation made simple
        </div>

      </div>
    </div>
  );
}
