// src/pages/CtcScreeningListPage.js
// Route: /ctc-screenings — ADMIN / HEALTH_NAVIGATOR (backend-enforced).
//
// CTC camp screening worklist. Mirrors PatientListPage.js's structure: page
// header, stat cards, debounced search + status toolbar, table, manual
// page-number pagination.

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { ctcScreeningAPI } from '../services/api';
import Icon from '../components/Icon';
import { SCREENING_STATUSES, CASE_FLAGS, statusMeta, formatDate, ageLabel } from '../utils/ctcScreening';

const BREADCRUMBS = [{ label: 'CTC Screenings' }];
const PAGE_SIZE = 10;
const COLUMN_COUNT = 9;

export default function CtcScreeningListPage() {
  const navigate = useNavigate();
  const [screenings, setScreenings] = useState([]);
  const [stats, setStats]           = useState({});
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [statusFilter, setStatus]   = useState('ALL');
  const [page, setPage]             = useState(1);
  const [totalPages, setTotal]      = useState(1);
  const [totalCount, setCount]      = useState(0);

  const fetchScreenings = useCallback(async () => {
    setLoading(true);
    try {
      const paging = { page: page - 1, size: PAGE_SIZE };
      // GET /ctc-screenings/search takes no status param, so a search always
      // spans every status — the status buttons are disabled while one is active.
      const res = search
        ? await ctcScreeningAPI.search(search, paging)
        : await ctcScreeningAPI.list({ ...paging, ...(statusFilter !== 'ALL' && { status: statusFilter }) });
      setScreenings(res.data?.screenings || []);
      setTotal(res.data?.totalPages || 1);
      setCount(res.data?.totalElements || 0);
    } catch {
      setScreenings([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    const t = setTimeout(fetchScreenings, search ? 400 : 0);
    return () => clearTimeout(t);
  }, [fetchScreenings, search]);

  useEffect(() => {
    ctcScreeningAPI.stats().then(r => setStats(r.data || {})).catch(() => {});
  }, []);

  const handleSearchChange = (e) => {
    setSearch(e.target.value);
    setPage(1);
  };

  return (
    <AppShell breadcrumbs={BREADCRUMBS}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">CTC Screenings</div>
          <div className="page-subtitle">People screened at CTC camps — managed by navigators, no portal login</div>
        </div>
        <div className="page-actions">
          <button className="btn btn-secondary" onClick={() => navigate('/ctc-screenings/import')}>
            <Icon name="importInto" size={15} /> Import Screenings
          </button>
          <button className="btn btn-primary" onClick={() => navigate('/ctc-screenings/new')}>
            + Add Screening
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="stats-row fade-in-up delay-1">
        <div className="stat-card">
          <div className="stat-label">Total Screened</div>
          <div className="stat-value">{stats.totalScreened ?? '—'}</div>
          <div className="stat-change">all camps</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Open Cases</div>
          <div className="stat-value" style={{ color: 'var(--amber)' }}>{stats.openCases ?? '—'}</div>
          <div className="stat-change">follow-up needed</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">In Treatment</div>
          <div className="stat-value" style={{ color: 'var(--purple)' }}>{stats.inTreatment ?? '—'}</div>
          <div className="stat-change">currently being treated</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Converted</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{stats.converted ?? '—'}</div>
          <div className="stat-change">now CTC patients</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="toolbar fade-in-up delay-2">
        <div className="search-input-wrap">
          <span className="search-icon"><Icon name="search" size={15} /></span>
          <input
            className="search-input"
            placeholder="Search by name or phone…"
            value={search}
            onChange={handleSearchChange}
          />
        </div>
        {[{ value: 'ALL', label: 'All Status' }, ...SCREENING_STATUSES].map(s => (
          <button
            key={s.value}
            className={`btn btn-sm ${statusFilter === s.value && !search ? 'btn-primary' : 'btn-ghost'}`}
            disabled={Boolean(search)}
            title={search ? 'Search covers every status — clear it to filter by status' : undefined}
            onClick={() => { setStatus(s.value); setPage(1); }}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="table-wrap fade-in-up delay-3">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Age / DOB</th>
              <th>Phone</th>
              <th>District</th>
              <th>Camp Date</th>
              <th>Overall Result</th>
              <th>Case Flags</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={COLUMN_COUNT}>
                  <div className="loading-state">
                    <div className="spinner" />
                    Loading screenings…
                  </div>
                </td>
              </tr>
            ) : screenings.length === 0 ? (
              <tr>
                <td colSpan={COLUMN_COUNT}>
                  <div className="empty-state">
                    <div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="clipboard" size={20} /></div>
                    <div className="empty-title">No screenings found</div>
                    <div className="empty-desc">
                      {search || statusFilter !== 'ALL'
                        ? 'Try adjusting your search or filter'
                        : 'Add a screening or import a camp sheet to get started'}
                    </div>
                  </div>
                </td>
              </tr>
            ) : screenings.map((s) => {
              const status = statusMeta(s.status);
              const flags = CASE_FLAGS.filter(f => s[f.key]);
              return (
                <tr key={s.id}>
                  <td className="cell-stack">
                    <div style={{ fontWeight: 700 }}>{[s.firstName, s.lastName].filter(Boolean).join(' ')}</div>
                    <div className="cell-sub">
                      {s.gender || 'Gender not recorded'}{s.campName ? ` · ${s.campName}` : ''}
                    </div>
                  </td>
                  <td>{ageLabel(s) || '—'}</td>
                  <td>{s.phone || '—'}</td>
                  <td>{s.district || '—'}</td>
                  <td>{formatDate(s.registeredDate) || '—'}</td>
                  <td>
                    {/* Free text on the backend — no agreed vocabulary yet, so
                        no colour is implied; badge-prose guards long values. */}
                    {s.overallResult
                      ? <span className="badge badge-unknown badge-prose">{s.overallResult}</span>
                      : '—'}
                  </td>
                  <td>
                    {flags.length === 0 ? '—' : (
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {flags.map(f => (
                          <span key={f.key} className={`badge ${f.badge}`} title={f.label}>{f.short}</span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td><span className={`badge ${status.badge}`}>{status.label}</span></td>
                  <td>
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/ctc-screenings/${s.id}`)}
                    >
                      View →
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="table-footer">
          <span>
            {loading
              ? 'Loading…'
              : `Showing ${screenings.length ? (page - 1) * PAGE_SIZE + 1 : 0}–${Math.min(page * PAGE_SIZE, totalCount)} of ${totalCount} screenings`
            }
          </span>
          <div className="pagination">
            <div className={`page-btn ${page === 1 ? 'disabled' : ''}`}
              onClick={() => page > 1 && setPage(p => p - 1)}
              style={{ cursor: page === 1 ? 'default' : 'pointer', opacity: page === 1 ? 0.4 : 1 }}
            >‹</div>
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => i + 1).map(n => (
              <div
                key={n}
                className={`page-btn ${page === n ? 'active' : ''}`}
                onClick={() => setPage(n)}
              >{n}</div>
            ))}
            {totalPages > 5 && <div className="page-btn" style={{ cursor: 'default' }}>…</div>}
            <div
              className="page-btn"
              onClick={() => page < totalPages && setPage(p => p + 1)}
              style={{ cursor: page === totalPages ? 'default' : 'pointer', opacity: page === totalPages ? 0.4 : 1 }}
            >›</div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
