import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { doctorPatientAPI } from '../services/doctorApi';
import { AppShell } from '../components/Layout';
import EmptyState from '../components/EmptyState';
import './DoctorPortal.css';

const PRIORITY_META = {
  HIGH:     { label: 'High priority', cls: 'badge-red' },
  MODERATE: { label: 'Moderate',      cls: 'badge-amber' },
  LOW:      { label: 'Low risk',      cls: 'badge-green' },
  UNKNOWN:  { label: 'Unknown',       cls: 'badge-blue' },
};

const STATUS_META = {
  ACTIVE:      { label: 'Active',      cls: 'badge-green' },
  FOLLOW_UP:   { label: 'Follow-up',   cls: 'badge-amber' },
  LAB_PENDING: { label: 'Lab pending', cls: 'badge-blue' },
};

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
function initials(first = '', last = '') {
  return `${first[0] || ''}${last[0] || ''}`.toUpperCase();
}
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: '2-digit',
  });
}

export default function DoctorPatientsPage() {
  const navigate  = useNavigate();
  const { user }  = useAuth();
  const { toast } = useToast();

  // Dynamic page title
  useEffect(() => {
    document.title = 'My Patients — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  const [patients,   setPatients]   = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);
  const [search,     setSearch]     = useState('');
  const [page,       setPage]       = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [stats,      setStats]      = useState({ total: 0, thisMonth: 0, pendingFollowUp: 0, highPriority: 0 });

  const fetchPatients = useCallback(async (pageNum, q) => {
    setLoading(true);
    setError(null);
    try {
      const res = await doctorPatientAPI.list({
        doctorEmail: user?.email,
        page: pageNum,
        size: 10,
        search: q,
      });
      const d = res.data;
      setPatients(d.content || []);
      setTotalPages(d.totalPages || 1);
      setTotalCount(d.totalElements || 0);
      if (d.stats) setStats(d.stats);
    } catch {
      setError('Could not load patients. Please try again.');
      toast.error('Could not load patients — check your connection and try again');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { fetchPatients(0, ''); }, [fetchPatients]);

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => { setPage(0); fetchPatients(0, search); }, 300);
    return () => clearTimeout(t);
  }, [search, fetchPatients]);

  const goToPage = (n) => { setPage(n); fetchPatients(n, search); };

  return (
    <AppShell breadcrumbs={[{ label: 'My Patients' }]}>
    <div className="dp-page">
      {/* Header */}
      <div className="dp-page-header">
        <div>
          <h1 className="dp-page-title">My Patients</h1>
          <p className="dp-page-sub">Sorted by triage priority</p>
        </div>
      </div>

      {/* Stats */}
      <div className="dp-stat-strip">
        <div className={`dp-stat-card ${stats.highPriority > 0 ? 'dp-stat-card--alert' : ''}`}>
          <div className={`dp-stat-val ${stats.highPriority > 0 ? 'dp-stat-val--red' : ''}`}>
            {stats.highPriority}
          </div>
          <div className="dp-stat-lbl">High risk</div>
        </div>
        <div className="dp-stat-card">
          <div className="dp-stat-val">{stats.pendingFollowUp}</div>
          <div className="dp-stat-lbl">Follow-up due</div>
        </div>
        <div className="dp-stat-card">
          <div className="dp-stat-val">{stats.total}</div>
          <div className="dp-stat-lbl">Total patients</div>
        </div>
        <div className="dp-stat-card">
          <div className="dp-stat-val">{stats.thisMonth}</div>
          <div className="dp-stat-lbl">New this month</div>
        </div>
      </div>

      {/* Search */}
      <div className="dp-search-wrap">
        <svg className="dp-search-icon" width="16" height="16" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          className="dp-search-input"
          type="text"
          placeholder="Search by name, ID or condition…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {/* Error */}
      {error && <div className="dp-error">{error}</div>}

      {/* Loading skeletons */}
      {loading ? (
        <div className="dp-skeleton-list">
          {[...Array(5)].map((_, i) => <div key={i} className="dp-skeleton-row" />)}
        </div>
      ) : patients.length === 0 ? (
        <EmptyState
          icon="👥"
          title={search ? 'No patients found' : 'No patients yet'}
          message={
            search
              ? `No patients match "${search}". Try a different name, ID or condition.`
              : 'Patients appear here once a navigator schedules an appointment for them. Contact your navigator to get started.'
          }
          action={search ? { label: 'Clear search', onClick: () => setSearch('') } : undefined}
        />
      ) : (
        <>
          {/* Desktop table header — hidden on mobile via CSS */}
          <div className="dp-table-header" aria-hidden="true">
            <div className="dp-th">Patient</div>
            <div className="dp-th">Last visit</div>
            <div className="dp-th">Condition</div>
            <div className="dp-th">Triage</div>
            <div className="dp-th">Status</div>
          </div>

          {/* Mobile section label — hidden on desktop via CSS */}
          <div className="dp-section-label" aria-hidden="true">Recent visits</div>

          <div className="dp-list" role="list" aria-label="Patient list">
            {patients.map(p => {
              const pal      = avatarPalette(p.firstName);
              const priority = PRIORITY_META[p.triagePriority] || PRIORITY_META.UNKNOWN;
              const status   = STATUS_META[p.status]           || STATUS_META.ACTIVE;

              // Left border colour encodes risk level at a glance
              const riskBorder = {
                HIGH:     '2px solid var(--dp-red)',
                MODERATE: '2px solid var(--dp-amber)',
                LOW:      '2px solid var(--dp-green)',
              }[p.triagePriority] || 'none';

              return (
                <button
                  key={p.id}
                  className="dp-row"
                  type="button"
                  style={{ borderLeft: riskBorder, width: '100%', textAlign: 'left' }}
                  onClick={() => navigate(`/doctor/patients/${p.id}`)}
                  aria-label={`View ${p.firstName} ${p.lastName}, ${priority.label}`}
                >
                  {/* Name */}
                  <div className="dp-name-cell">
                    <div className="dp-avatar"
                      style={{ background: pal.bg, color: pal.color }}
                      aria-hidden="true">
                      {initials(p.firstName, p.lastName)}
                    </div>
                    <div>
                      <div className="dp-name">{p.firstName} {p.lastName}</div>
                      <div className="dp-pid">
                        PRV-{p.shortId}
                        {p.primaryCondition && (
                          <span className="dp-pid-condition"> · {p.primaryCondition}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  {/* Last visit — desktop only */}
                  <div className="dp-cell dp-cell--date">
                    <div>{fmtDate(p.lastVisitDate)}</div>
                    <div className="dp-cell-sub">{p.visitCount} visit{p.visitCount !== 1 ? 's' : ''}</div>
                  </div>
                  {/* Condition — desktop only */}
                  <div className="dp-cell dp-cell--condition">{p.primaryCondition || '—'}</div>
                  {/* Triage + status badges */}
                  <div className="dp-cell dp-cell--badges">
                    <span className={`dp-badge ${priority.cls}`}>{priority.label}</span>
                    <span className={`dp-badge ${status.cls}`}>{status.label}</span>
                  </div>
                  {/* Risk score — right-aligned, prominent */}
                  <div className="dp-cell dp-cell--score" style={{
                    display: 'flex', flexDirection: 'column',
                    alignItems: 'flex-end', flexShrink: 0,
                  }}>
                    {p.triageRiskScore != null ? (
                      <>
                        <span style={{
                          fontSize: 20, fontWeight: 600, lineHeight: 1,
                          color: p.triagePriority === 'HIGH'     ? 'var(--dp-red)'
                               : p.triagePriority === 'MODERATE' ? 'var(--dp-amber)'
                               : 'var(--dp-green)',
                        }}>
                          {p.triageRiskScore}
                        </span>
                        <span style={{ fontSize: 10, color: 'var(--dp-muted)', marginTop: 2 }}>
                          risk score
                        </span>
                      </>
                    ) : (
                      <span style={{ fontSize: 11, color: 'var(--dp-muted)' }}>—</span>
                    )}
                  </div>
                  {/* Chevron */}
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

          {/* Pagination */}
          <div className="dp-pagination">
            <span className="dp-pagination-info">
              Showing {patients.length} of {totalCount}
            </span>
            <div className="dp-pagination-btns">
              <button className="dp-btn-page" disabled={page === 0}
                onClick={() => goToPage(page - 1)}>← Prev</button>
              {[...Array(Math.min(totalPages, 5))].map((_, i) => (
                <button key={i}
                  className={`dp-btn-page ${i === page ? 'dp-btn-page--active' : ''}`}
                  onClick={() => goToPage(i)}>{i + 1}</button>
              ))}
              <button className="dp-btn-page" disabled={page >= totalPages - 1}
                onClick={() => goToPage(page + 1)}>Next →</button>
            </div>
          </div>
        </>
      )}
    </div>
    </AppShell>
  );
}




