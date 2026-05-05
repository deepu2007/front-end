// WelcomePage.js
// Add route in App.js:
//   import WelcomePage from './pages/WelcomePage';
//   <Route path="/welcome" element={<WelcomePage />} />
//
// WATI sends: https://previu-nav-app.vercel.app/welcome?phone={{phone}}
// "Book appointment" navigates to: /book?phone=...
// "Register as patient" navigates to: /register?phone=... (build later)

import { useNavigate } from 'react-router-dom';

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Fraunces:ital,wght@0,300;0,500;1,300&family=DM+Sans:wght@300;400;500&display=swap');

  .wp-root {
    font-family: 'DM Sans', sans-serif;
    background: #faf8f4;
    min-height: 100vh;
    color: #1a1a1a;
    position: relative;
    overflow: hidden;
  }
  .wp-root::before {
    content: '';
    position: fixed;
    top: -120px; right: -120px;
    width: 340px; height: 340px;
    border-radius: 50%;
    background: radial-gradient(circle, #b6e8d0 0%, transparent 70%);
    opacity: 0.5;
    pointer-events: none;
  }
  .wp-root::after {
    content: '';
    position: fixed;
    bottom: -80px; left: -80px;
    width: 250px; height: 250px;
    border-radius: 50%;
    background: radial-gradient(circle, #c8f0df 0%, transparent 70%);
    opacity: 0.4;
    pointer-events: none;
  }
  .wp-container {
    max-width: 440px;
    margin: 0 auto;
    padding: 40px 20px 48px;
    position: relative;
    z-index: 1;
  }
  .wp-header {
    text-align: center;
    margin-bottom: 48px;
    animation: wp-fadeDown 0.5s ease both;
  }
  .wp-logo {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 28px;
  }
  .wp-logo-icon {
    width: 44px; height: 44px;
    background: #1a6b4a;
    border-radius: 12px;
    display: flex; align-items: center; justify-content: center;
    font-size: 22px;
  }
  .wp-logo-name {
    font-family: 'Fraunces', serif;
    font-size: 22px;
    font-weight: 500;
    color: #1a6b4a;
    letter-spacing: -0.3px;
  }
  .wp-header h1 {
    font-family: 'Fraunces', serif;
    font-size: 30px;
    font-weight: 300;
    line-height: 1.2;
    color: #1a1a1a;
    margin-bottom: 12px;
  }
  .wp-header h1 em {
    font-style: italic;
    color: #1a6b4a;
  }
  .wp-header p {
    font-size: 15px;
    color: #7a7a7a;
    font-weight: 300;
    line-height: 1.6;
    max-width: 320px;
    margin: 0 auto;
  }

  .wp-options {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .wp-option-btn {
    width: 100%;
    background: #fff;
    border: 1.5px solid #e2ddd6;
    border-radius: 20px;
    padding: 24px 24px;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 18px;
    text-align: left;
    transition: all 0.2s ease;
    animation: wp-fadeUp 0.4s ease both;
    position: relative;
    overflow: hidden;
  }
  .wp-option-btn:nth-child(1) { animation-delay: 0.1s; }
  .wp-option-btn:nth-child(2) { animation-delay: 0.2s; }

  .wp-option-btn::before {
    content: '';
    position: absolute;
    inset: 0;
    background: #e8f5ef;
    opacity: 0;
    transition: opacity 0.2s;
  }
  .wp-option-btn:hover::before { opacity: 1; }
  .wp-option-btn:hover {
    border-color: #2d9e6b;
    transform: translateY(-2px);
    box-shadow: 0 8px 24px rgba(26,107,74,0.12);
  }
  .wp-option-btn:active { transform: scale(0.98); }

  .wp-option-btn.primary {
    background: #1a6b4a;
    border-color: #1a6b4a;
  }
  .wp-option-btn.primary::before {
    background: #155a3d;
  }
  .wp-option-btn.primary:hover {
    border-color: #155a3d;
    box-shadow: 0 8px 24px rgba(26,107,74,0.25);
  }

  .wp-icon {
    position: relative;
    width: 52px; height: 52px;
    border-radius: 14px;
    background: #e8f5ef;
    display: flex; align-items: center; justify-content: center;
    font-size: 24px;
    flex-shrink: 0;
    transition: all 0.2s;
  }
  .wp-option-btn.primary .wp-icon {
    background: rgba(255,255,255,0.2);
  }

  .wp-option-info {
    position: relative;
    flex: 1;
  }
  .wp-option-title {
    font-size: 16px;
    font-weight: 500;
    color: #1a1a1a;
    margin-bottom: 4px;
    line-height: 1.3;
  }
  .wp-option-btn.primary .wp-option-title {
    color: #fff;
  }
  .wp-option-desc {
    font-size: 13px;
    color: #7a7a7a;
    font-weight: 300;
    line-height: 1.4;
  }
  .wp-option-btn.primary .wp-option-desc {
    color: rgba(255,255,255,0.75);
  }

  .wp-arrow {
    position: relative;
    font-size: 20px;
    color: #1a6b4a;
    flex-shrink: 0;
    transition: transform 0.2s;
  }
  .wp-option-btn.primary .wp-arrow { color: #fff; }
  .wp-option-btn:hover .wp-arrow { transform: translateX(4px); }

  .wp-footer {
    text-align: center;
    margin-top: 40px;
    animation: wp-fadeUp 0.4s ease 0.4s both;
    opacity: 0;
  }
  .wp-footer p {
    font-size: 12px;
    color: #aaa;
    line-height: 1.6;
  }

  @keyframes wp-fadeDown {
    from { opacity: 0; transform: translateY(-16px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes wp-fadeUp {
    from { opacity: 0; transform: translateY(16px); }
    to   { opacity: 1; transform: translateY(0); }
  }
`;

export default function WelcomePage() {
  const navigate = useNavigate();
  const phone = (new URLSearchParams(window.location.search).get('phone') || '').replace(/[^0-9]/g, '');

  // Inject scoped CSS once
  if (!document.getElementById('wp-styles')) {
    const tag = document.createElement('style');
    tag.id = 'wp-styles';
    tag.textContent = css;
    document.head.appendChild(tag);
  }

  const goBook = () => {
    navigate(`/book?phone=${phone}`);
  };

  const goRegister = () => {
    navigate(`/register?phone=${phone}`);
  };

  return (
    <div className="wp-root">
      <div className="wp-container">

        <div className="wp-header">
          <div className="wp-logo">
            <div className="wp-logo-icon">🏥</div>
            <span className="wp-logo-name">Previu Health</span>
          </div>
          <h1>Hello, <em>welcome!</em></h1>
          <p>I can help you book a doctor appointment or get you registered as a patient. What would you like to do?</p>
        </div>

        <div className="wp-options">

          {/* Primary — Book appointment */}
          <button className="wp-option-btn primary" onClick={goBook}>
            <div className="wp-icon">📅</div>
            <div className="wp-option-info">
              <div className="wp-option-title">Book an appointment</div>
              <div className="wp-option-desc">See available slots and confirm your visit</div>
            </div>
            <div className="wp-arrow">→</div>
          </button>

          {/* Secondary — Register */}
          <button className="wp-option-btn" onClick={goRegister}>
            <div className="wp-icon">📋</div>
            <div className="wp-option-info">
              <div className="wp-option-title">Register as a patient</div>
              <div className="wp-option-desc">Create your health profile with Previu</div>
            </div>
            <div className="wp-arrow">→</div>
          </button>

        </div>

        <div className="wp-footer">
          <p>Previu Health · Care navigation made simple</p>
        </div>

      </div>
    </div>
  );
}
