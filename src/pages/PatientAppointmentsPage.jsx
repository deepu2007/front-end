// src/pages/PatientAppointmentsPage.jsx
// Route: /patient/appointments
// Shows the patient's upcoming and past appointments.

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import PageHead from '../components/PageHead';
import AppointmentsTabs from '../components/AppointmentsTabs';
import EmptyState from '../components/EmptyState';
import { usePatient } from '../context/PatientContext';
import { appointmentAPI, followUpAPI, healthJourneyAPI } from '../services/api';
import { useToast } from '../context/ToastContext';

// "9:00 AM" -> "09:00". formattedTime is rendered from a plain (already-IST)
// LocalTime on the backend, so this is just an AM/PM parse, no timezone math.
function formattedTimeTo24h(formatted) {
  const [time, period] = formatted.split(' ');
  let [h, m] = time.split(':').map(Number);
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ─── "Confirm your follow-up" — books the tentative Health Journey milestone
// directly with the patient's own assigned Navigator. A dedicated action,
// not the general "+ Book Appointment" doctor-booking flow above/below it.
function ConfirmFollowUpCard({ patientId, milestone, onConfirmed }) {
  const [expanded, setExpanded]         = useState(false);
  const [date, setDate]                 = useState('');
  const [slots, setSlots]               = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedTime, setSelectedTime] = useState(null); // "HH:mm"
  const [confirming, setConfirming]     = useState(false);
  const [error, setError]               = useState('');

  function loadSlots(d) {
    setSlots([]);
    setSelectedTime(null);
    setError('');
    if (!d) return;
    setLoadingSlots(true);
    followUpAPI.availableSlots(patientId, d)
      .then(r => setSlots(r.data?.slots || []))
      .catch(() => setError('Could not load available times for that date.'))
      .finally(() => setLoadingSlots(false));
  }

  function handleDateChange(e) {
    const d = e.target.value;
    setDate(d);
    loadSlots(d);
  }

  async function handleConfirm() {
    if (!selectedTime) return;
    setConfirming(true);
    setError('');
    try {
      await followUpAPI.confirm(patientId, { date, time: selectedTime });
      onConfirmed();
    } catch (err) {
      setError(err.response?.data?.message || 'Could not confirm this time — please try another.');
    } finally {
      setConfirming(false);
    }
  }

  const minDate = new Date().toISOString().slice(0, 10);

  return (
    <section style={{ marginBottom: 36 }}>
      <div className="card" style={{ borderColor: 'var(--brand-accent)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)', marginBottom: 4 }}>
              📅 Confirm your follow-up
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {milestone.detail || 'Book a time with your health navigator to stay on track.'}
            </div>
          </div>
          {!expanded && (
            <button className="btn btn-accent" onClick={() => setExpanded(true)}>Choose a time</button>
          )}
        </div>

        {expanded && (
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--bg-subtle)' }}>
            <div className="form-group" style={{ maxWidth: 220 }}>
              <label className="form-label">Date</label>
              <input type="date" className="form-input" min={minDate} value={date} onChange={handleDateChange} />
            </div>

            {loadingSlots ? (
              <div className="loading-state" style={{ padding: '12px 0', justifyContent: 'flex-start' }}>
                <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                Loading times…
              </div>
            ) : date && slots.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', fontSize: 13, padding: '12px 0' }}>
                No times available on this date. Try another date.
              </div>
            ) : slots.length > 0 ? (
              <div className="slot-grid">
                {slots.map(slot => {
                  const time24 = formattedTimeTo24h(slot.formattedTime);
                  const isSel = selectedTime === time24;
                  return (
                    <div key={slot.startTime}
                      className={`slot ${!slot.available ? 'taken' : isSel ? 'selected' : 'available'}`}
                      onClick={() => { if (slot.available) setSelectedTime(time24); }}
                    >
                      {slot.formattedTime}{isSel ? ' ✓' : ''}
                    </div>
                  );
                })}
              </div>
            ) : null}

            {error && <div className="alert alert-error" role="alert" style={{ marginTop: 12 }}>{error}</div>}

            <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <button className="btn btn-secondary" onClick={() => setExpanded(false)} disabled={confirming}>
                Cancel
              </button>
              <button className="btn btn-accent" onClick={handleConfirm} disabled={!selectedTime || confirming}>
                {confirming ? 'Confirming…' : 'Confirm follow-up'}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

const STATUS_COLORS = {
  SCHEDULED:  { bg: '#e8f5ec', color: '#166534', label: 'Scheduled' },
  COMPLETED:  { bg: '#f0f4ff', color: '#3730a3', label: 'Completed' },
  CANCELLED:  { bg: '#fee2e2', color: '#c0392b', label: 'Cancelled' },
  PENDING:    { bg: '#fef9c3', color: '#713f12', label: 'Pending' },
};

function statusStyle(status) {
  return STATUS_COLORS[status] ?? { bg: '#f1f5f9', color: '#475569', label: status };
}

function AppointmentCard({ appt, onCancel, patientId }) {
  const { toast } = useToast();
  const [downloadingInvoice, setDownloadingInvoice] = useState(false);
  const s = statusStyle(appt.status);
  const dt = appt.appointmentDate
    ? new Date(appt.appointmentDate).toLocaleDateString('en-IN', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      })
    : '—';

  async function handleDownloadInvoice() {
    if (!patientId || downloadingInvoice) return;
    setDownloadingInvoice(true);
    try {
      const res = await appointmentAPI.downloadInvoice(patientId, appt.id);
      const win = window.open(res.data.downloadUrl, '_blank', 'noopener');
      if (!win) toast.error('Pop-up blocked — please allow pop-ups for this site and try again.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not generate an invoice for this appointment.');
    } finally {
      setDownloadingInvoice(false);
    }
  }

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
            {appt.doctorName ?? (appt.navigatorName ? `${appt.navigatorName} (Navigator)` : '—')}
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
        {appt.status === 'COMPLETED' && (
          <button
            onClick={handleDownloadInvoice}
            disabled={downloadingInvoice}
            style={{
              padding: '6px 14px', borderRadius: 'var(--radius-md)',
              border: '1px solid var(--brand-accent)',
              background: 'none', color: 'var(--brand-accent)',
              fontSize: 13, fontWeight: 600, cursor: downloadingInvoice ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit',
            }}
          >
            {downloadingInvoice ? 'Generating…' : '⬇ Invoice'}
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
  // Health Journey's nextMilestone — only used here to detect the tentative
  // "Follow-up planned" case (no confirmed appointment yet) and show the
  // "Confirm your follow-up" card; null while loading or if there's none.
  const [nextMilestone, setNextMilestone] = useState(null);
  // Inline confirmation — id of appointment pending cancel, null when none
  const [confirmId, setConfirmId]       = useState(null);
  const confirmAppt = appointments.find(a => a.id === confirmId);

  function reloadAppointments() {
    if (!patient?.id) return;
    appointmentAPI.listByPatient(patient.id)
      .then(res => setAppointments(res.data ?? []))
      .catch(() => setError('Could not load appointments.'))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    reloadAppointments();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient?.id]);

  useEffect(() => {
    if (!patient?.id) return;
    healthJourneyAPI.get(patient.id)
      .then(res => setNextMilestone(res.data?.nextMilestone ?? null))
      .catch(() => {}); // non-critical — the page still works without this card
  }, [patient?.id]);

  function handleFollowUpConfirmed() {
    setNextMilestone(null); // the tentative milestone resolves once a real appointment exists
    reloadAppointments();
  }

  async function handleCancel(id) {
    setConfirmId(id);
  }

  async function confirmCancel() {
    const id = confirmId;
    setConfirmId(null);
    try {
      await appointmentAPI.cancel(id);
      setAppointments(prev =>
        prev.map(a => a.id === id ? { ...a, status: 'CANCELLED' } : a)
      );
    } catch {
      setError('Could not cancel appointment. Please try again.');
    }
  }

  // DEF-017 — "Cancelled future appointment appears under Past section."
  //
  // Bucketing used to be derived here from STATUS ALONE: SCHEDULED/PENDING were
  // upcoming and everything else fell through to past. A cancelled appointment
  // NEXT WEEK is not in the past, and calling it that told the patient something
  // untrue about their own record. The doctor portal made the mirror-image
  // mistake with a date-only rule and counted the same appointment as Upcoming
  // (DEF-025) — two views, two rules, two different wrong answers.
  //
  // The server now computes this once and sends it as `bucket`
  // (UPCOMING | CANCELLED | PAST — see AppointmentBucket on the backend), so
  // every view agrees. Falling back to the old status test keeps this page
  // working against an API that predates the field, rather than showing an empty
  // list if it is missing.
  const bucketOf = (a) => a.bucket
    || (a.status === 'CANCELLED' ? 'CANCELLED'
      : (a.status === 'SCHEDULED' || a.status === 'PENDING' || a.status === 'CONFIRMED')
        ? 'UPCOMING'
        : 'PAST');

  const upcoming  = appointments.filter(a => bucketOf(a) === 'UPCOMING');
  const cancelled = appointments.filter(a => bucketOf(a) === 'CANCELLED');
  const past      = appointments.filter(a => bucketOf(a) === 'PAST');

  return (
    <PatientAppShell breadcrumbs={[{ label: 'My Appointments', to: '/patient/appointments' }, { label: 'Appointments' }]}>

      {/* ── Inline cancel confirmation modal ── */}
      {confirmId && confirmAppt && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(13,30,53,.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 16,
        }}>
          <div style={{
            background: 'var(--bg-surface)', borderRadius: 'var(--radius-lg)',
            padding: '28px 24px', width: '100%', maxWidth: 380,
            boxShadow: 'var(--shadow-lg)', fontFamily: 'var(--font-body)',
          }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)',
              fontFamily: 'var(--font-display)', marginBottom: 8 }}>
              Cancel appointment?
            </div>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 20 }}>
              Your appointment with{' '}
              <strong>{confirmAppt.doctorName ?? confirmAppt.navigatorName ?? '—'}</strong>
              {confirmAppt.appointmentDate && (
                <> on <strong>{new Date(confirmAppt.appointmentDate)
                  .toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' })}</strong></>
              )} will be cancelled. This cannot be undone.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => setConfirmId(null)}
                style={{
                  flex: 1, padding: '11px 0', borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border)', background: 'var(--bg-subtle)',
                  fontSize: 14, fontWeight: 500, cursor: 'pointer',
                  fontFamily: 'var(--font-body)', color: 'var(--text-secondary)',
                }}
              >
                Keep appointment
              </button>
              <button
                onClick={confirmCancel}
                style={{
                  flex: 1, padding: '11px 0', borderRadius: 'var(--radius-md)',
                  border: 'none', background: 'var(--red, #c0392b)',
                  fontSize: 14, fontWeight: 600, cursor: 'pointer',
                  fontFamily: 'var(--font-body)', color: '#fff',
                }}
              >
                Yes, cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* .page-shell so the heading lines up with My Documents and My Care
          Plan — this page ran full bleed. The cancel modal above is
          position:fixed and deliberately stays outside the column. */}
      <div className="page-shell">
      <AppointmentsTabs />
      <PageHead
        eyebrow="Your health journey"
        title="My Appointments"
        subtitle="View and manage your upcoming visits."
        actions={(
          <button className="btn btn-accent" onClick={() => navigate('/patient/appointments/book')}>
            + Book Appointment
          </button>
        )}
      />

      {loading && (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
          Loading appointments…
        </div>
      )}

      {error && (
        <div className="alert alert-error" role="alert">{error}</div>
      )}

      {!loading && !error && (
        <>
          {nextMilestone?.tentative && patient?.id && (
            <ConfirmFollowUpCard
              patientId={patient.id}
              milestone={nextMilestone}
              onConfirmed={handleFollowUpConfirmed}
            />
          )}

          {/* Upcoming */}
          <section style={{ marginBottom: 36 }}>
            <h2 style={{ fontSize: 13, fontWeight: 600, textTransform: 'uppercase',
              letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 12 }}>
              Upcoming ({upcoming.length})
            </h2>
            {upcoming.length === 0 ? (
              /* Was one line of grey text with a span acting as a link — no
                 icon, no heading, no keyboard affordance. */
              <EmptyState
                framed
                icon="calendar"
                title="Nothing scheduled"
                message="Book a consultation and your doctor will review your reports
                         with you. Confirmed visits show up here with the joining details."
                action={{ label: 'Book an appointment', onClick: () => navigate('/patient/appointments/book') }}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {upcoming.map(a => (
                  <AppointmentCard key={a.id} appt={a} onCancel={handleCancel} patientId={patient?.id} />
                ))}
              </div>
            )}
          </section>

          {/* Cancelled — DEF-017. Its own section rather than folded into Past.
              The patient booked these and may have paid for them, so they belong
              in the record; they just are not something to attend, and they are
              not history either. */}
          {cancelled.length > 0 && (
            <section style={{ marginBottom: 36 }}>
              <h2 style={{ fontSize: 13, fontWeight: 600, textTransform: 'uppercase',
                letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 12 }}>
                Cancelled ({cancelled.length})
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {cancelled.map(a => (
                  <AppointmentCard key={a.id} appt={a} onCancel={handleCancel} patientId={patient?.id} />
                ))}
              </div>
            </section>
          )}

          {/* Past */}
          {past.length > 0 && (
            <section>
              <h2 style={{ fontSize: 13, fontWeight: 600, textTransform: 'uppercase',
                letterSpacing: '0.8px', color: 'var(--text-muted)', marginBottom: 12 }}>
                Past ({past.length})
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {past.map(a => (
                  <AppointmentCard key={a.id} appt={a} onCancel={handleCancel} patientId={patient?.id} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      </div>
    </PatientAppShell>
  );
}

