import React, { useState } from 'react';
import { AppShell } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { navigatorAPI } from '../services/api';

const ROLE_LABELS = {
  ADMIN:            'Admin',
  HEALTH_NAVIGATOR: 'Health Navigator',
  DOCTOR:           'Doctor',
  SUPPORT_STAFF:    'Support Staff',
};

export default function ProfilePage() {
  const { user, login } = useAuth();

  const [pwForm,   setPwForm]   = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving,   setSaving]   = useState(false);
  const [error,    setError]    = useState('');
  const [success,  setSuccess]  = useState('');
  const [showPw,   setShowPw]   = useState(false);
  const [tab,      setTab]      = useState('profile');

  const initials = user?.name?.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2) || 'NA';

  const setPw = k => e => setPwForm(f => ({ ...f, [k]: e.target.value }));

  const handleChangePassword = async e => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setError('Passwords do not match'); return;
    }
    if (pwForm.newPassword.length < 8) {
      setError('Password must be at least 8 characters'); return;
    }
    setSaving(true); setError(''); setSuccess('');
    try {
      // Find user ID from the API
      // Use stored user ID if available, otherwise find by email
      let userId = user?.id;
      if (!userId) {
        const res = await navigatorAPI.list();
        const me = res.data.find(u => u.email === user.email);
        if (!me) throw new Error('User not found');
        userId = me.id;
      }

      await navigatorAPI.changePassword(userId, {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      setSuccess('Password changed successfully!');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to change password. Check your current password.');
    } finally { setSaving(false); }
  };

  return (
    <AppShell breadcrumbs={[{ label: 'Profile' }]}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">My Profile</div>
          <div className="page-subtitle">View and manage your account</div>
        </div>
      </div>

      {/* Profile hero card */}
      <div className="fade-in-up delay-1" style={{
        background: 'linear-gradient(135deg, var(--brand-dark) 0%, #1a3050 100%)',
        borderRadius: 'var(--radius-lg)', padding: '28px 32px',
        marginBottom: 24, display: 'flex', alignItems: 'center', gap: 22,
        position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', right: -30, top: -30, width: 160,
          height: 160, borderRadius: '50%', background: 'rgba(184,132,58,0.1)' }} />
        <div style={{
          width: 72, height: 72, borderRadius: '50%', flexShrink: 0,
          background: 'linear-gradient(135deg, var(--brand-accent), #8a6020)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 26, fontWeight: 800, color: '#fff',
          boxShadow: '0 0 0 3px rgba(184,132,58,0.3)',
        }}>{initials}</div>
        <div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 24,
            fontWeight: 700, color: '#fff', marginBottom: 4 }}>
            {user?.name}
          </div>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>
            {user?.email}
          </div>
          <span style={{
            background: 'rgba(184,132,58,0.2)', border: '1px solid rgba(184,132,58,0.4)',
            borderRadius: 99, padding: '3px 12px', fontSize: 12,
            fontWeight: 700, color: 'var(--brand-accent)', letterSpacing: 0.5,
          }}>
            {ROLE_LABELS[user?.role] || user?.role}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-bar fade-in-up delay-2">
        <button className={`tab-btn ${tab === 'profile' ? 'active' : ''}`}
          onClick={() => setTab('profile')}>👤 Profile Details</button>
        <button className={`tab-btn ${tab === 'password' ? 'active' : ''}`}
          onClick={() => setTab('password')}>🔑 Change Password</button>
      </div>

      {/* Profile Details */}
      {tab === 'profile' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}
          className="fade-in-up">
          <div className="card">
            <div className="card-title">👤 Personal Information</div>
            <InfoRow label="First Name"  value={user?.firstName} />
            <InfoRow label="Last Name"   value={user?.lastName} />
            <InfoRow label="Full Name"   value={user?.name} />
            <InfoRow label="Email"       value={user?.email} />
          </div>
          <div className="card">
            <div className="card-title">🔐 Account Details</div>
            <InfoRow label="Role"        value={ROLE_LABELS[user?.role] || user?.role} />
            <InfoRow label="Account"     value="Active" highlight />
            <InfoRow label="Platform"    value="Previu Health Navigator" />
          </div>
        </div>
      )}

      {/* Change Password */}
      {tab === 'password' && (
        <div className="form-section fade-in-up" style={{ maxWidth: 480 }}>
          <div className="form-section-title">🔑 Change Password</div>
          {error   && <div className="alert alert-error"  style={{ marginBottom: 16 }}>⚠️ {error}</div>}
          {success && <div className="alert alert-success" style={{ marginBottom: 16 }}>✓ {success}</div>}
          <form onSubmit={handleChangePassword}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="form-group">
                <label className="form-label">Current Password <span className="required">*</span></label>
                <div style={{ position: 'relative' }}>
                  <input className="form-input" style={{ width: '100%', paddingRight: 40 }}
                    type={showPw ? 'text' : 'password'}
                    value={pwForm.currentPassword} onChange={setPw('currentPassword')}
                    placeholder="Your current password" required />
                  <button type="button" onClick={() => setShowPw(p => !p)}
                    style={{ position: 'absolute', right: 10, top: '50%',
                      transform: 'translateY(-50%)', background: 'none',
                      border: 'none', cursor: 'pointer', fontSize: 16 }}>
                    {showPw ? '🙈' : '👁'}
                  </button>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">New Password <span className="required">*</span></label>
                <input className="form-input" style={{ width: '100%' }}
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.newPassword} onChange={setPw('newPassword')}
                  placeholder="Min 8 characters" required minLength={8} />
              </div>
              <div className="form-group">
                <label className="form-label">Confirm New Password <span className="required">*</span></label>
                <input className="form-input" style={{ width: '100%' }}
                  type={showPw ? 'text' : 'password'}
                  value={pwForm.confirmPassword} onChange={setPw('confirmPassword')}
                  placeholder="Repeat new password" required />
                {pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword && (
                  <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 4 }}>
                    Passwords do not match
                  </div>
                )}
              </div>
            </div>
            <div className="form-actions">
              <button className="btn btn-primary" type="submit"
                disabled={saving || (pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword)}>
                {saving ? 'Saving…' : '✓ Change Password'}
              </button>
              <button className="btn btn-ghost" type="button"
                onClick={() => setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' })}>
                Clear
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}

function InfoRow({ label, value, highlight }) {
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between',
      padding: '8px 0', borderBottom: '1px solid var(--bg-subtle)', fontSize: 13,
    }}>
      <span style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 11,
        textTransform: 'uppercase', letterSpacing: '0.5px' }}>{label}</span>
      <span style={{ fontWeight: 600, color: highlight ? 'var(--green)' : 'var(--text-primary)' }}>
        {value || '—'}
      </span>
    </div>
  );
}
