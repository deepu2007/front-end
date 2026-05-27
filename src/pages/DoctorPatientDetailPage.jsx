import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AppShell } from '../components/Layout';
import {
  doctorPatientAPI,
  triageReportAPI,
  doctorActionItemAPI,
  doctorNoteAPI,
} from '../services/doctorApi';
import './DoctorPortal.css';

// ── Constants ─────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'overview',  label: 'Overview' },
  { id: 'triage',    label: 'Triage reports' },
  { id: 'actions',   label: 'Action plan' },
  { id: 'notes',     label: 'Notes' },
];

const PRIORITY_WINDOW_MAP = {
  P1: { label: 'This week',  cls: 'badge-red' },
  P2: { label: 'Next visit', cls: 'badge-amber' },
  P3: { label: '90 days',    cls: 'badge-blue' },
};

const TRIAGE_TYPE_COLORS = {
  BLOOD_TEST: '#b8843a',
  RADIOLOGY:  '#185fa5',
  OTHER:      '#1a7a4a',
};

const RISK_BADGE = {
  HIGH:     'badge-red',
  MODERATE: 'badge-amber',
  LOW:      'badge-green',
  UNKNOWN:  'badge-blue',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function initials(first = '', last = '') {
  return `${first[0] || ''}${last[0] || ''}`.toUpperCase();
}
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: '2-digit',
  });
}
function fmtDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Sub-components ────────────────────────────────────────────────────────────

/** Triage timeline — reads from triage_results via API */
function TriageTimeline({ reports }) {
  if (!reports.length) return <p className="dp-empty-sec">No triage reports yet.</p>;
  return (
    <div className="dp-timeline">
      {reports.map((r, idx) => {
        const dotColor = TRIAGE_TYPE_COLORS[r.triageType] || '#b8843a';
        const isLast   = idx === reports.length - 1;
        return (
          <div key={r.id} className="dp-tl-item">
            <div className="dp-tl-dot-col">
              <div className="dp-tl-dot"
                style={{ background: dotColor, boxShadow: `0 0 0 2px ${dotColor}` }} />
              {!isLast && <div className="dp-tl-line" />}
            </div>
            <div className="dp-tl-card">
              <div className="dp-tl-top">
                <span className="dp-tl-title">{r.triageType === 'BLOOD_TEST' ? 'Blood Test Triage' : r.triageType}</span>
                <span className="dp-tl-date">{fmtDate(r.createdAt)}</span>
              </div>
              {r.consensusRiskLevel && (
                <span className={`dp-badge ${RISK_BADGE[r.consensusRiskLevel] || 'badge-blue'}`}
                  style={{ marginBottom: 6, display: 'inline-flex' }}>
                  {r.consensusRiskLevel} risk
                  {r.consensusRiskScore != null && ` · ${r.consensusRiskScore}`}
                </span>
              )}
              {r.claudeKeyFindings && (
                <p className="dp-tl-body">{r.claudeKeyFindings}</p>
              )}
              {r.hasAcuteAlert && (
                <div className="dp-acute-alert">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                    <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                  </svg>
                  {r.acuteAlertDetail}
                </div>
              )}
              {r.claudeRecommendation && (
                <div className="dp-tl-section">
                  <div className="dp-tl-section-lbl">Claude recommendation</div>
                  <p className="dp-tl-body">{r.claudeRecommendation}</p>
                </div>
              )}
              {r.lifestyleRecommendation && (
                <div className="dp-tl-section">
                  <div className="dp-tl-section-lbl">Lifestyle</div>
                  <p className="dp-tl-body">{r.lifestyleRecommendation}</p>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Action plan tab — two distinct sections:
 *
 * Section 1: AI Action Plan (read-only, from triage_results.action_plan_json)
 *   Shown per triage report, collapsed after the first.
 *   Each item shows title, body, priority window, tags. No accept button yet.
 *
 * Section 2: Doctor's Action Plan (read/write, from doctor_action_items table)
 *   Doctor can add items, tick complete.
 */
function ActionPlanTab({ triageReports, doctorItems, onToggleItem, onAddItem }) {
  const [newDesc,     setNewDesc]     = useState('');
  const [newPriority, setNewPriority] = useState('ROUTINE');
  const [adding,      setAdding]      = useState(false);

  // Collect all AI action plan items across triage reports
  const allAiItems = triageReports.flatMap(r =>
    (r.actionPlan || []).map(item => ({
      ...item,
      _triageDate: r.createdAt,
      _triageId:   r.id,
    }))
  );

  const handleAdd = async () => {
    const trimmed = newDesc.trim();
    if (!trimmed) return;
    setAdding(true);
    await onAddItem({ description: trimmed, priority: newPriority });
    setNewDesc('');
    setNewPriority('ROUTINE');
    setAdding(false);
  };

  return (
    <div className="dp-tab-pane">

      {/* ── Section 1: AI Action Plan ──────────────────────────────── */}
      <div className="dp-action-section">
        <div className="dp-section-header">
          <div className="dp-section-dot dp-section-dot--ai" aria-hidden="true" />
          <h3 className="dp-section-title">Claude's action plan</h3>
          <span className="dp-section-sub">Generated by AI triage · read-only</span>
        </div>

        {allAiItems.length === 0 ? (
          <p className="dp-empty-sec">No AI action plan generated yet. Run a triage first.</p>
        ) : (
          <div className="dp-ai-items">
            {allAiItems.map((item, idx) => {
              const pw = PRIORITY_WINDOW_MAP[item.priority] || PRIORITY_WINDOW_MAP.P3;
              return (
                <div key={`${item._triageId}-${item.id}-${idx}`} className="dp-ai-item">
                  <div className="dp-ai-item-top">
                    <span className="dp-ai-item-title">{item.title}</span>
                    <span className={`dp-badge ${pw.cls}`}>{pw.label}</span>
                  </div>
                  <p className="dp-ai-item-body">{item.body}</p>
                  <div className="dp-ai-item-footer">
                    <span className="dp-ai-item-category">{item.category}</span>
                    {item.tags?.map(tag => (
                      <span key={tag} className="dp-tag">{tag}</span>
                    ))}
                    <span className="dp-ai-item-date">
                      Triage: {fmtDate(item._triageDate)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Section 2: Doctor's Action Plan ───────────────────────── */}
      <div className="dp-action-section">
        <div className="dp-section-header">
          <div className="dp-section-dot dp-section-dot--doctor" aria-hidden="true" />
          <h3 className="dp-section-title">Doctor's action plan</h3>
          <span className="dp-section-sub">
            {doctorItems.filter(i => !i.completed).length} pending
          </span>
        </div>

        {doctorItems.length === 0 ? (
          <p className="dp-empty-sec">No items yet. Add the first one below.</p>
        ) : (
          <div className="dp-doctor-items">
            {doctorItems.map(item => (
              <div key={item.id}
                className={`dp-doctor-item ${item.completed ? 'dp-doctor-item--done' : ''}`}>
                <button
                  className={`dp-check ${item.completed ? 'dp-check--done' : ''}`}
                  onClick={() => onToggleItem(item.id, !item.completed)}
                  aria-label={item.completed ? 'Mark incomplete' : 'Mark complete'}
                >
                  {item.completed && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none"
                      stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                </button>
                <div className="dp-doctor-item-body">
                  <div className={`dp-doctor-item-text ${item.completed ? 'dp-doctor-item-text--done' : ''}`}>
                    {item.description}
                  </div>
                  <div className="dp-doctor-item-meta">
                    <span className={`dp-badge ${
                      item.priority === 'URGENT' ? 'badge-red'
                      : item.priority === 'HIGH' ? 'badge-amber'
                      : item.completed ? 'badge-green'
                      : 'badge-blue'
                    }`}>
                      {item.completed ? 'Done'
                        : item.priority === 'URGENT' ? 'Urgent'
                        : item.priority === 'HIGH' ? 'This week'
                        : 'Routine'}
                    </span>
                    {item.dueDate && (
                      <span className="dp-due">Due {fmtDate(item.dueDate)}</span>
                    )}
                    {item.source === 'AI_ACCEPTED' && (
                      <span className="dp-ai-badge">From AI</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Add new item */}
        <div className="dp-add-item">
          <input
            className="dp-add-item-input"
            type="text"
            placeholder="Add an action item…"
            value={newDesc}
            onChange={e => setNewDesc(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAdd()}
          />
          <select
            className="dp-priority-select"
            value={newPriority}
            onChange={e => setNewPriority(e.target.value)}
            aria-label="Priority"
          >
            <option value="URGENT">Urgent</option>
            <option value="HIGH">This week</option>
            <option value="ROUTINE">Routine</option>
          </select>
          <button
            className="dp-btn dp-btn-primary dp-btn-sm"
            onClick={handleAdd}
            disabled={adding || !newDesc.trim()}
          >
            {adding ? '…' : 'Add'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Notes panel — chronological list + add-note form */
function NotesPanel({ notes, onAdd }) {
  const [text,   setText]   = useState('');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setSaving(true);
    await onAdd(trimmed);
    setText('');
    setSaving(false);
  };

  return (
    <div className="dp-tab-pane">
      <div className="dp-notes-list">
        {notes.length === 0 && (
          <p className="dp-empty-sec">No notes yet. Add the first one below.</p>
        )}
        {notes.map(n => (
          <div key={n.id} className="dp-note">
            <div className="dp-note-header">
              <span className="dp-note-author">{n.authorName}</span>
              <span className="dp-note-date">{fmtDateTime(n.createdAt)}</span>
            </div>
            <p className="dp-note-body">{n.content}</p>
          </div>
        ))}
      </div>
      <div className="dp-add-note">
        <textarea
          className="dp-add-note-ta"
          placeholder="Add a clinical note…"
          value={text}
          onChange={e => setText(e.target.value)}
          rows={3}
        />
        <div className="dp-add-note-footer">
          <span className="dp-add-note-hint">Visible to care team</span>
          <button
            className="dp-btn dp-btn-primary dp-btn-sm"
            onClick={handleSave}
            disabled={saving || !text.trim()}
          >
            {saving ? 'Saving…' : 'Save note'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DoctorPatientDetailPage() {
  const { patientId } = useParams();
  const navigate      = useNavigate();
  const { user }      = useAuth();
  const tabBarRef     = useRef(null);

  const [activeTab,     setActiveTab]     = useState('overview');
  const [patient,       setPatient]       = useState(null);
  const [triageReports, setTriageReports] = useState([]);
  const [doctorItems,   setDoctorItems]   = useState([]);
  const [notes,         setNotes]         = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [patRes, triRes, actRes, noteRes] = await Promise.all([
          doctorPatientAPI.getDetail(patientId, user?.email),
          triageReportAPI.listByPatient(patientId),
          doctorActionItemAPI.listByPatient(patientId),
          doctorNoteAPI.listByPatient(patientId),
        ]);
        setPatient(patRes.data);
        setTriageReports(triRes.data?.content || triRes.data || []);
        setDoctorItems(actRes.data?.content   || actRes.data || []);
        setNotes(noteRes.data?.content        || noteRes.data || []);
      } catch {
        setError('Could not load patient data. Please try again.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [patientId, user?.email]);

  // Scroll active tab into view on mobile
  useEffect(() => {
    const el = tabBarRef.current?.querySelector('.dp-tab--active');
    el?.scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' });
  }, [activeTab]);

  const handleToggleItem = useCallback(async (id, completed) => {
    // Optimistic update
    setDoctorItems(prev => prev.map(i => i.id === id ? { ...i, completed } : i));
    try {
      await doctorActionItemAPI.update(id, { completed });
    } catch {
      // Rollback on failure
      setDoctorItems(prev => prev.map(i => i.id === id ? { ...i, completed: !completed } : i));
    }
  }, []);

  const handleAddItem = useCallback(async ({ description, priority }) => {
    const res = await doctorActionItemAPI.create({
      patientId,
      doctorEmail: user?.email,
      description,
      priority,
    });
    setDoctorItems(prev => [res.data, ...prev]);
  }, [patientId, user?.id]);

  const handleAddNote = useCallback(async (content) => {
    const res = await doctorNoteAPI.create({
      patientId,
      doctorEmail: user?.email,
      content,
    });
    setNotes(prev => [res.data, ...prev]);
  }, [patientId, user?.email]);

  if (loading) return (
    <AppShell breadcrumbs={[{ label: 'My Patients', to: '/doctor/patients' }, { label: 'Patient' }]}>
      <div className="dp-detail-loading">
        <div className="dp-skel dp-skel--hero" />
        <div className="dp-skel dp-skel--tabs" />
        <div className="dp-skel dp-skel--body" />
      </div>
    </AppShell>
  );

  if (error || !patient) return (
    <AppShell breadcrumbs={[{ label: 'My Patients', to: '/doctor/patients' }, { label: 'Patient' }]}>
      <div className="dp-error-state">
        <p>{error || 'Patient not found.'}</p>
        <button className="dp-btn dp-btn-primary"
          onClick={() => navigate('/doctor/patients')}>Back to patients</button>
      </div>
    </AppShell>
  );

  const pendingActions = doctorItems.filter(i => !i.completed).length;

  return (
    <AppShell breadcrumbs={[
      { label: 'My Patients', to: '/doctor/patients' },
      { label: `${patient.firstName} ${patient.lastName}` }
    ]}>
    <div className="dp-detail-page">

      {/* Back row */}
      <div className="dp-back-row">
        <button className="dp-back-btn"
          onClick={() => navigate('/doctor/patients')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none"
            stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
          My Patients
        </button>
        <span className="dp-back-id">PRV-{patient.shortId}</span>
      </div>

      {/* Hero */}
      <div className="dp-hero">
        <div className="dp-hero-row">
          <div className="dp-hero-avatar" aria-hidden="true">
            {initials(patient.firstName, patient.lastName)}
          </div>
          <div className="dp-hero-info">
            <h2 className="dp-hero-name">{patient.firstName} {patient.lastName}</h2>
            <div className="dp-hero-meta">
              {patient.age    && <span>{patient.age} yrs</span>}
              {patient.gender && <span>{patient.gender}</span>}
              {patient.phone  && <span>{patient.phone}</span>}
            </div>
          </div>
        </div>
        <div className="dp-hero-badges">
          {patient.triagePriority === 'HIGH' && (
            <span className="dp-badge badge-red">High priority</span>)}
          {patient.primaryCondition && (
            <span className="dp-badge badge-amber">{patient.primaryCondition}</span>)}
          {patient.visitCount != null && (
            <span className="dp-badge badge-blue">{patient.visitCount} visits</span>)}
        </div>
        <div className="dp-hero-actions">
          <button className="dp-btn dp-btn-gold"
            onClick={() => navigate('/appointments/book', {
              state: { patientId, patientName: `${patient.firstName} ${patient.lastName}` }
            })}>
            Book appointment
          </button>
          <button className="dp-btn dp-btn-ghost">Chat</button>
        </div>
      </div>

      {/* Tabs */}
      <div className="dp-tab-bar" ref={tabBarRef} role="tablist">
        {TABS.map(t => (
          <button key={t.id} role="tab"
            aria-selected={activeTab === t.id}
            className={`dp-tab ${activeTab === t.id ? 'dp-tab--active' : ''}`}
            onClick={() => setActiveTab(t.id)}>
            {t.label}
            {t.id === 'actions' && pendingActions > 0 && (
              <span className="dp-tab-badge">{pendingActions}</span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="dp-detail-content" role="tabpanel">

        {/* OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="dp-tab-pane">
            <section>
              <h3 className="dp-section-lbl">Recent triage</h3>
              <TriageTimeline reports={triageReports.slice(0, 2)} />
            </section>
            <section>
              <h3 className="dp-section-lbl">Upcoming</h3>
              {patient.upcomingAppointment ? (
                <div className="dp-upcoming">
                  <div className="dp-upcoming-icon">📅</div>
                  <div>
                    <div className="dp-upcoming-title">{patient.upcomingAppointment.type}</div>
                    <div className="dp-upcoming-date">
                      {fmtDateTime(patient.upcomingAppointment.scheduledAt)}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="dp-empty-sec">No upcoming appointments.</p>
              )}
            </section>
          </div>
        )}

        {/* TRIAGE REPORTS */}
        {activeTab === 'triage' && (
          <div className="dp-tab-pane">
            <TriageTimeline reports={triageReports} />
          </div>
        )}

        {/* ACTION PLAN — two sections */}
        {activeTab === 'actions' && (
          <ActionPlanTab
            triageReports={triageReports}
            doctorItems={doctorItems}
            onToggleItem={handleToggleItem}
            onAddItem={handleAddItem}
          />
        )}

        {/* NOTES */}
        {activeTab === 'notes' && (
          <NotesPanel notes={notes} onAdd={handleAddNote} />
        )}
      </div>
    </div>
    </AppShell>
  );
}
