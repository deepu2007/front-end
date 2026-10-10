// src/components/labtriage/LabTriageEngine.js
// Triage: Claude AI (LLM). Random Forest removed (Sep 2026, not performing well).
// Sprint 8: CanonicalThreshold Registry wired in.
//   - Marker severity now comes from POST /api/threshold/classify (India registry)
//   - Falls back to RFModel hardcoded thresholds if registry call fails
//   - Expanded from cardiac-only to full preventive panel (10 domains)
//   - Acute cardiac markers (troponin, ckmb, bnp) remain RF-only (not in preventive registry)

import React, { useState, useRef } from 'react';
import Icon from '../Icon';
import api from '../../services/api';
// RFModel.js and its Random Forest UI (AgreementBanner, FeatureImportanceBar,
// FEATURE_IMPORTANCE) fully removed (Sep 2026, RF disabled — not performing well).
// ── Session persistence ───────────────────────────────────────────────────────
// Only the input mode (text / markers / upload) is kept in sessionStorage, keyed
// by patientId, so a refresh returns to the same tab. Report text, extracted PDF
// text and typed marker values are deliberately NOT persisted: they carry patient
// identifiers and health data, and anything in web storage is readable by any
// script on the page (XSS) and lingers on shared devices until the tab closes.
const SESSION_KEY = (patientId) => `previu_triage_${patientId}`;

const loadSession = (patientId) => {
  if (!patientId) return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY(patientId));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    // Entries written before this change also hold report text / marker values:
    // drop them on first read instead of leaving PII in storage until the tab closes.
    if (saved && (saved.reportText || saved.extractedText || saved.markerValues)) {
      sessionStorage.setItem(SESSION_KEY(patientId), JSON.stringify({ mode: saved.mode }));
    }
    return saved && saved.mode ? { mode: saved.mode } : null;
  } catch { return null; }
};

const saveSession = (patientId, data) => {
  if (!patientId) return;
  try { sessionStorage.setItem(SESSION_KEY(patientId), JSON.stringify({ mode: data.mode })); } catch { /* quota */ }
};

const clearSession = (patientId) => {
  if (!patientId) return;
  try { sessionStorage.removeItem(SESSION_KEY(patientId)); } catch { /* ignore */ }
};

import {
  classifyMarkers,
  buildClassifyPayload,
  buildClassifyPayloadFromClaude,
  severityToStatus,
  buildRegistryResultMap,
} from '../../services/thresholdApi';

// ── PDF extraction ────────────────────────────────────────────────────────────
const loadPdfJs = () => new Promise((resolve, reject) => {
  if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
  const script = document.createElement('script');
  script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  script.onload = () => {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    resolve(window.pdfjsLib);
  };
  script.onerror = () => reject(new Error('Failed to load pdf.js'));
  document.head.appendChild(script);
});

const extractPdfText = async (file) => {
  const lib = await loadPdfJs();
  const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map(item => item.str).join(' ') + '\n';
  }
  return text.trim();
};

// ── Marker input fields (expanded from cardiac-only to full preventive panel) ─
// Grouped by domain. Acute cardiac markers kept for RF model.
const MARKER_FIELDS = [
  // METABOLIC
  { id: 'hba1c',    label: 'HbA1c',             unit: '%',      placeholder: 'e.g. 5.5',   domain: 'MET',  canonicalCode: 'MET.HBA1C' },
  { id: 'fbs',      label: 'Fasting Glucose',    unit: 'mg/dL',  placeholder: 'e.g. 88',    domain: 'MET',  canonicalCode: 'MET.GLU'   },
  // CARDIOVASCULAR
  { id: 'ldl',      label: 'LDL / ApoB',         unit: 'mg/dL',  placeholder: 'e.g. 100',   domain: 'CARD', canonicalCode: 'CARD.APOB' },
  { id: 'hdl',      label: 'HDL Chol.',           unit: 'mg/dL',  placeholder: 'e.g. 50',    domain: 'CARD', canonicalCode: null        }, // used for TG/HDL ratio only
  { id: 'trig',     label: 'Triglycerides',       unit: 'mg/dL',  placeholder: 'e.g. 120',   domain: 'CARD', canonicalCode: 'CARD.TGHDL'},
  { id: 'crp',      label: 'hs-CRP',              unit: 'mg/L',   placeholder: 'e.g. 2.0',   domain: 'CARD', canonicalCode: 'CARD.HSCR' },
  { id: 'hcy',      label: 'Homocysteine',        unit: 'µmol/L', placeholder: 'e.g. 12',    domain: 'CARD', canonicalCode: 'CARD.HCY'  },
  // RENAL
  { id: 'egfr',     label: 'eGFR',                unit: 'mL/min', placeholder: 'e.g. 75',    domain: 'REN',  canonicalCode: 'REN.EGFR'  },
  // THYROID
  { id: 'tsh',      label: 'TSH',                 unit: 'mIU/L',  placeholder: 'e.g. 2.1',   domain: 'THYR', canonicalCode: 'THYR.TSH'  },
  // NUTRITION
  { id: 'vitd',     label: 'Vitamin D',           unit: 'ng/mL',  placeholder: 'e.g. 32',    domain: 'NUT',  canonicalCode: 'NUT.VITD'  },
  { id: 'b12',      label: 'Vitamin B12',         unit: 'pg/mL',  placeholder: 'e.g. 320',   domain: 'NUT',  canonicalCode: 'NUT.B12'   },
  // HAEMATOLOGY
  { id: 'hb',       label: 'Haemoglobin',         unit: 'g/dL',   placeholder: 'e.g. 13.5',  domain: 'HAE',  canonicalCode: 'HAE.HB'    },
  // ACUTE CARDIAC (RF-only — not in preventive registry)
  { id: 'troponin', label: 'Troponin I',          unit: 'ng/mL',  placeholder: 'e.g. 0.04',  domain: 'CARD_ACUTE', canonicalCode: null },
  { id: 'ckmb',     label: 'CK-MB',               unit: 'U/L',    placeholder: 'e.g. 12',    domain: 'CARD_ACUTE', canonicalCode: null },
  { id: 'bnp',      label: 'BNP',                 unit: 'pg/mL',  placeholder: 'e.g. 100',   domain: 'CARD_ACUTE', canonicalCode: null },
];

// Domain display config — maps domain key to label and CSS token
const DOMAIN_CONFIG = {
  MET:        { label: 'Metabolic',          color: 'var(--amber)',    bg: 'var(--amber-bg)'   },
  CARD:       { label: 'Cardiovascular',     color: 'var(--red)',      bg: 'var(--red-bg)'     },
  REN:        { label: 'Renal',              color: 'var(--blue)',     bg: 'var(--blue-bg)'    },
  THYR:       { label: 'Thyroid',            color: 'var(--purple)',   bg: 'var(--purple-bg)'  },
  NUT:        { label: 'Nutrition',          color: 'var(--green)',    bg: 'var(--green-bg)'   },
  HAE:        { label: 'Haematology',        color: 'var(--blue)',     bg: 'var(--blue-bg)'    },
  CARD_ACUTE: { label: 'Acute Cardiac (RF only)', color: 'var(--red)', bg: 'var(--red-bg)'    },
};

// ── Helpers ───────────────────────────────────────────────────────────────────
// Colour dot instead of an emoji: emoji ignore the theme and currentColor. The
// text label always sits beside it, so colour is never the only signal.
const DOT_COLOR = { normal: 'var(--green)', elevated: 'var(--amber)', critical: 'var(--red)', low: 'var(--blue)' };
function StatusDot({ status }) {
  return <span aria-hidden="true" style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: DOT_COLOR[status] || 'var(--text-muted)' }} />;
}
const RISK_DOT_STATUS = { low: 'normal', moderate: 'elevated', high: 'critical' };
const RISK_COLOR  = { low: 'var(--green)',  moderate: 'var(--amber)', high: 'var(--red)' };
const RISK_BG     = { low: 'var(--green-bg)', moderate: 'var(--amber-bg)', high: 'var(--red-bg)' };
const RISK_BORDER = { low: 'var(--green)', moderate: 'var(--amber)', high: 'var(--red)' };

// Map registry severityLevel to a user-friendly ref range label
const SEVERITY_LABEL = {
  OPTIMAL:             'Optimal (India)',
  AMBER:               'Borderline (India)',
  RED:                 'Elevated (India)',
  CRITICAL:            'Critical (India)',
  WATCHFUL:            'Watch (India)',
  CRISIS:              'Crisis (India)',
  CONDITIONAL_PENDING: 'Context needed',
  UNCLASSIFIED:        '—',
};

// ── Subcomponents ─────────────────────────────────────────────────────────────

function RegistryBadge({ result }) {
  if (!result || result.severityLevel === 'UNCLASSIFIED') return null;
  const colorMap = {
    OPTIMAL:  { color: 'var(--green)',  bg: 'var(--green-bg)'  },
    AMBER:    { color: 'var(--amber)',  bg: 'var(--amber-bg)'  },
    RED:      { color: 'var(--red)',    bg: 'var(--red-bg)'    },
    CRITICAL: { color: 'var(--red)',    bg: 'var(--red-bg)'    },
    CRISIS:   { color: 'var(--red)',    bg: 'var(--red-bg)'    },
    WATCHFUL: { color: 'var(--amber)',  bg: 'var(--amber-bg)'  },
  };
  const { color, bg } = colorMap[result.severityLevel] || { color: 'var(--text-muted)', bg: 'var(--bg-subtle)' };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      padding: '2px 8px', borderRadius: 100,
      fontSize: 10, fontWeight: 700, letterSpacing: 0.5,
      background: bg, color, fontFamily: 'var(--font-body)',
      textTransform: 'uppercase',
    }}>
      {result.severityLevel}
    </span>
  );
}

function OncologyHoldBanner() {
  return (
    <div style={{
      padding: '10px 14px', borderRadius: 8, marginBottom: 16,
      background: 'var(--red-bg)', border: '1px solid var(--red)',
      fontSize: 13, color: 'var(--red)', fontFamily: 'var(--font-body)',
      display: 'flex', alignItems: 'center', gap: 8,
    }}>
      <Icon name="lock" size={16} />
      <strong>Oncology Hold — Dr. Ajay review required before any patient communication.</strong>
    </div>
  );
}

function AcuteAlertBanner() {
  return (
    <div style={{
      padding: '10px 14px', borderRadius: 8, marginBottom: 16,
      background: 'var(--red-bg)', border: '1px solid var(--red)',
      fontSize: 13, color: 'var(--red)', fontFamily: 'var(--font-body)',
      display: 'flex', alignItems: 'center', gap: 8,
    }}>
      <Icon name="alert" size={16} />
      <strong>CRITICAL result detected — same-day physician review required.</strong>
    </div>
  );
}

function RiskBadge({ level }) {
  if (!level) return null;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '5px 14px', borderRadius: 100,
      fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
      letterSpacing: 0.5, textTransform: 'uppercase',
      background: RISK_BG[level], color: RISK_COLOR[level], border: `1px solid ${RISK_BORDER[level]}`,
    }}>
      <StatusDot status={RISK_DOT_STATUS[level]} /> {level.toUpperCase()} RISK
    </span>
  );
}

function ScoreBar({ score, level }) {
  return (
    <div style={{ margin: '8px 0 4px' }}>
      <div style={{ height: 7, background: 'var(--bg-canvas)', borderRadius: 100, overflow: 'hidden' }}>
        <div style={{
          height: '100%', borderRadius: 100,
          width: `${score ?? 0}%`,
          background: level === 'high'     ? 'var(--red)'
                    : level === 'moderate' ? 'var(--amber)'
                    :                        'var(--green)',
          transition: 'width 1s cubic-bezier(.16,1,.3,1)',
        }} />
      </div>
    </div>
  );
}

function ModelCard({ title, subtitle, badge, children, accent }) {
  return (
    <div style={{
      background: 'var(--bg-surface)', border: `1px solid ${accent}30`,
      borderRadius: 12, padding: 20, flex: 1, minWidth: 0,
      boxShadow: `0 2px 12px ${accent}12`,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.2px', color: accent, marginBottom: 2, fontFamily: 'var(--font-body)' }}>
            {subtitle}
          </div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 17, color: 'var(--brand-dark)' }}>
            {title}
          </div>
        </div>
        {badge}
      </div>
      {children}
    </div>
  );
}

// Registry results panel — shown above the dual model cards
function RegistryResultsPanel({ registryResponse, registryError }) {
  if (registryError) {
    return (
      <div style={{
        padding: '10px 14px', borderRadius: 8, marginBottom: 20,
        background: 'var(--amber-bg)', border: '1px solid var(--amber)',
        fontSize: 12, color: 'var(--amber)', fontFamily: 'var(--font-body)',
      }}>
        ⚠ India registry unavailable — marker status shown from RF model thresholds only.
      </div>
    );
  }
  if (!registryResponse?.results?.length) return null;

  // Group by domain for display
  const domainGroups = {};
  registryResponse.results.forEach(r => {
    const domain = r.biomarkerCode.split('.')[0];
    if (!domainGroups[domain]) domainGroups[domain] = [];
    domainGroups[domain].push(r);
  });

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{
        fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.2px',
        color: 'var(--text-secondary)', marginBottom: 10, fontFamily: 'var(--font-body)',
        display: 'flex', alignItems: 'center', gap: 8,
      }}>
        <span style={{ padding: '2px 8px', background: 'var(--purple-bg)', color: 'var(--purple)', borderRadius: 4 }}>
          IP Layer 2
        </span>
        India CanonicalThreshold Registry — per-marker classification
      </div>

      {Object.entries(domainGroups).map(([domain, results]) => {
        const cfg = DOMAIN_CONFIG[domain] || { label: domain, color: 'var(--text-secondary)', bg: 'var(--bg-subtle)' };
        return (
          <div key={domain} style={{ marginBottom: 12 }}>
            <div style={{
              fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px',
              color: cfg.color, marginBottom: 6, fontFamily: 'var(--font-body)',
            }}>
              {cfg.label}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {results.map(r => (
                <div key={r.biomarkerCode} style={{
                  padding: '8px 12px', borderRadius: 8,
                  background: 'var(--bg-surface)', border: '1px solid var(--bg-hover)',
                  minWidth: 140,
                }}>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontFamily: 'var(--font-body)', marginBottom: 4 }}>
                    {r.biomarkerCode}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>
                      {r.submittedValue}
                    </span>
                    <RegistryBadge result={r} />
                  </div>
                  {r.autoAction && r.severityLevel !== 'OPTIMAL' && (
                    <div style={{
                      fontSize: 10, color: 'var(--text-muted)', marginTop: 4,
                      fontFamily: 'var(--font-body)', lineHeight: 1.4,
                    }}>
                      {r.autoAction.length > 60 ? r.autoAction.slice(0, 60) + '…' : r.autoAction}
                    </div>
                  )}
                  {r.oncologyHold && (
                    <div style={{ fontSize: 10, color: 'var(--red)', marginTop: 2, fontWeight: 700 }}>
                      Hold — Dr. Ajay
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MarkersTable({ markers, showContribution, registryMap }) {
  if (!markers?.length) return null;
  return (
    <div style={{ overflowX: 'auto', marginBottom: 16 }}>
      <table className="lt-markers-table">
        <thead>
          <tr>
            <th>Marker</th>
            <th>Value</th>
            <th>Reference</th>
            <th>Status</th>
            {registryMap && <th>India Registry</th>}
            {showContribution && <th>RF Weight</th>}
          </tr>
        </thead>
        <tbody>
          {markers.map((m, i) => {
            // Look up registry result for this marker if available
            const regResult = registryMap?.[m.canonicalCode] || null;
            const displayStatus = regResult
              ? severityToStatus(regResult.severityLevel)
              : (m.status ?? 'normal');
            return (
              <tr key={i}>
                <td><strong>{m.name}</strong></td>
                <td><span className="lt-marker-val">{typeof m.value === 'number' ? m.value.toFixed(2) : (m.value ?? '—')}</span></td>
                <td><span className="lt-marker-ref">{m.ref ?? m.reference ?? '—'}</span></td>
                <td>
                  <span className={`lt-status ${displayStatus === 'low' ? 'low' : displayStatus}`}>
                    <StatusDot status={displayStatus} /> {displayStatus.toUpperCase()}
                  </span>
                </td>
                {registryMap && (
                  <td>
                    {regResult
                      ? <RegistryBadge result={regResult} />
                      : <span style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-body)' }}>RF only</span>
                    }
                  </td>
                )}
                {showContribution && (
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ width: 50, height: 5, background: 'var(--bg-canvas)', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{ width: `${Math.min((m.contribution ?? 0) * 500, 100)}%`, height: '100%', background: 'var(--brand-accent)', borderRadius: 3 }} />
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        {((m.contribution ?? 0) * 100).toFixed(0)}%
                      </span>
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// AgreementBanner and FeatureImportanceBar removed (Sep 2026, RF disabled) —
// both were Random Forest-only UI with no remaining caller.

// ── Main component ────────────────────────────────────────────────────────────
/**
 * LabTriageEngine
 * @param {object} patient - { id, firstName, lastName, age, gender, bloodType }
 */
function extractRfFeatures(claudeMarkers, manualValues) {
  const result = {};
  if (claudeMarkers) {
    claudeMarkers.forEach(m => {
      const val  = parseFloat(m.value);
      if (isNaN(val)) return;
      const name = (m.name ?? '').toLowerCase();
      if (name.includes('ldl'))                                      result.ldl           = val;
      else if (name.includes('hdl'))                                 result.hdl           = val;
      else if (name.includes('trig'))                                result.triglycerides = val;
      else if (name.includes('hs-crp') || name.includes('hscrp') || (name.includes('crp') && name.includes('sens'))) result.hsCrp = val;
      else if (name.includes('crp') && !name.includes('micro'))     result.hsCrp         = val;
      else if (name.includes('hba1c') || name.includes('glycated')) result.hba1c         = val;
      else if (name.includes('egfr'))                                result.egfr          = val;
      else if (name.includes('troponin'))                            result.troponin      = val;
      else if (name.includes('ck-mb') || name.includes('ckmb'))     result.ckmb          = val;
      else if (name.includes('bnp'))                                 result.bnp           = val;
      else if (name.includes('homocyst'))                            result.homocysteine  = val;
      else if (name.includes('fasting glucose') || name.includes('fbs') || name.includes('fbg')) result.fastingGlucose = val;
      else if (name.includes('tsh'))                                 result.tsh           = val;
      else if (name.includes('vitamin d') || name.includes('25-oh')) result.vitD         = val;
      else if (name.includes('b12') || name.includes('cobalamin'))  result.b12           = val;
      else if ((name.includes('haemoglobin') || name.includes('hemoglobin')) && !name.includes('hba1c')) result.haemoglobin = val;
    });
  }
  if (manualValues) {
    if (manualValues.ldl)      result.ldl           = parseFloat(manualValues.ldl);
    if (manualValues.hdl)      result.hdl           = parseFloat(manualValues.hdl);
    if (manualValues.trig)     result.triglycerides = parseFloat(manualValues.trig);
    if (manualValues.crp)      result.hsCrp         = parseFloat(manualValues.crp);
    if (manualValues.hba1c)    result.hba1c         = parseFloat(manualValues.hba1c);
    if (manualValues.egfr)     result.egfr          = parseFloat(manualValues.egfr);
    if (manualValues.troponin) result.troponin      = parseFloat(manualValues.troponin);
    if (manualValues.ckmb)     result.ckmb          = parseFloat(manualValues.ckmb);
    if (manualValues.bnp)      result.bnp           = parseFloat(manualValues.bnp);
    if (manualValues.hcy)      result.homocysteine  = parseFloat(manualValues.hcy);
    if (manualValues.fbs)      result.fastingGlucose = parseFloat(manualValues.fbs);
    if (manualValues.tsh)      result.tsh           = parseFloat(manualValues.tsh);
    if (manualValues.vitd)     result.vitD          = parseFloat(manualValues.vitd);
    if (manualValues.b12)      result.b12           = parseFloat(manualValues.b12);
    if (manualValues.hb)       result.haemoglobin   = parseFloat(manualValues.hb);
  }
  return result;
}

export default function LabTriageEngine({ patient }) {
  // Restore the input mode on mount (report content is intentionally not restored)
  const savedSession = loadSession(patient?.id);

  const [mode,              setMode]              = useState(savedSession?.mode || 'text');
  const [reportText,        setReportText]        = useState('');
  const [markerValues,      setMarkerValues]      = useState({});
  const [uploadedFile,      setUploadedFile]      = useState(null);  // files cannot be persisted
  const [extractedText,     setExtractedText]     = useState('');
  const [extracting,        setExtracting]        = useState(false);
  const [dragOver,          setDragOver]          = useState(false);
  const [loading,           setLoading]           = useState(false);
  const [claudeResult,      setClaudeResult]      = useState(null);
  const [rfResult,          setRfResult]          = useState(null);
  const [registryResponse,  setRegistryResponse]  = useState(null);  // NEW: registry result
  const [registryError,     setRegistryError]     = useState(null);   // NEW: graceful fallback
  const [error,             setError]             = useState(null);
  const fileInputRef = useRef();

  // Persist only the input mode (see saveSession) — never report text or marker values.
  // After a refresh the navigator re-enters the report; that is the privacy trade-off.
  const patientId = patient?.id;
  React.useEffect(() => {
    if (!patientId) return;
    saveSession(patientId, { mode });
  }, [patientId, mode]);

  // Patient gender/age for registry classify call
  // patientId declared above in session persistence useEffect
  const patientGender = patient?.gender?.toUpperCase() === 'FEMALE' ? 'F'
                      : patient?.gender?.toUpperCase() === 'MALE'   ? 'M'
                      : 'ALL';
  const patientAge = patient?.age || null;

  // ── build lab text ──────────────────────────────────────────────────────────
  const buildLabText = () => {
    let text = '';
    if (patient) {
      text += `Patient: ${patient.firstName} ${patient.lastName}`;
      if (patient.age)       text += `, Age: ${patient.age}`;
      if (patient.gender)    text += `, Gender: ${patient.gender}`;
      if (patient.bloodType) text += `, Blood Type: ${patient.bloodType}`;
      text += '\n\n';
    }
    if (mode === 'text')    text += reportText;
    else if (mode === 'markers') {
      text += 'Lab Markers:\n';
      MARKER_FIELDS.forEach(({ id, label, unit }) => {
        if (markerValues[id]) text += `${label}: ${markerValues[id]} ${unit}\n`;
      });
    } else if (mode === 'upload') {
      text += extractedText || `Lab report file: ${uploadedFile?.name}`;
    }
    return text;
  };

  // ── file handling ───────────────────────────────────────────────────────────
  const processFile = async (file) => {
    setUploadedFile({ name: file.name, size: file.size });
    setExtractedText('');
    setError(null);
    if (file.type === 'application/pdf') {
      setExtracting(true);
      try {
        const text = await extractPdfText(file);
        if (text.length < 50) setError('PDF appears scanned. Please use "Paste Report" and paste the text manually.');
        else setExtractedText(text);
      } catch (err) {
        setError('Could not read PDF: ' + err.message);
      } finally {
        setExtracting(false);
      }
    } else if (file.type === 'text/plain') {
      const reader = new FileReader();
      reader.onload = (e) => setExtractedText(e.target.result);
      reader.readAsText(file);
    } else {
      setError('Image files cannot be read. Please use "Paste Report" tab.');
    }
  };

  // ── run analysis ────────────────────────────────────────────────────────────
  const runAnalysis = async () => {
    setError(null);
    if (mode === 'text'    && !reportText.trim())                          { setError('Please paste a lab report.'); return; }
    if (mode === 'markers' && !Object.values(markerValues).some(Boolean)) { setError('Please enter at least one marker value.'); return; }
    if (mode === 'upload'  && !uploadedFile)                               { setError('Please upload a file first.'); return; }
    if (mode === 'upload'  && extracting)                                  { setError('Still reading PDF…'); return; }
    if (mode === 'upload'  && !extractedText)                              { setError('Could not extract text. Please paste the report manually.'); return; }

    setLoading(true);
    setClaudeResult(null);
    setRfResult(null);
    setRegistryResponse(null);
    setRegistryError(null);

    try {
      // ── 1. Claude AI (backend) — runs in parallel with registry call ──────
      const claudePromise = api.post('/triage/cardiac', { labText: buildLabText(), patientId });

      // ── 2. CanonicalThreshold Registry (backend) — IP Layer 2 ────────────
      // Runs in parallel with Claude. Graceful fallback if unavailable.
      let registryPromise = null;
      if (mode === 'markers') {
        const payload = buildClassifyPayload(markerValues, patientGender, patientAge);
        if (payload.length > 0) {
          registryPromise = classifyMarkers(patient?.id || 'unknown', payload)
            .catch(err => {
              console.warn('ThresholdRegistry unavailable — falling back to RF thresholds:', err.message);
              return null; // graceful fallback — RF continues without registry
            });
        }
      }

      // ── 3. RF model — DISABLED (Sep 2026, not performing well) ───────────
      // Used to POST /api/rf-score here; skipped now, same as useAutoTriage.js
      // — the endpoint always answers null anyway. hasResults below no longer
      // depends on rfResult, so leaving it unset (null) is correct as-is.

      // ── 4. Await Claude ───────────────────────────────────────────────────
      const response = await claudePromise;
      if (!response.data.success && response.data.error) throw new Error(response.data.error);
      const parsed = JSON.parse(response.data.result.replace(/```json|```/g, '').trim());
      setClaudeResult(parsed);

      // ── 5. If text/upload mode, run registry now using Claude markers ─────
      // RF step here is DISABLED too — see step 3's comment.
      if (mode !== 'markers') {
        // Registry call for text/upload mode using Claude's parsed markers
        if (parsed.markers?.length > 0) {
          const payload = buildClassifyPayloadFromClaude(parsed.markers, patientGender, patientAge);
          if (payload.length > 0) {
            registryPromise = classifyMarkers(patient?.id || 'unknown', payload)
              .catch(err => {
                console.warn('ThresholdRegistry unavailable:', err.message);
                return null;
              });
          }
        }
      }

      // ── 6. Resolve registry response ──────────────────────────────────────
      if (registryPromise) {
        const regResponse = await registryPromise;
        if (regResponse?.data) {
          setRegistryResponse(regResponse.data);
          if (regResponse.data.oncologyHoldCount > 0 || regResponse.data.hasAcuteAlert) {
            // These flags are surfaced in the UI — no action needed here
          }
        } else {
          setRegistryError('Registry unavailable');
        }
      }

    } catch (err) {
      setError('Analysis failed: ' + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  // Allow navigator to explicitly clear the saved session
  const handleClearSession = () => {
    clearSession(patient?.id);
    setMode('text');
    setReportText('');
    setMarkerValues({});
    setExtractedText('');
    setUploadedFile(null);
    setClaudeResult(null);
    setRfResult(null);
    setRegistryResponse(null);
    setRegistryError(null);
    setError(null);
  };

  // RF disabled — results no longer wait on rfResult, which is never set now.
  const hasResults = !!claudeResult;
  const registryMap = buildRegistryResultMap(registryResponse);

  // ── render ──────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Patient banner */}
      {patient && (
        <div className="lt-patient-banner">
          <div className="lt-patient-avatar">{patient.firstName?.[0]}{patient.lastName?.[0]}</div>
          <div>
            <div className="lt-patient-name">{patient.firstName} {patient.lastName}</div>
            <div className="lt-patient-meta">
              {patient.age       ? `Age ${patient.age}`                 : ''}
              {patient.gender    ? ` · ${patient.gender}`               : ''}
              {patient.bloodType ? ` · Blood type ${patient.bloodType}` : ''}
            </div>
          </div>
        </div>
      )}

      {/* Mode tabs */}
      <div className="lt-mode-tabs">
        {['text', 'markers', 'upload'].map(m => (
          <button key={m} className={`lt-mode-tab${mode === m ? ' active' : ''}`} onClick={() => setMode(m)}>
            {m === 'text' ? 'Paste Report' : m === 'markers' ? 'Enter Markers' : 'Upload PDF'}
          </button>
        ))}
      </div>

      {/* Text */}
      {mode === 'text' && (
        <textarea className="lt-textarea" value={reportText} onChange={e => setReportText(e.target.value)}
          placeholder={`Paste lab report text here...\n\nExample:\nHbA1c: 5.7%\nFasting Glucose: 94 mg/dL\nhs-CRP: 1.3 mg/L\nTSH: 2.8 mIU/L\nVitamin D: 28 ng/mL\neGFR: 101 mL/min`} />
      )}

      {/* Markers — grouped by domain */}
      {mode === 'markers' && (
        <div>
          {Object.entries(DOMAIN_CONFIG).map(([domain, cfg]) => {
            const fields = MARKER_FIELDS.filter(f => f.domain === domain);
            if (!fields.length) return null;
            return (
              <div key={domain} style={{ marginBottom: 16 }}>
                <div style={{
                  fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px',
                  color: cfg.color, marginBottom: 8, fontFamily: 'var(--font-body)',
                  display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <span style={{ padding: '1px 6px', background: cfg.bg, borderRadius: 4 }}>
                    {cfg.label}
                  </span>
                  {domain === 'CARD_ACUTE' && (
                    <span style={{ fontSize: 9, color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      RF model only — not in preventive registry
                    </span>
                  )}
                </div>
                <div className="lt-markers-grid">
                  {fields.map(({ id, label, unit, placeholder }) => (
                    <div key={id} className="lt-field-group">
                      <label className="lt-field-label">
                        {label} <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>({unit})</span>
                      </label>
                      <input className="lt-field-input" type="number" step="any" placeholder={placeholder}
                        value={markerValues[id] ?? ''}
                        onChange={e => setMarkerValues(prev => ({ ...prev, [id]: e.target.value }))} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload */}
      {mode === 'upload' && (
        <>
          <div className={`lt-upload-zone${dragOver ? ' dragover' : ''}`}
            onClick={() => !extracting && fileInputRef.current.click()}
            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) processFile(f); }}>
            <div className="lt-upload-icon"><Icon name={extracting ? 'clock' : 'document'} size={28} /></div>
            <div className="lt-upload-text">
              {extracting ? <><strong>Reading PDF…</strong><br />Extracting lab values</> : <><strong>Click to upload</strong> or drag & drop<br />PDF or TXT accepted</>}
            </div>
          </div>
          {uploadedFile && !extracting && (
            <div className="lt-file-chip">
              {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
              {extractedText && <span style={{ color: 'var(--green)', marginLeft: 8 }}>✓ Text extracted</span>}
            </div>
          )}
          {extractedText && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ fontSize: 12, color: 'var(--text-muted)', cursor: 'pointer', userSelect: 'none' }}>
                Preview extracted text ({extractedText.length} chars)
              </summary>
              <textarea className="lt-textarea" style={{ minHeight: 80, marginTop: 6, fontSize: 11 }}
                value={extractedText} onChange={e => setExtractedText(e.target.value)} />
            </details>
          )}
        </>
      )}

      <input ref={fileInputRef} type="file" accept=".pdf,.txt" style={{ display: 'none' }}
        onChange={e => { if (e.target.files[0]) processFile(e.target.files[0]); }} />

      {error && (
        <div style={{ color: 'var(--red)', fontSize: 13, marginTop: 10, padding: '8px 12px', background: 'var(--red-bg)', borderRadius: 7, border: '1px solid var(--red)' }}>
          ⚠ {error}
        </div>
      )}

      {/* Session restored indicator */}
      {savedSession && (extractedText || Object.values(markerValues).some(Boolean) || reportText) && !claudeResult && (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 12px', marginBottom: 8,
          background: 'var(--green-bg)', border: '1px solid var(--green)', borderRadius: 7,
          fontSize: 12, color: 'var(--green)',
        }}>
          <span>Previous session restored — your data is ready. Just click Run Analysis.</span>
          <button type="button" onClick={handleClearSession} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-body)',
            padding: '2px 6px', borderRadius: 4,
          }}>Clear</button>
        </div>
      )}

      <button className="lt-run-btn" onClick={runAnalysis} disabled={loading || extracting}>
        {loading ? 'Analysing…' : extracting ? 'Reading PDF…' : 'Run Analysis'}
      </button>

      {/* ── Results ── */}
      <div style={{ marginTop: 24 }}>

        {loading && (
          <div className="lt-loading">
            <div className="lt-loading-dots"><div className="lt-dot" /><div className="lt-dot" /><div className="lt-dot" /></div>
            <div className="lt-loading-text">Running India Registry + Claude…</div>
          </div>
        )}

        {!loading && !hasResults && (
          <div className="lt-result-empty">
            <div className="lt-result-empty-icon"><Icon name="heart" size={32} /></div>
            <div className="lt-result-empty-text">
              Enter lab data and click <strong>Run Analysis</strong> to get India-calibrated severity levels + Claude
            </div>
          </div>
        )}

        {!loading && hasResults && (
          <div>
            {/* Acute alert and oncology hold banners */}
            {registryResponse?.hasAcuteAlert && <AcuteAlertBanner />}
            {registryResponse?.oncologyHoldCount > 0 && <OncologyHoldBanner />}

            {/* India Registry panel — IP Layer 2 */}
            <RegistryResultsPanel
              registryResponse={registryResponse}
              registryError={registryError}
            />

            {/* Agreement banner removed (Sep 2026, RF disabled). It compared
                Claude against a second verdict; there is only one verdict
                now, so there is nothing left to show agreement or
                disagreement between. */}

            {/* Side-by-side model cards — RF card removed (Sep 2026) */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>

              {/* ── Claude AI card ── */}
              <ModelCard
                title="Claude"
                subtitle="Large Language Model · Anthropic"
                accent="var(--brand-dark)"
                badge={<RiskBadge level={claudeResult.risk_level} />}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, color: 'var(--brand-dark)', lineHeight: 1 }}>
                      {claudeResult.risk_score ?? '—'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Risk Score / 100</div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <ScoreBar score={claudeResult.risk_score} level={claudeResult.risk_level} />
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Accuracy ~82% · AUC 0.85
                    </div>
                  </div>
                </div>

                <MarkersTable
                  markers={claudeResult.markers?.map(m => ({ ...m, ref: m.reference }))}
                  showContribution={false}
                  registryMap={registryMap}
                />

                {claudeResult.key_findings && (
                  <div className="lt-findings" style={{ marginBottom: 10 }}>
                    <div className="lt-findings-title">Key Findings</div>
                    <div className="lt-findings-text">{claudeResult.key_findings}</div>
                  </div>
                )}

                {claudeResult.recommendation && (
                  <div className="lt-recommendation">
                    <div className="lt-recommendation-title">Recommendation</div>
                    <div className="lt-recommendation-text">{claudeResult.recommendation}</div>
                  </div>
                )}

                {claudeResult.missing_markers?.length > 0 && (
                  <div className="lt-missing" style={{ marginTop: 10 }}>
                    <span>⚠</span>
                    <span><strong>Missing:</strong> {claudeResult.missing_markers.join(', ')}</span>
                  </div>
                )}
              </ModelCard>

              {/* Random Forest card removed (Sep 2026, RF disabled), along
                  with its supporting FeatureImportanceBar/FEATURE_IMPORTANCE. */}
            </div>

            {/* Disclaimer */}
            <div className="lt-disclaimer">
              <strong>⚠ Disclaimer:</strong> All models are for clinical navigation only. Not a substitute for physician diagnosis. India-calibrated thresholds from Previu CanonicalThreshold Registry v2026-Q2 (ICMR guidelines). Oncology markers require Dr. Ajay review before patient communication.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

