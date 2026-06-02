// src/components/doctor/DoctorTriageView.jsx
//
// Inline triage report viewer for the doctor portal.
// 8 sub-tabs: Overview · All Markers · Disease Risk · Trajectory ·
//             Convergence · Action Plan · Lifestyle · Notes
//
// Action Plan: AI items + doctor's own prescription in the same tab,
// separated by a clear visual divider.
// Notes: doctor clinical notes, add/view inline.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  OverviewTab, MarkersTab, RiskTab, TrajectoryTab,
  ConvergenceTab, ActionPlanTab, LifestyleTab,
  injectCss, buildMarkers, buildPrintHtml, parseJson, parseList,
  rl, fmtDate,
} from '../healthrecords/TriageReportModal';
import EmptyState from '../EmptyState';

// ── Adapter: TriageReportDto → TriageReportModal prop shapes ──────────────────

const adaptReport = (report) => ({
  id:                      report.id,
  consensusRiskLevel:      report.consensusRiskLevel,
  consensusRiskScore:      report.consensusRiskScore,
  claudeRiskScore:         report.claudeRiskScore,
  rfRiskScore:             report.rfRiskScore,
  claudeKeyFindings:       report.claudeKeyFindings,
  claudeRecommendation:    report.claudeRecommendation,
  claudeMissingMarkers:    report.claudeMissingMarkers,
  claudeRawResponse:       report.claudeRawResponse,
  lifestyleRecommendation: report.lifestyleRecommendation,
  hasAcuteAlert:           report.hasAcuteAlert,
  acuteAlertDetail:        report.acuteAlertDetail,
  actionPlanJson:          report.actionPlan ? JSON.stringify(report.actionPlan) : null,
  actionPlanCheckedJson:   null,
  createdAt:               report.createdAt,
  rfRiskLevel:             report.consensusRiskLevel,
  rfConfidence:            null,
  rfTreesUsed:             null,
  rfTotalTrees:            null,
  rfFeatureFlags:          null,
  rfMissingKeys:           null,
});

const adaptPatient = (patient) => ({
  id:        patient?.id,
  firstName: patient?.firstName,
  lastName:  patient?.lastName,
  age:       patient?.age,
  gender:    patient?.gender,
  bloodType: null,
  phone:     patient?.phone,
});

// ── Report header ─────────────────────────────────────────────────────────────

function ReportHeader({ report, patient, onDownload }) {
  const score    = report.consensusRiskScore ?? 0;
  const rs       = 7, ringSize = 72;
  const r2       = (ringSize - rs) / 2;
  const C2       = 2 * Math.PI * r2;
  const offset   = C2 * (1 - score / 100);
  const rColor   = score >= 70 ? 'var(--rpt-bad)' : score >= 40 ? 'var(--rpt-warn)' : 'var(--rpt-good)';
  const reportId = `PRV-${String(patient?.id || '').replace(/-/g, '').slice(0, 8).toUpperCase()}-${new Date(report.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;

  // Data freshness — warn if triage is older than 90 days
  const ageMs    = Date.now() - new Date(report.createdAt || 0).getTime();
  const ageDays  = Math.floor(ageMs / (1000 * 60 * 60 * 24));
  const isStale  = ageDays > 90;
  const ageLabel = ageDays === 0 ? 'Today'
    : ageDays === 1 ? 'Yesterday'
    : ageDays < 30  ? `${ageDays} days ago`
    : ageDays < 365 ? `${Math.floor(ageDays / 30)} months ago`
    : `${Math.floor(ageDays / 365)} year${Math.floor(ageDays / 365) > 1 ? 's' : ''} ago`;

  return (
    <div style={{
      background:'var(--rpt-surface)', border:'1px solid var(--rpt-line)',
      borderRadius:14, padding:'16px 22px',
      display:'grid', gridTemplateColumns:'auto 1fr auto',
      gap:20, alignItems:'center', marginBottom:20,
    }}>
      <div style={{ display:'flex', alignItems:'center', gap:12 }}>
        <svg width={ringSize} height={ringSize}>
          <circle cx={ringSize/2} cy={ringSize/2} r={r2} fill="none" stroke="var(--rpt-line)" strokeWidth={rs}/>
          <circle cx={ringSize/2} cy={ringSize/2} r={r2} fill="none" stroke={rColor} strokeWidth={rs}
            strokeDasharray={C2} strokeDashoffset={offset} strokeLinecap="round"
            transform={`rotate(-90 ${ringSize/2} ${ringSize/2})`}/>
        </svg>
        <div>
          <div style={{ fontFamily:'var(--rpt-ff)', fontWeight:500, fontSize:30, lineHeight:1, color:'var(--rpt-navy)' }}>
            {score}<sup style={{ fontSize:11, color:'var(--rpt-ink-4)' }}>/100</sup>
          </div>
          <div style={{ fontSize:9, textTransform:'uppercase', letterSpacing:'.14em', color:'var(--rpt-ink-4)', marginTop:3 }}>Risk Score</div>
          <div style={{ fontSize:11, fontWeight:600, marginTop:2, color:rColor }}>
            {String(report.consensusRiskLevel || '—').toUpperCase()}
          </div>
        </div>
      </div>

      <div style={{ fontSize:12, color:'var(--rpt-ink-3)', display:'flex', flexDirection:'column', gap:4 }}>
        <div style={{ fontSize:11 }}>
          Report <strong style={{ color:'var(--rpt-navy)' }}>{reportId}</strong>
        </div>
        {/* Freshness indicator — shows age and stale warning */}
        <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap' }}>
          <span>Generated <strong>{fmtDate(report.createdAt)}</strong></span>
          <span style={{
            fontSize: 11, padding: '1px 7px', borderRadius: 99,
            background: isStale ? 'var(--rpt-warn-tint)' : 'var(--rpt-good-tint)',
            color: isStale ? 'var(--rpt-gold-deep, #8a6020)' : 'var(--rpt-good)',
            fontWeight: 500,
          }}>
            {ageLabel}
          </span>
        </div>
        {/* Stale warning — shown when >90 days old */}
        {isStale && (
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            fontSize: 11, color: 'var(--rpt-gold-deep, #8a6020)',
            background: 'var(--rpt-warn-tint)', padding: '3px 8px',
            borderRadius: 6, fontWeight: 500, marginTop: 2,
          }}
            role="alert"
            aria-live="polite"
          >
            ⚠ Data may be outdated — consider re-running triage
          </div>
        )}
        {report.hasAcuteAlert && (
          <div style={{ marginTop:4, display:'inline-flex', alignItems:'center', gap:6,
            background:'var(--rpt-bad-tint)', color:'var(--rpt-bad)',
            padding:'3px 10px', borderRadius:99, fontSize:11, fontWeight:600 }}>
            🚨 Acute alert — immediate review required
          </div>
        )}
      </div>

      <div style={{ display:'flex', gap:18, paddingLeft:18, borderLeft:'1px solid var(--rpt-line)', alignItems:'center' }}>
        {[
          { l:'Claude AI',  v: report.claudeRiskScore },
          { l:'Rnd Forest', v: report.rfRiskScore     },
        ].map((s, i) => (
          <div key={i}>
            <div className="rpt-ss-l">{s.l}</div>
            <div className="rpt-ss-v">{s.v ?? '—'}</div>
          </div>
        ))}
        {onDownload && (
          <button
            onClick={onDownload}
            title="Download PDF"
            style={{
              marginLeft: 8,
              background: 'var(--rpt-navy)', color: '#FBF7EE',
              border: 'none', borderRadius: 7,
              padding: '7px 13px', fontSize: 12, fontWeight: 600,
              cursor: 'pointer', fontFamily: 'var(--rpt-fs)',
              display: 'flex', alignItems: 'center', gap: 5,
              flexShrink: 0,
            }}
          >
            ⬇ PDF
          </button>
        )}
      </div>
    </div>
  );
}

// ── Doctor Prescription section ───────────────────────────────────────────────
// Rendered below the AI action plan items inside the Action Plan tab.
// Visually separated with a divider + "Doctor's Prescription" section header.

const PRIORITY_MAP = {
  URGENT:  { label:'Urgent',    cls:'bad',  window:'Immediate'   },
  HIGH:    { label:'This week', cls:'warn', window:'This week'   },
  MEDIUM:  { label:'Routine',   cls:'info', window:'Next visit'  },
  ROUTINE: { label:'Routine',   cls:'info', window:'Next visit'  },
};

const MAX_DESC = 200;

function DoctorPrescriptionSection({ doctorItems, onToggleItem, onAddItem }) {
  const [newDesc,     setNewDesc]     = useState('');
  const [newPriority, setNewPriority] = useState('ROUTINE');
  const [adding,      setAdding]      = useState(false);
  const [touched,     setTouched]     = useState(false);

  const pending   = doctorItems.filter(i => !i.completed);
  const completed = doctorItems.filter(i =>  i.completed);
  const charsLeft = MAX_DESC - newDesc.length;
  const isNearLimit = charsLeft <= 50;
  const isEmpty   = touched && newDesc.trim().length === 0;

  const handleAdd = async () => {
    setTouched(true);
    const trimmed = newDesc.trim();
    if (!trimmed) return;
    setAdding(true);
    await onAddItem({ description: trimmed, priority: newPriority });
    setNewDesc('');
    setTouched(false);
    setAdding(false);
  };

  return (
    <div style={{ marginTop: 32 }}>

      {/* ── Divider with section label ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 14,
        marginBottom: 20,
      }}>
        <div style={{ flex: 1, height: 1, background: 'var(--rpt-line-strong)' }} />
        <div style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '5px 14px',
          background: 'var(--rpt-navy)',
          borderRadius: 99,
          flexShrink: 0,
        }}>
          <span style={{ fontSize: 13 }}>👨‍⚕️</span>
          <span style={{
            fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '.12em', color: 'var(--rpt-gold)',
            fontFamily: 'var(--rpt-fs)',
          }}>
            Doctor's Prescription
          </span>
        </div>
        <div style={{ flex: 1, height: 1, background: 'var(--rpt-line-strong)' }} />
      </div>

      {/* ── Add new prescription item ── */}
      <div style={{
        background: 'var(--rpt-surface)',
        border: '1px solid var(--rpt-line)',
        borderRadius: 11,
        padding: '14px 16px',
        marginBottom: 16,
        display: 'flex',
        gap: 10,
        alignItems: 'center',
        flexWrap: 'wrap',
      }}>
        <input
          type="text"
          placeholder="Add a prescription item…"
          value={newDesc}
          maxLength={MAX_DESC}
          aria-label="Prescription item description"
          aria-describedby={isEmpty ? 'rx-error' : isNearLimit ? 'rx-counter' : undefined}
          aria-invalid={isEmpty}
          onChange={e => { setNewDesc(e.target.value); setTouched(true); }}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          onBlur={() => setTouched(true)}
          style={{
            flex: '1 1 240px', border: `1px solid ${isEmpty ? 'var(--rpt-bad)' : 'var(--rpt-line-strong)'}`,
            borderRadius: 7, padding: '8px 12px', fontSize: 13,
            fontFamily: 'var(--rpt-fs)', color: 'var(--rpt-navy)',
            background: 'var(--rpt-bg)', outline: 'none',
          }}
        />
        <select
          value={newPriority}
          onChange={e => setNewPriority(e.target.value)}
          style={{
            border: '1px solid var(--rpt-line-strong)', borderRadius: 7,
            padding: '8px 10px', fontSize: 12, fontFamily: 'var(--rpt-fs)',
            color: 'var(--rpt-navy)', background: 'var(--rpt-bg)',
            cursor: 'pointer',
          }}
          aria-label="Priority"
        >
          <option value="URGENT">Urgent</option>
          <option value="HIGH">This week</option>
          <option value="ROUTINE">Routine</option>
        </select>
        <button
          onClick={handleAdd}
          disabled={adding || !newDesc.trim()}
          style={{
            background: adding || !newDesc.trim() ? 'var(--rpt-ink-5)' : 'var(--rpt-navy)',
            color: '#FBF7EE', border: 'none', borderRadius: 7,
            padding: '8px 18px', fontSize: 13, fontWeight: 600,
            fontFamily: 'var(--rpt-fs)', cursor: adding || !newDesc.trim() ? 'not-allowed' : 'pointer',
            transition: 'background .15s',
          }}
        >
          {adding ? '…' : 'Add'}
        </button>
      </div>

      {/* Inline validation — empty error + character counter */}
      <div style={{ display:'flex', justifyContent:'space-between', marginTop: 4, minHeight: 18 }}>
        {isEmpty ? (
          <span id="rx-error" role="alert" style={{
            fontSize: 11, color: 'var(--rpt-bad)', fontFamily: 'var(--rpt-fs)',
          }}>
            Prescription item cannot be empty
          </span>
        ) : <span />}
        {isNearLimit && !isEmpty && (
          <span id="rx-counter" style={{
            fontSize: 11, fontFamily: 'var(--rpt-fs)',
            color: charsLeft <= 10 ? 'var(--rpt-bad)' : 'var(--rpt-gold-deep, #8a6020)',
            marginLeft: 'auto',
          }}>
            {charsLeft} character{charsLeft !== 1 ? 's' : ''} remaining
          </span>
        )}
      </div>

      {/* ── Pending items ── */}
      {doctorItems.length === 0 && (
        <div style={{
          textAlign: 'center', padding: '24px 16px',
          color: 'var(--rpt-ink-4)', fontSize: 13,
          fontFamily: 'var(--rpt-ff)', fontStyle: 'italic',
        }}>
          No prescription items yet. Add the first one above.
        </div>
      )}

      {pending.map(item => {
        const pm = PRIORITY_MAP[item.priority] || PRIORITY_MAP.ROUTINE;
        return (
          <div
            key={item.id}
            className="rpt-action"
            style={{ cursor: 'pointer', borderLeft: '3px solid var(--rpt-navy)' }}
            onClick={() => onToggleItem(item.id, true)}
          >
            {/* Unchecked circle */}
            <div style={{
              width: 22, height: 22, borderRadius: '50%',
              border: '1.5px solid var(--rpt-line-strong)',
              background: 'var(--rpt-surface)',
              display: 'grid', placeItems: 'center',
              marginTop: 2, flexShrink: 0, cursor: 'pointer',
            }} />
            <div>
              <div style={{
                fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '.12em', color: 'var(--rpt-navy)',
                marginBottom: 3, fontFamily: 'var(--rpt-fs)',
                display: 'flex', alignItems: 'center', gap: 6,
              }}>
                <span>👨‍⚕️ Doctor</span>
                <span className={`rpt-badge ${pm.cls}`}>{pm.label}</span>
              </div>
              <div className="rpt-atitle">{item.description}</div>
              {item.dueDate && (
                <div style={{ fontSize: 11, color: 'var(--rpt-ink-4)', marginTop: 4 }}>
                  Due {new Date(item.dueDate).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'2-digit' })}
                </div>
              )}
            </div>
            <div className="rpt-awin">
              Window<strong>{pm.window}</strong>
            </div>
          </div>
        );
      })}

      {/* ── Completed items (collapsed) ── */}
      {completed.length > 0 && (
        <details style={{ marginTop: 12 }}>
          <summary style={{
            fontSize: 11, color: 'var(--rpt-ink-4)', cursor: 'pointer',
            fontFamily: 'var(--rpt-fs)', userSelect: 'none',
            listStyle: 'none', display: 'flex', alignItems: 'center', gap: 6,
          }}>
            <span style={{
              background: 'var(--rpt-good-tint)', color: 'var(--rpt-good)',
              padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 600,
            }}>
              ✓ {completed.length} completed
            </span>
            <span>— click to show</span>
          </summary>
          <div style={{ marginTop: 8, opacity: 0.6 }}>
            {completed.map(item => (
              <div
                key={item.id}
                className="rpt-action"
                style={{ cursor: 'pointer', borderLeft: '3px solid var(--rpt-good)' }}
                onClick={() => onToggleItem(item.id, false)}
              >
                <div style={{
                  width: 22, height: 22, borderRadius: '50%',
                  border: '1.5px solid var(--rpt-gold)',
                  background: 'var(--rpt-gold)',
                  display: 'grid', placeItems: 'center',
                  marginTop: 2, flexShrink: 0,
                }}>
                  <span style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>✓</span>
                </div>
                <div>
                  <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
                    letterSpacing: '.12em', color: 'var(--rpt-good)', marginBottom: 3,
                    fontFamily: 'var(--rpt-fs)' }}>
                    👨‍⚕️ Doctor · Done
                  </div>
                  <div className="rpt-atitle" style={{ textDecoration: 'line-through', color: 'var(--rpt-ink-3)' }}>
                    {item.description}
                  </div>
                </div>
                <div className="rpt-awin">
                  <strong style={{ fontStyle: 'normal', fontSize: 11, color: 'var(--rpt-good)' }}>
                    ✓ Done
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

// ── Doctor Notes tab ──────────────────────────────────────────────────────────
// Rendered as a full tab inside the triage report sub-tab bar.

function DoctorNotesTab({ notes, onAdd }) {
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
    <div>
      <div className="rpt-sh" style={{ marginTop:0, marginBottom:18 }}>
        <div className="rpt-st">Clinical Notes <span className="a">· Doctor</span></div>
        <div className="rpt-ss">{notes.length} note{notes.length !== 1 ? 's' : ''}</div>
      </div>

      {/* Add note */}
      <div style={{
        background: 'var(--rpt-surface)', border: '1px solid var(--rpt-line)',
        borderRadius: 11, padding: '14px 16px', marginBottom: 20,
      }}>
        <div style={{
          fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
          letterSpacing: '.12em', color: 'var(--rpt-gold-deep)',
          marginBottom: 8, fontFamily: 'var(--rpt-fs)',
          display: 'flex', alignItems: 'center', gap: 6,
        }}>
          👨‍⚕️ Add clinical note
        </div>
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Record your clinical observation, follow-up notes, or examination findings…"
          rows={3}
          style={{
            width: '100%', border: '1px solid var(--rpt-line-strong)',
            borderRadius: 7, padding: '10px 12px', fontSize: 13,
            fontFamily: 'var(--rpt-fs)', color: 'var(--rpt-navy)',
            background: 'var(--rpt-bg)', resize: 'vertical', outline: 'none',
            lineHeight: 1.6,
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
          <span style={{ fontSize: 11, color: 'var(--rpt-ink-4)' }}>Visible to care team only</span>
          <button
            onClick={handleSave}
            disabled={saving || !text.trim()}
            style={{
              background: saving || !text.trim() ? 'var(--rpt-ink-5)' : 'var(--rpt-navy)',
              color: '#FBF7EE', border: 'none', borderRadius: 7,
              padding: '8px 20px', fontSize: 13, fontWeight: 600,
              fontFamily: 'var(--rpt-fs)', cursor: saving || !text.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            {saving ? 'Saving…' : 'Save note'}
          </button>
        </div>
      </div>

      {/* Notes list — aria-live announces new notes to screen readers */}
      <div aria-live="polite" aria-relevant="additions">
      {notes.length === 0 ? (
        <div style={{
          textAlign: 'center', padding: '32px 16px',
          color: 'var(--rpt-ink-4)', fontFamily: 'var(--rpt-ff)',
          fontStyle: 'italic', fontSize: 15,
        }}>
          No clinical notes yet. Add the first one above.
        </div>
      ) : (
        notes.map(note => (
          <div key={note.id} style={{
            background: 'var(--rpt-surface)',
            border: '1px solid var(--rpt-line)',
            borderLeft: '3px solid var(--rpt-navy)',
            borderRadius: 11, padding: '14px 16px', marginBottom: 10,
          }}>
            <div style={{
              display: 'flex', justifyContent: 'space-between',
              alignItems: 'flex-start', marginBottom: 8, gap: 12,
            }}>
              <div style={{
                fontSize: 10, fontWeight: 700, textTransform: 'uppercase',
                letterSpacing: '.12em', color: 'var(--rpt-navy)',
                fontFamily: 'var(--rpt-fs)', display: 'flex', alignItems: 'center', gap: 6,
              }}>
                <span>👨‍⚕️</span>
                <span>{note.authorName || 'Doctor'}</span>
              </div>
              <span style={{ fontSize: 11, color: 'var(--rpt-ink-4)', flexShrink: 0 }}>
                {new Date(note.createdAt).toLocaleString('en-IN', {
                  day: 'numeric', month: 'short', year: '2-digit',
                  hour: '2-digit', minute: '2-digit',
                })}
              </span>
            </div>
            <div style={{
              fontSize: 13.5, lineHeight: 1.65, color: 'var(--rpt-ink-2)',
              fontFamily: 'var(--rpt-ff)',
            }}>
              {note.content}
            </div>
          </div>
        ))
      )}
      </div>{/* aria-live notes wrapper */}
    </div>
  );
}

// ── Combined Action Plan tab: AI plan + Doctor prescription ───────────────────
// Wraps the original ActionPlanTab from TriageReportModal, then appends
// DoctorPrescriptionSection below it with a clear visual separator.

function CombinedActionPlanTab({
  triageResult, allMissing, patientAdapted, healthRecord,
  doctorItems, onToggleItem, onAddItem,
}) {
  return (
    <div>
      {/* ── AI Action Plan (from TriageReportModal) ── */}
      <ActionPlanTab
        triage={triageResult}
        missing={allMissing}
        patientId={patientAdapted?.id}
        recordId={healthRecord.id}
        navigatorId={null}
        patient={patientAdapted}
        drawDate={healthRecord.drawDate}
      />

      {/* ── Doctor Prescription (appended below) ── */}
      <DoctorPrescriptionSection
        doctorItems={doctorItems}
        onToggleItem={onToggleItem}
        onAddItem={onAddItem}
      />
    </div>
  );
}

// ── Sub-tab definitions ───────────────────────────────────────────────────────

const SUB_TABS = [
  { id:'overview',    n:'01', label:'Overview'    },
  { id:'markers',     n:'02', label:'All Markers' },
  { id:'risk',        n:'03', label:'Disease Risk'},
  { id:'trajectory',  n:'04', label:'Trajectory'  },
  { id:'convergence', n:'05', label:'Convergence' },
  { id:'actions',     n:'06', label:'Action Plan' },
  { id:'lifestyle',   n:'07', label:'Lifestyle'   },
  { id:'notes',       n:'08', label:'Notes'       },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function DoctorTriageView({
  report, patient, allReports = [],
  doctorItems = [], notes = [],
  onToggleItem, onAddItem, onAddNote,
}) {
  const [subTab, setSubTab] = useState('overview');

  useEffect(() => { injectCss(); }, []);

  const tabBarRef  = useRef(null);

  const handleTabKeyDown = useCallback((e, currentIdx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % SUB_TABS.length;
    if (e.key === 'ArrowLeft')  nextIdx = (currentIdx - 1 + SUB_TABS.length) % SUB_TABS.length;
    if (e.key === 'Home')       nextIdx = 0;
    if (e.key === 'End')        nextIdx = SUB_TABS.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      setSubTab(SUB_TABS[nextIdx].id);
      tabBarRef.current?.querySelectorAll('[role="tab"]')[nextIdx]?.focus();
    }
  }, []);

  // Scroll active tab into view on mobile
  useEffect(() => {
    const active = tabBarRef.current?.querySelector('[aria-selected="true"]');
    active?.scrollIntoView({ inline: 'center', behavior: 'smooth', block: 'nearest' });
  }, [subTab]);

  if (!report) return (
    <EmptyState
      icon="🧬"
      title="No triage report yet"
      message="A triage report will appear here once a navigator runs one from the patient's health records."
    />
  );

  const triageResult   = adaptReport(report);
  const patientAdapted = adaptPatient(patient);

  const claudeResult = parseJson(report.claudeRawResponse);
  const markers      = buildMarkers(claudeResult);
  const rfMarkers    = parseList(triageResult.rfFeatureFlags);
  const missingC     = parseList(triageResult.claudeMissingMarkers);
  const missingRf    = parseList(triageResult.rfMissingKeys);
  const seen         = new Set();
  const allMissing   = [...missingC, ...missingRf].filter(m => {
    const k = m.toLowerCase().trim();
    return seen.has(k) ? false : (seen.add(k), true);
  });

  const triageHistory = allReports
    .filter(r => r.id !== report.id)
    .map(adaptReport);

  const healthRecord = {
    id:       report.id,
    drawDate: report.createdAt,
    labName:  report.triageType === 'BLOOD_TEST' ? 'Blood Test' : (report.triageType || 'Lab'),
    fileName: `Report · ${fmtDate(report.createdAt)}`,
  };

  // PDF download — opens a dedicated print window, same as the navigator portal.
  // Reuses buildPrintHtml from TriageReportModal so the output is identical.
  const handleDownload = useCallback(() => {
    const win = window.open('', '_blank', 'width=1000,height=700');
    if (!win) { return; }
    const reportId = `PRV-${String(patientAdapted?.id || '').replace(/-/g, '').slice(0, 8).toUpperCase()}-${new Date(report.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;
    const html = buildPrintHtml(reportId, patientAdapted, triageResult, markers, allMissing, healthRecord, triageHistory);
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.onload = () => setTimeout(() => { win.focus(); win.print(); }, 800);
  }, [patientAdapted, triageResult, markers, allMissing, healthRecord, triageHistory, report.createdAt]);

  const pendingCount = doctorItems.filter(i => !i.completed).length;

  return (
    <div style={{ background:'var(--rpt-bg)', borderRadius:12, padding:'20px 24px' }}>

      <ReportHeader report={report} patient={patientAdapted} onDownload={handleDownload} />

      {/* Sub-tab bar — role="tablist" for WCAG 2.1 AA.
          overflow-x:auto + fade mask signals more tabs on mobile. */}
      <div style={{ position: 'relative' }}>
        <div
          ref={tabBarRef}
          className="rpt-tabs"
          role="tablist"
          aria-label="Triage report sections"
          style={{ overflowX: 'auto', scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {SUB_TABS.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={subTab === t.id}
              aria-controls={`rpt-panel-${t.id}`}
              id={`rpt-tab-${t.id}`}
              tabIndex={subTab === t.id ? 0 : -1}
              className={`rpt-tab${subTab === t.id ? ' active' : ''}`}
              onClick={() => setSubTab(t.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              style={{ position: 'relative', flexShrink: 0 }}
            >
              <span className="rpt-tab-n">{t.n}</span>
              <span>{t.label}</span>
              {t.id === 'actions' && pendingCount > 0 && (
                <span aria-label={`${pendingCount} pending`} style={{
                  position:'absolute', top:6, right:2,
                  background:'var(--rpt-bad)', color:'#fff',
                  borderRadius:'50%', width:14, height:14, fontSize:9, fontWeight:700,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  fontFamily:'var(--rpt-fs)',
                }}>
                  {pendingCount > 9 ? '9+' : pendingCount}
                </span>
              )}
              {t.id === 'notes' && notes.length > 0 && (
                <span aria-label={`${notes.length} notes`} style={{
                  position:'absolute', top:6, right:2,
                  background:'var(--rpt-navy)', color:'var(--rpt-gold)',
                  borderRadius:'50%', width:14, height:14, fontSize:9, fontWeight:700,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  fontFamily:'var(--rpt-fs)',
                }}>
                  {notes.length > 9 ? '9+' : notes.length}
                </span>
              )}
            </button>
          ))}
        </div>
        {/* Right-fade mask — signals more tabs exist on mobile */}
        <div style={{
          position:'absolute', top:0, right:0, bottom:1, width:32,
          pointerEvents:'none',
          background:'linear-gradient(to right, transparent, var(--rpt-bg, #f0ece4))',
        }} aria-hidden="true" />
      </div>

      {/* Tab content */}
      <div
        role="tabpanel"
        id={`rpt-panel-${subTab}`}
        aria-labelledby={`rpt-tab-${subTab}`}
      >
        {subTab === 'overview'    && <OverviewTab    triage={triageResult} markers={markers} missing={allMissing} />}
        {subTab === 'markers'     && <MarkersTab     markers={markers} rfMarkers={rfMarkers} triage={triageResult} />}
        {subTab === 'risk'        && <RiskTab        triage={triageResult} markers={markers} />}
        {subTab === 'trajectory'  && <TrajectoryTab  triage={triageResult} markers={markers} history={triageHistory} healthRecord={healthRecord} />}
        {subTab === 'convergence' && <ConvergenceTab triage={triageResult} markers={markers} />}
        {subTab === 'actions'     && (
          <CombinedActionPlanTab
            triageResult={triageResult}
            allMissing={allMissing}
            patientAdapted={patientAdapted}
            healthRecord={healthRecord}
            doctorItems={doctorItems}
            onToggleItem={onToggleItem}
            onAddItem={onAddItem}
          />
        )}
        {subTab === 'lifestyle'   && <LifestyleTab   triage={triageResult} patientId={patientAdapted?.id} recordId={healthRecord.id} />}
        {subTab === 'notes'       && (
          <DoctorNotesTab
            notes={notes}
            onAdd={onAddNote}
          />
        )}
      </div>

      <div className="rpt-footer" style={{ marginTop:24 }}>
        <span>🔒 Read-only clinical view · Data is private and secure</span>
        <span>© 2026 Previu Health · AI-assisted report</span>
      </div>
    </div>
  );
}



