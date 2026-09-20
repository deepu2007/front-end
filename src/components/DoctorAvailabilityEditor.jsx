// src/components/DoctorAvailabilityEditor.jsx
//
// Shared editor for a doctor's OR a navigator's real availability — weekly
// recurring hours plus date-specific overrides (a day off, or custom hours
// for one date). `kind` picks doctorAvailabilityAPI vs navigatorAvailabilityAPI;
// `mode` picks which half of that API to call ('self' needs no id — the
// backend resolves it from the JWT — 'staff' needs `doctorId`, only used for
// kind="doctor" today; navigator editing is self-service only, see
// NavigatorAvailabilityController's javadoc for why no {navigatorId} staff
// family exists yet). Kept the doctor-centric name/backend table names
// (doctor_availability_*) rather than renaming everything generic — see
// V133__navigator_availability.sql's migration comment for why.
//
// Replaces the previously fully hardcoded 9am-5pm-for-every-doctor slot
// generation on the backend — see DoctorAvailabilityService.

import React, { useState, useEffect, useCallback } from 'react';
import { doctorAvailabilityAPI, navigatorAvailabilityAPI } from '../services/api';

const DAY_LABELS = {
  1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday',
  5: 'Friday', 6: 'Saturday', 7: 'Sunday',
};
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 7];

const EVENT_META = {
  WEEKLY_SCHEDULE_UPDATED: { icon: '📅', label: 'Weekly schedule updated' },
  OVERRIDE_SET:            { icon: '🚫', label: 'Date override set' },
  OVERRIDE_CLEARED:        { icon: '↩️', label: 'Date override cleared' },
};

function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// "09:00:00" (backend) or "09:00" (input[type=time]) -> "09:00"
function toInputTime(t) {
  return t ? t.slice(0, 5) : '';
}

let nextClientId = 1;

export default function DoctorAvailabilityEditor({ mode, doctorId, kind = 'doctor' }) {
  const source = kind === 'navigator' ? navigatorAvailabilityAPI : doctorAvailabilityAPI;
  const api = mode === 'self'
    ? {
        getWeekly:     source.getMyWeekly,
        setWeekly:     source.setMyWeekly,
        getOverrides:  source.getMyOverrides,
        setOverride:   source.setMyOverride,
        clearOverride: source.clearMyOverride,
        getAuditLog:   source.getMyAuditLog,
      }
    : {
        getWeekly:     ()               => source.getWeekly(doctorId),
        setWeekly:     (data)           => source.setWeekly(doctorId, data),
        getOverrides:  (params)         => source.getOverrides(doctorId, params),
        setOverride:   (date, data)     => source.setOverride(doctorId, date, data),
        clearOverride: (date)           => source.clearOverride(doctorId, date),
        getAuditLog:   (params)         => source.getAuditLog(doctorId, params),
      };

  // ── Weekly schedule ──────────────────────────────────────────────────────
  const [ranges, setRanges]     = useState([]); // [{ clientId, dayOfWeek, startTime, endTime }]
  const [weeklyLoading, setWeeklyLoading] = useState(true);
  const [weeklySaving,  setWeeklySaving]  = useState(false);
  const [weeklyMsg,     setWeeklyMsg]     = useState({ type: '', text: '' });

  const loadWeekly = useCallback(() => {
    setWeeklyLoading(true);
    api.getWeekly()
      .then(r => setRanges((r.data?.ranges || []).map(rg => ({
        clientId: nextClientId++, dayOfWeek: rg.dayOfWeek,
        startTime: toInputTime(rg.startTime), endTime: toInputTime(rg.endTime),
      }))))
      .catch(() => setWeeklyMsg({ type: 'error', text: 'Could not load the weekly schedule.' }))
      .finally(() => setWeeklyLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId, mode, kind]);

  useEffect(() => { loadWeekly(); }, [loadWeekly]);

  function addRange(dayOfWeek) {
    setRanges(rs => [...rs, { clientId: nextClientId++, dayOfWeek, startTime: '09:00', endTime: '13:00' }]);
  }
  function removeRange(clientId) {
    setRanges(rs => rs.filter(r => r.clientId !== clientId));
  }
  function updateRange(clientId, field, value) {
    setRanges(rs => rs.map(r => (r.clientId === clientId ? { ...r, [field]: value } : r)));
  }

  async function saveWeekly() {
    setWeeklySaving(true);
    setWeeklyMsg({ type: '', text: '' });
    try {
      await api.setWeekly({
        ranges: ranges.map(r => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime })),
      });
      setWeeklyMsg({ type: 'success', text: 'Weekly schedule saved.' });
    } catch (err) {
      setWeeklyMsg({ type: 'error', text: err.response?.data?.message || 'Could not save the weekly schedule.' });
    } finally {
      setWeeklySaving(false);
    }
  }

  // ── Overrides ────────────────────────────────────────────────────────────
  const [overrides, setOverrides]   = useState([]);
  const [overridesLoading, setOverridesLoading] = useState(true);
  const [ovDate,   setOvDate]       = useState('');
  const [ovBlocked, setOvBlocked]   = useState(true);
  const [ovStart,  setOvStart]      = useState('10:00');
  const [ovEnd,    setOvEnd]        = useState('14:00');
  const [ovReason, setOvReason]     = useState('');
  const [ovSaving, setOvSaving]     = useState(false);
  const [ovMsg,    setOvMsg]        = useState({ type: '', text: '' });

  const loadOverrides = useCallback(() => {
    setOverridesLoading(true);
    const from = new Date().toISOString().slice(0, 10);
    const to = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    api.getOverrides({ from, to })
      .then(r => setOverrides(Array.isArray(r.data) ? r.data : []))
      .catch(() => setOvMsg({ type: 'error', text: 'Could not load overrides.' }))
      .finally(() => setOverridesLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doctorId, mode, kind]);

  useEffect(() => { loadOverrides(); }, [loadOverrides]);

  async function saveOverride(e) {
    e.preventDefault();
    if (!ovDate) { setOvMsg({ type: 'error', text: 'Pick a date first.' }); return; }
    setOvSaving(true);
    setOvMsg({ type: '', text: '' });
    try {
      const body = ovBlocked
        ? { blocked: true, ranges: [], reason: ovReason || null }
        : { blocked: false, ranges: [{ startTime: ovStart, endTime: ovEnd }], reason: ovReason || null };
      await api.setOverride(ovDate, body);
      setOvMsg({ type: 'success', text: `Saved for ${ovDate}.` });
      setOvDate('');
      setOvReason('');
      loadOverrides();
    } catch (err) {
      setOvMsg({ type: 'error', text: err.response?.data?.message || 'Could not save this override.' });
    } finally {
      setOvSaving(false);
    }
  }

  async function handleClearOverride(date) {
    try {
      await api.clearOverride(date);
      loadOverrides();
    } catch {
      setOvMsg({ type: 'error', text: `Could not clear the override for ${date}.` });
    }
  }

  // ── Change history ───────────────────────────────────────────────────────
  const [historyOpen, setHistoryOpen]   = useState(false);
  const [history, setHistory]           = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  function toggleHistory() {
    const opening = !historyOpen;
    setHistoryOpen(opening);
    if (opening && history.length === 0) {
      setHistoryLoading(true);
      api.getAuditLog({ page: 0, size: 20 })
        .then(r => setHistory(r.data?.content || []))
        .catch(() => {})
        .finally(() => setHistoryLoading(false));
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ── Weekly schedule ── */}
      <div className="card">
        <div className="card-title">📅 Weekly schedule</div>
        {weeklyLoading ? (
          <div className="skeleton" style={{ height: 200, borderRadius: 'var(--radius-sm)' }} />
        ) : (
          <>
            {DAY_ORDER.map(day => {
              const dayRanges = ranges.filter(r => r.dayOfWeek === day);
              return (
                <div key={day} style={{ marginBottom: 14, paddingBottom: 14, borderBottom: '1px solid var(--bg-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-primary)' }}>{DAY_LABELS[day]}</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => addRange(day)}>+ Add range</button>
                  </div>
                  {dayRanges.length === 0 ? (
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Not working this day</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {dayRanges.map(r => (
                        <div key={r.clientId} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <input type="time" className="form-input" style={{ width: 130 }}
                            value={r.startTime} onChange={e => updateRange(r.clientId, 'startTime', e.target.value)} />
                          <span style={{ color: 'var(--text-muted)' }}>to</span>
                          <input type="time" className="form-input" style={{ width: 130 }}
                            value={r.endTime} onChange={e => updateRange(r.clientId, 'endTime', e.target.value)} />
                          <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--red)' }}
                            onClick={() => removeRange(r.clientId)}>Remove</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
              <button type="button" className="btn btn-primary" disabled={weeklySaving} onClick={saveWeekly}>
                {weeklySaving ? 'Saving…' : '✓ Save weekly schedule'}
              </button>
              {weeklyMsg.text && (
                <span style={{ fontSize: 12.5, color: weeklyMsg.type === 'error' ? 'var(--red)' : 'var(--green)' }}>
                  {weeklyMsg.text}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* ── Overrides ── */}
      <div className="card">
        <div className="card-title">🚫 Days off &amp; custom hours</div>
        <form onSubmit={saveOverride} className="form-grid" style={{ marginBottom: 16 }}>
          <div className="form-group">
            <label className="form-label">Date</label>
            <input type="date" className="form-input" value={ovDate} onChange={e => setOvDate(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Type</label>
            <select className="form-select" value={ovBlocked ? 'blocked' : 'hours'}
              onChange={e => setOvBlocked(e.target.value === 'blocked')}>
              <option value="blocked">Block the whole day</option>
              <option value="hours">Custom hours for this date</option>
            </select>
          </div>
          {!ovBlocked && (
            <>
              <div className="form-group">
                <label className="form-label">From</label>
                <input type="time" className="form-input" value={ovStart} onChange={e => setOvStart(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">To</label>
                <input type="time" className="form-input" value={ovEnd} onChange={e => setOvEnd(e.target.value)} />
              </div>
            </>
          )}
          <div className="form-group form-full">
            <label className="form-label">Reason (optional)</label>
            <input className="form-input" value={ovReason} onChange={e => setOvReason(e.target.value)}
              placeholder="e.g. Conference, personal leave" />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={ovSaving}>
              {ovSaving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
        {ovMsg.text && (
          <div style={{ fontSize: 12.5, marginBottom: 12, color: ovMsg.type === 'error' ? 'var(--red)' : 'var(--green)' }}>
            {ovMsg.text}
          </div>
        )}

        {overridesLoading ? (
          <div className="skeleton" style={{ height: 60, borderRadius: 'var(--radius-sm)' }} />
        ) : overrides.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No days off or custom hours in the next 90 days.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {overrides.map(o => (
              <div key={o.date} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '8px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)',
              }}>
                <div style={{ fontSize: 13 }}>
                  <strong>{o.date}</strong>{' — '}
                  {o.blocked
                    ? 'Blocked'
                    : (o.ranges || []).map(r => `${toInputTime(r.startTime)}-${toInputTime(r.endTime)}`).join(', ')}
                  {o.reason && <span style={{ color: 'var(--text-muted)' }}> ({o.reason})</span>}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleClearOverride(o.date)}>
                  Clear
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Change history ── */}
      <div className="card">
        <button type="button" onClick={toggleHistory}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, width: '100%', textAlign: 'left' }}>
          <div className="card-title" style={{ marginBottom: historyOpen ? 16 : 0 }}>
            🕓 Change history {historyOpen ? '▾' : '▸'}
          </div>
        </button>
        {historyOpen && (
          historyLoading ? (
            <div className="skeleton" style={{ height: 100, borderRadius: 'var(--radius-sm)' }} />
          ) : history.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>No changes recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {history.map((e, i) => {
                const meta = EVENT_META[e.eventType] || { icon: '•', label: e.eventType };
                return (
                  <div key={i} style={{
                    display: 'flex', gap: 10, padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)', background: 'var(--bg-subtle)',
                  }}>
                    <div style={{ fontSize: 16 }} aria-hidden="true">{meta.icon}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{meta.label}</span>
                        <span style={{ fontSize: 11.5, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {formatWhen(e.createdAt)}
                        </span>
                      </div>
                      {e.comment && (
                        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>{e.comment}</div>
                      )}
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                        by {e.actorType === 'DOCTOR' ? 'the doctor' : 'a navigator'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
}
