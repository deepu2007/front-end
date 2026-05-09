// src/components/labtriage/LabTriageEngine.js
// Shared triage UI — used by LabTriagePage and LabTriageTab

import React, { useState, useRef } from 'react';

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';

const MARKER_FIELDS = [
  { id: 'troponin', label: 'Troponin I', unit: 'ng/mL', placeholder: 'e.g. 0.04' },
  { id: 'ckmb',     label: 'CK-MB',      unit: 'U/L',   placeholder: 'e.g. 12'   },
  { id: 'bnp',      label: 'BNP',        unit: 'pg/mL', placeholder: 'e.g. 100'  },
  { id: 'ldl',      label: 'LDL Chol.',  unit: 'mg/dL', placeholder: 'e.g. 130'  },
  { id: 'hdl',      label: 'HDL Chol.',  unit: 'mg/dL', placeholder: 'e.g. 50'   },
  { id: 'crp',      label: 'hs-CRP',     unit: 'mg/L',  placeholder: 'e.g. 2.0'  },
  { id: 'hcy',      label: 'Homocysteine',unit: 'µmol/L',placeholder: 'e.g. 12'  },
  { id: 'hba1c',    label: 'HbA1c',      unit: '%',     placeholder: 'e.g. 5.5'  },
  { id: 'egfr',     label: 'eGFR',       unit: 'mL/min',placeholder: 'e.g. 75'   },
  { id: 'trig',     label: 'Triglycerides',unit:'mg/dL', placeholder: 'e.g. 150' },
];

const SYSTEM_PROMPT = `You are a clinical data analyst specialising in cardiac biomarkers.
Analyse lab data and respond ONLY with a valid JSON object — no markdown fences, no preamble.

{
  "risk_level": "low" | "moderate" | "high",
  "risk_score": <0-100>,
  "markers": [
    {
      "name": "<marker name>",
      "value": "<value with unit>",
      "reference": "<normal range>",
      "status": "normal" | "elevated" | "critical" | "low",
      "note": "<brief clinical note, max 12 words>"
    }
  ],
  "key_findings": "<2-3 sentence summary>",
  "recommendation": "<1-2 sentence action>",
  "missing_markers": ["<important markers not present in input>"]
}

Reference ranges: Troponin I <0.04 ng/mL, CK-MB <25 U/L, BNP <100 pg/mL,
LDL <100 mg/dL (optimal), HDL >60 mg/dL, hs-CRP <1.0 mg/L,
Homocysteine <15 µmol/L, HbA1c <5.7%, Triglycerides <150 mg/dL, eGFR >60 mL/min.`;

const STATUS_DOT = { normal: '🟢', elevated: '🟡', critical: '🔴', low: '🔵' };
const RISK_EMOJI = { low: '🟢', moderate: '🟡', high: '🔴' };

export default function LabTriageEngine({ patient }) {
  const [mode, setMode] = useState('text');
  const [reportText, setReportText] = useState('');
  const [markerValues, setMarkerValues] = useState({});
  const [uploadedFile, setUploadedFile] = useState(null);   // { name, size, b64, mime }
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const fileInputRef = useRef();

  // ── file handling ──────────────────────────────────────────
  const processFile = (file) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      setUploadedFile({
        name: file.name,
        size: file.size,
        b64: e.target.result.split(',')[1],
        mime: file.type,
      });
    };
    reader.readAsDataURL(file);
  };

  // ── build message payload ──────────────────────────────────
  const buildMessages = () => {
    if (mode === 'upload' && uploadedFile) {
      const contentBlock = uploadedFile.mime === 'application/pdf'
        ? { type: 'document', source: { type: 'base64', media_type: uploadedFile.mime, data: uploadedFile.b64 } }
        : { type: 'image',    source: { type: 'base64', media_type: uploadedFile.mime, data: uploadedFile.b64 } };
      return [{ role: 'user', content: [contentBlock, { type: 'text', text: 'Analyse this lab report for cardiac risk markers.' }] }];
    }

    let text = '';
    if (patient) text += `Patient: ${patient.firstName} ${patient.lastName}, Age: ${patient.age ?? '?'}, Gender: ${patient.gender ?? '?'}\n\n`;

    if (mode === 'text') {
      text += reportText;
    } else {
      text += 'Lab Markers:\n';
      MARKER_FIELDS.forEach(({ id, label, unit }) => {
        if (markerValues[id]) text += `${label}: ${markerValues[id]} ${unit}\n`;
      });
    }
    return [{ role: 'user', content: text }];
  };

  // ── run analysis ───────────────────────────────────────────
  const runAnalysis = async () => {
    setError(null);

    if (mode === 'text' && !reportText.trim())   { setError('Please paste a lab report.'); return; }
    if (mode === 'markers' && !Object.values(markerValues).some(Boolean)) { setError('Please enter at least one marker value.'); return; }
    if (mode === 'upload' && !uploadedFile)        { setError('Please upload a file first.'); return; }

    setLoading(true);
    setResult(null);

    try {
      const res = await fetch(ANTHROPIC_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1000,
          system: SYSTEM_PROMPT,
          messages: buildMessages(),
        }),
      });

      const data = await res.json();
      const raw = data.content?.find(b => b.type === 'text')?.text ?? '{}';
      const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
      setResult(parsed);
    } catch (err) {
      setError('Analysis failed: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // ── render ─────────────────────────────────────────────────
  return (
    <div>
      {/* Patient context banner (tab mode only) */}
      {patient && (
        <div className="lt-patient-banner">
          <div className="lt-patient-avatar">
            {patient.firstName?.[0]}{patient.lastName?.[0]}
          </div>
          <div>
            <div className="lt-patient-name">{patient.firstName} {patient.lastName}</div>
            <div className="lt-patient-meta">
              {patient.age ? `Age ${patient.age}` : ''}
              {patient.gender ? ` · ${patient.gender}` : ''}
              {patient.bloodType ? ` · Blood type ${patient.bloodType}` : ''}
            </div>
          </div>
        </div>
      )}

      {/* Mode tabs */}
      <div className="lt-mode-tabs">
        {['text', 'markers', 'upload'].map(m => (
          <button key={m} className={`lt-mode-tab${mode === m ? ' active' : ''}`} onClick={() => setMode(m)}>
            {m === 'text' ? '📋 Paste Report' : m === 'markers' ? '🔢 Enter Markers' : '📎 Upload File'}
          </button>
        ))}
      </div>

      {/* ── Text mode ── */}
      {mode === 'text' && (
        <textarea
          className="lt-textarea"
          value={reportText}
          onChange={e => setReportText(e.target.value)}
          placeholder={`Paste lab report text here...\n\nExample:\nTroponin I: 2.3 ng/mL\nCK-MB: 28 U/L\nBNP: 540 pg/mL\nLDL Cholesterol: 178 mg/dL\nHDL Cholesterol: 38 mg/dL\nhs-CRP: 4.8 mg/L`}
        />
      )}

      {/* ── Markers mode ── */}
      {mode === 'markers' && (
        <div className="lt-markers-grid">
          {MARKER_FIELDS.map(({ id, label, unit, placeholder }) => (
            <div key={id} className="lt-field-group">
              <label className="lt-field-label">{label} <span style={{ color: '#b8a898', fontWeight: 400 }}>({unit})</span></label>
              <input
                className="lt-field-input"
                type="number"
                step="any"
                placeholder={placeholder}
                value={markerValues[id] ?? ''}
                onChange={e => setMarkerValues(prev => ({ ...prev, [id]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      )}

      {/* ── Upload mode ── */}
      {mode === 'upload' && (
        <div
          className={`lt-upload-zone${dragOver ? ' dragover' : ''}`}
          onClick={() => fileInputRef.current.click()}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) processFile(f); }}
        >
          <div className="lt-upload-icon">📄</div>
          <div className="lt-upload-text"><strong>Click to upload</strong> or drag & drop<br />PDF, PNG, JPG accepted</div>
          {uploadedFile && (
            <div className="lt-file-chip">📎 {uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(1)} KB)</div>
          )}
        </div>
      )}

      <input ref={fileInputRef} type="file" accept=".pdf,.png,.jpg,.jpeg" style={{ display: 'none' }}
        onChange={e => { if (e.target.files[0]) processFile(e.target.files[0]); }} />

      {error && <div style={{ color: '#b22020', fontSize: 13, marginTop: 10, padding: '8px 12px', background: '#fef0f0', borderRadius: 7, border: '1px solid #f0b0b0' }}>⚠ {error}</div>}

      <button className="lt-run-btn" onClick={runAnalysis} disabled={loading}>
        {loading ? '⏳ Analysing...' : '🔬 Analyse for Cardiac Risk'}
      </button>

      {/* ── Results ── */}
      <div style={{ marginTop: 24 }}>
        {loading && (
          <div className="lt-loading">
            <div className="lt-loading-dots">
              <div className="lt-dot" /><div className="lt-dot" /><div className="lt-dot" />
            </div>
            <div className="lt-loading-text">Analysing cardiac markers…</div>
          </div>
        )}

        {!loading && !result && (
          <div className="lt-result-empty">
            <div className="lt-result-empty-icon">🫀</div>
            <div className="lt-result-empty-text">Enter lab data above and click <strong>Analyse</strong> to see the cardiac risk triage</div>
          </div>
        )}

        {!loading && result && (
          <div>
            {/* Risk header */}
            <div className="lt-risk-header">
              <div>
                <div className="lt-card-label">Triage Result</div>
                <div className="lt-risk-title">Cardiac Risk Assessment</div>
                <div className="lt-risk-sub">Risk score: {result.risk_score ?? '—'} / 100</div>
                <div className="lt-score-track" style={{ width: 200 }}>
                  <div className={`lt-score-fill ${result.risk_level}`} style={{ width: `${result.risk_score ?? 0}%` }} />
                </div>
              </div>
              <div className={`lt-risk-badge ${result.risk_level ?? 'moderate'}`}>
                {RISK_EMOJI[result.risk_level] ?? '🟡'} {(result.risk_level ?? 'UNKNOWN').toUpperCase()} RISK
              </div>
            </div>

            {/* Markers table */}
            {result.markers?.length > 0 && (
              <div style={{ overflowX: 'auto', marginBottom: 20 }}>
                <table className="lt-markers-table">
                  <thead>
                    <tr>
                      <th>Marker</th><th>Value</th><th>Reference</th><th>Status</th><th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.markers.map((m, i) => (
                      <tr key={i}>
                        <td><strong>{m.name}</strong></td>
                        <td><span className="lt-marker-val">{m.value ?? '—'}</span></td>
                        <td><span className="lt-marker-ref">{m.reference ?? '—'}</span></td>
                        <td>
                          <span className={`lt-status ${m.status === 'low' ? 'low' : m.status}`}>
                            {STATUS_DOT[m.status] ?? '⚪'} {(m.status ?? '—').toUpperCase()}
                          </span>
                        </td>
                        <td style={{ color: '#7a6e62', fontSize: 12 }}>{m.note ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Key findings */}
            {result.key_findings && (
              <div className="lt-findings">
                <div className="lt-findings-title">Key Findings</div>
                <div className="lt-findings-text">{result.key_findings}</div>
              </div>
            )}

            {/* Recommendation */}
            {result.recommendation && (
              <div className="lt-recommendation">
                <div className="lt-recommendation-title">Recommendation</div>
                <div className="lt-recommendation-text">{result.recommendation}</div>
              </div>
            )}

            {/* Missing markers */}
            {result.missing_markers?.length > 0 && (
              <div className="lt-missing">
                <span>⚠</span>
                <span><strong>Missing markers:</strong> {result.missing_markers.join(', ')}</span>
              </div>
            )}

            <div className="lt-disclaimer">
              <strong>⚠ Disclaimer:</strong> This AI triage is for informational purposes only. It is not a substitute for clinical diagnosis. Always refer findings to a qualified physician.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
