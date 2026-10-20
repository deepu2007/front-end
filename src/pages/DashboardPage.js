import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { patientAPI, appointmentAPI, statsAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import Icon from '../components/Icon';
import ReportReviewCard from '../components/ReportReviewCard';
import { doctorEscalationAPI } from '../services/doctorApi';
import { navigatorStats } from '../utils/escalationState';

// The two dashboard lists' phone layout is the "Dashboard lists — phone layout"
// block in index.css (dash-mlist-*), built on the mlist-* pattern of the
// Patients/Appointments lists. Phone-only pieces use mlist-phone-only /
// mlist-desktop-only; the desktop tables are unchanged.
const sentenceCase = (s = '') => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, ' ');

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user }  = useAuth();

  const [stats,    setStats]    = useState({});
  const [recent,   setRecent]   = useState([]);
  const [upcoming, setUpcoming] = useState([]);
  const [loading,  setLoading]  = useState(true);
  // Escalation counts for navigators; null until fetched (shown as an em dash).
  const [esc, setEsc] = useState(null);
  const isNavigator = user?.role === 'HEALTH_NAVIGATOR';

  useEffect(() => {
    const load = async () => {
      try {
        const [dashRes, patientsRes, apptsRes] = await Promise.allSettled([
          statsAPI.dashboard(),
          patientAPI.list({ page: 0, size: 5 }),
          appointmentAPI.list({ page: 0, size: 10 }),
        ]);

        if (dashRes.status === 'fulfilled') {
          setStats(dashRes.value.data || {});
        }

        if (patientsRes.status === 'fulfilled') {
          const d = patientsRes.value.data;
          const list = Array.isArray(d) ? d : (d?.patients || d?.content || []);
          setRecent(list.slice(0, 5));
        }

        if (apptsRes.status === 'fulfilled') {
          const d = apptsRes.value.data;
          const list = Array.isArray(d) ? d : (d?.content || []);
          const upcomingList = list
            .filter(a => ['SCHEDULED','CONFIRMED','PENDING'].includes(a.status?.toUpperCase()))
            .slice(0, 5);
          setUpcoming(upcomingList);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const roleFallback = user?.role === 'DOCTOR' ? 'Doctor' : 'Navigator';

  // Counts only — the queue itself lives on /escalations. Two light fetches:
  // everything unresolved, and the part assigned to this navigator.
  useEffect(() => {
    if (!isNavigator) return undefined;
    let live = true;
    Promise.allSettled([
      doctorEscalationAPI.list({ view: 'ACTIVE' }),
      doctorEscalationAPI.list({ view: 'ACTIVE', assignedToMe: true }),
    ]).then(([all, mine]) => {
      if (!live) return;
      if (all.status === 'fulfilled' && mine.status === 'fulfilled') {
        setEsc(navigatorStats(all.value.data || [], mine.value.data || []));
      }
    });
    return () => { live = false; };
  }, [isNavigator]);

  // Dynamic page title
  useEffect(() => {
    document.title = 'Dashboard — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  // With `to`, the whole card is a link to the list behind the figure — the
  // same button + .card--link pattern as the doctor dashboard.
  // Colour follows state, not decoration: a tile is neutral unless it holds a
  // non-default state. `state` is 'critical' (rose, act now) or 'attention'
  // (gold, pending); each also carries a text tag so colour is never the only
  // signal. Callers pass state only when the count is above zero.
  const STATE_STYLE = {
    critical:  { color: 'var(--red)',        badge: 'badge-inactive', tag: 'Act now' },
    attention: { color: 'var(--amber-text)', badge: 'badge-pending',  tag: 'Needs attention' },
  };
  const StatCard = ({ label, value, sub, state, to }) => {
    const st = STATE_STYLE[state];
    const body = (
      <>
        <div className="stat-label">{label}</div>
        <div className="stat-value" style={st ? { color: st.color } : {}}>
          {loading ? '—' : (value ?? '—')}
        </div>
        {sub && <div className="stat-change stat-change--neutral">{sub}</div>}
        {st && <span className={`badge ${st.badge}`} style={{ marginTop: 8 }}>{st.tag}</span>}
      </>
    );
    const cls = `stat-card${state === 'critical' ? ' stat-card--alert' : ''}`;
    if (!to) return <div className={cls}>{body}</div>;
    return (
      <button type="button" className={`${cls} card--link`} onClick={() => navigate(to)}
        aria-label={`${label}: ${loading ? '—' : (value ?? '—')}. Open ${to.split('/').pop()}`}>
        {body}
      </button>
    );
  };

  return (
    <AppShell breadcrumbs={[{ label: 'Dashboard' }]}>

      {/* Greeting banner */}
      <div className="fade-in-up" style={{
        background: 'linear-gradient(135deg, var(--brand-dark) 0%, var(--brand-navy) 100%)',
        borderRadius: 'var(--radius-lg)', padding: '28px 32px',
        marginBottom: 24, position: 'relative', overflow: 'hidden',
      }}>
        <div style={{ position: 'absolute', right: -30, top: -30, width: 180,
          height: 180, borderRadius: '50%', background: 'rgba(184,132,58,0.1)' }} />
        <div style={{ position: 'absolute', right: 80, bottom: -50, width: 130,
          height: 130, borderRadius: '50%', background: 'rgba(184,132,58,0.06)' }} />
        <div style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700,
          color: 'var(--text-on-brand-dark)', marginBottom: 6, position: 'relative' }}>
          {greeting}, {user?.name?.split(' ')[0] || roleFallback}
        </div>
        <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.6)', position: 'relative' }}>
          {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </div>
      </div>

      {/* AI-suggested report reviews — the card hides itself when there is nothing pending. */}
      {isNavigator && <ReportReviewCard />}

      {/* Escalations — navigators only. Counts here; the queue is on /escalations. */}
      {isNavigator && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            marginBottom: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
              textTransform: 'uppercase', letterSpacing: 1 }}>
              Escalations
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/escalations')}>
              View all →
            </button>
          </div>
          <div className="stats-row fade-in-up delay-1">
            <StatCard label="Assigned to me" value={esc?.assigned}
              sub={esc?.toBook > 0
                ? `${esc.toBook} specialist booking${esc.toBook === 1 ? '' : 's'} to make`
                : 'handed over by a doctor'} />
            <StatCard label="Needs response" value={esc?.needsResponse}
              sub="not yet acknowledged" state={esc?.needsResponse > 0 ? 'attention' : undefined} />
            <StatCard label="Overdue" value={esc?.overdue}
              sub="past the 2h SLA" state={esc?.overdue > 0 ? 'critical' : undefined} />
            <StatCard label="In progress" value={esc?.inProgress}
              sub="acknowledged, being worked" />
          </div>
        </>
      )}

      {/* Stats row 1 — Patients */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
        textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 }}>
        Patients
      </div>
      <div className="stats-row fade-in-up delay-1">
        <StatCard label="Total Patients"  value={stats.totalPatients} sub="all registered" to="/patients" />
        <StatCard label="Active"          value={stats.totalActive}   sub="currently enrolled" to="/patients" />
        <StatCard label="New This Month"  value={stats.newThisMonth}  sub={`since 1 ${new Date().toLocaleString('en-IN',{month:'short'})}`} to="/patients" />
        <StatCard label="New This Week"   value={stats.newThisWeek}   sub="last 7 days" to="/patients" />
      </div>

      {/* Stats row 2 — Appointments */}
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
        textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10, marginTop: 8 }}>
        Appointments
      </div>
      <div className="stats-row fade-in-up delay-2">
        <StatCard label="Today"           value={stats.appointmentsToday}     sub="scheduled today"       to="/appointments" />
        <StatCard label="Pending"         value={stats.appointmentsPending}   sub="awaiting confirmation"  state={stats.appointmentsPending > 0 ? 'attention' : undefined} to="/appointments" />
        <StatCard label="Confirmed"       value={stats.appointmentsConfirmed} sub="ready to go"            to="/appointments" />
        <StatCard label="This Month"      value={stats.appointmentsThisMonth} sub="total appointments"     to="/appointments" />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 22 }}>
        {/* Recent Patients */}
        <div className="fade-in-up delay-3">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>Recent Patients</div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/patients')}>View all →</button>
          </div>
          <div className="table-wrap dash-mlist dash-mlist--patients">
            <table>
              <thead><tr><th>Patient</th><th>Contact</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {loading
                  ? <tr><td colSpan={3}><div className="loading-state"><div className="spinner"/></div></td></tr>
                  : recent.length === 0
                    ? <tr><td colSpan={3}><div className="empty-state" style={{ padding: 30 }}>
                        <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="people" size={20} /></div>
                        <div className="empty-title">No patients yet</div>
                      </div></td></tr>
                    : recent.map(p => (
                      <tr key={p.id} className="dash-mlist-row">
                        <td className="dash-mlist-c-main">
                          <div className="dash-mlist-name" style={{ fontWeight: 600 }}>{p.firstName} {p.lastName}</div>
                          <div className="dash-mlist-gender">
                            <span className="mlist-desktop-only">{p.gender}</span>
                            <span className="mlist-phone-only">{p.gender && sentenceCase(p.gender)}</span>
                          </div>
                          {/* Phones: stretched over the row, so the whole row opens the patient. */}
                          <Link className="dash-mlist-link mlist-phone-only" to={`/patients/${p.id}`}
                            data-testid="dashboard-patient-link"
                            aria-label={`Open ${p.firstName} ${p.lastName}`} />
                        </td>
                        <td className="dash-mlist-c-contact">
                          <div className="dash-mlist-phone">{p.phone || '—'}</div>
                          <div className="dash-mlist-email" title={p.email || undefined}>{p.email || ''}</div>
                        </td>
                        {/* Phones show the status chip only when it is not ACTIVE. */}
                        <td className={`dash-mlist-c-status${p.status === 'ACTIVE' ? ' dash-mlist-is-active' : ''}`}>
                          <span className={`badge badge-${
                            p.status === 'ACTIVE' ? 'active' :
                            p.status === 'INACTIVE' ? 'inactive' : 'pending'
                          }`}>
                            <span className="mlist-desktop-only">{p.status || 'Pending'}</span>
                            <span className="mlist-phone-only">{sentenceCase(p.status || 'Pending')}</span>
                          </span>
                        </td>
                        <td className="dash-mlist-c-go">
                          <button className="btn btn-ghost btn-sm"
                            onClick={() => navigate(`/patients/${p.id}`)}>→</button>
                        </td>
                      </tr>
                    ))
                }
              </tbody>
            </table>
          </div>
        </div>

        {/* Upcoming Appointments */}
        <div className="fade-in-up delay-4">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>Upcoming Appointments</div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/appointments')}>View all →</button>
          </div>
          <div className="table-wrap dash-mlist dash-mlist--appts">
            <table>
              <thead><tr><th>Patient</th><th>Date</th><th>Doctor</th><th>Status</th></tr></thead>
              <tbody>
                {loading
                  ? <tr><td colSpan={4}><div className="loading-state"><div className="spinner"/></div></td></tr>
                  : upcoming.length === 0
                    ? <tr><td colSpan={4}><div className="empty-state" style={{ padding: 30 }}>
                        <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="calendar" size={20} /></div>
                        <div className="empty-title">No upcoming appointments</div>
                      </div></td></tr>
                    : upcoming.map(a => (
                      <tr key={a.id} className="dash-mlist-row">
                        <td className="dash-mlist-name" style={{ fontWeight: 600 }}>{a.patientName || '—'}</td>
                        <td className="dash-mlist-c-date">
                          {a.appointmentDate
                            ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short' })
                            : '—'}
                        </td>
                        <td className="dash-mlist-c-doctor">{a.doctorName || '—'}</td>
                        <td className="dash-mlist-c-status">
                          <span className={`badge badge-${
                            a.status?.toUpperCase() === 'CONFIRMED' ? 'confirmed' :
                            a.status?.toUpperCase() === 'SCHEDULED' ? 'confirmed' : 'pending'
                          }`}>
                            <span className="mlist-desktop-only">{a.status}</span>
                            <span className="mlist-phone-only">{a.status && sentenceCase(a.status)}</span>
                          </span>
                        </td>
                      </tr>
                    ))
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="card fade-in-up" style={{ marginTop: 22 }}>
        <div className="card-title">Quick Actions</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }} className="quick-actions">
          <button className="btn btn-primary"   onClick={() => navigate('/patients/new')}>+ New Patient</button>
          <button className="btn btn-accent"    onClick={() => navigate('/appointments/new')}>Book Appointment</button>
          <button className="btn btn-ghost"     onClick={() => navigate('/patients')}>Patient List</button>
          <button className="btn btn-ghost"     onClick={() => navigate('/appointments')}>All Appointments</button>
          <button className="btn btn-ghost"     onClick={() => navigate('/doctors')}>Doctors</button>
        </div>
      </div>
    </AppShell>
  );
}

