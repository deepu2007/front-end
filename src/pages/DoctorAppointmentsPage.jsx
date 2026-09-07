import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AppShell } from '../components/Layout';
import EmptyState from '../components/EmptyState';
import api from '../services/api';
import avatarTint from '../utils/avatarTint';

// Shared badge vocabulary from index.css — identical styling to the navigator
// portal's appointment statuses.
const STATUS_META = {
  SCHEDULED:  { label: 'Scheduled',  cls: 'badge-confirmed' },
  CONFIRMED:  { label: 'Confirmed',  cls: 'badge-active'    },
  COMPLETED:  { label: 'Completed',  cls: 'badge-active'    },
  CANCELLED:  { label: 'Cancelled',  cls: 'badge-inactive'  },
  PENDING:    { label: 'Pending',    cls: 'badge-pending'   },
  NO_SHOW:    { label: 'No show',    cls: 'badge-inactive'  },
};

function initials(first = '', last = '') {
  return `${first[0] || ''}${last[0] || ''}`.toUpperCase();
}

export default function DoctorAppointmentsPage() {
  const navigate = useNavigate();
  const { user }  = useAuth();
  const { toast } = useToast();

  const [appointments, setAppointments] = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);
  const [filter,       setFilter]       = useState('upcoming');

  // Dynamic page title
  useEffect(() => {
    document.title = 'Appointments — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  const fetchAppointments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch all appointments then filter by doctor email server-side
      // GET /api/appointments?doctorEmail=&filter=
      const res = await api.get('/doctor/appointments', {
        params: {
          doctorEmail: user?.email,
          filter,
        },
      });
      // Handle both paged and plain array responses
      const data = res.data;
      setAppointments(data.content || data || []);
    } catch {
      setError('Could not load appointments. Please try again.');
      toast.error('Could not load appointments — check your connection');
    } finally {
      setLoading(false);
    }
  }, [user?.email, filter]);

  useEffect(() => { fetchAppointments(); }, [fetchAppointments]);

  // Backend returns pre-filtered list; use directly
  const displayed = appointments;

  return (
    <AppShell breadcrumbs={[{ label: 'Appointments' }]}>

      {/* Header — canonical .page-header */}
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Appointments</div>
          <div className="page-subtitle">Your scheduled appointments</div>
        </div>
      </div>

      {/* Filter tabs — canonical .tabs-bar/.tab-btn, same as PatientDetailPage */}
      <div className="tabs-bar fade-in-up delay-1">
        {/* DEF-025 — "Cancelled future appointment appears under Upcoming
            count." The server's filter was date-only, so a cancelled
            appointment still counted as upcoming while its date was in the
            future; AppointmentBucket now considers status too. A Cancelled tab
            is added here so those appointments remain reachable rather than
            disappearing from the doctor's view along with the bug. */}
        {['upcoming', 'past', 'cancelled', 'all'].map(f => (
          <button
            key={f}
            className={`tab-btn ${filter === f ? 'active' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
            {f === filter && appointments.length > 0 && (
              <span className="tab-count">{appointments.length}</span>
            )}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="skeleton-list">
          {[...Array(4)].map((_, i) => <div key={i} className="skeleton skeleton--row" />)}
        </div>
      ) : displayed.length === 0 ? (
        <EmptyState
          icon="calendar"
          title={filter === 'upcoming' ? 'No upcoming appointments'
            : filter === 'past' ? 'No past appointments'
            : filter === 'cancelled' ? 'No cancelled appointments'
            : 'No appointments yet'}
          message="Appointments appear here once a navigator schedules one for your patients."
        />
      ) : (
        <div className="card-list fade-in-up delay-2">
          {displayed.map(a => {
            const status = STATUS_META[a.status] || STATUS_META.SCHEDULED;
            return (
              <button
                key={a.id}
                className="card-row"
                type="button"
                onClick={() => navigate(`/doctor/appointments/${a.id}`)}
                aria-label={`View appointment with ${a.patient?.firstName} ${a.patient?.lastName} on ${a.appointmentDate}`}
              >
                <div className="date-chip">
                  <div className="date-chip-day">
                    {a.appointmentDate
                      ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { day: 'numeric' })
                      : '—'}
                  </div>
                  <div className="date-chip-month">
                    {a.appointmentDate
                      ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { month: 'short' })
                      : ''}
                  </div>
                </div>
                <div className="card-row-divider" />
                <div className="card-row-body">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className={`avatar avatar--sm ${avatarTint(a.patient?.firstName || '')}`}
                      aria-hidden="true">
                      {initials(a.patient?.firstName, a.patient?.lastName)}
                    </div>
                    <div>
                      <div className="card-row-title">
                        {a.patient?.firstName} {a.patient?.lastName}
                      </div>
                      <div className="card-row-meta">
                        {a.appointmentType || 'Consultation'}
                        {a.appointmentTime && ` · ${a.appointmentTime}`}
                      </div>
                    </div>
                  </div>
                </div>
                <span className={`badge ${status.cls}`}>{status.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
