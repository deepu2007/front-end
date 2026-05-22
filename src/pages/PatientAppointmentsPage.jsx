// src/pages/PatientAppointmentsPage.jsx
// Route: /patient/appointments
// Shows the patient's upcoming and past appointments.

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { appointmentAPI } from '../services/api';

const STATUS_COLORS = {
  SCHEDULED:  { bg: '#e8f5ec', color: '#166534', label: 'Scheduled' },
  COMPLETED:  { bg: '#f0f4ff', color: '#3730a3', label: 'Completed' },
  CANCELLED:  { bg: '#fee2e2', color: '#c0392b', label: 'Cancelled' },
  PENDING:    { bg: '#fef9c3', color: '#713f12', label: 'Pending' },
};

function statusStyle(status) {
  return STATUS_COLORS[status] ?? { bg: '#f1f5f9', color: '#475569', label: status };
}

function AppointmentCard({ appt, onCancel }) {
  const s = statusStyle(appt.status);
  const dt = appt.appointmentDate
    ? new Date(appt.appointmentDate).toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      })
    : '—';

  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg)',
      padding: '20px 24px',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      gap: 16, flexWrap: 'wrap',
      boxShadow: 'var(--shadow-sm)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{
          width: 48, height: 48, borderRadius: '50%',
          background: 'var(--brand-light, #e8f5ec)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 22, flexShrink: 0,
        }}>
          🏥
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 3 }}>
            Dr. {appt.doctorName ?? appt.doctor?.firstName ?? '—'} {appt.doctor?.lastName ?? ''}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {dt} {appt.appointmentTime ? `· ${appt.appointmentTime}` : ''}
          </div>
          {appt.appointmentType && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              {appt.appointmentType}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{
          padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
          background: s.bg, color: s.color,
        }}>
          {s.label}
        </span>
        {appt.status === 'SCHEDULED' && (
          <button
            onClick={() => onCancel(appt.id)}
            style={{
              padding: '6px 14px', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border)',
              background: 'var(--bg-subtle)', color: 'var(--text-secondary)',
              fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

export default function PatientAppointmentsPage() {
  const { patient } = usePatient();
  const navigate    = useNavigate();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState('');

  useEffect(() => {
    if (!patient?.id) return;
    appointmentAPI.listByPatient(patient.id)
      .then(res => setAppointments(res.data ?? []))
      .catch(() => setError('Could not load appointments.'))
      .finally(() => setLoading(false));
  }, [patient?.id]);

  async function handleCancel(id) {
    if (!window.confirm('Cancel this appointment?')) return;
    try {
      await appointmentAPI.cancel(id);
      setAppointments(prev =>
        prev.map(a => a.id === id ? { ...a, status: 'CANCELLED' } : a)
      );
    } catch {
      alert('Could not cancel appointment. Please try again.');
    }
  }

  const upcoming = appointments.filter(a => a.status === 'SCHEDULED' || a.status === 'PENDING');
  const past     = appointments.filter(a => a.status !== 'SCHEDULED' && a.status !== 'PENDING');

  return (
    <PatientAppShell breadcrumbs={[{ label: 'My Appointments' }]}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700,
            color: 'var(--text-primary)', marginBottom: 4 }}>
            My Appointments
          </h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            View and manage your upcoming visits
          </p>
        </div>
        <button
          onClick={() => navigate('/patient/appointments/book')}
          style={{
            padding: '10px 20px', borderRadius: 'var(--radius-md)',
            background: 'var(--brand-accent)', border: 'none',
            color: '#fff', fontWeight: 600, fontSize: 14,
            cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          + Book Appointment
        </button>
      </div>

      {loading && (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
          Loading appointments…
        </div>
      )}

      {error && (
        <div style={{ padding: 16, background: '#fee2e2', borderRadius: 8,
          color: '#c0392b', fontSize: 14, marginBottom: 20 }}>
          {error}
        </div>
      )}

      {!loading && !error && (
        <>
          {/* Upcoming */}
          <section style={{ marginBottom: 36 }}>
            <h2 style={{ fontSize: 13, fontWeight: 600, textTransform: 'uppercase',
              letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 12 }}>
              Upcoming ({upcoming.length})
            </h2>
            {upcoming.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 0',
                color: 'var(--text-muted)', fontSize: 14 }}>
                No upcoming appointments.{' '}
                <span
                  onClick={() => navigate('/patient/appointments/book')}
                  style={{ color: 'var(--brand-accent)', cursor: 'pointer', fontWeight: 600 }}
                >
                  Book one now →
                </span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {upcoming.map(a => (
                  <AppointmentCard key={a.id} appt={a} onCancel={handleCancel} />
                ))}
              </div>
            )}
          </section>

          {/* Past */}
          {past.length > 0 && (
            <section>
              <h2 style={{ fontSize: 13, fontWeight: 600, textTransform: 'uppercase',
                letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 12 }}>
                Past ({past.length})
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {past.map(a => (
                  <AppointmentCard key={a.id} appt={a} onCancel={handleCancel} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </PatientAppShell>
  );
}
