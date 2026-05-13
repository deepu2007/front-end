import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { patientAPI } from '../services/api';
import { saveLabTest } from './LabTestListPage';

const PLANS = [
  { value: 'BASIC_HEALTH',     label: 'Basic Health Checkup',           desc: 'CBC, Lipid Profile, Blood Sugar, LFT, KFT' },
  { value: 'CARDIAC_PANEL',    label: 'Cardiac Risk Panel',             desc: 'Troponin, CK-MB, BNP, Lipid, hs-CRP' },
  { value: 'DIABETES_PANEL',   label: 'Diabetes Monitoring',            desc: 'HbA1c, Fasting & PP Glucose, Insulin' },
  { value: 'THYROID_PANEL',    label: 'Thyroid Profile',                desc: 'TSH, T3, T4, Free T3/T4' },
  { value: 'LIVER_PANEL',      label: 'Liver Function Test (LFT)',      desc: 'SGOT, SGPT, Bilirubin, Albumin' },
  { value: 'KIDNEY_PANEL',     label: 'Kidney Function Test (KFT)',     desc: 'Urea, Creatinine, eGFR, Electrolytes' },
  { value: 'PRENATAL_PANEL',   label: 'Prenatal Screening',             desc: 'CBC, TSH, Glucose, HIV, Hep B/C' },
  { value: 'COMPREHENSIVE',    label: 'Comprehensive Wellness',         desc: 'Full body panel, Vitamins, Hormones' },
  { value: 'CUSTOM',           label: 'Custom (specify in notes)',      desc: 'Tailored panel based on physician input' },
];

const generateTestCode = () => {
  const ts = Date.now().toString().slice(-6);
  return `LAB-${ts}`;
};

export default function LabTestFormPage() {
  const navigate = useNavigate();

  const [patientQuery,    setPatientQuery]    = useState('');
  const [patientResults,  setPatientResults]  = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [searchLoading,   setSearchLoading]   = useState(false);
  const [showDropdown,    setShowDropdown]    = useState(false);
  const searchRef = useRef(null);

  const [form, setForm] = useState({
    plan: '',
    priority: 'Routine',
    sampleType: 'Blood',
    fastingRequired: 'No',
    scheduledDate: '',
    notes: '',
  });

  const [saving, setSaving] = useState(false);
  const [error,  setError]  = useState('');

  const searchPatients = useCallback(async (q) => {
    if (q.length < 2) { setPatientResults([]); setShowDropdown(false); return; }
    setSearchLoading(true);
    try {
      const res = await patientAPI.list({ search: q, size: 8 });
      const list = Array.isArray(res.data)
        ? res.data
        : (res.data?.patients || res.data?.content || []);
      setPatientResults(list);
      setShowDropdown(true);
    } catch {
      setPatientResults([]);
    } finally {
      setSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => searchPatients(patientQuery), 300);
    return () => clearTimeout(t);
  }, [patientQuery, searchPatients]);

  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedPatient) { setError('Please select a patient.'); return; }
    if (!form.plan)       { setError('Please select a lab test plan.'); return; }
    setSaving(true);
    setError('');

    const planMeta = PLANS.find(p => p.value === form.plan);

    const test = {
      id:            `lt_${Date.now()}`,
      testCode:      generateTestCode(),
      patientId:     selectedPatient.id,
      patientName:   `${selectedPatient.firstName || ''} ${selectedPatient.lastName || ''}`.trim(),
      patientCode:   selectedPatient.patientCode || `PRV-${String(selectedPatient.id).padStart(5, '0')}`,
      patientPhone:  selectedPatient.phone || '',
      plan:          planMeta?.label || form.plan,
      planValue:     form.plan,
      priority:      form.priority,
      sampleType:    form.sampleType,
      fastingRequired: form.fastingRequired,
      scheduledDate: form.scheduledDate || null,
      notes:         form.notes,
      status:        'ORDERED',
      createdAt:     new Date().toISOString(),
    };

    try {
      saveLabTest(test);
      navigate('/lab-tests');
    } catch (err) {
      setError('Failed to save lab test. Please try again.');
      setSaving(false);
    }
  };

  const breadcrumbs = [
    { label: 'Lab Tests', to: '/lab-tests' },
    { label: 'Create Lab Test' },
  ];

  const ageFromDob = (dob) => {
    if (!dob) return null;
    const d = new Date(dob);
    if (isNaN(d)) return null;
    const diff = Date.now() - d.getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
  };

  return (
    <AppShell breadcrumbs={breadcrumbs}>
      <span className="back-link fade-in-up" onClick={() => navigate('/lab-tests')}>
        ← Back to Lab Tests
      </span>

      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Create Lab Test</div>
          <div className="page-subtitle">Order a new lab test for a patient</div>
        </div>
      </div>

      {error && <div className="alert alert-error fade-in-up">⚠️ {error}</div>}

      <form onSubmit={handleSubmit}>
        {/* Step 1 — Patient Selection */}
        <div
          className="form-section fade-in-up delay-1"
          style={{
            overflow: 'visible',
            position: 'relative',
            zIndex: showDropdown ? 50 : 'auto',
          }}
        >
          <div className="form-section-title">1. Select Patient</div>

          {selectedPatient ? (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 14,
              background: 'var(--blue-bg)', borderRadius: 'var(--radius-md)',
              padding: '14px 16px', border: '1.5px solid var(--brand-blue)',
            }}>
              <div style={{
                width: 48, height: 48, borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--brand-blue), var(--brand-accent))',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 17, fontWeight: 700, color: '#fff', flexShrink: 0,
              }}>
                {selectedPatient.firstName?.[0]}{selectedPatient.lastName?.[0]}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                  {selectedPatient.firstName} {selectedPatient.lastName}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                  <span className="mono">
                    {selectedPatient.patientCode || `PRV-${String(selectedPatient.id).padStart(5, '0')}`}
                  </span>
                  {selectedPatient.gender && ` · ${selectedPatient.gender}`}
                  {ageFromDob(selectedPatient.dateOfBirth) != null && ` · ${ageFromDob(selectedPatient.dateOfBirth)} yrs`}
                  {selectedPatient.bloodType && ` · ${selectedPatient.bloodType}`}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {selectedPatient.phone && `📞 ${selectedPatient.phone}`}
                  {selectedPatient.email && ` · ✉️ ${selectedPatient.email}`}
                </div>
                {selectedPatient.medicalHistory && (
                  <div style={{ fontSize: 12, color: 'var(--brand-blue)', marginTop: 4, fontWeight: 500 }}>
                    🩺 {selectedPatient.medicalHistory}
                  </div>
                )}
                {selectedPatient.allergies && (
                  <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 2, fontWeight: 500 }}>
                    ⚠️ Allergies: {selectedPatient.allergies}
                  </div>
                )}
              </div>
              <button type="button" className="btn btn-ghost btn-sm"
                onClick={() => { setSelectedPatient(null); setPatientQuery(''); }}>
                ✕ Change
              </button>
            </div>
          ) : (
            <div ref={searchRef} style={{ position: 'relative' }}>
              <label className="form-label">Patient <span className="required">*</span></label>
              <div className="search-input-wrap" style={{ maxWidth: '100%' }}>
                <span className="search-icon">🔍</span>
                <input
                  className="search-input"
                  style={{ maxWidth: '100%', paddingRight: searchLoading ? 36 : 12 }}
                  placeholder="Search patient by name or phone…"
                  value={patientQuery}
                  onChange={e => { setPatientQuery(e.target.value); setError(''); }}
                  autoFocus
                />
                {searchLoading && (
                  <div style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}>
                    <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                  </div>
                )}
              </div>

              {showDropdown && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, right: 0,
                  background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)',
                  border: '1.5px solid var(--border)', boxShadow: 'var(--shadow-lg)',
                  zIndex: 9999, maxHeight: 300, overflowY: 'auto', marginTop: 4,
                }}>
                  {patientResults.length === 0 ? (
                    <div style={{ padding: '16px', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
                      No patients found for "{patientQuery}"
                    </div>
                  ) : patientResults.map(p => (
                    <div key={p.id}
                      onClick={() => { setSelectedPatient(p); setShowDropdown(false); setPatientQuery(''); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        padding: '11px 16px', cursor: 'pointer',
                        borderBottom: '1px solid var(--bg-subtle)',
                        transition: 'background 0.1s',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <div style={{
                        width: 36, height: 36, borderRadius: '50%',
                        background: 'var(--blue-bg)', display: 'flex',
                        alignItems: 'center', justifyContent: 'center',
                        fontSize: 13, fontWeight: 700, color: 'var(--brand-blue)', flexShrink: 0,
                      }}>
                        {p.firstName?.[0]}{p.lastName?.[0]}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--text-primary)' }}>
                          {p.firstName} {p.lastName}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                          {p.patientCode || `PRV-${String(p.id).padStart(5, '0')}`}
                          {p.phone && ` · ${p.phone}`}
                          {p.medicalHistory && ` · ${p.medicalHistory}`}
                        </div>
                      </div>
                      <span className={`badge badge-${p.status === 'ACTIVE' ? 'active' : 'pending'}`}
                        style={{ fontSize: 10 }}>
                        {p.status || 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {patientQuery.length > 0 && patientQuery.length < 2 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, paddingLeft: 4 }}>
                  Type at least 2 characters to search
                </div>
              )}
            </div>
          )}
        </div>

        {/* Step 2 — Plan & Test Details */}
        <div className="form-section fade-in-up delay-2">
          <div className="form-section-title">2. Lab Test Plan</div>
          <div className="form-grid">
            <div className="form-group form-full">
              <label className="form-label">Plan <span className="required">*</span></label>
              <select className="form-select" value={form.plan} onChange={set('plan')} required>
                <option value="">Select a lab test plan</option>
                {PLANS.map(p => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
              {form.plan && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, paddingLeft: 2 }}>
                  ℹ {PLANS.find(p => p.value === form.plan)?.desc}
                </div>
              )}
            </div>

            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={form.priority} onChange={set('priority')}>
                <option>Routine</option>
                <option>Urgent</option>
                <option>STAT</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Sample Type</label>
              <select className="form-select" value={form.sampleType} onChange={set('sampleType')}>
                <option>Blood</option>
                <option>Urine</option>
                <option>Saliva</option>
                <option>Stool</option>
                <option>Tissue</option>
                <option>Other</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Fasting Required</label>
              <select className="form-select" value={form.fastingRequired} onChange={set('fastingRequired')}>
                <option>No</option>
                <option>Yes (8 hours)</option>
                <option>Yes (12 hours)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Scheduled Date</label>
              <input className="form-input" type="date" value={form.scheduledDate} onChange={set('scheduledDate')} />
            </div>

            <div className="form-group form-full">
              <label className="form-label">Notes / Special Instructions</label>
              <textarea
                className="form-textarea"
                style={{ width: '100%' }}
                placeholder="e.g. Patient prefers morning collection, specific markers, etc."
                value={form.notes}
                onChange={set('notes')}
              />
            </div>
          </div>
        </div>

        <div className="form-actions fade-in-up delay-3">
          <button className="btn btn-primary btn-lg" type="submit"
            disabled={saving || !selectedPatient || !form.plan}>
            {saving ? 'Saving…' : '✓ Create Lab Test'}
          </button>
          <button className="btn btn-ghost" type="button" onClick={() => navigate('/lab-tests')}>
            Cancel
          </button>
          {(!selectedPatient || !form.plan) && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', alignSelf: 'center' }}>
              ℹ {!selectedPatient ? 'Select a patient' : 'Select a plan'} to continue
            </div>
          )}
        </div>
      </form>
    </AppShell>
  );
}
