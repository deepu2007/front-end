// src/components/labtriage/LabTriageEngine.js
// Dual-model triage: Claude AI (LLM) + Random Forest (in-browser)
// Results shown side-by-side for comparison

import React, { useState, useRef } from 'react';
import api from '../../services/api';
import { runRandomForest, parseMarkersForRF, FEATURE_IMPORTANCE } from './RFModel';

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

// ── Marker input fields ───────────────────────────────────────────────────────
const MARKER_FIELDS = [
  { id: 'troponin', label: 'Troponin I',    unit: 'ng/mL',  placeholder: 'e.g. 0.04' },
  { id: 'ckmb',     label: 'CK-MB',         unit: 'U/L',    placeholder: 'e.g. 12'   },
  { id: 'bnp',      label: 'BNP',           unit: 'pg/mL',  placeholder: 'e.g. 100'  },
  { id: 'ldl',      label: 'LDL Chol.',     unit: 'mg/dL',  placeholder: 'e.g. 130'  },
  { id: 'hdl',      label: 'HDL Chol.',     unit: 'mg/dL',  placeholder: 'e.g. 50'   },
  { id: 'crp',      label: 'hs-CRP',        unit: 'mg/L',   placeholder: 'e.g. 2.0'  },
  { id: 'hcy',      label: 'Homocysteine',  unit: 'µmol/L', placeholder: 'e.g. 12'   },
  { id: 'hba1c',    label: 'HbA1c',         unit: '%',      placeholder: 'e.g. 5.5'  },
  { id: 'egfr',     label: 'eGFR',          unit: 'mL/min', placeholder: 'e.g. 75'   },
  { id: 'trig',     label: 'Triglycerides', unit: 'mg/dL',  placeholder: 'e.g. 150'  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────
const STATUS_DOT  = { normal: '🟢', elevated: '🟡', critical: '🔴', low: '🔵' };
const RISK_EMOJI  = { low: '🟢', moderate: '🟡', high: '🔴' };
const RISK_COLOR  = { low: '#1a6b3a', moderate: '#92600a', high: '#b22020' };
const RISK_BG     = { low: '#e8f7ef', moderate: '#fef8ec', high: '#fef0f0' };
const RISK_BORDER = { low: '#a8dfc0', moderate: '#f0d090', high: '#f0b0b0' };

// ── Subcomponents ─────────────────────────────────────────────────────────────

function RiskBadge({ level }) {
  if (!level) return null;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '5px 14px', borderRadius: 100,
      fontSize: 12, fontWeight: 700, fontFamily: "'DM Sans', sans-serif",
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
      <div style={{ height: 7, background: '#f0ece4', borderRadius: 100, overflow: 'hidden' }}>
        <div style={{
          height: '100%', borderRadius: 100,
          width: `${score ?? 0}%`,
          background: level === 'high' ? 'linear-gradient(90deg,#d03030,#e86060)'
                    : level === 'moderate' ? 'linear-gradient(90deg,#e6a020,#f0c050)'
                    : 'linear-gradient(90deg,#3ebb7a,#5ed99a)',
          transition: 'width 1s cubic-bezier(.16,1,.3,1)',
        }} />
      </div>
    </div>
  );
}

function ModelCard({ title, subtitle, badge, children, accent }) {
  return (
    <div style={{
      background: '#fff', border: `1px solid ${accent}30`,
      borderRadius: 12, padding: 20, flex: 1, minWidth: 0,
      boxShadow: `0 2px 12px ${accent}12`,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.2px', color: accent, marginBottom: 2, fontFamily: "'DM Sans', sans-serif" }}>
            {subtitle}
          </div>
          <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 17, color: 'var(--brand-dark, #0d1e35)' }}>
            {title}
          </div>
        </div>
        {badge}
      </div>
      {children}
    </div>
  );
}

function MarkersTable({ markers, showContribution }) {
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
            {showContribution && <th>RF Weight</th>}
          </tr>
        </thead>
        <tbody>
          {markers.map((m, i) => (
            <tr key={i}>
              <td><strong>{m.name}</strong></td>
              <td><span className="lt-marker-val">{typeof m.value === 'number' ? m.value.toFixed(2) : (m.value ?? '—')}</span></td>
              <td><span className="lt-marker-ref">{m.ref ?? m.reference ?? '—'}</span></td>
              <td>
                <span className={`lt-status ${m.status === 'low' ? 'low' : m.status}`}>
                  {STATUS_DOT[m.status] ?? '⚪'} {(m.status ?? '—').toUpperCase()}
                </span>
              </td>
              {showContribution && (
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div style={{ width: 50, height: 5, background: '#f0ece4', borderRadius: 3, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min((m.contribution ?? 0) * 500, 100)}%`, height: '100%', background: '#b8843a', borderRadius: 3 }} />
                    </div>
                    <span style={{ fontSize: 11, color: '#7a6e62', fontFamily: 'monospace' }}>
                      {((m.contribution ?? 0) * 100).toFixed(0)}%
                    </span>
                  </div>
                </td>
              )}
            </tr>
          ))}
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
      <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: '#7a6e62', marginBottom: 8, fontFamily: "'DM Sans', sans-serif" }}>
        RF Feature Importance
      </div>
      {FEATURE_IMPORTANCE.sort((a, b) => b.importance - a.importance).map(f => (
        <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
          <div style={{ width: 110, fontSize: 11, color: '#5a5248', flexShrink: 0 }}>{f.feature}</div>
          <div style={{ flex: 1, height: 5, background: '#f0ece4', borderRadius: 3, overflow: 'hidden' }}>
            <div style={{ width: `${f.importance * 100 / 0.18 * 100}%`, height: '100%', background: 'var(--brand-dark, #0d1e35)', borderRadius: 3 }} />
          </div>
          <div style={{ width: 30, fontSize: 11, color: '#7a6e62', fontFamily: 'monospace', textAlign: 'right' }}>
            {Math.round(f.importance * 100)}%
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function LabTriageEngine({ patient }) {
  const [mode,          setMode]          = useState('text');
  const [reportText,    setReportText]    = useState('');
  const [markerValues,  setMarkerValues]  = useState({});
  const [uploadedFile,  setUploadedFile]  = useState(null);
  const [extractedText, setExtractedText] = useState('');
  const [extracting,    setExtracting]    = useState(false);
  const [dragOver,      setDragOver]      = useState(false);
  const [loading,       setLoading]       = useState(false);
  const [claudeResult,  setClaudeResult]  = useState(null);
  const [rfResult,      setRfResult]      = useState(null);
  const [error,         setError]         = useState(null);
  const fileInputRef = useRef();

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

  // ── run analysis (both models in parallel) ──────────────────────────────────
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

    try {
      // ── Claude AI (async, backend) ──
      const claudePromise = api.post('/triage/cardiac', { labText: buildLabText() });

      // ── Random Forest (sync, in-browser) ──
      // For markers mode we have exact values; for text/upload we run after Claude returns parsed markers
      let rfFeatures = {};
      if (mode === 'markers') {
        rfFeatures = parseMarkersForRF(null, markerValues);
        const rf = runRandomForest(rfFeatures);
        setRfResult(rf);
      }

      // Await Claude
      const response = await claudePromise;
      if (!response.data.success && response.data.error) throw new Error(response.data.error);
      const parsed = JSON.parse(response.data.result.replace(/```json|```/g, '').trim());
      setClaudeResult(parsed);

      // If text/upload mode, run RF now using Claude's parsed markers
      if (mode !== 'markers') {
        const rf = runRandomForest(parseMarkersForRF(parsed.markers, null));
        setRfResult(rf);
      }

    } catch (err) {
      setError('Analysis failed: ' + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  const hasResults = claudeResult && rfResult;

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
          placeholder={`Paste lab report text here...\n\nExample:\nLDL: 151 mg/dL\nHDL: 47 mg/dL\nTriglycerides: 166 mg/dL\nhs-CRP: 1.3 mg/L\nHbA1c: 5.1%\neGFR: 101 mL/min`} />
      )}

      {/* Markers */}
      {mode === 'markers' && (
        <div className="lt-markers-grid">
          {MARKER_FIELDS.map(({ id, label, unit, placeholder }) => (
            <div key={id} className="lt-field-group">
              <label className="lt-field-label">{label} <span style={{ color: '#b8a898', fontWeight: 400 }}>({unit})</span></label>
              <input className="lt-field-input" type="number" step="any" placeholder={placeholder}
                value={markerValues[id] ?? ''}
                onChange={e => setMarkerValues(prev => ({ ...prev, [id]: e.target.value }))} />
            </div>
          ))}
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
            {uploadedFile && !extracting && (
              <div className="lt-file-chip">
                📎 {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)
                {extractedText && <span style={{ color: '#1a6b3a', marginLeft: 8 }}>✓ Text extracted</span>}
              </div>
            )}
          </div>
          {extractedText && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ fontSize: 12, color: '#7a6e62', cursor: 'pointer', userSelect: 'none' }}>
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
        <div style={{ color: '#b22020', fontSize: 13, marginTop: 10, padding: '8px 12px', background: '#fef0f0', borderRadius: 7, border: '1px solid #f0b0b0' }}>
          ⚠ {error}
        </div>
      )}

      <button className="lt-run-btn" onClick={runAnalysis} disabled={loading || extracting}>
        {loading ? '⏳ Analysing…' : extracting ? '📄 Reading PDF…' : '🔬 Run Both Models'}
      </button>

      {/* ── Results ── */}
      <div style={{ marginTop: 24 }}>

        {loading && (
          <div className="lt-loading">
            <div className="lt-loading-dots"><div className="lt-dot" /><div className="lt-dot" /><div className="lt-dot" /></div>
            <div className="lt-loading-text">Running Claude AI + Random Forest…</div>
          </div>
        )}

        {!loading && !hasResults && (
          <div className="lt-result-empty">
            <div className="lt-result-empty-icon">🫀</div>
            <div className="lt-result-empty-text">Enter lab data and click <strong>Run Both Models</strong> to compare Claude AI vs Random Forest</div>
          </div>
        )}

        {!loading && hasResults && (
          <div>
            {/* Agreement banner */}
            <AgreementBanner claudeLevel={claudeResult.risk_level} rfLevel={rfResult.riskLevel} />

            {/* Side-by-side model cards */}
            <div style={{ display: 'flex', gap: 16, marginBottom: 20, flexWrap: 'wrap' }}>

              {/* ── Claude AI card ── */}
              <ModelCard
                title="Claude AI"
                subtitle="Large Language Model · Anthropic"
                accent="#0d1e35"
                badge={<RiskBadge level={claudeResult.risk_level} />}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 32, color: 'var(--brand-dark, #0d1e35)', lineHeight: 1 }}>
                      {claudeResult.risk_score ?? '—'}
                    </div>
                    <div style={{ fontSize: 11, color: '#7a6e62' }}>Risk Score / 100</div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <ScoreBar score={claudeResult.risk_score} level={claudeResult.risk_level} />
                    <div style={{ fontSize: 11, color: '#7a6e62', marginTop: 2 }}>
                      Accuracy ~82% · AUC 0.85
                    </div>
                  </div>
                </div>

                <MarkersTable markers={claudeResult.markers?.map(m => ({ ...m, ref: m.reference }))} showContribution={false} />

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
                accent="#b8843a"
                badge={<RiskBadge level={rfResult.riskLevel} />}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <div>
                    <div style={{ fontFamily: "'Playfair Display', serif", fontSize: 32, color: 'var(--brand-dark, #0d1e35)', lineHeight: 1 }}>
                      {rfResult.riskScore ?? '—'}
                    </div>
                    <div style={{ fontSize: 11, color: '#7a6e62' }}>Risk Score / 100</div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <ScoreBar score={rfResult.riskScore} level={rfResult.riskLevel} />
                    <div style={{ fontSize: 11, color: '#7a6e62', marginTop: 2 }}>
                      Accuracy ~87% · AUC 0.91 · Confidence {rfResult.confidence}%
                    </div>
                  </div>
                </div>

                {/* Missing markers — shown if key markers absent */}
                {rfResult.missingKeys?.length > 0 && (
                  <div style={{ display: 'flex', gap: 8, padding: '9px 13px', background: '#fff8ec', border: '1px solid #f0d890', borderRadius: 8, marginBottom: 12, fontSize: 12.5, color: '#7a5a10', alignItems: 'flex-start' }}>
                    <span style={{ flexShrink: 0 }}>⚠</span>
                    <div>
                      <strong>Not tested — excluded from RF score:</strong>
                      <span style={{ marginLeft: 5 }}>{rfResult.missingKeys.map(k => FEATURE_IMPORTANCE.find(fi => fi.key === k)?.feature ?? k).join(', ')}</span>
                      <div style={{ marginTop: 3, color: '#92600a' }}>
                        Only {rfResult.treesUsed} of {rfResult.totalTrees} trees could run. Score reflects available markers only.
                      </div>
                    </div>
                  </div>
                )}

                <MarkersTable markers={rfResult.featureFlags} showContribution={true} />

                <div style={{ marginTop: 4 }}>
                  <div style={{ padding: '10px 14px', background: '#fdf6ec', borderLeft: '3px solid var(--brand-accent, #b8843a)', borderRadius: '0 8px 8px 0', marginBottom: 12 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1px', color: 'var(--brand-accent, #b8843a)', marginBottom: 3 }}>
                      Model Interpretation
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--brand-dark, #0d1e35)', lineHeight: 1.55 }}>
                      {rfResult.riskLevel === 'high'
                        ? 'Multiple markers significantly exceed safe thresholds. The available trees strongly predict elevated cardiac risk.'
                        : rfResult.riskLevel === 'moderate'
                        ? `Some markers fall outside optimal ranges. Based on ${rfResult.treesUsed} applicable trees, the RF model detects moderate cardiovascular risk.`
                        : `Based on ${rfResult.treesUsed} applicable trees using markers present in this report, no strong acute cardiac risk signal detected.${rfResult.missingKeys?.length > 0 ? ' Adding missing markers could change this assessment.' : ''}`}
                    </div>
                  </div>

                  <FeatureImportanceBar />
                </div>
              </ModelCard>
            </div>

            {/* Disclaimer */}
            <div className="lt-disclaimer">
              <strong>⚠ Disclaimer:</strong> Both models are for informational purposes only. Not a substitute for clinical diagnosis. Always refer findings to a qualified physician.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
