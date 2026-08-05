// src/pages/DoctorAnalyticsPage.jsx
// Route: /doctor/analytics
//
// DEF-029 — "Analytics page redirects to My Patients. Analytics non-functional."
//
// The Analytics item was in the doctor sidebar (Layout.js NAV) and in the mobile
// bottom tab bar, pointing at /doctor/analytics — but App.js had no such route,
// so the `path="*"` fallback caught it and sent DOCTOR users to
// /doctor/patients. The nav item advertised a page that did not exist.
//
// WHAT THIS SHOWS, AND WHY NOTHING IS INVENTED
// --------------------------------------------
// Every figure here is derived from an endpoint that already exists:
//
//   GET /api/doctor/patients      → cohort size, risk distribution, pending actions
//   GET /api/doctor/appointments  → appointment load by bucket
//   GET /api/doctor/critical-escalations → open escalation queue + 2h SLA state
//
// Deliberately absent: period-over-period trend deltas. The existing stat strip
// on DoctorPatientsPage renders hardcoded literals ('+12.5%', '-25%') next to
// real counts, which reads as measured change and is not. There is no historical
// snapshot to compute a delta from, so this page shows current state only and
// says so, rather than adding four more numbers a clinician might act on.
//
// The escalation panel is also what TC-N002 needed: "Escalation 2-hour SLA badge
// — cannot test, escalation surface does not exist in UI."

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import './DoctorPortal.css';

// The Constitution §III: a CRITICAL escalation must be acknowledged within 2h.
// Mirrors CriticalEscalationService.SLA_HOURS and useNotifications' copy.
const SLA_HOURS = 2;

function isSlaBreached(escalation) {
  if (escalation.status === 'ACKNOWLEDGED') return false;
  if (escalation.status === 'ESCALATED') return true;
  if (!escalation.notifiedAt) return false;
  return (Date.now() - new Date(escalation.notifiedAt).getTime()) / 3_600_000 >= SLA_HOURS;
}

function StatCard({ label, value, tone = 'default', hint }) {
  return (
    <div className={`dp-stat-card${tone === 'alert' ? ' dp-stat-card--alert' : ''}`}>
      <div className={`dp-stat-val${tone === 'alert' ? ' dp-stat-val--red' : ''}`}>{value}</div>
      <div className="dp-stat-lbl">{label}</div>
      {hint && <div className="dp-analytics-hint">{hint}</div>}
    </div>
  );
}

/**
 * Horizontal proportion bar. A bar chart rather than a donut because these are
 * parts of a whole read against each other, and the counts matter as much as the
 * proportions — both are labelled.
 */
function DistributionBar({ rows, total }) {
  if (total === 0) {
    return <div className="dp-empty">No patients in your cohort yet.</div>;
  }
  return (
    <div className="dp-analytics-bars">
      {rows.map(row => {
        const pct = Math.round((row.count / total) * 100);
        return (
          <div key={row.label} className="dp-analytics-bar-row">
            <div className="dp-analytics-bar-label">
              <span>{row.label}</span>
              <span className="dp-analytics-bar-value">
                {row.count} <span className="dp-analytics-bar-pct">({pct}%)</span>
              </span>
            </div>
            <div className="dp-analytics-bar-track">
              <div
                className="dp-analytics-bar-fill"
                style={{ width: `${pct}%`, background: row.color }}
                role="img"
                aria-label={`${row.label}: ${row.count} of ${total} patients, ${pct} percent`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function DoctorAnalyticsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);

  useEffect(() => {
    document.title = 'Analytics — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  const load = useCallback(async () => {
    if (!user?.email) return;
    setLoading(true);
    setError(null);

    // allSettled, not all: the escalation queue failing should not blank the
    // cohort figures. Each panel reports its own absence.
    const [patientsRes, apptsRes, escalationsRes] = await Promise.allSettled([
      api.get('/doctor/patients', { params: { doctorEmail: user.email, page: 0, size: 500 } }),
      api.get('/doctor/appointments', { params: { doctorEmail: user.email, filter: 'all' } }),
      api.get('/doctor/critical-escalations'),
    ]);

    const patients = patientsRes.status === 'fulfilled'
      ? (patientsRes.value.data?.patients || patientsRes.value.data?.content || [])
      : [];
    const stats = patientsRes.status === 'fulfilled'
      ? (patientsRes.value.data?.stats || null)
      : null;
    const appointments = apptsRes.status === 'fulfilled'
      ? (apptsRes.value.data?.content || apptsRes.value.data || [])
      : [];
    const escalations = escalationsRes.status === 'fulfilled'
      ? (Array.isArray(escalationsRes.value.data) ? escalationsRes.value.data : [])
      : [];

    if (patientsRes.status === 'rejected' && apptsRes.status === 'rejected') {
      setError('Could not load analytics. Please try again.');
      setLoading(false);
      return;
    }

    // Appointment buckets come from the SERVER now (DEF-017/DEF-025) — the
    // `bucket` field on each row. Counting them here from status and date would
    // reintroduce exactly the split-brain those defects were: a cancelled future
    // appointment counted as Upcoming in one view and Past in another.
    const bucketCounts = appointments.reduce((acc, a) => {
      const bucket = a.bucket || 'UPCOMING';
      acc[bucket] = (acc[bucket] || 0) + 1;
      return acc;
    }, {});

    const riskCounts = patients.reduce((acc, p) => {
      const level = (p.triagePriority || 'UNKNOWN').toUpperCase();
      acc[level] = (acc[level] || 0) + 1;
      return acc;
    }, {});

    setData({
      cohortSize: stats?.total ?? patients.length,
      highRisk: stats?.highRisk ?? riskCounts.HIGH ?? 0,
      pendingActions: stats?.pendingActions ?? 0,
      recentUploads: stats?.recentUploads ?? 0,
      riskCounts,
      bucketCounts,
      appointmentTotal: appointments.length,
      escalations,
      escalationsUnavailable: escalationsRes.status === 'rejected',
    });
    setLoading(false);
  }, [user?.email]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <AppShell breadcrumbs={[{ label: 'Analytics' }]}>
        <div className="dp-page">
          <div className="dp-skeleton-list">
            {[...Array(5)].map((_, i) => <div key={i} className="dp-skeleton-row" />)}
          </div>
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell breadcrumbs={[{ label: 'Analytics' }]}>
        <div className="dp-page">
          <div className="dp-error">{error}</div>
          <button type="button" className="dp-btn dp-btn-outline" onClick={load}
            style={{ marginTop: 12 }}>
            Retry
          </button>
        </div>
      </AppShell>
    );
  }

  const openEscalations = data.escalations.filter(e => e.status !== 'ACKNOWLEDGED');
  const breachedCount   = openEscalations.filter(isSlaBreached).length;

  return (
    <AppShell breadcrumbs={[{ label: 'Analytics' }]}>
      <div className="dp-page">

        <div className="dp-page-header" style={{ marginBottom: 20 }}>
          <div>
            <h1 className="dp-page-title">Analytics</h1>
            <p className="dp-page-sub">
              Current state of your cohort. Figures are live, not period comparisons.
            </p>
          </div>
        </div>

        {/* ── Cohort ─────────────────────────────────────────────────────── */}
        <div className="dp-analytics-grid" style={{ marginBottom: 24 }}>
          <StatCard label="PATIENTS IN COHORT" value={data.cohortSize} />
          <StatCard
            label="HIGH RISK"
            value={data.highRisk}
            tone={data.highRisk > 0 ? 'alert' : 'default'}
          />
          <StatCard label="PENDING ACTIONS" value={data.pendingActions} />
          <StatCard
            label="ESCALATIONS OPEN"
            value={data.escalationsUnavailable ? '—' : openEscalations.length}
            tone={breachedCount > 0 ? 'alert' : 'default'}
            hint={breachedCount > 0 ? `${breachedCount} past the ${SLA_HOURS}h SLA` : null}
          />
        </div>

        {/* ── Risk distribution ──────────────────────────────────────────── */}
        <section className="dp-analytics-panel">
          <h2 className="dp-analytics-panel-title">Risk distribution</h2>
          <DistributionBar
            total={data.cohortSize}
            rows={[
              { label: 'High',     count: data.riskCounts.HIGH     || 0, color: 'var(--dp-red)' },
              { label: 'Moderate', count: data.riskCounts.MODERATE || 0, color: 'var(--dp-gold)' },
              { label: 'Low',      count: data.riskCounts.LOW      || 0, color: 'var(--dp-green)' },
              { label: 'Not triaged', count: (data.riskCounts.UNKNOWN || 0) + (data.riskCounts.NONE || 0), color: 'var(--dp-border)' },
            ]}
          />
        </section>

        {/* ── Appointment load ───────────────────────────────────────────── */}
        <section className="dp-analytics-panel">
          <h2 className="dp-analytics-panel-title">Appointments</h2>
          {/* Cancelled is its own bar, not folded into Past. DEF-025 counted a
              cancelled future appointment as Upcoming; DEF-017 filed it under
              Past. It is neither. */}
          <DistributionBar
            total={data.appointmentTotal}
            rows={[
              { label: 'Upcoming',  count: data.bucketCounts.UPCOMING  || 0, color: 'var(--dp-navy)' },
              { label: 'Past',      count: data.bucketCounts.PAST      || 0, color: 'var(--dp-green)' },
              { label: 'Cancelled', count: data.bucketCounts.CANCELLED || 0, color: 'var(--dp-muted)' },
            ]}
          />
        </section>

        {/* ── Escalation queue — the surface TC-N002 found missing ───────── */}
        <section className="dp-analytics-panel">
          <h2 className="dp-analytics-panel-title">
            Open escalations
            {breachedCount > 0 && (
              <span className="dp-analytics-sla-badge">
                {breachedCount} overdue
              </span>
            )}
          </h2>

          {data.escalationsUnavailable ? (
            <div className="dp-empty">Escalation queue is unavailable right now.</div>
          ) : openEscalations.length === 0 ? (
            <div className="dp-empty">No open escalations.</div>
          ) : (
            <div className="dp-list">
              {openEscalations.map(e => {
                const breached = isSlaBreached(e);
                return (
                  <button
                    type="button"
                    key={e.id}
                    className="dp-analytics-esc-row"
                    onClick={() => e.patientId && navigate(`/doctor/patients/${e.patientId}`)}
                  >
                    <span className={`dp-badge ${breached ? 'dp-analytics-esc-overdue' : 'dp-analytics-esc-open'}`}>
                      {breached ? `Overdue · ${SLA_HOURS}h SLA` : e.status}
                    </span>
                    <span className="dp-analytics-esc-detail">
                      {e.acuteAlertDetail || `Risk level ${e.riskLevel || 'HIGH'}`}
                    </span>
                    <span className="dp-analytics-esc-when">
                      {e.notifiedAt || e.createdAt
                        ? new Date(e.notifiedAt || e.createdAt).toLocaleString('en-IN', {
                            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                          })
                        : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

      </div>
    </AppShell>
  );
}
