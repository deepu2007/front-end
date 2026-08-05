import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AppShell } from '../components/Layout';
import EmptyState from '../components/EmptyState';
import api from '../services/api';
import './DoctorPortal.css';

const STATUS_META = {
  SCHEDULED:  { label: 'Scheduled',  cls: 'badge-blue'  },
  CONFIRMED:  { label: 'Confirmed',  cls: 'badge-green' },
  COMPLETED:  { label: 'Completed',  cls: 'badge-green' },
  CANCELLED:  { label: 'Cancelled',  cls: 'badge-red'   },
  PENDING:    { label: 'Pending',    cls: 'badge-amber' },
  NO_SHOW:    { label: 'No show',    cls: 'badge-red'   },
};

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: '2-digit',
  });
}
function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit',
  });
}
function initials(first = '', last = '') {
  return `${first[0] || ''}${last[0] || ''}`.toUpperCase();
}

const AVATAR_PALETTES = [
  { bg: '#e8f5ee', color: '#1a7a4a' },
  { bg: '#eff4fb', color: '#185fa5' },
  { bg: '#faeeda', color: '#92600a' },
  { bg: '#fdf0f0', color: '#9b2c2c' },
  { bg: '#e1f5ee', color: '#0f6e56' },
  { bg: '#fbeaf0', color: '#993556' },
];
function avatarPalette(name = '') {
  return AVATAR_PALETTES[(name.charCodeAt(0) || 0) % AVATAR_PALETTES.length];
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
      <div className="dp-page">

        {/* Header */}
        <div className="dp-page-header">
          <div>
            <h1 className="dp-page-title">Appointments</h1>
            <p className="dp-page-sub">Your scheduled appointments</p>
          </div>
        </div>

        {/* Filter tabs */}
        <div className="dp-appt-filter-row">
          {/* DEF-025 — "Cancelled future appointment appears under Upcoming
              count." The server's filter was date-only, so a cancelled
              appointment still counted as upcoming while its date was in the
              future; AppointmentBucket now considers status too. A Cancelled tab
              is added here so those appointments remain reachable rather than
              disappearing from the doctor's view along with the bug. */}
          {['upcoming', 'past', 'cancelled', 'all'].map(f => (
            <button
              key={f}
              className={`dp-appt-filter-btn ${filter === f ? 'dp-appt-filter-btn--active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
              {f === filter && appointments.length > 0 && (
                <span className="dp-tab-badge">{appointments.length}</span>
              )}
            </button>
          ))}
        </div>

        {/* Error */}
        {error && <div className="dp-error">{error}</div>}

        {/* Loading */}
        {loading ? (
          <div className="dp-skeleton-list">
            {[...Array(4)].map((_, i) => <div key={i} className="dp-skeleton-row" />)}
          </div>
        ) : displayed.length === 0 ? (
          <EmptyState
            icon="📅"
            title={filter === 'upcoming' ? 'No upcoming appointments'
              : filter === 'past' ? 'No past appointments'
              : filter === 'cancelled' ? 'No cancelled appointments'
              : 'No appointments yet'}
            message="Appointments appear here once a navigator schedules one for your patients."
          />
        ) : (
          <div className="dp-appt-list" role="list">
            {displayed.map(a => {
              const pal    = avatarPalette(a.patient?.firstName || '');
              const status = STATUS_META[a.status] || STATUS_META.SCHEDULED;
              return (
                <button
                  key={a.id}
                  className="dp-appt-card"
                  type="button"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => navigate(`/doctor/patients/${a.patient?.id}`)}
                  aria-label={`View appointment with ${a.patient?.firstName} ${a.patient?.lastName}`}
                >
                  <div className="dp-appt-date-col">
                    <div className="dp-appt-day">
                      {a.appointmentDate
                        ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { day: 'numeric' })
                        : '—'}
                    </div>
                    <div className="dp-appt-month">
                      {a.appointmentDate
                        ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { month: 'short' })
                        : ''}
                    </div>
                  </div>
                  <div className="dp-appt-divider" />
                  <div className="dp-appt-body">
                    <div className="dp-appt-patient-row">
                      <div className="dp-avatar dp-avatar--sm"
                        style={{ background: pal.bg, color: pal.color }}
                        aria-hidden="true">
                        {initials(a.patient?.firstName, a.patient?.lastName)}
                      </div>
                      <div>
                        <div className="dp-appt-patient-name">
                          {a.patient?.firstName} {a.patient?.lastName}
                        </div>
                        <div className="dp-appt-meta">
                          {a.appointmentType || 'Consultation'}
                          {a.appointmentTime && ` · ${a.appointmentTime}`}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="dp-appt-status">
                    <span className={`dp-badge ${status.cls}`}>{status.label}</span>
                  </div>
                  <div className="dp-cell dp-cell--chevron" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
                      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="9 18 15 12 9 6"/>
                    </svg>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}

