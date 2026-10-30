// src/pages/DoctorAppointmentDetailPage.jsx
// Route: /doctor/appointments/:appointmentId
//
// Clicking a row in the doctor's appointment list used to navigate to
// /doctor/patients/{patientId} — the patient's record, not the appointment.
// That silently discarded which appointment was clicked (a patient with four
// appointments landed on the same page from all four rows), and there was no
// appointment detail screen anywhere in the app to land on instead. This is it.
//
// Reads GET /api/appointments/{id} (appointmentAPI.get) rather than passing the
// row through router state, so the URL is shareable and survives a refresh.
// That endpoint returns more than the doctor's list DTO carries — doctorName,
// doctorSpecialty, location, consultationMode, reason, timestamps — which is
// what makes a detail view worth opening.
//
// The appointment itself is still READ from the generic endpoint and never
// written through it: AppointmentController's GET/PATCH/DELETE /{id} endpoints
// have no ownership check (see the controller's "{id}-not-{patientId} gap"
// TODOs), so cancel/reschedule are deliberately not offered here. Closing a
// visit (complete / no-show) goes through VisitPanel, which uses the guarded
// PATCH /api/doctor/appointments/{id}/status instead.

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { appointmentAPI } from '../services/api';
import avatarTint from '../utils/avatarTint';
import Icon from '../components/Icon';
import VisitPanel from '../components/doctor/VisitPanel';
import ConsultationPanel from '../components/doctor/ConsultationPanel';

// Same shared badge vocabulary the list uses, so a status looks identical in
// both places.
const STATUS_META = {
  SCHEDULED: { label: 'Scheduled', cls: 'badge-confirmed' },
  CONFIRMED: { label: 'Confirmed', cls: 'badge-active'    },
  COMPLETED: { label: 'Completed', cls: 'badge-active'    },
  CANCELLED: { label: 'Cancelled', cls: 'badge-inactive'  },
  PENDING:   { label: 'Pending',   cls: 'badge-pending'   },
  ARRIVED:   { label: 'Arrived',   cls: 'badge-pending'   },
  IN_CONSULTATION: { label: 'In consultation', cls: 'badge-purple' },
  NO_SHOW:   { label: 'No show',   cls: 'badge-inactive'  },
};

function initials(first = '', last = '') {
  return `${first[0] || ''}${last[0] || ''}`.toUpperCase();
}

function fmtLongDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function fmtTimestamp(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

// appointmentTime arrives as a LocalTime ("14:30:00") — trim the seconds.
function fmtTime(value) {
  if (!value) return '—';
  const m = String(value).match(/^(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : String(value);
}

// Enum-ish server values (FOLLOW_UP, VIDEO_CALL) read badly as-is.
function humanise(value) {
  if (!value) return '—';
  return String(value)
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^\w/, c => c.toUpperCase());
}

function Field({ label, children }) {
  return (
    <div className="field-group">
      <div className="field-label">{label}</div>
      <div className="field-text">{children}</div>
    </div>
  );
}

export default function DoctorAppointmentDetailPage() {
  const { appointmentId } = useParams();
  const navigate = useNavigate();

  const [appointment, setAppointment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    document.title = 'Appointment — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  const load = useCallback(async () => {
    if (!appointmentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await appointmentAPI.get(appointmentId);
      setAppointment(res.data);
    } catch (err) {
      setError(
        err?.response?.status === 404
          ? 'That appointment no longer exists.'
          : 'Could not load this appointment. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [appointmentId]);

  useEffect(() => { load(); }, [load]);

  const breadcrumbs = [
    { label: 'Appointments', to: '/doctor/appointments' },
    { label: 'Appointment' },
  ];

  if (loading) {
    return (
      <AppShell breadcrumbs={breadcrumbs}>
        <div className="skeleton-list">
          <div className="skeleton skeleton--tabs" />
          <div className="skeleton skeleton--body" />
        </div>
      </AppShell>
    );
  }

  if (error || !appointment) {
    return (
      <AppShell breadcrumbs={breadcrumbs}>
        <div className="empty-state">
          <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="calendar" size={20} /></div>
          <div className="empty-title">{error || 'Appointment not found.'}</div>
          <button className="btn btn-primary" style={{ marginTop: 16 }}
            onClick={() => navigate('/doctor/appointments')}>
            Back to appointments
          </button>
        </div>
      </AppShell>
    );
  }

  const status = STATUS_META[appointment.status] || STATUS_META.SCHEDULED;

  // GET /appointments/{id} returns a flat patientId/patientName pair, while the
  // doctor's list DTO nests a patient object — accept either so this page works
  // regardless of which shape the API hands back.
  const patientId   = appointment.patientId   ?? appointment.patient?.id;
  const patientName = appointment.patientName
    ?? [appointment.patient?.firstName, appointment.patient?.lastName].filter(Boolean).join(' ');
  const patientPhone = appointment.patient?.phone ?? appointment.patientPhone;

  const [firstName = '', lastName = ''] = (patientName || '').split(' ');
  const onStatusChange = status => setAppointment(a => ({ ...a, status }));

  return (
    <AppShell breadcrumbs={breadcrumbs}>

      <button className="back-link" onClick={() => navigate('/doctor/appointments')}>
        ← Appointments
      </button>

      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">{fmtLongDate(appointment.appointmentDate)}</div>
          <div className="page-subtitle">
            {fmtTime(appointment.appointmentTime)} · {humanise(appointment.appointmentType) || 'Consultation'}
          </div>
        </div>
        <div className="page-actions">
          <span className={`badge ${status.cls}`}>{status.label}</span>
        </div>
      </div>

      {/* Patient — the destination the row click used to jump to directly, now
          an explicit action rather than an accidental one. */}
      <div className="card fade-in-up delay-1">
        <div className="card-title">Patient</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <div className={`avatar ${avatarTint(firstName)}`} aria-hidden="true">
            {initials(firstName, lastName)}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="card-row-title">{patientName || '—'}</div>
            {patientPhone && <div className="card-row-meta">{patientPhone}</div>}
          </div>
          {patientId && (
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => navigate(`/doctor/patients/${patientId}`)}
            >
              View patient record →
            </button>
          )}
        </div>
      </div>

      <div className="card fade-in-up delay-2">
        <div className="card-title">Appointment details</div>
        <div className="form-grid">
          <Field label="Date">{fmtLongDate(appointment.appointmentDate)}</Field>
          <Field label="Time">{fmtTime(appointment.appointmentTime)}</Field>
          <Field label="Type">{humanise(appointment.appointmentType)}</Field>
          <Field label="Mode">{humanise(appointment.consultationMode)}</Field>
          <Field label="Location">{appointment.location || '—'}</Field>
          <Field label="Status">{status.label}</Field>
        </div>
      </div>

      {(appointment.doctorName || appointment.doctorSpecialty) && (
        <div className="card fade-in-up delay-3">
          <div className="card-title">Care team</div>
          <div className="form-grid">
            <Field label="Doctor">{appointment.doctorName || '—'}</Field>
            <Field label="Specialty">{appointment.doctorSpecialty || '—'}</Field>
          </div>
        </div>
      )}

      <div className="card fade-in-up delay-4">
        <div className="card-title">Reason &amp; notes</div>
        {appointment.reason || appointment.notes ? (
          <>
            {appointment.reason && <Field label="Reason for visit">{appointment.reason}</Field>}
            {appointment.notes && <Field label="Notes">{appointment.notes}</Field>}
          </>
        ) : (
          <div className="field-text">No reason or notes recorded for this appointment.</div>
        )}
      </div>

      <ConsultationPanel
        appointment={appointment}
        patientId={patientId}
        onStatusChange={onStatusChange}
      />

      <VisitPanel
        compact
        appointment={appointment}
        patientId={patientId}
        onStatusChange={onStatusChange}
      />

      {/* Provenance — a rescheduled appointment is a different row from the one
          it replaced, which is worth saying rather than leaving the doctor to
          wonder why a booking exists twice. */}
      <div className="field-text" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
        {appointment.rescheduledFromId && <>Rescheduled from an earlier booking. </>}
        Booked {fmtTimestamp(appointment.createdAt)}
        {appointment.updatedAt && appointment.updatedAt !== appointment.createdAt && (
          <> · last updated {fmtTimestamp(appointment.updatedAt)}</>
        )}
      </div>

    </AppShell>
  );
}
