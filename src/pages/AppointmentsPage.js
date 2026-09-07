import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { appointmentAPI } from '../services/api';
import Icon from '../components/Icon';

export default function AppointmentsPage() {
  const navigate = useNavigate();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]           = useState(true);
  const [filter, setFilter]             = useState('ALL');

  useEffect(() => {
    setLoading(true);
    appointmentAPI.list({ page: 0, size: 50 })
      .then(r => setAppointments(Array.isArray(r.data) ? r.data : r.data?.content || []))
      .catch(() => setAppointments([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = filter === 'ALL'
    ? appointments
    : appointments.filter(a => a.status?.toUpperCase() === filter);

  return (
    <AppShell breadcrumbs={[{ label: 'Appointments' }]}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Appointments</div>
          <div className="page-subtitle">All scheduled appointments across patients</div>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={() => navigate('/appointments/new')}>+ Book Appointment</button>
        </div>
      </div>

      <div className="toolbar fade-in-up delay-1">
        {['ALL','CONFIRMED','PENDING','COMPLETED','CANCELLED'].map(s => (
          <button
            key={s}
            className={`btn btn-sm ${filter === s ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setFilter(s)}
          >
            {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <div className="table-wrap fade-in-up delay-2">
        <table className="appointments-table">
          <thead>
            <tr>
              <th>Date & Time</th><th>Patient</th><th>Doctor</th><th>Type</th><th>Mode</th><th>Status</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading
              ? <tr><td colSpan={7}><div className="loading-state"><div className="spinner" />Loading…</div></td></tr>
              : filtered.length === 0
                ? <tr><td colSpan={7}><div className="empty-state"><div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="calendar" size={20} /></div><div className="empty-title">No appointments found</div></div></td></tr>
                : filtered.map(a => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.appointmentDate ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'}</strong>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{a.appointmentTime || ''}</div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{a.patientName || a.patient?.firstName || '—'}</div>
                      <div className="mono">{a.patientCode || ''}</div>
                    </td>
                    <td>{a.doctorName || a.doctor?.name || '—'}</td>
                    <td>{a.appointmentType || a.type || '—'}</td>
                    <td>{a.consultationMode || a.mode || '—'}</td>
                    <td>
                      <span className={`badge badge-${
                        a.status?.toUpperCase() === 'COMPLETED'  ? 'active' :
                        a.status?.toUpperCase() === 'CANCELLED'  ? 'inactive' :
                        a.status?.toUpperCase() === 'NO_SHOW'    ? 'inactive' :
                        a.status?.toUpperCase() === 'CONFIRMED'  ? 'confirmed' : 'pending'
                      }`}>{a.status}</span>
                    </td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      {a.patientId && (
                        <button className="btn btn-ghost btn-sm" onClick={() => navigate(`/patients/${a.patientId}`)}>Patient</button>
                      )}
                      {['CONFIRMED','PENDING'].includes(a.status?.toUpperCase()) && (
                        <button className="btn btn-danger btn-sm" onClick={async () => {
                          if (!window.confirm('Cancel this appointment?')) return;
                          try {
                            await appointmentAPI.cancel(a.id);
                            setAppointments(prev => prev.map(x => x.id === a.id ? {...x, status: 'CANCELLED'} : x));
                          } catch { alert('Failed to cancel appointment.'); }
                        }}>Cancel</button>
                      )}
                    </td>
                  </tr>
                ))
            }
          </tbody>
        </table>
        <div className="table-footer">
          <span>Showing {filtered.length} appointment{filtered.length !== 1 ? 's' : ''}</span>
        </div>
      </div>
    </AppShell>
  );
}
