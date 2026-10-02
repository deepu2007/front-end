// src/components/ReportReviewCard.jsx
//
// "AI reports to review" — shared by the doctor home and the navigator
// dashboard. Each pending report shows what the AI found and what it suggests
// doing; the reviewer ticks the suggestions worth acting on (they become
// care-plan items) and either agrees with the AI or adjusts it with a note.
// A doctor and a navigator review the same report independently.
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { reportReviewAPI } from '../services/reportReviewApi';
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
  const { items, setItems, loading, failed } = usePendingReviews();
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState('');
  const patientPath = id => (user?.role === 'DOCTOR' ? `/doctor/patients/${id}` : `/patients/${id}`);

  function done(item, actionCount) {
    setItems(prev => prev.filter(i => i.triageResultId !== item.triageResultId));
    setOpenId(null);
    setNotice(`Review recorded for ${item.patientName}${actionCount ? ` · ${actionCount} action${actionCount === 1 ? '' : 's'} added to the care plan` : ''}.`);
  }

  if (!loading && !failed && items.length === 0 && !notice) return null;

  return (
    <div className="card fade-in-up" id="report-reviews" style={{ marginBottom: 24 }}>
      <div className="card-title">
        AI reports to review {items.length > 0 && <span className="badge badge-moderate">{items.length}</span>}
      </div>
      {notice && <div className="alert alert-success">{notice}</div>}
      {failed && <div className="alert alert-error">Couldn't load reports to review.</div>}
      {loading ? <div className="skeleton skeleton--row" /> : (
        <div className="card-list">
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
      )}
    </div>
  );
}
