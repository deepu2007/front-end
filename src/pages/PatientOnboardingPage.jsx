// src/pages/PatientOnboardingPage.jsx
// Route: /patient/onboarding (shown once after first login — gated by hasCompletedOnboarding)
//
// Three-step flow:
//   Step 1 — Welcome: what Previu does + what to expect
//   Step 2 — Risk intake: family history, conditions, medications (Constitution §VIII)
//   Step 3 — First action: book lab test or upload existing report
//
// Constitution §VIII: "Risk stratification and symptom capture are clinical inputs
// that modify threshold sensitivity, pathway activation, and monitoring cadence
// across the entire system."
//
// Gap Report — PatientOnboardingPage.jsx
// ✅ Confirmed: 3-step structure, Constitution §VIII risk fields
// ⚠️ Assumptions: No Figma frame. Follows PatientLoginPage.jsx + PatientLayout design language.
// ❌ Missing Figma frames: All states. Fallback: design-system-consistent.
// 🔗 Existing: PatientLayout, usePatient(), useToast(), CSS design tokens
// 🚫 Deviations: None

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

const ONBOARDING_STORAGE_KEY  = 'previu_onboarding_complete';
const ONBOARDING_SKIPPED_KEY  = 'previu_onboarding_skipped';

// ── Risk intake fields (Constitution §VIII) ───────────────────────────────
// Family history + personal conditions + medications
// These are sent to the backend as profile updates and surfaced in triage context.

const CONDITIONS = [
  'Type 2 Diabetes',
  'Pre-diabetes',
  'Hypertension',
  'High cholesterol',
  'Heart disease',
  'Thyroid disorder',
  'Kidney disease',
  'Liver disease',
  'PCOS / PCOD',
  'Obesity / Metabolic syndrome',
  'Asthma / COPD',
  'Cancer (any)',
];

const FAMILY_CONDITIONS = [
  'Heart attack before age 55',
  'Stroke',
  'Type 2 Diabetes',
  'Hypertension',
  'High cholesterol',
  'Kidney disease',
  'Cancer (any)',
  'Thyroid disorder',
];

// ── Step components ────────────────────────────────────────────────────────

function WelcomeStep({ onNext }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div style={{
        background: 'var(--brand-dark)',
        borderRadius: 16, padding: '28px 24px',
        textAlign: 'center',
      }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>🩺</div>
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 24,
          color: 'var(--text-inverse)', margin: '0 0 10px', lineHeight: 1.3,
        }}>
          Welcome to Previu Health
        </h1>
        <p style={{
          fontSize: 14, color: 'rgba(255,255,255,0.75)',
          fontFamily: 'var(--font-body)', lineHeight: 1.7, margin: 0,
        }}>
          Your personal preventive health programme — designed for South Asians.
        </p>
      </div>

      {/* What Previu does */}
      {[
        { icon: '🧬', title: 'Understand your health', body: 'Upload your lab reports and get plain-language results — what they mean and what to do next.' },
        { icon: '📈', title: 'Track your health journey', body: 'Watch how your markers change over time. Catch trends before they become problems.' },
        { icon: '💬', title: 'Ask anything', body: 'The HealthBot can answer health questions, book appointments, and order lab tests — any time.' },
        { icon: '🏥', title: 'Care when you need it', body: 'Your health navigator and doctor are alerted when your results need attention.' },
      ].map(item => (
        <div key={item.title} style={{
          display: 'flex', gap: 14, alignItems: 'flex-start',
          padding: '16px', borderRadius: 12,
          background: 'var(--bg-surface)',
          border: '1px solid var(--border, #ddd8cf)',
        }}>
          <div style={{ fontSize: 24, flexShrink: 0 }}>{item.icon}</div>
          <div>
            <div style={{
              fontWeight: 600, fontSize: 14,
              color: 'var(--text-primary)', fontFamily: 'var(--font-body)',
              marginBottom: 4,
            }}>
              {item.title}
            </div>
            <div style={{
              fontSize: 13, color: 'var(--text-secondary)',
              fontFamily: 'var(--font-body)', lineHeight: 1.6,
            }}>
              {item.body}
            </div>
          </div>
        </div>
      ))}

      <button type="button" onClick={onNext} style={primaryBtn}>
        Get started →
      </button>
    </div>
  );
}

function RiskIntakeStep({ onNext, onBack }) {
  const [conditions, setConditions]       = useState([]);
  const [familyHistory, setFamilyHistory] = useState([]);
  const [medications, setMedications]     = useState('');
  const [allergies, setAllergies]         = useState('');
  const [loading, setLoading]             = useState(false);
  const [error, setError]                 = useState('');
  const { patient }                       = usePatient();

  function toggleCondition(item, list, setList) {
    setList(prev => prev.includes(item) ? prev.filter(x => x !== item) : [...prev, item]);
  }

  async function handleSave() {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('previu_token');
      // Persist as patient profile update — medicalHistory, allergies, currentMedications
      const medHistory = [
        conditions.length    ? `Conditions: ${conditions.join(', ')}` : null,
        familyHistory.length ? `Family history: ${familyHistory.join(', ')}` : null,
      ].filter(Boolean).join('. ');

      const res = await fetch(`${API_BASE}/patients/${patient.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          medicalHistory:      medHistory || null,
          allergies:           allergies  || null,
          currentMedications:  medications || null,
        }),
      });
      if (!res.ok) throw new Error('Save failed');
      onNext({ conditions, familyHistory, medications, allergies });
    } catch {
      setError('Could not save your health information. You can update it later in Settings.');
      // Allow continuing even if save fails — not a blocker
      setTimeout(() => onNext({ conditions, familyHistory, medications, allergies }), 1500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <div style={eyebrow}>Constitution §VIII — Risk Profile</div>
        <h2 style={heading}>Tell us about your health</h2>
        <p style={subtext}>
          This helps us personalise your health thresholds and catch issues earlier.
          You can update this any time in Settings.
        </p>
      </div>

      {/* Personal conditions */}
      <section>
        <div style={sectionLabel}>Do you have any of these conditions?</div>
        <div style={chipGrid}>
          {CONDITIONS.map(c => (
            <button
              key={c} type="button"
              onClick={() => toggleCondition(c, conditions, setConditions)}
              style={chipStyle(conditions.includes(c))}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {/* Family history */}
      <section>
        <div style={sectionLabel}>Family history (first-degree relatives)</div>
        <div style={chipGrid}>
          {FAMILY_CONDITIONS.map(c => (
            <button
              key={c} type="button"
              onClick={() => toggleCondition(c, familyHistory, setFamilyHistory)}
              style={chipStyle(familyHistory.includes(c))}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {/* Medications */}
      <section>
        <label style={sectionLabel} htmlFor="medications">
          Current medications (optional)
        </label>
        <textarea
          id="medications"
          value={medications}
          onChange={e => setMedications(e.target.value)}
          placeholder="e.g. Metformin 500mg, Atorvastatin 10mg"
          rows={3}
          style={{
            width: '100%', boxSizing: 'border-box',
            border: '1px solid var(--border, #ddd8cf)',
            borderRadius: 8, padding: '10px 12px',
            fontSize: 13, color: 'var(--text-primary)',
            fontFamily: 'var(--font-body)', resize: 'vertical',
            background: 'var(--bg-subtle)', outline: 'none',
          }}
        />
      </section>

      {/* Allergies */}
      <section>
        <label style={sectionLabel} htmlFor="allergies">
          Known allergies (optional)
        </label>
        <textarea
          id="allergies"
          value={allergies}
          onChange={e => setAllergies(e.target.value)}
          placeholder="e.g. Penicillin, Shellfish"
          rows={2}
          style={{
            width: '100%', boxSizing: 'border-box',
            border: '1px solid var(--border, #ddd8cf)',
            borderRadius: 8, padding: '10px 12px',
            fontSize: 13, color: 'var(--text-primary)',
            fontFamily: 'var(--font-body)', resize: 'vertical',
            background: 'var(--bg-subtle)', outline: 'none',
          }}
        />
      </section>

      {error && (
        <div style={{ fontSize: 13, color: 'var(--red)', fontFamily: 'var(--font-body)' }}
          role="alert">
          {error}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" onClick={onBack} style={outlineBtn}>← Back</button>
        <button type="button" onClick={handleSave} disabled={loading} style={{
          ...primaryBtn, flex: 2, opacity: loading ? 0.7 : 1,
        }}>
          {loading ? 'Saving…' : 'Save and continue →'}
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          // Sprint 13: set skipped flag only — do NOT set onboarding_complete.
          // postLoginRoute() checks this flag and routes back to /patient/onboarding
          // on next login, nudging the patient to complete their profile.
          localStorage.setItem(ONBOARDING_SKIPPED_KEY, 'true');
          localStorage.removeItem(ONBOARDING_STORAGE_KEY);
          onNext({ conditions: [], familyHistory: [], medications: '', allergies: '', skipped: true });
        }}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-body)',
          textAlign: 'center', padding: '4px 0',
        }}
      >
        Skip for now — I'll fill this in later
      </button>
    </div>
  );
}

function FirstActionStep({ onComplete }) {
  const navigate = useNavigate();

  function finish(path) {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    localStorage.removeItem(ONBOARDING_SKIPPED_KEY); // clear skip flag on genuine completion
    onComplete();
    navigate(path);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <div style={eyebrow}>You're all set</div>
        <h2 style={heading}>Where would you like to start?</h2>
        <p style={subtext}>
          Choose one to get started. You can always change this from your dashboard.
        </p>
      </div>

      {[
        {
          icon: '🧪',
          title: 'Book a lab test',
          body: 'Order a Thyrocare comprehensive panel delivered to your home.',
          cta: 'Book now',
          path: '/patient/lab-tests/order',
          accent: true,
        },
        {
          icon: '📄',
          title: 'Upload an existing report',
          body: 'Already have a recent blood test? Upload it and get your results in minutes.',
          cta: 'Upload report',
          path: '/patient/chat',
        },
        {
          icon: '💬',
          title: 'Ask the HealthBot',
          body: 'Have health questions? Start a conversation with your AI health assistant.',
          cta: 'Open HealthBot',
          path: '/patient/chat',
        },
      ].map(item => (
        <div
          key={item.title}
          style={{
            border: `1.5px solid ${item.accent ? 'var(--brand-accent)' : 'var(--border, #ddd8cf)'}`,
            borderRadius: 12, padding: '18px 20px',
            background: item.accent ? 'rgba(184,132,58,0.06)' : 'var(--bg-surface)',
          }}
        >
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 12 }}>
            <div style={{ fontSize: 24 }}>{item.icon}</div>
            <div>
              <div style={{
                fontWeight: 600, fontSize: 15, color: 'var(--text-primary)',
                fontFamily: 'var(--font-body)', marginBottom: 4,
              }}>
                {item.title}
              </div>
              <div style={{
                fontSize: 13, color: 'var(--text-secondary)',
                fontFamily: 'var(--font-body)', lineHeight: 1.6,
              }}>
                {item.body}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => finish(item.path)}
            style={{
              width: '100%', border: item.accent ? 'none' : '1.5px solid var(--border, #ddd8cf)',
              borderRadius: 8, padding: '10px 16px', fontSize: 13, fontWeight: 600,
              color: item.accent ? 'var(--text-inverse)' : 'var(--text-primary)',
              background: item.accent ? 'var(--brand-dark)' : 'var(--bg-surface)',
              cursor: 'pointer', fontFamily: 'var(--font-body)',
            }}
          >
            {item.cta} →
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={() => {
          localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
          localStorage.removeItem(ONBOARDING_SKIPPED_KEY); // clear skip flag on genuine completion
          onComplete();
          navigate('/patient/chat');
        }}
        style={{
          background: 'none', border: 'none', cursor: 'pointer',
          fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-body)',
          textAlign: 'center',
        }}
      >
        Go to my dashboard
      </button>
    </div>
  );
}

// ── Page container ────────────────────────────────────────────────────────

export default function PatientOnboardingPage() {
  const [step, setStep] = useState(1);
  const navigate        = useNavigate();

  function handleComplete() {
    localStorage.setItem(ONBOARDING_STORAGE_KEY, 'true');
    navigate('/patient/chat');
  }

  const steps = [
    <WelcomeStep     key="welcome" onNext={() => setStep(2)} />,
    <RiskIntakeStep  key="risk"    onNext={() => setStep(3)} onBack={() => setStep(1)} />,
    <FirstActionStep key="action"  onComplete={handleComplete} />,
  ];

  return (
    <PatientAppShell breadcrumbs={[{ label: 'Getting started' }]}>
      <div style={{
        maxWidth: 560, margin: '0 auto',
        padding: '24px 16px 60px',
      }}>
        {/* Step dots */}
        <div style={{
          display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 28,
        }}>
          {[1, 2, 3].map(s => (
            <div key={s} style={{
              width: s === step ? 24 : 8, height: 8,
              borderRadius: 4,
              background: s === step ? 'var(--brand-dark)' : 'var(--bg-hover)',
              transition: 'all 0.3s',
            }} />
          ))}
        </div>

        {steps[step - 1]}
      </div>
    </PatientAppShell>
  );
}

// ── Shared style helpers ──────────────────────────────────────────────────

const eyebrow = {
  fontSize: 11, fontWeight: 700, letterSpacing: '0.1em',
  textTransform: 'uppercase', color: 'var(--brand-accent)',
  fontFamily: 'var(--font-body)', marginBottom: 6,
};

const heading = {
  fontFamily: 'var(--font-display)', fontSize: 22,
  color: 'var(--text-primary)', margin: '0 0 8px', lineHeight: 1.3,
};

const subtext = {
  fontSize: 14, color: 'var(--text-secondary)',
  fontFamily: 'var(--font-body)', lineHeight: 1.7, margin: 0,
};

const sectionLabel = {
  fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)',
  fontFamily: 'var(--font-body)', marginBottom: 10, display: 'block',
};

const chipGrid = {
  display: 'flex', flexWrap: 'wrap', gap: 8,
};

const chipStyle = (active) => ({
  padding: '7px 14px', borderRadius: 20, cursor: 'pointer',
  fontSize: 13, fontFamily: 'var(--font-body)', fontWeight: active ? 600 : 400,
  border: `1.5px solid ${active ? 'var(--brand-dark)' : 'var(--border, #ddd8cf)'}`,
  background: active ? 'var(--brand-dark)' : 'var(--bg-surface)',
  color: active ? 'var(--text-inverse)' : 'var(--text-primary)',
  transition: 'all 0.15s',
});

const primaryBtn = {
  flex: 1, border: 'none', borderRadius: 10,
  padding: '13px 18px', fontSize: 15, fontWeight: 600,
  color: 'var(--text-inverse)', background: 'var(--brand-dark)',
  cursor: 'pointer', fontFamily: 'var(--font-body)',
};

const outlineBtn = {
  flex: 1, border: '1.5px solid var(--border, #ddd8cf)', borderRadius: 10,
  padding: '12px 18px', fontSize: 14, fontWeight: 600,
  color: 'var(--text-primary)', background: 'var(--bg-surface)',
  cursor: 'pointer', fontFamily: 'var(--font-body)',
};
