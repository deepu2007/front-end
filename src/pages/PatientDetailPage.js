import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { patientAPI, appointmentAPI, addressAPI, recordAPI } from '../services/api';

const TABS = ['Overview', 'Appointments', 'Health Records', 'Addresses', 'Notes'];

const DOC_ICONS = {
  'Lab Results': '🧪',
  'Prescription': '💊',
  'Scan / Imaging': '🫀',
  'Discharge': '📋',
  'Insurance': '🛡️',
};

export default function PatientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [patient,      setPatient]      = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [addresses,    setAddresses]    = useState([]);
  const [records,      setRecords]      = useState([]);
  const [activeTab,    setActiveTab]    = useState(searchParams.get('tab') || 'Overview');
  const [loading,      setLoading]      = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [p, a, addr] = await Promise.all([
          patientAPI.get(id),
          appointmentAPI.listByPatient(id).catch(() => ({ data: [] })),
          addressAPI.listByPatient(id).catch(() => ({ data: [] })),
        ]);
        setPatient(p.data);
        setAppointments(Array.isArray(a.data) ? a.data : a.data?.content || []);
        setAddresses(Array.isArray(addr.data) ? addr.data : addr.data?.content || []);
        setRecords([]);
      } catch {
        navigate('/patients');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [id, navigate]);

  if (loading) return (
    <AppShell breadcrumbs={[{ label: 'Patients', to: '/patients' }, { label: 'Loading…' }]}>
      <div className="loading-state"><div className="spinner" />Loading patient…</div>
    </AppShell>
  );

  if (!patient) return null;

  const initials = `${patient.firstName?.[0] || ''}${patient.lastName?.[0] || ''}`.toUpperCase();
  const fullName = `${patient.firstName} ${patient.lastName}`;
  const upcoming = appointments.filter(a => ['UPCOMING', 'CONFIRMED', 'PENDING', 'SCHEDULED'].includes(a.status?.toUpperCase()));
  const past     = appointments.filter(a => ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status?.toUpperCase()));

  return (
    <AppShell breadcrumbs={[
      { label: 'Patients', to: '/patients' },
      { label: fullName },
    ]}>
      <span className="back-link fade-in-up" onClick={() => navigate('/patients')}>
        ← Back to Patients
      </span>

      {/* Hero */}
      <div className="patient-hero fade-in-up delay-1">
        <div className="patient-avatar-lg">{initials}</div>
        <div style={{ flex: 1 }}>
          <div className="patient-name-lg">{fullName}</div>
          <div className="patient-meta-lg">
            {patient.patientCode || `PRV-${String(patient.id).padStart(5,'0')}`}
            &nbsp;·&nbsp;{patient.gender}
            &nbsp;·&nbsp;Born {patient.dateOfBirth ? new Date(patient.dateOfBirth).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
            {patient.bloodType && <>&nbsp;·&nbsp;Blood: {patient.bloodType}</>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className={`badge ${patient.status === 'ACTIVE' ? 'badge-active' : patient.status === 'INACTIVE' ? 'badge-inactive' : 'badge-pending'}`}>
              {patient.status || 'Pending'}
            </span>
            {patient.medicalHistory && (
              <span className="badge badge-confirmed">{patient.medicalHistory}</span>
            )}
            {patient.riskLevel && (
              <span className="badge badge-purple">⚠ {patient.riskLevel} Risk</span>
            )}
          </div>
        </div>
        <div className="patient-hero-actions">
          <button className="btn btn-ghost" style={{ color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}
            onClick={() => navigate(`/patients/${id}/edit`)}>
            ✏ Edit
          </button>
          <button className="btn btn-accent"
            onClick={() => navigate(`/appointments/new?patientId=${id}`)}>
            + Book Appointment
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-bar fade-in-up delay-2">
        {TABS.map(t => (
          <button key={t} className={`tab-btn ${activeTab === t ? 'active' : ''}`}
            onClick={() => setActiveTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {/* ── OVERVIEW ── */}
      {activeTab === 'Overview' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 18 }}>
          <div className="card fade-in-up">
            <div className="card-title"><span className="card-title-icon">📞</span>Contact Details</div>
            <InfoRow label="Mobile"    value={patient.phone} />
            <InfoRow label="Email"     value={patient.email} />
            <InfoRow label="Emergency" value={patient.emergencyContactName} />
            <InfoRow label="Emerg. Ph" value={patient.emergencyContactPhone} />
          </div>
          <div className="card fade-in-up delay-1">
            <div className="card-title"><span className="card-title-icon">💊</span>Medical Summary</div>
            <InfoRow label="Diagnosis"    value={patient.medicalHistory} />
            <InfoRow label="Allergies"    value={patient.allergies} danger />
            <InfoRow label="Medications"  value={patient.currentMedications} />
            <InfoRow label="Blood Group"  value={patient.bloodType} />
          </div>
          <div className="card fade-in-up delay-2">
            <div className="card-title"><span className="card-title-icon">🧭</span>Navigator Info</div>
            <InfoRow label="Navigator"    value={patient.navigatorName || patient.navigator?.name} />
            <InfoRow label="Enrolled"     value={patient.enrolledSince ? new Date(patient.enrolledSince).toLocaleDateString('en-IN') : null} />
            <InfoRow label="Program"      value={patient.program} />
            <InfoRow label="Risk Level"   value={patient.riskLevel} />
          </div>

          <div className="card fade-in-up delay-1" style={{ gridColumn: '1/3' }}>
            <div className="card-title"><span className="card-title-icon">📅</span>Upcoming Appointments</div>
            {upcoming.length === 0
              ? <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No upcoming appointments</div>
              : <table style={{ width: '100%', fontSize: 13 }}>
                  <thead><tr><th>Date</th><th>Doctor</th><th>Type</th><th>Status</th></tr></thead>
                  <tbody>
                    {upcoming.slice(0, 3).map(a => (
                      <tr key={a.id}>
                        <td>{new Date(a.appointmentDate || a.date).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })}</td>
                        <td>{a.doctorName || a.doctor?.name || '—'}</td>
                        <td>{a.appointmentType || a.type || '—'}</td>
                        <td><span className={`badge badge-${a.status?.toLowerCase() === 'confirmed' ? 'confirmed' : a.status?.toLowerCase() === 'scheduled' ? 'confirmed' : 'pending'}`}>{a.status}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
            }
          </div>

          <div className="card fade-in-up delay-2">
            <div className="card-title"><span className="card-title-icon">🕓</span>Recent Activity</div>
            <div className="timeline">
              {records.slice(0, 4).map((r, i) => (
                <div className="tl-item" key={r.id || i}>
                  <div className="tl-dot" />
                  <div className="tl-date">{r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'}</div>
                  <div className="tl-title">{r.recordType || 'Document'} Uploaded</div>
                  <div className="tl-desc">{r.fileName || r.name || 'Health record added'}</div>
                </div>
              ))}
              {records.length === 0 && <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>No recent activity</div>}
            </div>
          </div>
        </div>
      )}

      {/* ── APPOINTMENTS ── */}
      {activeTab === 'Appointments' && (
        <div className="fade-in-up">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 18 }}>
            <button className="btn btn-primary" onClick={() => navigate(`/appointments/new?patientId=${id}`)}>
              + Book New Appointment
            </button>
          </div>
          <div className="stats-row" style={{ gridTemplateColumns: 'repeat(4,1fr)', marginBottom: 20 }}>
            <div className="stat-card"><div className="stat-label">Total</div><div className="stat-value" style={{ fontSize: 24 }}>{appointments.length}</div></div>
            <div className="stat-card"><div className="stat-label">Upcoming</div><div className="stat-value" style={{ fontSize: 24, color: 'var(--brand-blue)' }}>{upcoming.length}</div></div>
            <div className="stat-card"><div className="stat-label">Completed</div><div className="stat-value" style={{ fontSize: 24, color: 'var(--green)' }}>{appointments.filter(a => a.status?.toUpperCase() === 'COMPLETED').length}</div></div>
            <div className="stat-card"><div className="stat-label">Cancelled</div><div className="stat-value" style={{ fontSize: 24, color: 'var(--red)' }}>{appointments.filter(a => ['CANCELLED','NO_SHOW'].includes(a.status?.toUpperCase())).length}</div></div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date & Time</th><th>Doctor</th><th>Type</th><th>Mode</th><th>Status</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {appointments.length === 0
                  ? <tr><td colSpan={6}><div className="empty-state"><div className="empty-icon">📅</div><div className="empty-title">No appointments yet</div></div></td></tr>
                  : appointments.map(a => (
                    <tr key={a.id}>
                      <td>
                        <strong>{new Date(a.appointmentDate || a.date).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' })}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{a.appointmentTime || a.time || ''}</div>
                      </td>
                      <td>{a.doctorName || a.doctor?.name || '—'}</td>
                      <td>{a.appointmentType || a.type || '—'}</td>
                      <td>{a.consultationMode || a.mode || '—'}</td>
                      <td>
                        <span className={`badge badge-${
                          a.status?.toUpperCase() === 'COMPLETED' ? 'active' :
                          a.status?.toUpperCase() === 'CANCELLED' || a.status?.toUpperCase() === 'NO_SHOW' ? 'inactive' :
                          a.status?.toUpperCase() === 'CONFIRMED' ? 'confirmed' : 'pending'
                        }`}>{a.status}</span>
                      </td>
                      <td>
                        {['UPCOMING','CONFIRMED','PENDING'].includes(a.status?.toUpperCase())
                          ? <button className="btn btn-danger btn-sm" onClick={async () => {
                            if (!window.confirm('Cancel this appointment?')) return;
                            try {
                              const { appointmentAPI: aAPI } = await import('../services/api');
                              await aAPI.cancel(a.id);
                              setAppointments(prev => prev.map(x => x.id === a.id ? {...x, status: 'CANCELLED'} : x));
                            } catch { alert('Failed to cancel.'); }
                          }}>Cancel</button>
                          : <button className="btn btn-ghost btn-sm">Notes</button>
                        }
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── HEALTH RECORDS ── */}
      {activeTab === 'Health Records' && (
        <div className="fade-in-up">
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginBottom: 18 }}>
            <button className="btn btn-ghost">⬆ Upload Document</button>
            <button className="btn btn-primary">+ Add Record</button>
          </div>
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div className="card-title" style={{ marginBottom: 0 }}>Documents ({records.length})</div>
            </div>
            {records.length === 0
              ? <div className="empty-state"><div className="empty-icon">📋</div><div className="empty-title">No records yet</div><div className="empty-desc">Upload documents to keep health records organised</div></div>
              : records.map((r, i) => (
                <div className="doc-row" key={r.id || i}>
                  <div className="doc-icon">{DOC_ICONS[r.recordType] || '📄'}</div>
                  <div>
                    <div className="doc-name">{r.fileName || r.name || 'Health Record'}</div>
                    <div className="doc-meta">{r.recordType} · {r.doctorName || r.uploadedBy || '—'} · {r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN') : '—'}</div>
                  </div>
                  <div className="doc-actions">
                    <button className="btn btn-ghost btn-sm">👁 View</button>
                    <button className="btn btn-ghost btn-sm">⬇</button>
                  </div>
                </div>
              ))
            }
          </div>
        </div>
      )}

      {/* ── ADDRESSES ── */}
      {activeTab === 'Addresses' && (
        <div className="fade-in-up">
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 18 }}>
            <button className="btn btn-primary" onClick={() => navigate(`/patients/${id}/addresses`)}>
              + Add Address
            </button>
          </div>
          {addresses.length === 0
            ? <div className="card"><div className="empty-state"><div className="empty-icon">📍</div><div className="empty-title">No addresses</div><div className="empty-desc">Add an address for this patient</div></div></div>
            : <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
                {addresses.map(addr => (
                  <div className={`address-card ${addr.isDefault ? 'primary' : ''}`} key={addr.id}>
                    {addr.isDefault && (
                      <div style={{ position: 'absolute', top: 14, right: 14 }}>
                        <span className="badge badge-confirmed">Primary</span>
                      </div>
                    )}
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 10 }}>
                      🏠 {addr.addressType || 'Address'}
                    </div>
                    <div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--text-primary)' }}>
                      <strong>{addr.street || addr.addressLine1}</strong><br />
                      {addr.area || addr.addressLine2}<br />
                      {addr.city}, {addr.state} – {addr.pinCode || addr.zip}
                    </div>
                    <div style={{ marginTop: 14, display: 'flex', gap: 10 }}>
                      <button className="btn btn-secondary btn-sm"
                        onClick={() => navigate(`/patients/${id}/addresses?edit=${addr.id}`)}>
                        ✏ Edit
                      </button>
                      <button className="btn btn-danger btn-sm"
                        onClick={async () => {
                          if (!window.confirm('Remove this address?')) return;
                          try {
                            const { addressAPI: aAPI } = await import('../services/api');
                            await aAPI.delete(id, addr.id);
                            setAddresses(prev => prev.filter(a => a.id !== addr.id));
                          } catch { alert('Failed to delete.'); }
                        }}>🗑</button>
                    </div>
                  </div>
                ))}
              </div>
          }
        </div>
      )}

      {/* ── NOTES ── */}
      {activeTab === 'Notes' && (
        <div className="card fade-in-up">
          <div className="card-title">📝 Clinical Notes</div>
          <textarea
            className="form-textarea"
            style={{ width: '100%', minHeight: 200 }}
            placeholder="Add clinical notes, observations, or care plan details…"
            defaultValue={patient.notes || ''}
          />
          <div className="form-actions">
            <button className="btn btn-primary">Save Notes</button>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function InfoRow({ label, value, danger }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--bg-subtle)', fontSize: 13 }}>
      <span style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</span>
      <span style={{ color: danger && value ? 'var(--red)' : 'var(--text-primary)', fontWeight: 600, textAlign: 'right', maxWidth: '60%' }}>
        {value || <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>—</span>}
      </span>
    </div>
  );
}
