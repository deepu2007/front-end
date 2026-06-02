// src/components/doctor/DoctorTriageView.jsx
//
// Renders the full Nav-style triage report inline inside the doctor portal.
// Imports tab components directly from TriageReportModal — no portal, no
// overlay, no modal chrome. The doctor page tab bar stays fully accessible.

import React, { useState, useEffect } from 'react';
import {
  OverviewTab, MarkersTab, RiskTab, TrajectoryTab,
  ConvergenceTab, ActionPlanTab, LifestyleTab,
  injectCss, buildMarkers, parseJson, parseList,
  rl, riskColor, fmtDate,
} from '../healthrecords/TriageReportModal';

// ── Adapter: TriageReportDto (doctor API) → TriageReportModal prop shapes ─────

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
  actionPlanCheckedJson:   null,  // doctor view is read-only
  createdAt:               report.createdAt,
  // RF detail fields — scalar only in doctor DTO; null causes graceful degradation
  rfRiskLevel:   report.consensusRiskLevel,
  rfConfidence:  null,
  rfTreesUsed:   null,
  rfTotalTrees:  null,
  rfFeatureFlags: null,
  rfMissingKeys:  null,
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

function ReportHeader({ report, patient }) {
  const score    = report.consensusRiskScore ?? 0;
  const level    = rl(report.consensusRiskLevel);
  const rs       = 7;
  const ringSize = 72;
  const r2       = (ringSize - rs) / 2;
  const C2       = 2 * Math.PI * r2;
  const offset   = C2 * (1 - score / 100);
  const rColor   = score >= 70 ? 'var(--rpt-bad)' : score >= 40 ? 'var(--rpt-warn)' : 'var(--rpt-good)';
  const reportId = `PRV-${String(patient?.id || '').replace(/-/g, '').slice(0, 8).toUpperCase()}-${new Date(report.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;

  return (
    <div style={{
      background: 'var(--rpt-surface)', border: '1px solid var(--rpt-line)',
      borderRadius: 14, padding: '16px 22px',
      display: 'grid', gridTemplateColumns: 'auto 1fr auto',
      gap: 20, alignItems: 'center', marginBottom: 20,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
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
        <div>Generated <strong>{fmtDate(report.createdAt)}</strong></div>
        {report.hasAcuteAlert && (
          <div style={{ marginTop:4, display:'inline-flex', alignItems:'center', gap:6,
            background:'var(--rpt-bad-tint)', color:'var(--rpt-bad)',
            padding:'3px 10px', borderRadius:99, fontSize:11, fontWeight:600 }}>
            🚨 Acute alert — immediate review required
          </div>
        )}
      </div>

      <div style={{ display:'flex', gap:18, paddingLeft:18, borderLeft:'1px solid var(--rpt-line)' }}>
        {[
          { l:'Claude AI',  v: report.claudeRiskScore },
          { l:'Rnd Forest', v: report.rfRiskScore },
        ].map((s, i) => (
          <div key={i}>
            <div className="rpt-ss-l">{s.l}</div>
            <div className="rpt-ss-v">{s.v ?? '—'}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Sub-tab bar ───────────────────────────────────────────────────────────────

const SUB_TABS = [
  { id:'overview',    n:'01', label:'Overview'    },
  { id:'markers',     n:'02', label:'All Markers' },
  { id:'risk',        n:'03', label:'Disease Risk'},
  { id:'trajectory',  n:'04', label:'Trajectory'  },
  { id:'convergence', n:'05', label:'Convergence' },
  { id:'actions',     n:'06', label:'Action Plan' },
  { id:'lifestyle',   n:'07', label:'Lifestyle'   },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function DoctorTriageView({ report, patient, allReports = [] }) {
  const [subTab, setSubTab] = useState('overview');

  useEffect(() => { injectCss(); }, []);

  if (!report) return (
    <div style={{ padding:'40px 16px', textAlign:'center', color:'var(--rpt-ink-4)' }}>
      <div style={{ fontSize:36, marginBottom:12 }}>🧬</div>
      <div style={{ fontFamily:'var(--rpt-ff)', fontSize:18, color:'var(--rpt-navy)', marginBottom:8 }}>
        No triage report available
      </div>
      <div style={{ fontSize:13 }}>Run a triage from the navigator portal to generate the first report.</div>
    </div>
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

  return (
    <div style={{ background:'var(--rpt-bg)', borderRadius:12, padding:'20px 24px' }}>

      <ReportHeader report={report} patient={patientAdapted} />

      {/* Sub-tab bar — styled exactly like the modal's rpt-tabs */}
      <div className="rpt-tabs">
        {SUB_TABS.map(t => (
          <button
            key={t.id}
            type="button"
            className={`rpt-tab${subTab === t.id ? ' active' : ''}`}
            onClick={() => setSubTab(t.id)}
          >
            <span className="rpt-tab-n">{t.n}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Tab content — rendered directly, no portal */}
      <div>
        {subTab === 'overview'    && <OverviewTab    triage={triageResult} markers={markers} missing={allMissing} />}
        {subTab === 'markers'     && <MarkersTab     markers={markers} rfMarkers={rfMarkers} triage={triageResult} />}
        {subTab === 'risk'        && <RiskTab        triage={triageResult} markers={markers} />}
        {subTab === 'trajectory'  && <TrajectoryTab  triage={triageResult} markers={markers} history={triageHistory} healthRecord={healthRecord} />}
        {subTab === 'convergence' && <ConvergenceTab triage={triageResult} markers={markers} />}
        {subTab === 'actions'     && <ActionPlanTab  triage={triageResult} missing={allMissing} patientId={patientAdapted?.id} recordId={healthRecord.id} navigatorId={null} patient={patientAdapted} drawDate={healthRecord.drawDate} />}
        {subTab === 'lifestyle'   && <LifestyleTab   triage={triageResult} patientId={patientAdapted?.id} recordId={healthRecord.id} />}
      </div>

      <div className="rpt-footer" style={{ marginTop:24 }}>
        <span>🔒 Read-only doctor view · Data is private and secure</span>
        <span>© 2026 Previu Health · AI-assisted report</span>
      </div>
    </div>
  );
}
