// src/components/labtriage/LabTriageEngine.js
// Dual-model triage: Claude AI (LLM) + Random Forest (in-browser)
// Sprint 8: CanonicalThreshold Registry wired in.
//   - Marker severity now comes from POST /api/threshold/classify (India registry)
//   - Falls back to RFModel hardcoded thresholds if registry call fails
//   - Expanded from cardiac-only to full preventive panel (10 domains)
//   - Acute cardiac markers (troponin, ckmb, bnp) remain RF-only (not in preventive registry)

import React, { useState, useRef } from 'react';
import api from '../../services/api';
// RFModel.js fully removed — RF scoring is server-side via POST /api/rf-score
// FEATURE_IMPORTANCE kept inline for the missing-keys display in the UI
const FEATURE_IMPORTANCE = [
  { feature: 'LDL Cholesterol',  importance: 0.18, key: 'ldl'          },
  { feature: 'HDL Cholesterol',  importance: 0.14, key: 'hdl'          },
  { feature: 'Triglycerides',    importance: 0.12, key: 'triglycerides' },
  { feature: 'hs-CRP',           importance: 0.13, key: 'hsCrp'        },
  { feature: 'HbA1c',            importance: 0.10, key: 'hba1c'        },
  { feature: 'eGFR',             importance: 0.09, key: 'egfr'         },
  { feature: 'Troponin I',       importance: 0.11, key: 'troponin'     },
  { feature: 'CK-MB',            importance: 0.06, key: 'ckmb'         },
  { feature: 'BNP',              importance: 0.10, key: 'bnp'          },
  { feature: 'Homocysteine',     importance: 0.07, key: 'homocysteine' },
];
// ── Session persistence ───────────────────────────────────────────────────────
// Persists extracted text and marker values in sessionStorage keyed by patientId.
// Survives page refresh within the same browser tab.
// Cleared automatically when the session ends (tab close).
const SESSION_KEY = (patientId) => `previu_triage_${patientId}`;

const loadSession = (patientId) => {
  if (!patientId) return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY(patientId));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

const saveSession = (patientId, data) => {
  if (!patientId) return;
  try { sessionStorage.setItem(SESSION_KEY(patientId), JSON.stringify(data)); } catch { /* quota */ }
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
const STATUS_DOT  = { normal: '🟢', elevated: '🟡', critical: '🔴', low: '🔵' };
const RISK_EMOJI  = { low: '🟢', moderate: '🟡', high: '🔴' };
const RISK_COLOR  = { low: 'var(--green)',  moderate: 'var(--amber)', high: 'var(--red)' };
const RISK_BG     = { low: 'var(--green-bg)', moderate: 'var(--amber-bg)', high: 'var(--red-bg)' };
const RISK_BORDER = { low: '#a8dfc0', moderate: '#f0d090', high: '#f0b0b0' };

// Map registry severityLevel to a user-friendly ref range label
const SEVERITY_LABEL = {
  OPTIMAL:             '✅ Optimal (India)',
  AMBER:               '⚠️ Borderline (India)',
  RED:                 '🔴 Elevated (India)',
  CRITICAL:            '🚨 Critical (India)',
  WATCHFUL:            '👁 Watch (India)',
  CRISIS:              '🚨 Crisis (India)',
  CONDITIONAL_PENDING: '⚠️ Context needed',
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
      <span>🔒</span>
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
      <span>🚨</span>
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
      {RISK_EMOJI[level]} {level.toUpperCase()} RISK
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
          background: level === 'high'     ? 'linear-gradient(90deg,var(--red),#e86060)'
                    : level === 'moderate' ? 'linear-gradient(90deg,var(--amber),#f0c050)'
                    :                        'linear-gradient(90deg,var(--green),#5ed99a)',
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
                      🔒 Hold — Dr. Ajay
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
                    {STATUS_DOT[displayStatus] ?? '⚪'} {displayStatus.toUpperCase()}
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

function AgreementBanner({ claudeLevel, rfLevel }) {
  const agree = claudeLevel === rfLevel;
  return (
    <div style={{
      padding: '10px 16px', borderRadius: 8, marginBottom: 20,
      display: 'flex', alignItems: 'center', gap: 10,
      background: agree ? 'var(--green-bg)' : 'var(--amber-bg)',
      border: `1px solid ${agree ? '#a8dfc0' : '#f0d090'}`,
      fontSize: 13, fontFamily: 'var(--font-body)',
    }}>
      <span style={{ fontSize: 18 }}>{agree ? '✅' : '⚠️'}</span>
      <div>
        <strong style={{ color: agree ? 'var(--green)' : 'var(--amber)' }}>
          {agree ? 'Models agree' : 'Models differ'}
        </strong>
        <span style={{ color: 'var(--text-secondary)', marginLeft: 6 }}>
          {agree
            ? `Both Claude AI and Random Forest predict ${claudeLevel.toUpperCase()} risk.`
            : `Claude AI predicts ${claudeLevel?.toUpperCase()} risk; Random Forest predicts ${rfLevel?.toUpperCase()} risk. Consider running additional markers for clarity.`}
        </span>
      </div>
    </div>
  );
}

function FeatureImportanceBar() {
  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--text-muted)', marginBottom: 8, fontFamily: 'var(--font-body)' }}>
        RF Feature Importance
      </div>
      {FEATURE_IMPORTANCE.sort((a, b) => b.importance - a.importance).map(f => (
        <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
          <div style={{ width: 110, fontSize: 11, color: 'var(--text-secondary)', flexShrink: 0 }}>{f.feature}</div>
          <div style={{ flex: 1, height: 5, background: 'var(--bg-canvas)', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ width: `${f.importance * 100 / 0.18 * 100}%`, height: '100%', background: 'var(--brand-dark)', borderRadius: 3 }} />
          </div>
          <div style={{ width: 30, fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textAlign: 'right' }}>
            {Math.round(f.importance * 100)}%
          </div>
        </div>
      ))}
    </div>
  );
}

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
  // Restore session on mount — survives page refresh within the same tab
  const savedSession = loadSession(patient?.id);

  const [mode,              setMode]              = useState(savedSession?.mode || 'text');
  const [reportText,        setReportText]        = useState(savedSession?.reportText || '');
  const [markerValues,      setMarkerValues]      = useState(savedSession?.markerValues || {});
  const [uploadedFile,      setUploadedFile]      = useState(null);  // files cannot be persisted
  const [extractedText,     setExtractedText]     = useState(savedSession?.extractedText || '');
  const [extracting,        setExtracting]        = useState(false);
  const [dragOver,          setDragOver]          = useState(false);
  const [loading,           setLoading]           = useState(false);
  const [claudeResult,      setClaudeResult]      = useState(null);
  const [rfResult,          setRfResult]          = useState(null);
  const [registryResponse,  setRegistryResponse]  = useState(null);  // NEW: registry result
  const [registryError,     setRegistryError]     = useState(null);   // NEW: graceful fallback
  const [error,             setError]             = useState(null);
  const fileInputRef = useRef();

  // Persist triage session to sessionStorage on every relevant state change.
  // This means if Anthropic 529s or the page refreshes, the navigator
  // doesn't need to re-upload or re-type anything — just click Run Analysis.
  // Note: uploadedFile (File object) cannot be persisted — only extractedText.
  const patientId = patient?.id;
  React.useEffect(() => {
    if (!patientId) return;
    saveSession(patientId, { mode, reportText, markerValues, extractedText });
  }, [patientId, mode, reportText, markerValues, extractedText]);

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

      // ── 3. RF model — server-side (Sprint 10) ────────────────────────────
      if (mode === 'markers') {
        const rfFeatures = extractRfFeatures(null, markerValues);
        const rfResp = await api.post('/rf-score', rfFeatures);
        setRfResult(rfResp.data);
      }

      // ── 4. Await Claude ───────────────────────────────────────────────────
      const response = await claudePromise;
      if (!response.data.success && response.data.error) throw new Error(response.data.error);
      const parsed = JSON.parse(response.data.result.replace(/```json|```/g, '').trim());
      setClaudeResult(parsed);

      // ── 5. If text/upload mode, run RF + registry now using Claude markers ─
      if (mode !== 'markers') {
        const rfResp2 = await api.post('/rf-score', extractRfFeatures(parsed.markers, null));
        setRfResult(rfResp2.data);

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

  const hasResults = claudeResult && rfResult;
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
            {m === 'text' ? '📋 Paste Report' : m === 'markers' ? '🔢 Enter Markers' : '📎 Upload PDF'}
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
            <div className="lt-upload-icon">{extracting ? '⏳' : '📄'}</div>
            <div className="lt-upload-text">
              {extracting ? <><strong>Reading PDF…</strong><br />Extracting lab values</> : <><strong>Click to upload</strong> or drag & drop<br />PDF or TXT accepted</>}
            </div>
          </div>
          {uploadedFile && !extracting && (
            <div className="lt-file-chip">
              📎 {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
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
          background: 'var(--green-bg)', border: '1px solid #a8dfc0', borderRadius: 7,
          fontSize: 12, color: 'var(--green)',
        }}>
          <span>✅ Previous session restored — your data is ready. Just click Run Analysis.</span>
          <button type="button" onClick={handleClearSession} style={{
            background: 'none', border: 'none', cursor: 'pointer',
            fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-body)',
            padding: '2px 6px', borderRadius: 4,
          }}>Clear</button>
        </div>
      )}

      <button className="lt-run-btn" onClick={runAnalysis} disabled={loading || extracting}>
        {loading ? '⏳ Analysing…' : extracting ? '📄 Reading PDF…' : '🔬 Run Analysis'}
      </button>

      {/* ── Results ── */}
      <div style={{ marginTop: 24 }}>

        {loading && (
          <div className="lt-loading">
            <div className="lt-loading-dots"><div className="lt-dot" /><div className="lt-dot" /><div className="lt-dot" /></div>
            <div className="lt-loading-text">Running India Registry + Claude AI + Random Forest…</div>
          </div>
        )}

        {!loading && !hasResults && (
          <div className="lt-result-empty">
            <div className="lt-result-empty-icon">🫀</div>
            <div className="lt-result-empty-text">
              Enter lab data and click <strong>Run Analysis</strong> to get India-calibrated severity levels + Claude AI + Random Forest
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

            {/* Agreement banner */}
            <AgreementBanner claudeLevel={claudeResult.risk_level} rfLevel={rfResult.riskLevel} />

            {/* Side-by-side model cards */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>

              {/* ── Claude AI card ── */}
              <ModelCard
                title="Claude AI"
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

              {/* ── Random Forest card ── */}
              <ModelCard
                title="Random Forest"
                subtitle={`Ensemble ML · ${rfResult.treesUsed}/${rfResult.totalTrees} Trees Used · Cleveland Dataset`}
                accent="var(--brand-accent)"
                badge={<RiskBadge level={rfResult.riskLevel} />}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: 32, color: 'var(--brand-dark)', lineHeight: 1 }}>
                      {rfResult.riskScore ?? '—'}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Risk Score / 100</div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <ScoreBar score={rfResult.riskScore} level={rfResult.riskLevel} />
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      Accuracy ~87% · AUC 0.91 · Confidence {rfResult.confidence}%
                    </div>
                  </div>
                </div>

                {rfResult.missingKeys?.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, padding: '9px 13px', background: 'var(--amber-bg)', border: '1px solid #f0d890', borderRadius: 8, marginBottom: 12, fontSize: 12.5, color: 'var(--amber)', alignItems: 'flex-start' }}>
                    <span style={{ flexShrink: 0 }}>⚠</span>
                    <div>
                      <strong>Not tested — excluded from RF score:</strong>
                      <span style={{ marginLeft: 5 }}>{rfResult.missingKeys.map(k => FEATURE_IMPORTANCE.find(fi => fi.key === k)?.feature ?? k).join(', ')}</span>
                      <div style={{ marginTop: 3, color: 'var(--amber)' }}>
                        Only {rfResult.treesUsed} of {rfResult.totalTrees} trees could run.
                      </div>
                    </div>
                  </div>
                )}

                <MarkersTable
                  markers={rfResult.featureFlags}
                  showContribution={true}
                  registryMap={registryMap}
                />

                <div style={{ marginTop: 4 }}>
                  <div style={{ padding: '10px 14px', background: 'var(--bg-subtle)', borderLeft: '3px solid var(--brand-accent)', borderRadius: '0 8px 8px 0', marginBottom: 12 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--brand-accent)', marginBottom: 3 }}>
                      Model Interpretation
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--brand-dark)', lineHeight: 1.55 }}>
                      {rfResult.riskLevel === 'high'
                        ? 'Multiple markers significantly exceed safe thresholds. The available trees strongly predict elevated cardiac risk.'
                        : rfResult.riskLevel === 'moderate'
                        ? `Some markers fall outside optimal ranges. Based on ${rfResult.treesUsed} applicable trees, the RF model detects moderate cardiovascular risk.`
                        : `Based on ${rfResult.treesUsed} applicable trees, no strong acute cardiac risk signal detected.${rfResult.missingKeys?.length > 0 ? ' Adding missing markers could change this assessment.' : ''}`}
                    </div>
                  </div>

                  <FeatureImportanceBar />
                </div>
              </ModelCard>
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

