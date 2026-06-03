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

  const [patients,          setPatients]          = useState([]);
  const [loading,           setLoading]           = useState(true);
  const [error,             setError]             = useState(null);
  const [search,            setSearch]            = useState('');
  const [page,              setPage]              = useState(0);
  const [totalPages,        setTotalPages]        = useState(1);
  const [totalCount,        setTotalCount]        = useState(0);
  const [stats,             setStats]             = useState({ total: 0, thisMonth: 0, pendingFollowUp: 0, highPriority: 0 });
  const [triagePriorityFilter, setTriagePriorityFilter] = useState('ALL');
  const [statusFilter,      setStatusFilter]      = useState('ALL');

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

  // Client-side filter by triage priority and status
  const filteredPatients = patients.filter(p => {
    const matchTriage = triagePriorityFilter === 'ALL' || p.triagePriority === triagePriorityFilter;
    const matchStatus = statusFilter === 'ALL' || p.status === statusFilter;
    return matchTriage && matchStatus;
  });

  return (
    <AppShell breadcrumbs={[{ label: 'My Patients' }]}>
    <div className="dp-page">

      {/* ── Header — matches Figma: title + subtitle + Filter + Add Patient ── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="dp-page-title">My Patients</h1>
          <p className="dp-page-sub">Manage and monitor patient health records</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="dp-btn dp-btn-outline" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
            </svg>
            Filter
          </button>
          <button className="dp-btn dp-btn-dark" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 16, lineHeight: 1 }}>+</span>
            Add Patient
          </button>
        </div>
      </div>

      {/* ── Stats strip — Figma style: icon + label + large number + delta ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 16, marginBottom: 24 }}>
        {[
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#185fa5"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            ),
            iconBg: '#e6f1fb',
            label: 'TOTAL PATIENTS',
            value: stats.total,
            delta: '+12.5%',
            deltaUp: true,
          },
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#e24b4a"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            ),
            iconBg: '#fcebeb',
            label: 'CRITICAL CASES',
            value: stats.highPriority,
            delta: '-25%',
            deltaUp: false,
          },
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1a7a4a"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>
              </svg>
            ),
            iconBg: '#eaf3de',
            label: 'NEW THIS MONTH',
            value: stats.thisMonth,
            delta: '+35%',
            deltaUp: true,
          },
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            ),
            iconBg: '#f3f0ff',
            label: 'ACTIVE TREATMENT',
            value: stats.pendingFollowUp,
            delta: '+8.2%',
            deltaUp: true,
          },
        ].map((s, i) => (
          <div key={i} style={{
            background: '#fff', border: '1px solid var(--dp-border)',
            borderRadius: 12, padding: '18px 20px',
          }}>
            {/* Icon + three-dot menu */}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{
                width: 44, height: 44, borderRadius: 10,
                background: s.iconBg,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {s.icon}
              </div>
              <button style={{ background: 'none', border: 'none', cursor: 'pointer',
                color: 'var(--dp-muted)', fontSize: 18, padding: '0 4px', lineHeight: 1 }}
                aria-label="More options">
                ···
              </button>
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em',
              color: 'var(--dp-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
              {s.label}
            </div>
            <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--dp-navy)',
              lineHeight: 1, marginBottom: 8 }}>
              {s.value}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <span style={{
                fontSize: 12, fontWeight: 600,
                color: s.deltaUp ? '#1a7a4a' : '#e24b4a',
                display: 'flex', alignItems: 'center', gap: 2,
              }}>
                {s.deltaUp ? '↗' : '↘'} {s.delta}
              </span>
              <span style={{ fontSize: 11, color: 'var(--dp-muted)' }}>vs last month</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── Search + filters — matches Figma ── */}
      <div style={{
        background: '#fff', border: '1px solid var(--dp-border)',
        borderRadius: 12, padding: '16px 20px', marginBottom: 20,
      }}>
        {/* Search input */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          background: 'var(--dp-surface)', border: '1px solid var(--dp-border)',
          borderRadius: 8, padding: '10px 14px', marginBottom: 12,
        }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--dp-muted)"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input
            type="text"
            placeholder="Search by name, ID, or condition..."
            value={search}
            onChange={e => { setSearch(e.target.value); }}
            style={{
              border: 'none', background: 'transparent', outline: 'none',
              fontSize: 14, color: 'var(--dp-text)', flex: 1,
              fontFamily: 'inherit',
            }}
          />
          {search && (
            <button onClick={() => setSearch('')} style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: 'var(--dp-muted)', fontSize: 16, padding: 0, lineHeight: 1,
            }} aria-label="Clear search">×</button>
          )}
        </div>

        {/* Filter dropdowns */}
        <div style={{ display: 'flex', gap: 12 }}>
          <select
            value={triagePriorityFilter}
            onChange={e => setTriagePriorityFilter(e.target.value)}
            style={{
              padding: '9px 32px 9px 14px', border: '1px solid var(--dp-border)',
              borderRadius: 8, fontSize: 13, color: 'var(--dp-text)',
              background: '#fff', cursor: 'pointer', fontFamily: 'inherit',
              appearance: 'none',
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center',
            }}
            aria-label="Filter by triage priority"
          >
            <option value="ALL">Triage Priority</option>
            <option value="HIGH">High</option>
            <option value="MODERATE">Moderate</option>
            <option value="LOW">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            style={{
              padding: '9px 32px 9px 14px', border: '1px solid var(--dp-border)',
              borderRadius: 8, fontSize: 13, color: 'var(--dp-text)',
              background: '#fff', cursor: 'pointer', fontFamily: 'inherit',
              appearance: 'none',
              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
              backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center',
            }}
            aria-label="Filter by patient status"
          >
            <option value="ALL">All Patients</option>
            <option value="ACTIVE">Active</option>
            <option value="FOLLOW_UP">Follow-up</option>
            <option value="LAB_PENDING">Lab Pending</option>
          </select>
        </div>
      </div>

      {/* ── Patient table — Figma columns: PATIENT · AGE · LAST VISIT · CONDITION · TRIAGE · ACTIONS ── */}
      {loading ? (
        <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--dp-muted)', fontSize: 14 }}>
          Loading patients…
        </div>
      ) : error ? (
        <div style={{ padding: '32px', textAlign: 'center', color: 'var(--dp-red)', fontSize: 14 }}>
          {error}
          <button onClick={() => fetchPatients(0, search)}
            style={{ marginLeft: 12, fontSize: 13, color: 'var(--dp-navy)',
              background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>
            Retry
          </button>
        </div>
      ) : filteredPatients.length === 0 ? (
        <EmptyState
          icon="👥"
          title={search || triagePriorityFilter !== 'ALL' || statusFilter !== 'ALL'
            ? 'No patients match your filters'
            : 'No patients yet'}
          message={search || triagePriorityFilter !== 'ALL' || statusFilter !== 'ALL'
            ? 'Try adjusting your search or filters.'
            : 'Patients appear here once a navigator schedules an appointment for them.'}
          action={search || triagePriorityFilter !== 'ALL' || statusFilter !== 'ALL'
            ? { label: 'Clear filters', onClick: () => { setSearch(''); setTriagePriorityFilter('ALL'); setStatusFilter('ALL'); } }
            : undefined}
        />
      ) : (
        <>
          {/* Table header */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: '2fr 80px 120px 2fr 120px 110px',
            gap: 12, padding: '10px 20px',
            fontSize: 11, fontWeight: 700, letterSpacing: '.08em',
            color: 'var(--dp-muted)', textTransform: 'uppercase',
            borderBottom: '1px solid var(--dp-border)',
          }}>
            <span>Patient</span>
            <span>Age</span>
            <span>Last Visit</span>
            <span>Condition</span>
            <span>Triage</span>
            <span>Actions</span>
          </div>

          {/* Patient rows */}
          {filteredPatients.map(p => {
            const pal      = avatarPalette(p.firstName);
            const priority = PRIORITY_META[p.triagePriority] || PRIORITY_META.UNKNOWN;
            const riskBorder = {
              HIGH:     '3px solid var(--dp-red)',
              MODERATE: '3px solid var(--dp-amber)',
              LOW:      '3px solid var(--dp-green)',
            }[p.triagePriority] || 'none';

            return (
              <div
                key={p.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 80px 120px 2fr 120px 110px',
                  gap: 12,
                  padding: '14px 20px',
                  borderBottom: '1px solid var(--dp-border)',
                  borderLeft: riskBorder,
                  alignItems: 'center',
                  background: '#fff',
                  transition: 'background .12s',
                  cursor: 'pointer',
                }}
                onClick={() => navigate(`/doctor/patients/${p.id}`)}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--dp-surface)'}
                onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                role="row"
                tabIndex={0}
                onKeyDown={e => e.key === 'Enter' && navigate(`/doctor/patients/${p.id}`)}
                aria-label={`View ${p.firstName} ${p.lastName}`}
              >
                {/* Patient */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                    background: pal.bg, color: pal.color,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 13, fontWeight: 600,
                  }} aria-hidden="true">
                    {initials(p.firstName, p.lastName)}
                  </div>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--dp-navy)', lineHeight: 1.2 }}>
                      {p.firstName}<br />{p.lastName}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--dp-muted)', marginTop: 2 }}>
                      INV-{p.shortId}
                    </div>
                  </div>
                </div>

                {/* Age */}
                <div>
                  <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--dp-navy)' }}>
                    {p.age ?? '—'}
                  </span>
                  {p.age && <span style={{ fontSize: 11, color: 'var(--dp-muted)', marginLeft: 2 }}>yrs</span>}
                </div>

                {/* Last Visit */}
                <div>
                  <div style={{ fontSize: 13, color: 'var(--dp-text)' }}>
                    {fmtDate(p.lastVisitDate)}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--dp-muted)', marginTop: 1 }}>
                    {p.visitCount} visit{p.visitCount !== 1 ? 's' : ''}
                  </div>
                </div>

                {/* Condition */}
                <div style={{
                  fontSize: 13, color: 'var(--dp-text)', lineHeight: 1.4,
                  overflow: 'hidden', display: '-webkit-box',
                  WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                }}>
                  {p.primaryCondition || '—'}
                </div>

                {/* Triage badge — Critical added as Figma shows it */}
                <div>
                  <span style={{
                    display: 'inline-block', padding: '4px 12px', borderRadius: 6,
                    fontSize: 12, fontWeight: 600,
                    background:
                      p.triagePriority === 'HIGH'     ? '#fcebeb'
                    : p.triagePriority === 'MODERATE' ? '#fff3e0'
                    : p.triagePriority === 'LOW'       ? '#eaf3de'
                    :                                    '#f0f0f0',
                    color:
                      p.triagePriority === 'HIGH'     ? '#c62828'
                    : p.triagePriority === 'MODERATE' ? '#e65100'
                    : p.triagePriority === 'LOW'       ? '#2e7d32'
                    :                                    '#666',
                  }}>
                    {p.triagePriority === 'HIGH'     ? 'Critical'
                   : p.triagePriority === 'MODERATE' ? 'Moderate'
                   : p.triagePriority === 'LOW'       ? 'Low'
                   :                                   'Unknown'}
                  </span>
                </div>

                {/* View Details link */}
                <div>
                  <button
                    type="button"
                    onClick={e => { e.stopPropagation(); navigate(`/doctor/patients/${p.id}`); }}
                    style={{
                      background: 'none', border: 'none', cursor: 'pointer',
                      fontSize: 13, fontWeight: 600, color: 'var(--dp-navy)',
                      fontFamily: 'inherit', padding: 0,
                    }}
                  >
                    View Details
                  </button>
                </div>
              </div>
            );
          })}

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '16px 20px', borderTop: '1px solid var(--dp-border)',
              fontSize: 13, color: 'var(--dp-muted)',
            }}>
              <span>Showing {patients.length} of {totalCount}</span>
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
          )}
        </>
      )}
    </div>
    </AppShell>
  );
}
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





