// src/pages/DoctorPatientDetailPage.jsx
//
// Sprint 11 changes:
//   1. DiseaseRiskView wrapped in ErrorBoundary — prevents a JSON parse crash
//      in claudeRawResponse from taking down the entire patient detail page.
//      Constitution §III: disease risk is a mandatory triage output dimension.
//
//   2. Critical escalation data now fetched from
//      GET /api/doctor/critical-escalations?patientId= and passed into
//      triageReports so DoctorTriageView's EscalationSlaBadge has the data it needs.
//      Constitution §III: "2h SLA for CRITICAL acknowledgement."
//
//   NOTE: The TriageReportDto from the backend now includes escalationStatus +
//   escalationNotifiedAt directly (DoctorPortalService Sprint 11). The separate
//   escalation fetch here is a belt-and-braces approach so the badge works even
//   if the DTO field hasn't been deployed yet — it merges both sources.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import DoctorTriageView, { DoctorNotesTab } from '../components/doctor/DoctorTriageView';
import DoctorDocumentsSection from '../components/doctor/DoctorDocumentsSection';
import SlideOverDrawer from '../components/doctor/SlideOverDrawer';
import EmptyState from '../components/EmptyState';
import ErrorBoundary from '../components/ErrorBoundary';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  doctorPatientAPI,
  triageReportAPI,
  doctorActionItemAPI,
  doctorNoteAPI,
  doctorEscalationAPI,
} from '../services/doctorApi';

import './DoctorPortal.css';

// ── Helpers ────────────────────────────────────────────────────────────────────

function initials(first, last) {
  return ((first?.[0] || '') + (last?.[0] || '')).toUpperCase() || '?';
}

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
}

// ── Disease Risk helpers ──────────────────────────────────────────────────────

const STATUS_DOT  = { normal: '🟢', elevated: '🟡', critical: '🔴', low: '🔵' };
const RISK_EMOJI  = { low: '🟢', moderate: '🟡', high: '🔴' };
const RISK_COLOR  = { low: '#1a6b3a', moderate: '#92600a', high: '#b22020' };
const RISK_BG     = { low: '#e8f7ef', moderate: '#fef8ec', high: '#fef0f0' };
const RISK_BORDER = { low: '#a8dfc0', moderate: '#f0d090', high: '#f0b0b0' };

function parseClaudeRaw(raw) {
  if (!raw) return null;
  try {
    const clean = raw.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch {
    return null;
  }
}

function DiseaseRiskBadge({ level }) {
  if (!level) return null;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '4px 12px', borderRadius: 100,
      fontSize: 12, fontWeight: 700,
      letterSpacing: 0.5, textTransform: 'uppercase',
      background: RISK_BG[level] || '#f0ece4',
      color: RISK_COLOR[level] || '#3d3830',
      border: `1px solid ${RISK_BORDER[level] || '#ddd5c8'}`,
    }}>
      {RISK_EMOJI[level] || '⚪'} {level.toUpperCase()} RISK
    </span>
  );
}

function DiseaseScoreBar({ score, level }) {
  const barColor = level === 'high'
    ? 'linear-gradient(90deg,#d03030,#e86060)'
    : level === 'moderate'
    ? 'linear-gradient(90deg,#e6a020,#f0c050)'
    : 'linear-gradient(90deg,#1a8040,#40b060)';
  return (
    <div style={{ margin: '8px 0 4px' }}>
      <div style={{ height: 7, background: '#f0ece4', borderRadius: 100, overflow: 'hidden' }}>
        <div style={{
          height: '100%', borderRadius: 100,
          width: `${score ?? 0}%`,
          background: barColor,
          transition: 'width 0.6s ease',
        }} />
      </div>
    </div>
  );
}

function DiseaseMarkersTable({ markers }) {
  if (!markers?.length) return null;
  return (
    <div style={{ overflowX: 'auto', marginBottom: 16 }}>
      <table className="lt-markers-table">
        <thead>
          <tr>
            <th>Marker</th><th>Value</th><th>Reference</th><th>Status</th>
          </tr>
        </thead>
        <tbody>
          {markers.map((m, i) => (
            <tr key={i}>
              <td><strong>{m.name}</strong></td>
              <td>
                <span className="lt-marker-val">
                  {typeof m.value === 'number' ? m.value.toFixed(2) : (m.value ?? '—')}
                </span>
              </td>
              <td><span className="lt-marker-ref">{m.ref ?? m.reference ?? '—'}</span></td>
              <td>
                <span className={`lt-status ${m.status === 'low' ? 'low' : m.status}`}>
                  {STATUS_DOT[m.status] ?? '⚪'} {(m.status ?? '—').toUpperCase()}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * DiseaseRiskView — renders claudeRawResponse JSON as a disease risk panel.
 *
 * Sprint 11: wrapped in ErrorBoundary at call site.
 * Constitution §III: disease risk is a mandatory triage output dimension.
 *
 * If claudeRawResponse is null or unparseable, renders a graceful fallback
 * instructing the user to re-run triage — does NOT throw.
 */
function DiseaseRiskView({ report }) {
  const parsed = parseClaudeRaw(report.claudeRawResponse);

  if (!parsed) {
    return (
      <p className="dp-empty-sec">
        Disease risk detail is not available for this report. Re-run triage to generate it.
      </p>
    );
  }

  const claudeLevel = parsed.risk_level?.toLowerCase();
  const rfLevel     = report.consensusRiskLevel?.toLowerCase();
  const agree       = claudeLevel === rfLevel;

  return (
    <div>
      <div className="dp-triage-report-meta">
        Disease Risk Analysis · {fmtDate(report.createdAt)}
      </div>

      {/* Agreement banner */}
      <div style={{
        padding: '10px 16px', borderRadius: 8, marginBottom: 20,
        display: 'flex', alignItems: 'center', gap: 10,
        background: agree ? '#e8f7ef' : '#fff8ec',
        border: `1px solid ${agree ? '#a8dfc0' : '#f0d090'}`,
        fontSize: 13,
      }}>
        <span style={{ fontSize: 18 }}>{agree ? '✅' : '⚠️'}</span>
        <div>
          <strong style={{ color: agree ? '#1a6b3a' : '#92600a' }}>
            {agree ? 'Models agree' : 'Models differ'}
          </strong>
          <span style={{ color: '#7a6e62', marginLeft: 6 }}>
            {agree
              ? `Both Claude AI and Random Forest predict ${claudeLevel?.toUpperCase()} risk.`
              : `Claude AI predicts ${claudeLevel?.toUpperCase()} risk; consensus is ${rfLevel?.toUpperCase()}. Consider running additional markers.`}
          </span>
        </div>
      </div>

      {/* Model cards */}
      <div style={{ display: 'flex', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>
        {/* Claude AI card */}
        <div style={{
          flex: '1 1 300px', border: '1px solid #ddd5c8', borderRadius: 12,
          padding: '16px 18px', background: 'var(--bg-surface, #fff)',
          borderTop: '3px solid var(--brand-dark, #0d1e35)',
        }}>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#7a6e62', marginBottom: 2 }}>
              Large Language Model · Anthropic
            </div>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 17, color: 'var(--brand-dark, #0d1e35)' }}>
              Claude AI
            </div>
            <div style={{ marginTop: 6 }}>
              <DiseaseRiskBadge level={claudeLevel} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 32, color: 'var(--brand-dark, #0d1e35)', lineHeight: 1 }}>
                {parsed.risk_score ?? report.claudeRiskScore ?? '—'}
              </div>
              <div style={{ fontSize: 11, color: '#7a6e62' }}>Risk Score / 100</div>
            </div>
            <div style={{ flex: 1 }}>
              <DiseaseScoreBar score={parsed.risk_score ?? report.claudeRiskScore} level={claudeLevel} />
              <div style={{ fontSize: 11, color: '#7a6e62', marginTop: 2 }}>Accuracy ~82% · AUC 0.85</div>
            </div>
          </div>

          <DiseaseMarkersTable markers={parsed.markers?.map(m => ({ ...m, ref: m.reference }))} />

          {parsed.key_findings && (
            <div className="lt-findings" style={{ marginBottom: 10 }}>
              <div className="lt-findings-title">Key Findings</div>
              <div className="lt-findings-text">{parsed.key_findings}</div>
            </div>
          )}

          {parsed.recommendation && (
            <div className="lt-recommendation">
              <div className="lt-recommendation-title">Recommendation</div>
              <div className="lt-recommendation-text">{parsed.recommendation}</div>
            </div>
          )}

          {parsed.missing_markers?.length > 0 && (
            <div className="lt-missing" style={{ marginTop: 10 }}>
              <span>⚠</span>
              <span><strong>Missing:</strong> {parsed.missing_markers.join(', ')}</span>
            </div>
          )}
        </div>

        {/* Random Forest summary card */}
        <div style={{
          flex: '1 1 300px', border: '1px solid #ddd5c8', borderRadius: 12,
          padding: '16px 18px', background: 'var(--bg-surface, #fff)',
          borderTop: '3px solid var(--brand-accent, #b8843a)',
        }}>
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#7a6e62', marginBottom: 2 }}>
              Ensemble ML · Cleveland Dataset
            </div>
            <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 17, color: 'var(--brand-dark, #0d1e35)' }}>
              Random Forest
            </div>
            <div style={{ marginTop: 6 }}>
              <DiseaseRiskBadge level={rfLevel} />
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 32, color: 'var(--brand-dark, #0d1e35)', lineHeight: 1 }}>
                {report.rfRiskScore ?? '—'}
              </div>
              <div style={{ fontSize: 11, color: '#7a6e62' }}>Risk Score / 100</div>
            </div>
            <div style={{ flex: 1 }}>
              <DiseaseScoreBar score={report.rfRiskScore} level={rfLevel} />
              <div style={{ fontSize: 11, color: '#7a6e62', marginTop: 2 }}>Accuracy ~87% · AUC 0.91</div>
            </div>
          </div>

          <div style={{
            padding: '10px 14px', background: '#fdf6ec',
            borderLeft: '3px solid var(--brand-accent, #b8843a)',
            borderRadius: '0 8px 8px 0',
          }}>
            <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--brand-accent, #b8843a)', marginBottom: 3 }}>
              Consensus
            </div>
            <div style={{ fontSize: 13, color: 'var(--brand-dark, #0d1e35)', lineHeight: 1.55 }}>
              {report.consensusRiskScore != null
                ? `Consensus risk score: ${report.consensusRiskScore} / 100 · ${report.consensusRiskLevel}`
                : 'Consensus score not available.'}
            </div>
          </div>

          <div style={{ marginTop: 12, fontSize: 12, color: '#7a6e62', fontStyle: 'italic' }}>
            Full RF feature breakdown available when running a new triage from the navigator portal.
          </div>
        </div>
      </div>

      <div className="lt-disclaimer">
        <strong>⚠ Disclaimer:</strong> Both models are for informational purposes only.
        Not a substitute for clinical diagnosis. Always refer findings to a qualified physician.
      </div>
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

const PRIORITY_COLORS = {
  P1: { bg: '#9b2c2c', label: 'Immediate',   sub: 'Act within 48 hours' },
  P2: { bg: '#92600a', label: 'Short-term',  sub: 'Within 2 weeks' },
  P3: { bg: '#1a4a7a', label: 'Ongoing',     sub: 'Schedule and monitor' },
};

const RISK_BADGE = { HIGH: 'badge-red', MODERATE: 'badge-amber', LOW: 'badge-blue' };

function ExpandableText({ text, max = 200 }) {
  const [exp, setExp] = useState(false);
  if (!text || text.length <= max) return <span>{text}</span>;
  return (
    <span>
      {exp ? text : text.slice(0, max) + '…'}
      <button
        onClick={() => setExp(v => !v)}
        style={{ background: 'none', border: 'none', color: 'var(--brand-accent,#b8843a)', cursor: 'pointer', fontSize: 12, marginLeft: 4 }}
      >
        {exp ? 'Show less' : 'Show more'}
      </button>
    </span>
  );
}

/**
 * PreviousReports — collapsible prior triage history.
 * Sprint 11: DiseaseRiskView inside here is now wrapped in ErrorBoundary.
 */
function PreviousReports({ reports, fields }) {
  const [expanded, setExpanded] = useState(null);
  if (!reports?.length) return null;
  return (
    <div className="dp-triage-history">
      <div className="dp-section-lbl" style={{ marginTop: 8 }}>
        Previous reports ({reports.length})
      </div>
      {reports.map((r, idx) => (
        <div key={r.id || idx} className="dp-triage-hist-item">
          <button
            className="dp-triage-hist-toggle"
            onClick={() => setExpanded(expanded === idx ? null : idx)}
          >
            <span>Blood Test Triage · {fmtDate(r.createdAt)}</span>
            <span className={`dp-badge ${RISK_BADGE[r.consensusRiskLevel] || 'badge-blue'}`}>
              {r.consensusRiskLevel} · {r.consensusRiskScore}
            </span>
            <span>{expanded === idx ? '▲' : '▼'}</span>
          </button>
          {expanded === idx && (
            <div className="dp-triage-hist-body">
              {fields.includes('findings') && r.claudeKeyFindings && (
                <p className="dp-triage-body"><ExpandableText text={r.claudeKeyFindings} /></p>
              )}
              {fields.includes('findings') && r.claudeRecommendation && (
                <div className="dp-triage-section">
                  <div className="dp-triage-section-lbl">Recommendation</div>
                  <p className="dp-triage-body"><ExpandableText text={r.claudeRecommendation} /></p>
                </div>
              )}
              {fields.includes('action') && r.actionPlan?.map((item, i) => (
                <div key={i} className="dp-triage-section">
                  <div className="dp-triage-section-lbl">{item.category} · {item.window}</div>
                  <div className="dp-triage-body" style={{ fontWeight: 500 }}>{item.title}</div>
                  <p className="dp-triage-body">{item.body}</p>
                </div>
              ))}
              {fields.includes('lifestyle') && r.lifestyleRecommendation && (
                <p className="dp-triage-body"><ExpandableText text={r.lifestyleRecommendation} /></p>
              )}
              {/* Sprint 11: DiseaseRiskView wrapped in ErrorBoundary */}
              {fields.includes('disease') && r.claudeRawResponse && (
                <div style={{ marginTop: 12 }}>
                  <ErrorBoundary label="Disease risk panel">
                    <DiseaseRiskView report={r} />
                  </ErrorBoundary>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DoctorPatientDetailPage() {
  const { patientId } = useParams();
  const navigate      = useNavigate();
  const { user }      = useAuth();
  const { toast }     = useToast();
  const headingRef    = useRef(null);

  const [patient,       setPatient]       = useState(null);
  const [triageReports, setTriageReports] = useState([]);
  const [doctorItems,   setDoctorItems]   = useState([]);
  const [notes,         setNotes]         = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [error,         setError]         = useState(null);
  // 20 Jul 2026 UX pass: Documents/Notes moved out of DoctorTriageView's
  // tab bar into icon buttons on the hero card, next to Chat — they're
  // reference material about the patient, not interpretations of a
  // specific triage result, so grouping them with Chat (also patient-level,
  // not result-level) made more sense than living among the 7 clinical tabs.
  const [drawer, setDrawer] = useState(null); // null | 'documents' | 'notes'

  useEffect(() => {
    async function load() {
      setLoading(true);
      setError(null);
      try {
        // Sprint 11: fetch critical escalations in parallel with other data.
        // Escalation status powers the EscalationSlaBadge 2h countdown.
        // TriageReportDto from backend already includes escalationStatus +
        // escalationNotifiedAt (DoctorPortalService Sprint 11). We also
        // fetch escalations separately so we can merge them as a belt-and-braces
        // approach during the deployment transition window.
        const [patRes, triRes, actRes, noteRes, escalRes] = await Promise.allSettled([
          doctorPatientAPI.getDetail(patientId, user?.email),
          triageReportAPI.listByPatient(patientId),
          doctorActionItemAPI.listByPatient(patientId),
          doctorNoteAPI.listByPatient(patientId),
          doctorEscalationAPI.listByPatient(patientId),
        ]);

        if (patRes.status === 'rejected' || triRes.status === 'rejected') {
          throw new Error('Failed to load patient or triage data');
        }

        const reports = triRes.value.data?.content || triRes.value.data || [];

        // Merge escalation data into triage reports.
        // The DTO already has escalationStatus + escalationNotifiedAt from the backend.
        // This merge uses the separate escalation endpoint as a fallback source
        // for the same data (belt-and-braces during deployment window).
        let escalationMap = {};
        if (escalRes.status === 'fulfilled') {
          const escalations = escalRes.value.data?.content || escalRes.value.data || [];
          escalationMap = Object.fromEntries(
            escalations.map(e => [e.triageResultId, e])
          );
        }

        const enrichedReports = reports.map(r => {
          // DTO field takes priority (Sprint 11 backend).
          // Fall back to separate escalation fetch if DTO field absent (pre-Sprint 11 data).
          if (r.escalationStatus) return r;
          const esc = escalationMap[r.id];
          if (!esc) return r;
          return {
            ...r,
            escalationStatus:    esc.status,
            escalationNotifiedAt: esc.notifiedAt,
          };
        });

        setPatient(patRes.value.data);
        setTriageReports(enrichedReports);
        setDoctorItems(actRes.status === 'fulfilled' ? (actRes.value.data?.content || actRes.value.data || []) : []);
        setNotes(noteRes.status === 'fulfilled' ? (noteRes.value.data?.content || noteRes.value.data || []) : []);

      } catch {
        setError('Could not load patient data. Please try again.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [patientId, user?.email]);

  useEffect(() => {
    if (patient) {
      document.title = `${patient.firstName} ${patient.lastName} — Previu`;
      return () => { document.title = 'Previu — Patient Management'; };
    }
  }, [patient]);

  useEffect(() => {
    if (patient && headingRef.current) {
      headingRef.current.focus();
    }
  }, [patient]);

  const handleToggleItem = useCallback(async (id, completed) => {
    setDoctorItems(prev => prev.map(i => i.id === id ? { ...i, completed } : i));
    try {
      await doctorActionItemAPI.update(id, { completed });
    } catch {
      toast.error("Couldn't save — please try again");
      setTimeout(() => {
        setDoctorItems(prev => prev.map(i => i.id === id ? { ...i, completed: !completed } : i));
      }, 3000);
    }
  }, [toast]);

  const handleAddItem = useCallback(async ({ description, priority }) => {
    try {
      const res = await doctorActionItemAPI.create({
        patientId,
        doctorEmail: user?.email,
        description,
        priority,
      });
      setDoctorItems(prev => [res.data, ...prev]);
      toast.success('Prescription item added');
    } catch {
      toast.error("Couldn't add item — please try again");
    }
  }, [patientId, user?.email, toast]);

  const handleAddNote = useCallback(async (content) => {
    try {
      const res = await doctorNoteAPI.create({
        patientId,
        doctorEmail: user?.email,
        content,
      });
      setNotes(prev => [res.data, ...prev]);
      toast.success('Note saved');
    } catch {
      toast.error("Couldn't save note — please try again");
    }
  }, [patientId, user?.email, toast]);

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
            <h2
              className="dp-hero-name"
              ref={headingRef}
              tabIndex={-1}
              style={{ outline: 'none' }}
            >
              {patient.firstName} {patient.lastName}
            </h2>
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
            <span className="dp-badge badge-blue">{patient.visitCount} visit{patient.visitCount !== 1 ? 's' : ''}</span>)}
        </div>
        <div className="dp-hero-actions">
          <button className="dp-btn dp-btn-ghost" onClick={() => navigate(`/doctor/patients/${patientId}/chat`)}>Chat</button>
          <button
            className="dp-btn dp-btn-ghost"
            onClick={() => setDrawer('documents')}
            title="Documents"
            aria-label="Open documents"
          >
            📄 Documents
          </button>
          <button
            className="dp-btn dp-btn-ghost"
            onClick={() => setDrawer('notes')}
            title="Clinical notes"
            aria-label="Open clinical notes"
          >
            📝 Notes
          </button>
        </div>
      </div>

      {/* Triage Report — DoctorTriageView handles all sub-tabs */}
      <div className="dp-detail-content">
        {/*
          Sprint 11:
          - DoctorTriageView receives enrichedReports[0] which now includes
            escalationStatus + escalationNotifiedAt fields wired from backend.
          - EscalationSlaBadge in DoctorTriageView's ReportHeader uses these
            to render the 2h SLA countdown timer or overdue indicator.
          - The ErrorBoundary wrapping DoctorTriageView catches any render crash
            (e.g. malformed claudeRawResponse) without taking down the page.
        */}
        <ErrorBoundary label="Triage report">
          <DoctorTriageView
            report={triageReports[0] || null}
            patient={patient}
            allReports={triageReports}
            doctorItems={doctorItems}
            notes={notes}
            onToggleItem={handleToggleItem}
            onAddItem={handleAddItem}
            onAddNote={handleAddNote}
          />
        </ErrorBoundary>
      </div>
    </div>

      {/* ── Documents / Notes — slide-over drawers, opened from the hero
           card icons above (20 Jul 2026 UX pass). Same components DoctorTriageView
           used to render as tabs — just reached from the patient-level hero
           card now instead of the result-level tab bar. ── */}
      <SlideOverDrawer
        open={drawer === 'documents'}
        title="Documents"
        icon="📄"
        onClose={() => setDrawer(null)}
      >
        <ErrorBoundary label="Documents">
          <DoctorDocumentsSection patientId={patientId} />
        </ErrorBoundary>
      </SlideOverDrawer>

      <SlideOverDrawer
        open={drawer === 'notes'}
        title="Clinical Notes"
        icon="📝"
        onClose={() => setDrawer(null)}
      >
        <DoctorNotesTab notes={notes} onAdd={handleAddNote} />
      </SlideOverDrawer>
    </AppShell>
  );
}
