// RegisterPage.js
// Public route: /register?phone={{phone}}
// Calls POST /api/public/patients to create a new patient (no auth required)
// Look & feel matches login page — dark gradient bg + white card

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = 'https://previuagenticplatform-production.up.railway.app';

const EMPTY_FORM = {
  firstName: '', lastName: '', dateOfBirth: '', gender: '',
  bloodType: '', phone: '', email: '',
  emergencyContactName: '', emergencyContactPhone: '', emergencyRelationship: '',
  medicalHistory: '', allergies: '', currentMedications: '',
  status: 'ACTIVE',
};

function Field({ label, required, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: '#4a5568', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
        {label} {required && <span style={{ color: '#c0392b' }}>*</span>}
      </label>
      {children}
    </div>
  );
}

const inputStyle = {
  padding: '9px 12px',
  borderRadius: 8,
  border: '1px solid #ddd8cf',
  background: '#f7f4ef',
  fontSize: 14,
  color: '#1a1a2e',
  fontFamily: 'inherit',
  outline: 'none',
  transition: 'border-color 0.15s, box-shadow 0.15s',
  width: '100%',
};

function Input({ value, onChange, type = 'text', placeholder, required, readOnly }) {
  const [focused, setFocused] = useState(false);
  return (
    <input
      type={type}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      required={required}
      readOnly={readOnly}
      style={{
        ...inputStyle,
        borderColor: focused ? '#b8843a' : '#ddd8cf',
        boxShadow: focused ? '0 0 0 3px rgba(184,132,58,0.12)' : 'none',
        background: readOnly ? '#ede8df' : '#f7f4ef',
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    />
  );
}

function Select({ value, onChange, children, required }) {
  const [focused, setFocused] = useState(false);
  return (
    <select
      value={value}
      onChange={onChange}
      required={required}
      style={{
        ...inputStyle,
        borderColor: focused ? '#b8843a' : '#ddd8cf',
        boxShadow: focused ? '0 0 0 3px rgba(184,132,58,0.12)' : 'none',
        cursor: 'pointer',
        appearance: 'none',
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%238a8f9a' d='M6 8L1 3h10z'/%3E%3C/svg%3E")`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 12px center',
        paddingRight: 32,
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      {children}
    </select>
  );
}

function SectionTitle({ icon, title }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8,
      fontSize: 11, fontWeight: 700, color: '#8a8f9a',
      textTransform: 'uppercase', letterSpacing: '1.2px',
      marginBottom: 16, paddingBottom: 10,
      borderBottom: '1px solid #ddd8cf',
    }}>
      <span>{icon}</span> {title}
    </div>
  );
}

export default function RegisterPage() {
  const navigate  = useNavigate();
  const token  = new URLSearchParams(window.location.search).get('token') || '';
  const [phone, setPhone] = useState('');
  const [tokenError, setTokenError] = useState('');
  const [tokenLoading, setTokenLoading] = useState(true);

  const [form,    setForm]    = useState({ ...EMPTY_FORM });

  useEffect(() => {
    if (!token) { setTokenError('Invalid link.'); setTokenLoading(false); return; }
    fetch(`${API_BASE}/api/public/session/${token}`)
      .then(r => r.ok ? r.json() : Promise.reject(r.status))
      .then(data => {
        setPhone(data.phone);
        setForm(f => ({ ...f, phone: data.phone ? `+${data.phone}` : '' }));
        setTokenLoading(false);
      })
      .catch(() => { setTokenError('This link has expired. Please message us on WhatsApp for a new link.'); setTokenLoading(false); });
  }, [token]);
  const [step,    setStep]    = useState(1); // 1=personal, 2=contact, 3=medical
  const [saving,  setSaving]  = useState(false);
  const [error,   setError]   = useState('');
  const [success, setSuccess] = useState(false);
  const [created, setCreated] = useState(null);

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const totalSteps = 3;

  const validateStep = () => {
    if (step === 1) {
      if (!form.firstName || !form.lastName || !form.dateOfBirth || !form.gender) {
        setError('Please fill in all required personal information fields.');
        return false;
      }
    }
    if (step === 2) {
      if (!form.phone || !form.email || !form.emergencyContactName || !form.emergencyContactPhone) {
        setError('Please fill in all required contact fields.');
        return false;
      }
    }
    setError('');
    return true;
  };

  const nextStep = () => { if (validateStep()) setStep(s => s + 1); };
  const prevStep = () => { setError(''); setStep(s => s - 1); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep()) return;
    setSaving(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/api/public/patients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `Server error (${res.status})`);
      }
      const data = await res.json();
      setCreated(data);
      setSuccess(true);
    } catch (err) {
      setError(err.message || 'Registration failed. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (tokenLoading) return (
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

  const Logo = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
      <div style={{ width: 38, height: 38, background: '#0d1e35', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="18" height="24" viewBox="0 0 80 100" fill="none">
          <path d="M6 4 L6 96 L24 96 L24 58 C24 58 66 60 68 36 C70 14 46 4 24 4 Z" fill="#1a7a3c"/>
          <path d="M24 4 C44 4 64 12 64 36 C64 54 46 58 24 58 Z" fill="#5ecf6e"/>
          <polygon points="30,18 58,36 30,54" fill="white"/>
        </svg>
      </div>
      <div>
        <div style={{ fontSize: 14, fontWeight: 800, color: '#0d1e35', letterSpacing: 3, textTransform: 'uppercase' }}>PREVIU</div>
        <div style={{ fontSize: 10, color: '#8a8f9a', textTransform: 'uppercase', letterSpacing: '1.2px', fontWeight: 500, marginTop: 1 }}>Patient Management</div>
      </div>
    </div>
  );

  // ── Success screen ──────────────────────────────────────────────────────────
  if (success) {
    const patCode = created?.patientCode || (created?.id ? `PRV-${String(created.id).padStart(5, '0')}` : '—');
    return (
      <div style={pageStyle}>
        <div style={cardStyle}>
          <Logo />
          <div style={{ textAlign: 'center', padding: '8px 0 24px' }}>
            <div style={{ width: 68, height: 68, background: '#e8f5ee', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 30, margin: '0 auto 20px' }}>✅</div>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 24, fontWeight: 700, color: '#1a1a2e', marginBottom: 6 }}>
              You're <em style={{ color: '#2d7a4f' }}>registered!</em>
            </div>
            <div style={{ fontSize: 13, color: '#4a5568', lineHeight: 1.6, marginBottom: 20 }}>
              Welcome to Previu Health, {form.firstName}. Your health record has been created.
            </div>
            <div style={{ background: '#fdf3e3', border: '1px solid #b8843a', borderRadius: 10, padding: '12px 16px', marginBottom: 24 }}>
              <div style={{ fontSize: 11, color: '#8a8f9a', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 4 }}>Your Patient ID</div>
              <div style={{ fontSize: 20, fontWeight: 700, color: '#b8843a', letterSpacing: 1 }}>{patCode}</div>
            </div>
            <button
              onClick={() => navigate(`/book?token=${token}`)}
              style={{ width: '100%', background: '#b8843a', border: 'none', borderRadius: 10, padding: '13px', color: '#fff', fontSize: 14, fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit' }}
            >
              📅 Book an Appointment →
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Step progress bar ───────────────────────────────────────────────────────
  const StepBar = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 24 }}>
      {['Personal', 'Contact', 'Medical'].map((label, i) => {
        const n = i + 1;
        const done = step > n;
        const active = step === n;
        return (
          <div key={n} style={{ display: 'flex', alignItems: 'center', flex: n < totalSteps ? 1 : 'none' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{
                width: 28, height: 28, borderRadius: '50%',
                background: done ? '#2d7a4f' : active ? '#b8843a' : '#ede8df',
                border: `2px solid ${done ? '#2d7a4f' : active ? '#b8843a' : '#ddd8cf'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700,
                color: done || active ? '#fff' : '#8a8f9a',
                transition: 'all 0.2s',
              }}>
                {done ? '✓' : n}
              </div>
              <div style={{ fontSize: 10, color: active ? '#b8843a' : done ? '#2d7a4f' : '#8a8f9a', fontWeight: active ? 600 : 400, whiteSpace: 'nowrap' }}>{label}</div>
            </div>
            {n < totalSteps && (
              <div style={{ flex: 1, height: 2, background: done ? '#2d7a4f' : '#ddd8cf', margin: '0 6px', marginBottom: 16, transition: 'background 0.2s' }} />
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div style={pageStyle}>
      <div style={{ ...cardStyle, maxWidth: 520 }}>
        <Logo />

        <div style={{ marginBottom: 4 }}>
          <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 22, fontWeight: 700, color: '#1a1a2e' }}>
            Register as a <em style={{ color: '#2d7a4f' }}>patient</em>
          </div>
          <div style={{ fontSize: 13, color: '#4a5568', marginTop: 4, marginBottom: 20 }}>
            Step {step} of {totalSteps} — {['Personal Information', 'Contact Details', 'Medical Information'][step - 1]}
          </div>
        </div>

        <StepBar />

        {error && (
          <div style={{ background: '#fdecea', border: '1px solid #c0392b', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#c0392b', marginBottom: 16 }}>
            ⚠️ {error}
          </div>
        )}

        <form onSubmit={step < totalSteps ? (e) => { e.preventDefault(); nextStep(); } : handleSubmit}>

          {/* ── Step 1: Personal ── */}
          {step === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <SectionTitle icon="👤" title="Personal Information" />
              <div style={gridStyle}>
                <Field label="First Name" required>
                  <Input value={form.firstName} onChange={set('firstName')} placeholder="e.g. Ravi" required />
                </Field>
                <Field label="Last Name" required>
                  <Input value={form.lastName} onChange={set('lastName')} placeholder="e.g. Krishnamurti" required />
                </Field>
                <Field label="Date of Birth" required>
                  <Input type="date" value={form.dateOfBirth} onChange={set('dateOfBirth')} required />
                </Field>
                <Field label="Gender" required>
                  <Select value={form.gender} onChange={set('gender')} required>
                    <option value="">Select gender</option>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </Select>
                </Field>
                <Field label="Blood Group">
                  <Select value={form.bloodType} onChange={set('bloodType')}>
                    <option value="">Select</option>
                    {['A+','A-','B+','B-','O+','O-','AB+','AB-'].map(b => <option key={b}>{b}</option>)}
                  </Select>
                </Field>
              </div>
            </div>
          )}

          {/* ── Step 2: Contact ── */}
          {step === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <SectionTitle icon="📞" title="Contact Details" />
              <div style={gridStyle}>
                <Field label="Mobile Number" required>
                  <Input value={form.phone} onChange={set('phone')} placeholder="+91 XXXXX XXXXX" required />
                </Field>
                <Field label="Email Address" required>
                  <Input type="email" value={form.email} onChange={set('email')} placeholder="patient@email.com" required />
                </Field>
                <Field label="Emergency Contact Name" required>
                  <Input value={form.emergencyContactName} onChange={set('emergencyContactName')} placeholder="Full name" required />
                </Field>
                <Field label="Emergency Contact Phone" required>
                  <Input value={form.emergencyContactPhone} onChange={set('emergencyContactPhone')} placeholder="+91 XXXXX XXXXX" required />
                </Field>
                <Field label="Relationship">
                  <Select value={form.emergencyRelationship} onChange={set('emergencyRelationship')}>
                    <option value="">Select</option>
                    {['Spouse','Parent','Child','Sibling','Friend','Other'].map(r => <option key={r}>{r}</option>)}
                  </Select>
                </Field>
              </div>
            </div>
          )}

          {/* ── Step 3: Medical ── */}
          {step === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <SectionTitle icon="💊" title="Medical Information" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <Field label="Primary Diagnosis / Condition">
                  <Input value={form.medicalHistory} onChange={set('medicalHistory')} placeholder="e.g. Type 2 Diabetes Mellitus" />
                </Field>
                <Field label="Known Allergies">
                  <Input value={form.allergies} onChange={set('allergies')} placeholder="e.g. Penicillin, Aspirin (comma-separated)" />
                </Field>
                <Field label="Current Medications">
                  <Input value={form.currentMedications} onChange={set('currentMedications')} placeholder="e.g. Metformin 500mg, Amlodipine 5mg" />
                </Field>
              </div>
            </div>
          )}

          {/* ── Actions ── */}
          <div style={{ display: 'flex', gap: 10, marginTop: 24 }}>
            {step > 1 && (
              <button type="button" onClick={prevStep} style={{ ...btnSecondary }}>← Back</button>
            )}
            {step < totalSteps ? (
              <button type="submit" style={{ ...btnPrimary, flex: 1 }}>
                Continue →
              </button>
            ) : (
              <button type="submit" disabled={saving} style={{ ...btnPrimary, flex: 1, opacity: saving ? 0.7 : 1 }}>
                {saving ? 'Registering…' : '✓ Complete Registration'}
              </button>
            )}
          </div>

          {step === 1 && (
            <button type="button" onClick={() => navigate(`/welcome?token=${token}`)} style={{ ...btnGhost, marginTop: 8 }}>
              ← Back to Menu
            </button>
          )}

        </form>

        <div style={{ marginTop: 24, textAlign: 'center', fontSize: 11, color: '#8a8f9a' }}>
          Previu Health · Care navigation made simple
        </div>
      </div>
    </div>
  );
}

// ── Shared styles ──────────────────────────────────────────────────────────────
const pageStyle = {
  minHeight: '100vh',
  background: 'linear-gradient(135deg, var(--brand-dark, #0d1e35) 0%, #0a1a2e 60%, #152844 100%)',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  padding: '32px 16px 48px',
  fontFamily: "'DM Sans', sans-serif",
  position: 'relative',
  overflow: 'hidden',
};

const cardStyle = {
  background: '#ffffff',
  border: '1px solid #ddd8cf',
  borderRadius: 16,
  padding: '36px 32px',
  width: '100%',
  maxWidth: 520,
  boxShadow: '0 12px 32px rgba(13,30,53,0.14)',
};

const gridStyle = {
  display: 'grid',
  gridTemplateColumns: '1fr 1fr',
  gap: 14,
};

const btnPrimary = {
  background: '#b8843a',
  border: '1px solid #b8843a',
  borderRadius: 10,
  padding: '12px 20px',
  color: '#fff',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: 'inherit',
  transition: 'all 0.15s',
};

const btnSecondary = {
  background: '#f7f4ef',
  border: '1px solid #ddd8cf',
  borderRadius: 10,
  padding: '12px 20px',
  color: '#1a1a2e',
  fontSize: 14,
  fontWeight: 500,
  cursor: 'pointer',
  fontFamily: 'inherit',
};

const btnGhost = {
  width: '100%',
  background: 'transparent',
  border: 'none',
  color: '#8a8f9a',
  fontSize: 13,
  cursor: 'pointer',
  fontFamily: 'inherit',
  padding: '8px',
};
