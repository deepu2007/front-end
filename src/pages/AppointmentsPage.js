import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { appointmentAPI } from '../services/api';
import Icon from '../components/Icon';
import OverflowMenu from '../components/OverflowMenu';
import { displayPatientCode } from '../utils/patientCode';

// Phone layout (max-width 768px) — see the "Navigator Patients / Appointments
// lists — phone layout" block in index.css. Everything tagged mlist-* is
// either restyled there or shown on only one side of the breakpoint
// (mlist-phone-only / mlist-desktop-only); the desktop table is untouched.
const PHONE_QUERY = '(max-width: 768px)';

// Desktop keeps its original chips. Phones get Scheduled in place of
// Pending: no appointment is ever PENDING, so that chip always came up empty.
const DESKTOP_FILTERS = ['ALL', 'CONFIRMED', 'PENDING', 'COMPLETED', 'CANCELLED'];
const PHONE_FILTERS   = ['ALL', 'SCHEDULED', 'CONFIRMED', 'COMPLETED', 'CANCELLED'];

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS   = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function useIsPhone() {
  const [isPhone, setIsPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = (e) => setIsPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isPhone;
}

// "2026-10-14" → "WED 14 OCT 2026". Parsed as a local date: new Date() on a
// bare ISO date is UTC midnight, which is the previous day west of Greenwich.
function dateHeading(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || '');
  if (!m) return 'NO DATE';
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

// "14:30:00" → "2:30 PM".
function time12(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(value || '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

const sentenceCase = (s = '') => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, ' ');
const patientName  = (a) => a.patientName || [a.patient?.firstName, a.patient?.lastName].filter(Boolean).join(' ');

export default function AppointmentsPage() {
  const navigate = useNavigate();
  const isPhone = useIsPhone();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]           = useState(true);
  const [filter, setFilter]             = useState('ALL');
  const [search, setSearch]             = useState('');
  const [query, setQuery]               = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  // The search goes to the API too, ready for when the backend honours it;
  // until then the browser-side filter below is what narrows the list.
  useEffect(() => {
    let stale = false;
    appointmentAPI.list({ page: 0, size: 50, ...(query && { search: query }) })
      .then(r => { if (!stale) setAppointments(Array.isArray(r.data) ? r.data : r.data?.content || []); })
      .catch(() => { if (!stale) setAppointments([]); })
      .finally(() => { if (!stale) setLoading(false); });
    return () => { stale = true; };
  }, [query]);

  const filters = isPhone ? PHONE_FILTERS : DESKTOP_FILTERS;
  const activeFilter = filters.includes(filter) ? filter : 'ALL';
  const needle = search.trim().toLowerCase();
  const filtered = appointments.filter(a =>
    (activeFilter === 'ALL' || a.status?.toUpperCase() === activeFilter)
    && (!needle || patientName(a).toLowerCase().includes(needle)));

  const cancelAppointment = async (a) => {
    if (!window.confirm('Cancel this appointment?')) return;
    try {
      await appointmentAPI.cancel(a.id);
      setAppointments(prev => prev.map(x => x.id === a.id ? {...x, status: 'CANCELLED'} : x));
    } catch { alert('Failed to cancel appointment.'); }
  };

  // Date headings (phone only) go in wherever the date changes, in the
  // server's own order — rows are never re-sorted.
  const rows = [];
  filtered.forEach((a, i) => {
    const day = a.appointmentDate?.slice(0, 10) || '';
    if (i === 0 || day !== (filtered[i - 1].appointmentDate?.slice(0, 10) || '')) {
      rows.push(
        <tr key={`day-${i}-${day}`} className="mlist-date-row mlist-phone-only">
          <td colSpan={7}>{dateHeading(day)}</td>
        </tr>
      );
    }
    const doctor = a.doctorName || a.doctor?.name;
    const cancellable = ['CONFIRMED','PENDING'].includes(a.status?.toUpperCase());
    rows.push(
      <tr key={a.id} className="mlist-row">
        <td className="mlist-c-when">
          <strong className="mlist-desktop-only">{a.appointmentDate ? new Date(a.appointmentDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }) : '—'}</strong>
          <div className="mlist-desktop-only" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{a.appointmentTime || ''}</div>
          <span className="mlist-time mlist-phone-only">{time12(a.appointmentTime)}</span>
        </td>
        <td className="mlist-c-main">
          {/* On phones the link stretches over the whole row. */}
          <div className="mlist-name" style={{ fontWeight: 600 }}>
            {a.patientId
              ? <Link className="mlist-row-link" to={`/patients/${a.patientId}`}>{a.patientName || a.patient?.firstName || '—'}</Link>
              : (a.patientName || a.patient?.firstName || '—')}
          </div>
          <div className="mono mlist-desktop-only">{displayPatientCode(a.patientCode)}</div>
        </td>
        <td className="mlist-c-who">
          <span className="mlist-desktop-only">{doctor || '—'}</span>
          <span className="mlist-phone-only">{doctor || a.navigatorName || ''}</span>
        </td>
        <td>{a.appointmentType || a.type || '—'}</td>
        <td>{a.consultationMode || a.mode || '—'}</td>
        <td className="mlist-c-status">
          <span className={`badge badge-${
            a.status?.toUpperCase() === 'COMPLETED'  ? 'active' :
            a.status?.toUpperCase() === 'CANCELLED'  ? 'inactive' :
            a.status?.toUpperCase() === 'NO_SHOW'    ? 'inactive' :
            a.status?.toUpperCase() === 'CONFIRMED'  ? 'confirmed' : 'pending'
          }`}>
            <span className="mlist-desktop-only">{a.status}</span>
            <span className="mlist-phone-only">{sentenceCase(a.status || '')}</span>
          </span>
        </td>
        <td className="mlist-c-end" style={{ display: 'flex', gap: 6 }}>
          {a.patientId && (
            <button className="btn btn-ghost btn-sm mlist-desktop-only" onClick={() => navigate(`/patients/${a.patientId}`)}>Patient</button>
          )}
          {cancellable && (
            <button className="btn btn-danger btn-sm mlist-desktop-only" onClick={() => cancelAppointment(a)}>Cancel</button>
          )}
          {cancellable && (
            <OverflowMenu
              className="mlist-phone-only"
              label={`More actions for ${patientName(a) || 'this appointment'}`}
              items={[{ label: 'Cancel appointment', danger: true, onSelect: () => cancelAppointment(a) }]}
            />
          )}
        </td>
      </tr>
    );
  });

  return (
    <AppShell breadcrumbs={[{ label: 'Appointments' }]}>
      <div className="page-header mlist-header fade-in-up">
        <div className="mlist-header-text">
          <div className="page-title">Appointments</div>
          <div className="page-subtitle mlist-desktop-only">All scheduled appointments across patients</div>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary mlist-primary" onClick={() => navigate('/appointments/new')}>
            <span className="mlist-desktop-only">+ Book Appointment</span>
            <span className="mlist-phone-only mlist-btn-label"><Icon name="plus" size={16} /> Book</span>
          </button>
        </div>
      </div>

      <div className="toolbar mlist-toolbar fade-in-up delay-1">
        <div className="search-input-wrap mlist-phone-only">
          <label className="mlist-sr-only" htmlFor="appointment-search">Search appointments</label>
          <span className="search-icon"><Icon name="search" size={15} /></span>
          <input
            id="appointment-search"
            className="search-input"
            placeholder="Search by patient name…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="mlist-chips" role="group" aria-label="Filter by status">
          {filters.map(s => (
            <button
              key={s}
              className={`btn btn-sm mlist-chip ${activeFilter === s ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={activeFilter === s}
              onClick={() => setFilter(s)}
            >
              {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="table-wrap mlist-rows fade-in-up delay-2">
        <table className="appointments-table">
          <thead>
            <tr>
              <th>Date & Time</th><th>Patient</th><th>Doctor</th><th>Type</th><th>Mode</th><th>Status</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading
              ? <tr><td colSpan={7}><div className="loading-state"><div className="spinner" />Loading…</div></td></tr>
              : filtered.length === 0
                ? <tr><td colSpan={7}><div className="empty-state"><div className="empty-icon empty-icon--badge" aria-hidden="true"><Icon name="calendar" size={20} /></div><div className="empty-title">{needle ? 'No appointments match' : 'No appointments found'}</div></div></td></tr>
                : rows
            }
          </tbody>
        </table>
        <div className="table-footer mlist-footer">
          <span>Showing {filtered.length} appointment{filtered.length !== 1 ? 's' : ''}</span>
        </div>
      </div>
    </AppShell>
  );
}
