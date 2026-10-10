import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { doctorAPI } from '../services/api';
import Icon from '../components/Icon';

const EMPTY_FORM = {
  firstName: '', lastName: '', email: '', phone: '',
  specialty: '', licenseNumber: '', isAvailable: true, isOnCall: false,
};

const SPECIALTIES = [
  'Cardiology', 'Dermatology', 'Endocrinology', 'Gastroenterology',
  'General Medicine', 'Nephrology', 'Neurology', 'Oncology',
  'Orthopaedics', 'Paediatrics', 'Psychiatry', 'Pulmonology', 'Other',
];

export default function DoctorsPage() {
  const navigate = useNavigate();
  const [doctors,    setDoctors]    = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [showForm,   setShowForm]   = useState(false);
  const [editId,     setEditId]     = useState(null);
  const [form,       setForm]       = useState(EMPTY_FORM);
  const [saving,     setSaving]     = useState(false);
  const [error,      setError]      = useState('');
  const [success,    setSuccess]    = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [search,     setSearch]     = useState('');
  const [filter,     setFilter]     = useState('ALL');

  const load = () => {
    setLoading(true);
    doctorAPI.list()
      .then(r => setDoctors(Array.isArray(r.data) ? r.data : []))
      .catch(() => setDoctors([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const set = k => e => setForm(f => ({
    ...f,
    [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
  }));

  const openAdd = () => {
    setEditId(null);
    setForm(EMPTY_FORM);
    setError('');
    setSuccess('');
    setShowForm(true);
    setTimeout(() => document.getElementById('doctor-form')?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const openEdit = (doc) => {
    setEditId(doc.id);
    setForm({
      firstName:     doc.firstName || '',
      lastName:      doc.lastName  || '',
      email:         doc.email     || '',
      phone:         doc.phone     || '',
      specialty:     doc.specialty || doc.specialisation || '',
      licenseNumber: doc.licenseNumber || '',
      isAvailable:   doc.isAvailable !== false,
      isOnCall:      doc.isOnCall === true,
    });
    setError('');
    setSuccess('');
    setShowForm(true);
    setTimeout(() => document.getElementById('doctor-form')?.scrollIntoView({ behavior: 'smooth' }), 100);
  };

  const handleCancel = () => {
    setShowForm(false);
    setEditId(null);
    setForm(EMPTY_FORM);
    setError('');
  };

  const handleSubmit = async e => {
    e.preventDefault();
    setSaving(true); setError(''); setSuccess(''); setTempPassword('');
    try {
      if (editId) {
        await doctorAPI.update(editId, {
          firstName:     form.firstName,
          lastName:      form.lastName,
          phone:         form.phone,
          specialty:     form.specialty,
          licenseNumber: form.licenseNumber,
          isAvailable:   form.isAvailable,
          isOnCall:      form.isOnCall,
        });
        setSuccess('Doctor updated successfully!');
      } else {
        const res = await doctorAPI.create(form);
        // The backend generates a one-time login password for the doctor's
        // auto-created account and returns it exactly once, here — there is no
        // automated credential delivery for staff accounts, so the admin has to
        // relay it. Held separately from the success banner so it can be shown
        // as something to copy rather than a message that scrolls away.
        setTempPassword(res.data?.temporaryPassword || '');
        setSuccess(res.data?.temporaryPassword
          ? 'Doctor added. Share the temporary password below — it is shown only once.'
          : 'Doctor added successfully!');
      }
      setShowForm(false);
      setEditId(null);
      setForm(EMPTY_FORM);
      load();
    } catch (err) {
      setError(err.response?.data?.message || JSON.stringify(err.response?.data?.errors) || 'Failed to save doctor.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Remove Dr. ${name}?`)) return;
    try {
      await doctorAPI.delete(id);
      setDoctors(prev => prev.filter(d => d.id !== id));
      if (editId === id) handleCancel();
    } catch { setError('Failed to delete doctor.'); }
  };

  const handleToggleAvailable = async (doc) => {
    try {
      await doctorAPI.update(doc.id, { isAvailable: !doc.isAvailable });
      setDoctors(prev => prev.map(d => d.id === doc.id ? { ...d, isAvailable: !d.isAvailable } : d));
    } catch { setError('Failed to update availability.'); }
  };

  // On call = also sees critical escalations for patients who have no doctor.
  // Several doctors can be on call at once; it is off unless turned on here.
  const handleToggleOnCall = async (doc) => {
    const next = !doc.isOnCall;
    try {
      await doctorAPI.update(doc.id, { isOnCall: next });
      setDoctors(prev => prev.map(d => d.id === doc.id ? { ...d, isOnCall: next } : d));
    } catch { setError('Failed to update on-call status.'); }
  };

  const filtered = doctors.filter(d => {
    const matchSearch = !search ||
      `${d.firstName} ${d.lastName}`.toLowerCase().includes(search.toLowerCase()) ||
      (d.specialty || '').toLowerCase().includes(search.toLowerCase()) ||
      (d.email || '').toLowerCase().includes(search.toLowerCase());
    const matchFilter =
      filter === 'ALL' ? true :
      filter === 'AVAILABLE' ? d.isAvailable :
      filter === 'ON_CALL' ? d.isOnCall :
      !d.isAvailable;
    return matchSearch && matchFilter;
  });

  const initials = d => `${d.firstName?.[0] || ''}${d.lastName?.[0] || ''}`.toUpperCase();

  return (
    <AppShell breadcrumbs={[{ label: 'Doctors' }]}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Doctors</div>
          <div className="page-subtitle">Manage doctors and their availability</div>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={openAdd}>+ Add Doctor</button>
        </div>
      </div>

      {/* Stats */}
      <div className="stats-row fade-in-up delay-1" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
        <div className="stat-card">
          <div className="stat-label">Total Doctors</div>
          <div className="stat-value">{doctors.length}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Available</div>
          <div className="stat-value">
            {doctors.filter(d => d.isAvailable).length}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Unavailable</div>
          <div className="stat-value" style={doctors.some(d => !d.isAvailable) ? { color: 'var(--red)' } : undefined}>
            {doctors.filter(d => !d.isAvailable).length}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">On Call</div>
          <div className="stat-value">{doctors.filter(d => d.isOnCall).length}</div>
        </div>
      </div>

      {error   && <div className="alert alert-error"><Icon name="alert" size={14} /> {error}</div>}
      {success && <div className="alert alert-success">✓ {success}</div>}
      {tempPassword && (
        <div className="alert alert-warning" style={{ display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 700, marginBottom: 4 }}>Temporary password</div>
            <code style={{ fontSize: 15, letterSpacing: '0.5px' }}>{tempPassword}</code>
            <div style={{ fontSize: 12, marginTop: 6 }}>
              Give this to the doctor directly. They must change it the first time they sign in.
              It cannot be retrieved again — reset the password from Users if it is lost.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => navigator.clipboard?.writeText(tempPassword)}
          >
            Copy
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="toolbar fade-in-up delay-2">
        <div className="search-input-wrap">
          <span className="search-icon"><Icon name="search" size={15} /></span>
          <input className="search-input" placeholder="Search by name, specialty…"
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {['ALL', 'AVAILABLE', 'UNAVAILABLE', 'ON_CALL'].map(f => (
          <button key={f}
            className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setFilter(f)}>
            {f === 'ALL' ? 'All' : f === 'AVAILABLE' ? '✓ Available' : f === 'ON_CALL' ? 'On call' : '✕ Unavailable'}
          </button>
        ))}
      </div>

      {/* Doctor cards grid */}
      {loading
        ? <div className="loading-state"><div className="spinner" />Loading doctors…</div>
        : filtered.length === 0
          ? <div className="empty-state fade-in-up">
              <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="hospital" size={20} /></div>
              <div className="empty-title">{search ? 'No doctors found' : 'No doctors yet'}</div>
              <div className="empty-desc">
                {search ? 'Try a different search' : 'Add your first doctor to get started'}
              </div>
              {!search && <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={openAdd}>+ Add Doctor</button>}
            </div>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 18 }}
              className="fade-in-up delay-3 doctor-cards-grid">
              {filtered.map(doc => (
                <div key={doc.id} className="card" style={{
                  borderTop: `3px solid ${doc.isAvailable ? 'var(--green)' : 'var(--red)'}`,
                  marginBottom: 0,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
                    <div style={{
                      width: 52, height: 52, borderRadius: '50%',
                      background: 'linear-gradient(135deg, var(--brand-blue), var(--brand-accent))',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 18, fontWeight: 700, color: 'var(--text-on-brand-dark)', flexShrink: 0,
                    }}>{initials(doc)}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                        Dr. {doc.firstName} {doc.lastName}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {doc.specialty || doc.specialisation || 'General'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      <span className={`badge ${doc.isAvailable ? 'badge-active' : 'badge-inactive'}`}>
                        {doc.isAvailable ? 'Available' : 'Unavailable'}
                      </span>
                      {doc.isOnCall && <span className="badge badge-purple">On call</span>}
                    </div>
                  </div>

                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'grid', gap: 6, marginBottom: 16 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <span style={{ color: 'var(--text-muted)', width: 70, flexShrink: 0 }}>Email</span>
                      <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {doc.email || '—'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <span style={{ color: 'var(--text-muted)', width: 70, flexShrink: 0 }}>Phone</span>
                      <span style={{ fontWeight: 500 }}>{doc.phone || '—'}</span>
                    </div>
                    {doc.licenseNumber && (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <span style={{ color: 'var(--text-muted)', width: 70, flexShrink: 0 }}>License</span>
                        <span className="mono">{doc.licenseNumber}</span>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                    <button className="btn btn-secondary btn-sm" onClick={() => openEdit(doc)}>✏ Edit</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/doctors/${doc.id}/availability`)}>
                      Availability
                    </button>
                    <button
                      className={`btn btn-sm ${doc.isAvailable ? 'btn-ghost' : 'btn-ghost'}`}
                      style={{ color: doc.isAvailable ? 'var(--red)' : 'var(--green)',
                               borderColor: doc.isAvailable ? 'var(--red)' : 'var(--green)' }}
                      onClick={() => handleToggleAvailable(doc)}>
                      {doc.isAvailable ? '✕ Mark Unavailable' : '✓ Mark Available'}
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      title="On-call doctors also see critical escalations for patients who have no doctor"
                      onClick={() => handleToggleOnCall(doc)}>
                      {doc.isOnCall ? '☎ Remove from on call' : '☎ Set on call'}
                    </button>
                    <button className="btn btn-danger btn-sm"
                      onClick={() => handleDelete(doc.id, `${doc.firstName} ${doc.lastName}`)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
      }

      {/* Add / Edit Form */}
      {showForm && (
        <div className="form-section fade-in-up" id="doctor-form" style={{ marginTop: 28 }}>
          <div className="form-section-title">
            {editId ? 'Edit Doctor' : 'Add New Doctor'}
          </div>
          <form onSubmit={handleSubmit}>
            <div className="form-grid">
              <div className="form-group">
                <label className="form-label">First Name <span className="required">*</span></label>
                <input className="form-input" value={form.firstName} onChange={set('firstName')}
                  placeholder="e.g. Anand" required />
              </div>
              <div className="form-group">
                <label className="form-label">Last Name <span className="required">*</span></label>
                <input className="form-input" value={form.lastName} onChange={set('lastName')}
                  placeholder="e.g. Mehta" required />
              </div>
              <div className="form-group">
                <label className="form-label">Email <span className="required">*</span></label>
                <input className="form-input" type="email" value={form.email} onChange={set('email')}
                  placeholder="doctor@hospital.com" required disabled={!!editId}
                  style={editId ? { background: 'var(--bg-subtle)', color: 'var(--text-muted)' } : {}} />
              </div>
              <div className="form-group">
                <label className="form-label">Phone <span className="required">*</span></label>
                <input className="form-input" value={form.phone} onChange={set('phone')}
                  placeholder="+91 XXXXX XXXXX" required />
              </div>
              <div className="form-group">
                <label className="form-label">Specialty <span className="required">*</span></label>
                <select className="form-select" value={form.specialty} onChange={set('specialty')} required>
                  <option value="">Select specialty</option>
                  {SPECIALTIES.map(s => <option key={s}>{s}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">License Number</label>
                <input className="form-input" value={form.licenseNumber} onChange={set('licenseNumber')}
                  placeholder="Medical license number" />
              </div>
              <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" id="isAvailable" checked={form.isAvailable} onChange={set('isAvailable')} />
                <label htmlFor="isAvailable" style={{ fontSize: 13, cursor: 'pointer', fontWeight: 500 }}>
                  Currently available for appointments
                </label>
              </div>
              <div className="form-group" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <input type="checkbox" id="isOnCall" checked={form.isOnCall} onChange={set('isOnCall')} />
                <label htmlFor="isOnCall" style={{ fontSize: 13, cursor: 'pointer', fontWeight: 500 }}>
                  On call for critical escalations (also sees patients who have no doctor)
                </label>
              </div>
            </div>
            <div className="form-actions">
              <button className="btn btn-primary" type="submit" disabled={saving}>
                {saving ? 'Saving…' : editId ? '✓ Update Doctor' : '✓ Add Doctor'}
              </button>
              <button className="btn btn-ghost" type="button" onClick={handleCancel}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
