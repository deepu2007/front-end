// src/components/ReportReviewCard.jsx
//
// "AI Actions to Review" — shared by the doctor home and the navigator
// dashboard. Each pending report shows what the AI found and what it suggests
// doing; the reviewer ticks the suggestions worth acting on (they become
// care-plan items) and either agrees with the AI or adjusts it with a note.
// A doctor and a navigator review the same report independently.
//
// Three tabs: "To review" (the queue), "Reviewed" (what this reviewer already
// decided, so an Agree doesn't just make the report vanish) and, for doctors
// only, "Recommendations" — the AI lifestyle points that reach the patient's
// Lifestyle tab once accepted. Those can also be approved on the health record;
// both places call the same accept/reject endpoints.
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { reportReviewAPI } from '../services/reportReviewApi';
import { doctorLifestyleItemAPI } from '../services/doctorApi';
import { useAuth } from '../context/AuthContext';
import Icon from './Icon';

const RISK_BADGE = { HIGH: 'badge-critical', CRITICAL: 'badge-critical', MODERATE: 'badge-moderate', LOW: 'badge-low' };
const URGENCY_COPY = { IMMEDIATE: 'Doctor attention: immediately', THIS_WEEK: 'Doctor attention: this week' };

const fmtDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export function usePendingReviews() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await reportReviewAPI.pending();
      setItems(Array.isArray(res.data) ? res.data : []);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  return { items, setItems, loading, failed, reload: load };
}

// Past reviews and (doctors only) the lifestyle-point queue. Failures here only
// blank their own tab; the main "To review" queue never depends on them.
function useReviewHistory() {
  const [reviewed, setReviewed] = useState([]);
  const load = useCallback(async () => {
    try {
      const res = await reportReviewAPI.reviewed();
      setReviewed(Array.isArray(res.data) ? res.data : []);
    } catch { /* leave the list as it was */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  return { reviewed, reloadReviewed: load };
}

function useLifestyleQueue(enabled) {
  const [queue, setQueue] = useState({ pending: [], reviewed: [] });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    reportReviewAPI.lifestyle()
      .then(res => setQueue({
        pending: Array.isArray(res.data?.pending) ? res.data.pending : [],
        reviewed: Array.isArray(res.data?.reviewed) ? res.data.reviewed : [],
      }))
      .catch(() => setFailed(true));
  }, [enabled]);
  return { queue, setQueue, failed };
}

function ReviewedList({ items, onOpen }) {
  if (items.length === 0) {
    return <div className="card-row-meta">Reports you review will be listed here.</div>;
  }
  return (
    <div className="card-list">
      {items.map(r => {
        const level = (r.riskLevel || '').toUpperCase();
        return (
          <div key={r.reviewId}>
            <button type="button" className="card-row" onClick={() => onOpen(r.patientId)}>
              <div className="card-row-body">
                <div className="card-row-title">{r.patientName}</div>
                <div className="card-row-meta">
                  Reviewed {fmtDate(r.reviewedAt)} · drawn {fmtDate(r.drawDate)} ·{' '}
                  {r.acceptedActionCount
                    ? `${r.acceptedActionCount} action${r.acceptedActionCount === 1 ? '' : 's'} added to the care plan`
                    : 'no actions added'}
                </div>
              </div>
              <span className={`badge ${r.outcome === 'ADJUSTED' ? 'badge-moderate' : 'badge-low'}`}>
                {r.outcome === 'ADJUSTED' ? 'Adjusted' : 'Agreed'}
              </span>
              {level && (
                <span className={`badge ${RISK_BADGE[level] || 'badge-unknown'}`}>
                  {level}{r.riskScore != null ? ` · ${r.riskScore}` : ''}
                </span>
              )}
            </button>
            {r.note && <div className="card-row-meta">Your note: {r.note}</div>}
            {(r.actions || []).length > 0 && (
              <div className="card-list">
                {r.actions.map(a => (
                  <div key={a.id} className="card-row" style={{ alignItems: 'flex-start', gap: 10 }}>
                    <div className="card-row-body">
                      <div className="card-row-title">{a.title} {a.priority && <span className="badge badge-unknown">{a.priority}</span>}</div>
                      <div className="card-row-meta">{[a.detail, a.timeframe].filter(Boolean).join(' · ')}</div>
                    </div>
                    {a.approved != null && (
                      <span className={`badge ${a.approved ? 'badge-low' : 'badge-unknown'}`}>
                        {a.approved ? 'Approved' : 'Not added'}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function PointRow({ point, busy, onAccept, onReject }) {
  return (
    <div className="card-row" style={{ alignItems: 'flex-start', gap: 10 }}>
      <div className="card-row-body">
        <div className="card-row-title">{point.habitChange}</div>
        <div className="card-row-meta">
          {[point.domain, point.timeWindow, point.drawDate && `Report ${fmtDate(point.drawDate)}`].filter(Boolean).join(' · ')}
        </div>
        {point.rationale && <div className="card-row-meta">{point.rationale}</div>}
      </div>
      {onAccept ? (
        <div className="toolbar">
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => onAccept(point)}>Accept</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onReject(point)}>Reject</button>
        </div>
      ) : (
        <span className={`badge ${point.status === 'ACCEPTED' ? 'badge-low' : 'badge-unknown'}`}>
          {point.status === 'ACCEPTED' ? 'Accepted' : 'Rejected'}
        </span>
      )}
    </div>
  );
}

function RecommendationsTab({ queue, setQueue, failed, doctorEmail }) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  async function decide(point, accept) {
    setBusyId(point.id); setError('');
    try {
      const res = accept
        ? await doctorLifestyleItemAPI.accept(point.id, doctorEmail)
        : await doctorLifestyleItemAPI.reject(point.id, doctorEmail);
      const decided = { ...point, status: res.data?.status || (accept ? 'ACCEPTED' : 'REJECTED'), reviewedAt: res.data?.reviewedAt || new Date().toISOString() };
      setQueue(q => ({
        pending: q.pending.filter(i => i.id !== point.id),
        reviewed: [decided, ...q.reviewed],
      }));
    } catch (e) {
      setError(e?.response?.status === 409
        ? 'This recommendation was already reviewed.'
        : "Couldn't save that decision — please try again.");
    } finally {
      setBusyId(null);
    }
  }

  // Group the pending points by patient so a doctor can work one patient at a time.
  // Newest report first (the server orders them too; undated points go last).
  const newestFirst = (a, b) => (b.drawDate ? Date.parse(b.drawDate) : -Infinity) - (a.drawDate ? Date.parse(a.drawDate) : -Infinity);
  const byPatient = [];
  [...queue.pending].sort((a, b) => newestFirst(a, b) || 0).forEach(p => {
    let group = byPatient.find(g => g.patientId === p.patientId);
    if (!group) { group = { patientId: p.patientId, name: p.patientName, points: [] }; byPatient.push(group); }
    group.points.push(p);
  });

  return (
    <div>
      <div className="card-row-meta" style={{ marginBottom: 10 }}>
        Accepted recommendations appear in the patient's Lifestyle tab (and as care-plan items). You can also
        review them on the patient's health record.
      </div>
      {failed && <div className="alert alert-error">Couldn't load recommendations.</div>}
      {error && <div className="alert alert-error">{error}</div>}
      {!failed && byPatient.length === 0 && <div className="card-row-meta">No recommendations waiting for review.</div>}
      {byPatient.map(g => (
        <div key={g.patientId} style={{ marginBottom: 12 }}>
          <div className="field-label">{g.name}</div>
          <div className="card-list">
            {g.points.map(p => (
              <PointRow key={p.id} point={p} busy={busyId === p.id}
                onAccept={pt => decide(pt, true)} onReject={pt => decide(pt, false)} />
            ))}
          </div>
        </div>
      ))}
      {queue.reviewed.length > 0 && (
        <>
          <div className="field-label" style={{ marginTop: 14 }}>Reviewed by you</div>
          <div className="card-list">
            {queue.reviewed.map(p => (
              <div key={p.id}>
                <div className="card-row-meta">{p.patientName} · {fmtDate(p.reviewedAt)}</div>
                <PointRow point={p} />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ReviewPanel({ item, onDone }) {
  const [accepted, setAccepted] = useState([]);
  const [adjusting, setAdjusting] = useState(false);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const toggle = id => setAccepted(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  async function submit(outcome) {
    if (outcome === 'ADJUSTED' && !note.trim()) { setError('Add a note saying what you would change.'); return; }
    setSaving(true); setError('');
    try {
      const res = await reportReviewAPI.submit(item.triageResultId, {
        outcome, note: outcome === 'ADJUSTED' ? note.trim() : null, acceptedActionIds: accepted,
      });
      onDone(item, res.data?.acceptedActionCount ?? accepted.length);
    } catch (e) {
      setError(e?.response?.status === 409
        ? 'This report was already reviewed by you.'
        : "Couldn't save the review — please try again.");
      setSaving(false);
    }
  }

  return (
    <div style={{ padding: '12px 4px 4px' }}>
      <div className="badge badge-unknown" style={{ marginBottom: 10 }}>
        <Icon name="bolt" size={12} /> AI-generated — review before acting
      </div>
      {item.hasAcuteAlert && (
        <div className="alert alert-error">{item.acuteAlertDetail || 'Acute alert on this report.'}</div>
      )}
      {item.highlightedMarkers?.length > 0 && (
        <div className="toolbar" style={{ marginBottom: 10 }}>
          <span className="field-label">Doctor flagged</span>
          {item.highlightedMarkers.map(m => (
            <span key={m.markerName} className="badge badge-moderate">{m.markerName}</span>
          ))}
        </div>
      )}
      {item.keyFindings && (<><div className="field-label">What the AI found</div><div className="field-text">{item.keyFindings}</div></>)}
      {item.recommendation && (<><div className="field-label" style={{ marginTop: 10 }}>AI recommendation</div><div className="field-text">{item.recommendation}</div></>)}
      {URGENCY_COPY[item.doctorUrgency] && <div className="card-row-meta" style={{ marginTop: 6 }}>{URGENCY_COPY[item.doctorUrgency]}</div>}

      <div className="field-label" style={{ marginTop: 14 }}>
        Suggested actions {item.suggestedActions?.length ? '— tick the ones to add to the care plan' : ''}
      </div>
      {(item.suggestedActions || []).length === 0 && <div className="field-text">The AI suggested no specific actions.</div>}
      {(item.suggestedActions || []).map(a => (
        <label key={a.id} className="card-row" style={{ cursor: 'pointer', alignItems: 'flex-start', gap: 10 }}>
          <input type="checkbox" checked={accepted.includes(a.id)} onChange={() => toggle(a.id)} style={{ marginTop: 3 }} />
          <div className="card-row-body">
            <div className="card-row-title">{a.title} <span className="badge badge-unknown">{a.priority}</span></div>
            <div className="card-row-meta">{[a.detail, a.timeframe].filter(Boolean).join(' · ')}</div>
          </div>
        </label>
      ))}

      {adjusting && (
        <div style={{ marginTop: 10 }}>
          <label className="form-label" htmlFor={`adj-${item.triageResultId}`}>What would you change?</label>
          <textarea id={`adj-${item.triageResultId}`} className="form-textarea" value={note} maxLength={1000}
            onChange={e => setNote(e.target.value)} placeholder="e.g. Risk is lower than stated; repeat in 6 weeks instead." />
        </div>
      )}
      {error && <div className="alert alert-error" style={{ marginTop: 10 }}>{error}</div>}

      <div className="toolbar" style={{ marginTop: 12 }}>
        {adjusting ? (
          <>
            <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => submit('ADJUSTED')}>Submit adjustment</button>
            <button className="btn btn-ghost btn-sm" disabled={saving} onClick={() => { setAdjusting(false); setError(''); }}>Cancel</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary btn-sm" disabled={saving} onClick={() => submit('AGREED')}>
              Agree{accepted.length ? ` & add ${accepted.length} action${accepted.length === 1 ? '' : 's'}` : ''}
            </button>
            <button className="btn btn-secondary btn-sm" disabled={saving} onClick={() => setAdjusting(true)}>Adjust…</button>
          </>
        )}
      </div>
    </div>
  );
}

export default function ReportReviewCard({ limit = 5 }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isDoctor = user?.role === 'DOCTOR';
  const { items, setItems, loading, failed } = usePendingReviews();
  const { reviewed, reloadReviewed } = useReviewHistory();
  const { queue, setQueue, failed: lifestyleFailed } = useLifestyleQueue(isDoctor);
  const [tab, setTab] = useState('review'); // review | reviewed | recs
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState('');
  const patientPath = id => (isDoctor ? `/doctor/patients/${id}` : `/patients/${id}`);

  function done(item, actionCount) {
    setItems(prev => prev.filter(i => i.triageResultId !== item.triageResultId));
    setOpenId(null);
    reloadReviewed();
    setNotice(`Review recorded for ${item.patientName}${actionCount ? ` · ${actionCount} action${actionCount === 1 ? '' : 's'} added to the care plan` : ''}. It is now under Reviewed.`);
  }

  const nothingToShow = !loading && !failed && items.length === 0 && reviewed.length === 0
    && queue.pending.length === 0 && queue.reviewed.length === 0 && !notice;
  if (nothingToShow) return null;

  const tabs = [
    { key: 'review', label: 'To review', count: items.length },
    { key: 'reviewed', label: 'Reviewed', count: null },
    ...(isDoctor ? [{ key: 'recs', label: 'Recommendations', count: queue.pending.length }] : []),
  ];

  return (
    <div className="card fade-in-up" id="report-reviews" style={{ marginBottom: 24 }}>
      <div className="card-title">
        AI Actions to Review {items.length > 0 && <span className="badge badge-moderate">{items.length}</span>}
      </div>
      <div className="tabs-bar" role="tablist">
        {tabs.map(t => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key}
            className={`tab-btn${tab === t.key ? ' active' : ''}`} onClick={() => setTab(t.key)}>
            {t.label}{t.count ? ` (${t.count})` : ''}
          </button>
        ))}
      </div>
      {notice && <div className="alert alert-success">{notice}</div>}
      {failed && <div className="alert alert-error">Couldn't load reports to review.</div>}

      {tab === 'reviewed' && <ReviewedList items={reviewed} onOpen={id => navigate(patientPath(id))} />}

      {tab === 'recs' && isDoctor && (
        <RecommendationsTab queue={queue} setQueue={setQueue} failed={lifestyleFailed} doctorEmail={user?.email} />
      )}

      {tab === 'review' && (loading ? <div className="skeleton skeleton--row" /> : (
        <div className="card-list">
          {items.length === 0 && !failed && <div className="card-row-meta">Nothing waiting for review.</div>}
          {items.slice(0, limit).map(item => {
            const level = (item.riskLevel || '').toUpperCase();
            const open = openId === item.triageResultId;
            return (
              <div key={item.triageResultId}>
                <button type="button" className="card-row" aria-expanded={open}
                  onClick={() => setOpenId(open ? null : item.triageResultId)}>
                  <div className="card-row-body">
                    <div className="card-row-title">{item.patientName}</div>
                    <div className="card-row-meta">
                      {item.labPartnerImport ? 'Lab partner report' : 'Report'} · drawn {fmtDate(item.drawDate)}
                      {item.hasAcuteAlert ? ' · acute alert' : ''}
                      {item.suggestedActions?.length ? ` · ${item.suggestedActions.length} suggested action${item.suggestedActions.length === 1 ? '' : 's'}` : ''}
                    </div>
                  </div>
                  <span className={`badge ${RISK_BADGE[level] || 'badge-unknown'}`}>
                    {level || 'UNKNOWN'}{item.riskScore != null ? ` · ${item.riskScore}` : ''}
                  </span>
                  <span aria-hidden="true">{open ? '▾' : '→'}</span>
                </button>
                {open && (
                  <>
                    <ReviewPanel item={item} onDone={done} />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(patientPath(item.patientId))}>
                      Open patient →
                    </button>
                  </>
                )}
              </div>
            );
          })}
          {items.length > limit && <div className="card-row-meta">+{items.length - limit} more waiting</div>}
        </div>
      ))}
    </div>
  );
}
