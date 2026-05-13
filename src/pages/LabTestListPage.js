import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';

const BREADCRUMBS = [{ label: 'Lab Tests' }];
const STORAGE_KEY = 'previu_lab_tests';

const STATUS_COLORS = {
  ORDERED:    'badge-pending',
  COLLECTED:  'badge-confirmed',
  COMPLETED:  'badge-active',
  CANCELLED:  'badge-inactive',
};

export function loadLabTests() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveLabTest(test) {
  const list = loadLabTests();
  const next = [test, ...list];
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export default function LabTestListPage() {
  const navigate = useNavigate();
  const [tests, setTests]         = useState([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [statusFilter, setStatus] = useState('ALL');

  useEffect(() => {
    setTests(loadLabTests());
    setLoading(false);
  }, []);

  const filtered = tests.filter(t => {
    if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        t.patientName?.toLowerCase().includes(q) ||
        t.patientCode?.toLowerCase().includes(q) ||
        t.plan?.toLowerCase().includes(q) ||
        t.testCode?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const stats = {
    total:     tests.length,
    ordered:   tests.filter(t => t.status === 'ORDERED').length,
    completed: tests.filter(t => t.status === 'COMPLETED').length,
    today:     tests.filter(t => {
      if (!t.createdAt) return false;
      const d = new Date(t.createdAt);
      const now = new Date();
      return d.toDateString() === now.toDateString();
    }).length,
  };

  return (
    <AppShell breadcrumbs={BREADCRUMBS}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Lab Tests</div>
          <div className="page-subtitle">Order, track, and manage patient lab tests</div>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={() => navigate('/lab-tests/new')}>
            + Create Lab Test
          </button>
        </div>
      </div>

      <div className="stats-row fade-in-up delay-1">
        <div className="stat-card">
          <div className="stat-label">Total Lab Tests</div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-change">all time</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Ordered</div>
          <div className="stat-value" style={{ color: 'var(--amber)' }}>{stats.ordered}</div>
          <div className="stat-change">awaiting collection</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Completed</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{stats.completed}</div>
          <div className="stat-change">results available</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Created Today</div>
          <div className="stat-value" style={{ color: 'var(--brand-blue)' }}>{stats.today}</div>
          <div className="stat-change">new orders</div>
        </div>
      </div>

      <div className="toolbar fade-in-up delay-2">
        <div className="search-input-wrap">
          <span className="search-icon">🔍</span>
          <input
            className="search-input"
            placeholder="Search by patient, plan, or test code…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {['ALL', 'ORDERED', 'COLLECTED', 'COMPLETED', 'CANCELLED'].map(s => (
          <button
            key={s}
            className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setStatus(s)}
          >
            {s === 'ALL' ? 'All Status' : s.charAt(0) + s.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <div className="table-wrap fade-in-up delay-3">
        <table>
          <thead>
            <tr>
              <th>Test Code</th>
              <th>Patient</th>
              <th>Plan</th>
              <th>Priority</th>
              <th>Created</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7}>
                  <div className="loading-state">
                    <div className="spinner" />
                    Loading lab tests…
                  </div>
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <div className="empty-state">
                    <div className="empty-icon">🧪</div>
                    <div className="empty-title">No lab tests found</div>
                    <div className="empty-desc">
                      {search || statusFilter !== 'ALL'
                        ? 'Try adjusting your search or filters'
                        : 'Click + Create Lab Test to order your first one'}
                    </div>
                  </div>
                </td>
              </tr>
            ) : filtered.map(t => (
              <tr key={t.id}>
                <td><span className="mono">{t.testCode}</span></td>
                <td>
                  <div style={{ fontWeight: 700 }}>{t.patientName || '—'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t.patientCode || ''}{t.patientPhone ? ` · ${t.patientPhone}` : ''}
                  </div>
                </td>
                <td>{t.plan || '—'}</td>
                <td>{t.priority || 'Routine'}</td>
                <td>
                  {t.createdAt
                    ? new Date(t.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '—'}
                </td>
                <td>
                  <span className={`badge ${STATUS_COLORS[t.status] || 'badge-pending'}`}>
                    {t.status || 'Ordered'}
                  </span>
                </td>
                <td>
                  {t.patientId && (
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/patients/${t.patientId}`)}
                    >
                      View Patient →
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="table-footer">
          <span>
            {loading ? 'Loading…' : `Showing ${filtered.length} of ${tests.length} lab test${tests.length !== 1 ? 's' : ''}`}
          </span>
        </div>
      </div>
    </AppShell>
  );
}
