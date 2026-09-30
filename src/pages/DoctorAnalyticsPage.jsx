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
//
// Escalations used to be the last panel on this page; they now live on their own
// page (/doctor/escalations, DoctorEscalationsPage) with a sidebar item.
//
// Deliberately absent: period-over-period trend deltas. The existing stat strip
// on DoctorPatientsPage renders hardcoded literals ('+12.5%', '-25%') next to
// real counts, which reads as measured change and is not. There is no historical
// snapshot to compute a delta from, so this page shows current state only and
// says so, rather than adding four more numbers a clinician might act on.

import React, { useState, useEffect, useCallback } from 'react';
import { AppShell } from '../components/Layout';
import DistributionBar from '../components/DistributionBar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

function StatCard({ label, value, tone = 'default', hint }) {
  return (
    <div className={`stat-card${tone === 'alert' ? ' stat-card--alert' : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={tone === 'alert' ? { color: 'var(--red)' } : undefined}>
        {value}
      </div>
      {hint && (
        <div className="stat-change">
          <span className="stat-change--down">{hint}</span>
        </div>
      )}
    </div>
  );
}

export default function DoctorAnalyticsPage() {
  const { user } = useAuth();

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

    // allSettled, not all: one panel failing should not blank the other figures.
    const [patientsRes, apptsRes] = await Promise.allSettled([
      api.get('/doctor/patients', { params: { doctorEmail: user.email, page: 0, size: 500 } }),
      api.get('/doctor/appointments', { params: { doctorEmail: user.email, filter: 'all' } }),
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
    });
    setLoading(false);
  }, [user?.email]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return (
      <AppShell breadcrumbs={[{ label: 'Analytics' }]}>
        <div className="skeleton-list">
          {[...Array(5)].map((_, i) => <div key={i} className="skeleton skeleton--row" />)}
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell breadcrumbs={[{ label: 'Analytics' }]}>
        <div className="alert alert-error">{error}</div>
        <button type="button" className="btn btn-ghost" onClick={load}>
          Retry
        </button>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: 'Analytics' }]}>

      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Analytics</div>
          <div className="page-subtitle">
            Current state of your cohort. Figures are live, not period comparisons.
          </div>
        </div>
      </div>

      {/* ── Cohort ───────────────────────────────────────────────────────── */}
      <div className="stats-row fade-in-up delay-1" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <StatCard label="Patients in cohort" value={data.cohortSize} />
        <StatCard
          label="High risk"
          value={data.highRisk}
          tone={data.highRisk > 0 ? 'alert' : 'default'}
        />
        <StatCard label="Pending actions" value={data.pendingActions} />
      </div>

      {/* ── Risk distribution ────────────────────────────────────────────── */}
      <section className="card fade-in-up delay-2">
        <div className="card-title">Risk distribution</div>
        <DistributionBar
          total={data.cohortSize}
          emptyText="No patients in your cohort yet."
          rows={[
            { label: 'High',     count: data.riskCounts.HIGH     || 0, color: 'var(--red)' },
            { label: 'Moderate', count: data.riskCounts.MODERATE || 0, color: 'var(--amber)' },
            { label: 'Low',      count: data.riskCounts.LOW      || 0, color: 'var(--green)' },
            { label: 'Not triaged', count: (data.riskCounts.UNKNOWN || 0) + (data.riskCounts.NONE || 0), color: 'var(--border-strong)' },
          ]}
        />
      </section>

      {/* ── Appointment load ─────────────────────────────────────────────── */}
      <section className="card fade-in-up delay-3">
        <div className="card-title">Appointments</div>
        {/* Cancelled is its own bar, not folded into Past. DEF-025 counted a
              cancelled future appointment as Upcoming; DEF-017 filed it under
              Past. It is neither. */}
        <DistributionBar
          total={data.appointmentTotal}
          emptyText="No appointments yet."
          rows={[
            { label: 'Upcoming',  count: data.bucketCounts.UPCOMING  || 0, color: 'var(--brand-dark)' },
            { label: 'Past',      count: data.bucketCounts.PAST      || 0, color: 'var(--green)' },
            { label: 'Cancelled', count: data.bucketCounts.CANCELLED || 0, color: 'var(--text-muted)' },
          ]}
        />
      </section>

    </AppShell>
  );
}
