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
  { bg: '#fce4ec', color: '#c2185b' }, // pink   — A, G, M, S, Y
  { bg: '#e3f2fd', color: '#1565c0' }, // blue   — B, H, N, T, Z
  { bg: '#e8f5e9', color: '#2e7d32' }, // green  — C, I, O, U
  { bg: '#fff3e0', color: '#e65100' }, // orange — D, J, P, V
  { bg: '#ede7f6', color: '#4527a0' }, // purple — E, K, Q, W
  { bg: '#fbe9e7', color: '#bf360c' }, // red    — F, L, R, X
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
  // Field names match PatientStatsDto on the server: total, highRisk,
  // pendingActions, recentUploads. They previously read thisMonth /
  // pendingFollowUp / highPriority — none of which the API returns — so three of
  // the four cards rendered `undefined`. Found while building the Analytics page
  // (DEF-029), which reads the same figures.
  const [stats,             setStats]             = useState({ total: 0, highRisk: 0, pendingActions: 0, recentUploads: 0 });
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
      setPatients(d.patients || []);
      setTotalPages(d.totalPages || 1);
      setTotalCount(d.totalElements || 0);
      if (d.stats) setStats(d.stats);
    } catch {
      setError('Could not load patients. Please try again.');
      toast.error('Could not load patients — check your connection and try again');
    } finally {
      setLoading(false);
    }
  }, [user?.email]);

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
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--dp-blue)"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            ),
            iconBg: 'var(--dp-blue-bg)',
            label: 'TOTAL PATIENTS',
            value: stats.total,
            delta: '+12.5%',
            deltaUp: true,
          },
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--dp-red)"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            ),
            iconBg: 'var(--dp-red-bg)',
            label: 'CRITICAL CASES',
            value: stats.highRisk,
            delta: '-25%',
            deltaUp: false,
          },
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--dp-green)"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>
              </svg>
            ),
            iconBg: 'var(--dp-green-bg)',
            label: 'UPLOADS (30 DAYS)',
            value: stats.recentUploads,
            delta: '+35%',
            deltaUp: true,
          },
          {
            icon: (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="var(--brand-logo-to, #8b5cf6)"
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            ),
            iconBg: 'var(--purple-bg)',
            label: 'PENDING ACTIONS',
            value: stats.pendingActions,
            delta: '+8.2%',
            deltaUp: true,
          },
        ].map((s, i) => (
          <div key={i} style={{
            background: 'var(--dp-surface)', border: '1px solid var(--dp-border)',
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
                color: s.deltaUp ? 'var(--dp-green)' : 'var(--dp-red)',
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
        background: 'var(--dp-surface)', border: '1px solid var(--dp-border)',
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
              background: 'var(--dp-surface)', cursor: 'pointer', fontFamily: 'inherit',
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
              background: 'var(--dp-surface)', cursor: 'pointer', fontFamily: 'inherit',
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
                  background: 'var(--dp-surface)',
                  transition: 'background .12s',
                  cursor: 'pointer',
                }}
                onClick={() => navigate(`/doctor/patients/${p.id}`)}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--dp-surface)'}
                onMouseLeave={e => e.currentTarget.style.background = 'var(--dp-surface)'}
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
                      p.triagePriority === 'HIGH'     ? 'var(--dp-red-bg)'
                    : p.triagePriority === 'MODERATE' ? 'var(--dp-amber-bg)'
                    : p.triagePriority === 'LOW'       ? 'var(--dp-green-bg)'
                    :                                    'var(--dp-surface)',
                    color:
                      p.triagePriority === 'HIGH'     ? 'var(--dp-red)'
                    : p.triagePriority === 'MODERATE' ? 'var(--dp-amber)'
                    : p.triagePriority === 'LOW'       ? 'var(--dp-green)'
                    :                                    'var(--dp-muted)',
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


