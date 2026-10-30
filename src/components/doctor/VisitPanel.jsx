// src/components/doctor/VisitPanel.jsx
//
// The "run the visit" half of the doctor's appointment page: a pre-visit
// briefing (where the patient stands now), what was left open last time,
// notes for this visit, and closing the visit out (complete / no-show /
// queue a follow-up).
//
// Status changes go through doctorAppointmentAPI.updateStatus — the guarded,
// doctor-only endpoint — never the generic /appointments/{id}/status one,
// which has no ownership check. Notes and follow-ups reuse the existing
// clinical-note and action-item endpoints, so they show up on the patient
// page like any other note or item.

import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  triageReportAPI,
  doctorActionItemAPI,
  doctorNoteAPI,
  doctorAppointmentAPI,
} from '../../services/doctorApi';

const LEVEL_BADGE = {
  CRITICAL: 'badge-critical', HIGH: 'badge-critical',
  MODERATE: 'badge-moderate', LOW: 'badge-low',
};

const FOLLOW_UP_WEEKS = [2, 4, 8, 12];

const unwrap = res => res?.data?.content || res?.data || [];

// claudeKeyFindings is free text on some reports and a JSON list on others.
function findingsText(raw) {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map(f => (typeof f === 'string' ? f : f?.text || f?.finding || '')).filter(Boolean).join(' · ');
    }
  } catch { /* plain text */ }
  return String(raw);
}

const clip = (s, n = 320) => (s.length > n ? `${s.slice(0, n).trimEnd()}…` : s);

const fmtDate = v => (v
  ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  : '—');

// `compact` is set when ConsultationPanel is on the page: it owns the private
// notes and the follow-up, so only the briefing, open items and the
// complete / no-show buttons remain here.
export default function VisitPanel({ appointment, patientId, onStatusChange, compact = false }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [reports, setReports] = useState([]);
  const [items,   setItems]   = useState([]);
  const [notes,   setNotes]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft,   setDraft]   = useState('');
  const [saving,  setSaving]  = useState(false);
  const [weeks,   setWeeks]   = useState(4);
  const [busy,    setBusy]    = useState(false);

  const visitTag = `Visit ${fmtDate(appointment.appointmentDate)}`;

  useEffect(() => {
    if (!patientId) return undefined;
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [tri, act, nt] = await Promise.allSettled([
        triageReportAPI.listByPatient(patientId),
        doctorActionItemAPI.listByPatient(patientId),
        doctorNoteAPI.listByPatient(patientId),
      ]);
      if (cancelled) return;
      setReports(tri.status === 'fulfilled' ? unwrap(tri.value) : []);
      setItems(act.status === 'fulfilled' ? unwrap(act.value) : []);
      setNotes(nt.status === 'fulfilled' ? unwrap(nt.value) : []);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [patientId]);

  const latest = reports[0];
  const previous = reports[1];
  const delta = latest?.consensusRiskScore != null && previous?.consensusRiskScore != null
    ? latest.consensusRiskScore - previous.consensusRiskScore : null;
  const level = (latest?.consensusRiskLevel || '').toUpperCase();
  const findings = clip(findingsText(latest?.claudeKeyFindings));
  const openItems = items.filter(i => !i.completed);
  const visitNotes = notes.filter(n => (n.content || '').startsWith(`${visitTag}:`));

  const closed = appointment.status === 'COMPLETED' || appointment.status === 'NO_SHOW'
    || appointment.status === 'CANCELLED';

  const toggleItem = useCallback(async (item) => {
    try {
      const res = await doctorActionItemAPI.update(item.id, { completed: !item.completed });
      setItems(prev => prev.map(i => (i.id === item.id ? (res.data || { ...i, completed: !i.completed }) : i)));
    } catch {
      toast.error("Couldn't update that item — please try again");
    }
  }, [toast]);

  const saveNote = async () => {
    const text = draft.trim();
    if (!text) return;
    setSaving(true);
    try {
      const res = await doctorNoteAPI.create({
        patientId, doctorEmail: user?.email, content: `${visitTag}: ${text}`,
      });
      setNotes(prev => [res.data, ...prev]);
      setDraft('');
      toast.success('Visit note saved');
    } catch {
      toast.error("Couldn't save the note — please try again");
    } finally {
      setSaving(false);
    }
  };

  const closeVisit = async (status) => {
    setBusy(true);
    try {
      await doctorAppointmentAPI.updateStatus(appointment.id, status);
      onStatusChange(status);
      toast.success(status === 'COMPLETED' ? 'Visit marked complete' : 'Marked as no-show');
    } catch (err) {
      toast.error(err?.response?.status === 403
        ? 'You can only close out your own appointments'
        : "Couldn't update the visit — please try again");
    } finally {
      setBusy(false);
    }
  };

  const queueFollowUp = async () => {
    setBusy(true);
    try {
      const due = new Date();
      due.setDate(due.getDate() + weeks * 7);
      const res = await doctorActionItemAPI.create({
        patientId,
        doctorEmail: user?.email,
        description: `Book follow-up appointment (in ${weeks} weeks)`,
        priority: 'MEDIUM',
        dueDate: due.toISOString().slice(0, 10),
      });
      setItems(prev => [res.data, ...prev]);
      toast.success(`Follow-up added to the checklist for ${fmtDate(due)}`);
    } catch {
      toast.error("Couldn't add the follow-up — please try again");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="card fade-in-up delay-2">
        <div className="card-title">Before the visit</div>
        {loading ? <div className="skeleton skeleton--row" /> : !latest ? (
          <div className="field-text">No triage report yet — nothing to brief on.</div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
              <span className="stat-value" style={{ fontSize: 28 }}>{latest.consensusRiskScore ?? '—'}</span>
              {level && <span className={`badge ${LEVEL_BADGE[level] || 'badge-unknown'}`}>{level}</span>}
              <span className="card-row-meta">
                Report {fmtDate(latest.drawDate || latest.createdAt)}
                {delta != null && (delta === 0 ? ' · no change since previous'
                  : ` · ${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)} since previous`)}
              </span>
            </div>
            {findings && (
              <div className="field-group">
                <div className="field-label">Key findings</div>
                <div className="field-text">{findings}</div>
              </div>
            )}
            {latest.claudeRecommendation && (
              <div className="field-group">
                <div className="field-label">Recommendation</div>
                <div className="field-text">{clip(String(latest.claudeRecommendation))}</div>
              </div>
            )}
          </>
        )}
        <button className="btn btn-secondary btn-sm"
          onClick={() => navigate(`/doctor/patients/${patientId}`)}>
          Open full record →
        </button>
      </div>

      <div className="card fade-in-up delay-3">
        <div className="card-title">Still open from before ({openItems.length})</div>
        {loading ? <div className="skeleton skeleton--row" /> : openItems.length === 0 ? (
          <div className="field-text">Nothing outstanding.</div>
        ) : (
          <div className="card-list">
            {openItems.map(i => (
              <label key={i.id} className="card-row" style={{ cursor: 'pointer' }}>
                <input type="checkbox" checked={!!i.completed} onChange={() => toggleItem(i)}
                  aria-label={`Mark done: ${i.description}`} />
                <div className="card-row-body">
                  <div className="card-row-title">{i.description}</div>
                  <div className="card-row-meta">
                    {i.priority || 'ROUTINE'}{i.dueDate ? ` · due ${fmtDate(i.dueDate)}` : ''}
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}
      </div>

      {!compact && (
      <div className="card fade-in-up delay-4">
        <div className="card-title">Notes for this visit</div>
        {visitNotes.map(n => (
          <div key={n.id} className="field-group">
            <div className="field-text">{n.content.slice(visitTag.length + 1).trim()}</div>
            <div className="card-row-meta">{n.authorName} · {fmtDate(n.createdAt)}</div>
          </div>
        ))}
        <div className="field-group">
          <label className="form-label" htmlFor="visit-note">Add a note</label>
          <textarea id="visit-note" className="form-textarea" value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder="What was discussed, decided or observed…" />
        </div>
        <button className="btn btn-primary btn-sm" disabled={saving || !draft.trim()} onClick={saveNote}>
          {saving ? 'Saving…' : 'Save note'}
        </button>
      </div>
      )}

      <div className="card fade-in-up delay-4">
        <div className="card-title">{compact ? 'Close without a summary' : 'After the visit'}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {!closed ? (
            <>
              <button className="btn btn-primary btn-sm" disabled={busy}
                onClick={() => closeVisit('COMPLETED')}>Mark complete</button>
              <button className="btn btn-secondary btn-sm" disabled={busy}
                onClick={() => closeVisit('NO_SHOW')}>Patient didn't show</button>
            </>
          ) : (
            <span className="field-text">This visit is {appointment.status.replace('_', ' ').toLowerCase()}.</span>
          )}
        </div>
        {!compact && (
        <div className="field-group" style={{ marginTop: 16 }}>
          <label className="form-label" htmlFor="follow-up-weeks">Follow-up</label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <select id="follow-up-weeks" className="form-input" style={{ width: 'auto' }}
              value={weeks} onChange={e => setWeeks(Number(e.target.value))}>
              {FOLLOW_UP_WEEKS.map(w => <option key={w} value={w}>In {w} weeks</option>)}
            </select>
            <button className="btn btn-secondary btn-sm" disabled={busy} onClick={queueFollowUp}>
              Add follow-up to checklist
            </button>
          </div>
          <div className="card-row-meta" style={{ marginTop: 6 }}>
            Adds a dated item for the care team to book — it doesn't create the appointment itself.
          </div>
        </div>
        )}
      </div>
    </>
  );
}
