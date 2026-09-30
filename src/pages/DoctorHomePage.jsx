// src/pages/DoctorHomePage.jsx
// Route: /doctor/home — the doctor's landing screen.
//
// A cockpit, not a directory: today's schedule, what needs the doctor now
// (open critical escalations, high-risk patients), and what's coming up.
// Built from endpoints the doctor portal already has; nothing here is new
// server state.

import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import EmptyState from '../components/EmptyState';
import Icon from '../components/Icon';
import SlideOverDrawer from '../components/doctor/SlideOverDrawer';
import DistributionBar from '../components/DistributionBar';
import { useAuth } from '../context/AuthContext';
import avatarTint from '../utils/avatarTint';
import {
  doctorPatientAPI,
  doctorAppointmentAPI,
  doctorEscalationAPI,
} from '../services/doctorApi';

const STATUS_META = {
  SCHEDULED: { label: 'Scheduled', cls: 'badge-confirmed' },
  CONFIRMED: { label: 'Confirmed', cls: 'badge-active'    },
  COMPLETED: { label: 'Completed', cls: 'badge-active'    },
  NO_SHOW:   { label: 'No show',   cls: 'badge-inactive'  },
  PENDING:   { label: 'Pending',   cls: 'badge-pending'   },
};

const initials = (first = '', last = '') =>
  `${first[0] || ''}${last[0] || ''}`.toUpperCase();

const fmtTime = v => {
  const m = String(v || '').match(/^(\d{2}):(\d{2})/);
  return m ? `${m[1]}:${m[2]}` : '';
};

const fmtDay = v => new Date(v).toLocaleDateString('en-IN',
  { weekday: 'short', day: 'numeric', month: 'short' });

// Local calendar date as YYYY-MM-DD (toISOString would shift it into UTC).
const localIso = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const fmtTriggered = v => {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
};

const unwrap = res => res?.data?.content || res?.data || [];

function AppointmentRow({ a, onOpen, showDate }) {
  const status = STATUS_META[a.status] || STATUS_META.SCHEDULED;
  const p = a.patient || {};
  return (
    <button type="button" className="card-row" onClick={() => onOpen(a)}
      aria-label={`Open visit with ${p.firstName} ${p.lastName}`}>
      <div className="card-row-body">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className={`avatar avatar--sm ${avatarTint(p.firstName || '')}`} aria-hidden="true">
            {initials(p.firstName, p.lastName)}
          </div>
          <div>
            <div className="card-row-title">{p.firstName} {p.lastName}</div>
            <div className="card-row-meta">
              {showDate && `${fmtDay(a.appointmentDate)} · `}
              {fmtTime(a.appointmentTime) || '—'} · {(a.appointmentType || 'Consultation').replace(/_/g, ' ').toLowerCase()}
            </div>
          </div>
        </div>
      </div>
      <span className={`badge ${status.cls}`}>{status.label}</span>
    </button>
  );
}

export default function DoctorHomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [appointments, setAppointments] = useState([]);
  const [escalations,  setEscalations]  = useState([]);
  const [patients,     setPatients]     = useState([]);
  const [cohortStats,  setCohortStats]  = useState(null);
  const [loading,      setLoading]      = useState(true);
  const [partial,      setPartial]      = useState(false);
  const [alertsOpen,   setAlertsOpen]   = useState(false);

  useEffect(() => {
    document.title = 'Home — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [apptRes, escRes, patRes] = await Promise.allSettled([
        doctorAppointmentAPI.list(user?.email, 'all'),
        doctorEscalationAPI.list({ view: 'ACTIVE' }),
        doctorPatientAPI.list({ doctorEmail: user?.email, page: 0, size: 500 }),
      ]);
      if (cancelled) return;
      setAppointments(apptRes.status === 'fulfilled' ? unwrap(apptRes.value) : []);
      setEscalations(escRes.status === 'fulfilled' ? unwrap(escRes.value) : []);
      setPatients(patRes.status === 'fulfilled' ? (patRes.value.data?.patients || []) : []);
      setCohortStats(patRes.status === 'fulfilled' ? (patRes.value.data?.stats || null) : null);
      setPartial([apptRes, escRes, patRes].some(r => r.status === 'rejected'));
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [user?.email]);

  const todayIso = localIso();

  const { today, upcoming } = useMemo(() => {
    const byWhen = (a, b) =>
      (a.appointmentDate + (a.appointmentTime || '')).localeCompare(b.appointmentDate + (b.appointmentTime || ''));
    const live = appointments.filter(a => a.appointmentDate && a.status !== 'CANCELLED');
    return {
      today: live.filter(a => a.appointmentDate === todayIso).sort(byWhen),
      upcoming: live
        .filter(a => a.appointmentDate > todayIso && a.status !== 'COMPLETED' && a.status !== 'NO_SHOW')
        .sort(byWhen).slice(0, 6),
    };
  }, [appointments, todayIso]);

  const nextUp = today.find(a => a.status !== 'COMPLETED' && a.status !== 'NO_SHOW');
  const toSee  = today.filter(a => a.status !== 'COMPLETED' && a.status !== 'NO_SHOW').length;
  const highRisk = patients.filter(p => p.triagePriority === 'HIGH');
  // The escalation payload's patientName can come back blank, so fall back to
  // the doctor's own patient list, which already carries every name.
  const patientName = e => {
    if (e.patientName) return e.patientName;
    const p = patients.find(x => x.id === e.patientId);
    return p ? `${p.firstName} ${p.lastName}`.trim() : 'Patient';
  };
  const unacked = escalations.filter(e => ['PENDING', 'NOTIFIED', 'ESCALATED'].includes(e.status));

  // One row per patient: the same patient tends to have many repeat alerts, so
  // show how many and surface the most recent one.
  const alertGroups = useMemo(() => {
    const byPatient = new Map();
    unacked.forEach(e => {
      const key = e.patientId || e.id;
      const g = byPatient.get(key) || { key, patientId: e.patientId, alerts: [] };
      g.alerts.push(e);
      byPatient.set(key, g);
    });
    return [...byPatient.values()]
      .map(g => {
        const alerts = [...g.alerts].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        return { ...g, alerts, latest: alerts[0] };
      })
      .sort((a, b) => String(b.latest.createdAt).localeCompare(String(a.latest.createdAt)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escalations]);
  const alertedPatientIds = new Set(alertGroups.map(g => g.patientId));
  const highRiskOnly = highRisk.filter(p => !alertedPatientIds.has(p.id));

  // Cohort figures from the Analytics page, minus escalations (own page now).
  // "High risk" is already the High-risk patients card above, so it is not
  // repeated. Appointment buckets are the server's `bucket` field (DEF-017/025):
  // counting from status and date here would let a cancelled future appointment
  // read as Upcoming in one view and Past in another.
  const cohortSize     = cohortStats?.total ?? patients.length;
  const pendingActions = cohortStats?.pendingActions ?? 0;
  const riskCounts = patients.reduce((acc, p) => {
    const level = (p.triagePriority || 'UNKNOWN').toUpperCase();
    acc[level] = (acc[level] || 0) + 1;
    return acc;
  }, {});
  const bucketCounts = appointments.reduce((acc, a) => {
    const bucket = a.bucket || 'UPCOMING';
    acc[bucket] = (acc[bucket] || 0) + 1;
    return acc;
  }, {});

  const openVisit = a => navigate(`/doctor/appointments/${a.id}`);
  const greeting = (() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  })();

  const stats = [
    { label: 'Today', value: today.length, sub: `${toSee} still to see`, icon: 'calendar', tone: 'blue' },
    { label: 'Needs you now', value: alertGroups.length, sub: `patients · ${unacked.length} unacknowledged critical alert${unacked.length === 1 ? '' : 's'}`, icon: 'alert', tone: 'red', alert: alertGroups.length > 0,
      onClick: () => setAlertsOpen(true) },
    { label: 'High-risk patients', value: highRisk.length, sub: `of ${patients.length} assigned`, icon: 'people', tone: 'amber' },
    { label: 'Coming up', value: upcoming.length, sub: 'next appointments', icon: 'clock', tone: 'green' },
    { label: 'Patients in cohort', value: cohortSize, sub: 'assigned to you', icon: 'people', tone: 'blue' },
    { label: 'Pending actions', value: pendingActions, sub: 'action items open', icon: 'clipboard', tone: 'amber' },
  ];

  return (
    <AppShell breadcrumbs={[{ label: 'Home' }]}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">{greeting}, {user?.name?.split(' ')[0] || 'Doctor'}</div>
          <div className="page-subtitle">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </div>
        </div>
      </div>

      {partial && (
        <div className="alert alert-error">Some of this page couldn't load — numbers may be incomplete.</div>
      )}

      <div className="stats-row fade-in-up delay-1" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        {stats.map(s => {
          const body = (
            <>
              <div className="stat-card-head">
                <div className={`stat-icon stat-icon--${s.tone}`} aria-hidden="true">
                  <Icon name={s.icon} size={20} />
                </div>
              </div>
              <div className="stat-label">{s.label}</div>
              <div className="stat-value">{loading ? '—' : s.value}</div>
              <div className="stat-change">{s.sub}</div>
            </>
          );
          const cls = `stat-card${s.alert ? ' stat-card--alert' : ''}`;
          return s.onClick ? (
            <button key={s.label} type="button" className={cls} onClick={s.onClick}
              aria-label={`${s.label}: ${s.value}. Show all alerts`}
              style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
              {body}
            </button>
          ) : <div key={s.label} className={cls}>{body}</div>;
        })}
      </div>

      <div className="detail-grid">
        <div className="card fade-in-up delay-2 detail-grid-span">
          <div className="card-title">Today's schedule</div>
          {loading ? (
            <div className="skeleton skeleton--row" />
          ) : today.length === 0 ? (
            <EmptyState icon="calendar" title="No appointments today"
              message={upcoming[0]
                ? `Next: ${fmtDay(upcoming[0].appointmentDate)} at ${fmtTime(upcoming[0].appointmentTime)}.`
                : 'Nothing scheduled.'} />
          ) : (
            <div className="card-list">
              {nextUp && (
                <div className="field-label" style={{ marginBottom: 4 }}>
                  Next up · {fmtTime(nextUp.appointmentTime)}
                </div>
              )}
              {today.map(a => <AppointmentRow key={a.id} a={a} onOpen={openVisit} />)}
            </div>
          )}
        </div>

        <div className="card fade-in-up delay-3">
          <div className="card-title">Needs you now</div>
          {loading ? (
            <div className="skeleton skeleton--row" />
          ) : alertGroups.length === 0 && highRiskOnly.length === 0 ? (
            <div className="field-text">Nothing urgent.</div>
          ) : (
            <div className="card-list">
              {alertGroups.slice(0, 5).map(g => {
                const e = g.latest;
                const n = g.alerts.length;
                return (
                  <button key={g.key} type="button" className="card-row" disabled={!g.patientId}
                    onClick={() => navigate(`/doctor/patients/${g.patientId}`)}>
                    <div className="card-row-body">
                      <div className="card-row-title">{patientName(e)}</div>
                      <div className="card-row-meta">
                        {n > 1 ? `${n} alerts · latest ` : 'Alert raised '}{fmtTriggered(e.createdAt) || '—'}
                      </div>
                      <div className="card-row-meta">{e.acuteAlertDetail || `Risk level ${e.riskLevel || 'HIGH'}`}</div>
                    </div>
                    <span className="badge badge-critical">{n > 1 ? `Critical × ${n}` : 'Critical'}</span>
                  </button>
                );
              })}
              {alertGroups.length > 5 && (
                <button type="button" className="btn btn-secondary btn-sm"
                  onClick={() => navigate('/doctor/escalations')}>
                  View all {unacked.length} critical alerts ({alertGroups.length} patients) →
                </button>
              )}
              {highRiskOnly.slice(0, 5).map(p => (
                <button key={p.id} type="button" className="card-row"
                  onClick={() => navigate(`/doctor/patients/${p.id}`)}>
                  <div className="card-row-body">
                    <div className="card-row-title">{p.firstName} {p.lastName}</div>
                    <div className="card-row-meta">{p.primaryCondition || 'High triage priority'}</div>
                  </div>
                  <span className="badge badge-critical">High risk</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card fade-in-up delay-4 detail-grid-span">
          <div className="card-title">Coming up</div>
          {loading ? (
            <div className="skeleton skeleton--row" />
          ) : upcoming.length === 0 ? (
            <div className="field-text">No upcoming appointments.</div>
          ) : (
            <div className="card-list">
              {upcoming.map(a => <AppointmentRow key={a.id} a={a} onOpen={openVisit} showDate />)}
            </div>
          )}
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 12 }}
            onClick={() => navigate('/doctor/appointments')}>All appointments →</button>
        </div>

        <section className="card fade-in-up delay-4">
          <div className="card-title">Risk distribution</div>
          {loading ? <div className="skeleton skeleton--row" /> : (
            <DistributionBar
              total={cohortSize}
              emptyText="No patients in your cohort yet."
              rows={[
                { label: 'High',     count: riskCounts.HIGH     || 0, color: 'var(--red)' },
                { label: 'Moderate', count: riskCounts.MODERATE || 0, color: 'var(--amber)' },
                { label: 'Low',      count: riskCounts.LOW      || 0, color: 'var(--green)' },
                { label: 'Not triaged', count: (riskCounts.UNKNOWN || 0) + (riskCounts.NONE || 0), color: 'var(--border-strong)' },
              ]}
            />
          )}
        </section>

        <section className="card fade-in-up delay-4">
          <div className="card-title">Appointments</div>
          {loading ? <div className="skeleton skeleton--row" /> : (
            <DistributionBar
              total={appointments.length}
              emptyText="No appointments yet."
              rows={[
                { label: 'Upcoming',  count: bucketCounts.UPCOMING  || 0, color: 'var(--brand-dark)' },
                { label: 'Past',      count: bucketCounts.PAST      || 0, color: 'var(--green)' },
                { label: 'Cancelled', count: bucketCounts.CANCELLED || 0, color: 'var(--text-muted)' },
              ]}
            />
          )}
        </section>
      </div>

      {/* Every unacknowledged critical alert, newest first — the list above
          groups them by patient; this is the full record behind the count. */}
      <SlideOverDrawer open={alertsOpen} title={`Critical alerts (${unacked.length})`}
        icon="alert" onClose={() => setAlertsOpen(false)}>
        {unacked.length === 0 ? (
          <div className="field-text">No unacknowledged critical alerts.</div>
        ) : (
          <div className="card-list">
            {[...unacked]
              .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
              .map(e => (
                <button key={e.id} type="button" className="card-row" disabled={!e.patientId}
                  onClick={() => navigate(`/doctor/patients/${e.patientId}`)}>
                  <div className="card-row-body">
                    <div className="card-row-title">{patientName(e)}</div>
                    <div className="card-row-meta">Alert raised {fmtTriggered(e.createdAt) || '—'}</div>
                    <div className="card-row-meta">{e.acuteAlertDetail || `Risk level ${e.riskLevel || 'HIGH'}`}</div>
                  </div>
                  <span className="badge badge-critical">Critical</span>
                </button>
              ))}
          </div>
        )}
      </SlideOverDrawer>
    </AppShell>
  );
}
