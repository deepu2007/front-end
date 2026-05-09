// src/components/labtriage/LabTriageEngine.js
// Shared triage UI — used by LabTriagePage and LabTriageTab
// PDF text is extracted client-side via pdf.js, then sent as plain text to the backend proxy

import React, { useState, useRef } from 'react';
import api from '../../services/api';

// ── PDF text extraction via pdf.js (loaded from CDN on first use) ─────────────
const loadPdfJs = () => {
  return new Promise((resolve, reject) => {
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
};

const extractPdfText = async (file) => {
  const pdfjsLib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  let fullText = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    fullText += content.items.map(item => item.str).join(' ') + '\n';
  }
  return fullText.trim();
};

// ── Marker fields ─────────────────────────────────────────────────────────────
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

const STATUS_DOT = { normal: '🟢', elevated: '🟡', critical: '🔴', low: '🔵' };
const RISK_EMOJI  = { low: '🟢', moderate: '🟡', high: '🔴' };

export default function LabTriageEngine({ patient }) {
  const [mode,          setMode]          = useState('text');
  const [reportText,    setReportText]    = useState('');
  const [markerValues,  setMarkerValues]  = useState({});
  const [uploadedFile,  setUploadedFile]  = useState(null);   // { name, size }
  const [extractedText, setExtractedText] = useState('');     // PDF text after extraction
  const [extracting,    setExtracting]    = useState(false);  // PDF parsing in progress
  const [dragOver,      setDragOver]      = useState(false);
  const [loading,       setLoading]       = useState(false);
  const [result,        setResult]        = useState(null);
  const [error,         setError]         = useState(null);
  const fileInputRef = useRef();

  // ── build lab text payload ─────────────────────────────────────────────────
  const buildLabText = () => {
    let text = '';
    if (patient) {
      text += `Patient: ${patient.firstName} ${patient.lastName}`;
      if (patient.age)       text += `, Age: ${patient.age}`;
      if (patient.gender)    text += `, Gender: ${patient.gender}`;
      if (patient.bloodType) text += `, Blood Type: ${patient.bloodType}`;
      text += '\n\n';
    }
    if (mode === 'text') {
      text += reportText;
    } else if (mode === 'markers') {
      text += 'Lab Markers:\n';
      MARKER_FIELDS.forEach(({ id, label, unit }) => {
        if (markerValues[id]) text += `${label}: ${markerValues[id]} ${unit}\n`;
      });
    } else if (mode === 'upload') {
      text += extractedText || `Lab report file: ${uploadedFile?.name}`;
    }
    return text;
  };

  // ── file handling — extract text from PDF, read plain text files ───────────
  const processFile = async (file) => {
    setUploadedFile({ name: file.name, size: file.size });
    setExtractedText('');
    setError(null);

    if (file.type === 'application/pdf') {
      setExtracting(true);
      try {
        const text = await extractPdfText(file);
        if (text.length < 50) {
          setError('PDF appears to be image-based (scanned). Please use "Paste Report" tab and paste the text manually.');
        } else {
          setExtractedText(text);
        }
      } catch (err) {
        setError('Could not read PDF: ' + err.message + '. Try pasting the text manually in the Paste Report tab.');
      } finally {
        setExtracting(false);
      }
    } else if (file.type === 'text/plain') {
      const reader = new FileReader();
      reader.onload = (e) => setExtractedText(e.target.result);
      reader.readAsText(file);
    } else {
      // PNG / JPG — inform user to paste text instead
      setError('Image files cannot be parsed for text. Please use the "Paste Report" tab and paste your lab values.');
    }
  };

  // ── run analysis ───────────────────────────────────────────────────────────
  const runAnalysis = async () => {
    setError(null);

    if (mode === 'text'    && !reportText.trim())                          { setError('Please paste a lab report.'); return; }
    if (mode === 'markers' && !Object.values(markerValues).some(Boolean)) { setError('Please enter at least one marker value.'); return; }
    if (mode === 'upload'  && !uploadedFile)                               { setError('Please upload a file first.'); return; }
    if (mode === 'upload'  && extracting)                                  { setError('Still reading the PDF, please wait…'); return; }
    if (mode === 'upload'  && !extractedText)                              { setError('Could not extract text from this file. Please paste the report text manually.'); return; }

    setLoading(true);
    setResult(null);

    try {
      const response = await api.post('/triage/cardiac', { labText: buildLabText() });

      if (!response.data.success && response.data.error) {
        throw new Error(response.data.error);
      }

      const parsed = JSON.parse(response.data.result.replace(/```json|```/g, '').trim());
      setResult(parsed);
    } catch (err) {
      setError('Analysis failed: ' + (err.response?.data?.error || err.message));
    } finally {
      setLoading(false);
    }
  };

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div>
      {/* Patient context banner */}
      {patient && (
        <div className="lt-patient-banner">
          <div className="lt-patient-avatar">
            {patient.firstName?.[0]}{patient.lastName?.[0]}
          </div>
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
          <button
            key={m}
            className={`lt-mode-tab${mode === m ? ' active' : ''}`}
            onClick={() => setMode(m)}
          >
            {m === 'text' ? '📋 Paste Report' : m === 'markers' ? '🔢 Enter Markers' : '📎 Upload PDF'}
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
              <label className="lt-field-label">
                {label} <span style={{ color: '#b8a898', fontWeight: 400 }}>({unit})</span>
              </label>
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
        <>
          <div
            className={`lt-upload-zone${dragOver ? ' dragover' : ''}`}
            onClick={() => !extracting && fileInputRef.current.click()}
            onDragOver={e  => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={e => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files[0];
              if (f) processFile(f);
            }}
          >
            <div className="lt-upload-icon">{extracting ? '⏳' : '📄'}</div>
            <div className="lt-upload-text">
              {extracting
                ? <><strong>Reading PDF…</strong><br />Extracting lab values</>
                : <><strong>Click to upload</strong> or drag & drop<br />PDF or TXT accepted</>
              }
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
              <textarea
                className="lt-textarea"
                style={{ minHeight: 100, marginTop: 6, fontSize: 11 }}
                value={extractedText}
                onChange={e => setExtractedText(e.target.value)}
              />
            </details>
          )}
        </>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.txt"
        style={{ display: 'none' }}
        onChange={e => { if (e.target.files[0]) processFile(e.target.files[0]); }}
      />

      {error && (
        <div style={{ color: '#b22020', fontSize: 13, marginTop: 10, padding: '8px 12px', background: '#fef0f0', borderRadius: 7, border: '1px solid #f0b0b0' }}>
          ⚠ {error}
        </div>
      )}

      <button
        className="lt-run-btn"
        onClick={runAnalysis}
        disabled={loading || extracting}
      >
        {loading ? '⏳ Analysing…' : extracting ? '📄 Reading PDF…' : '🔬 Analyse for Cardiac Risk'}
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
            <div className="lt-result-empty-text">
              Enter lab data above and click <strong>Analyse</strong> to see the cardiac risk triage
            </div>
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
                <div className="lt-score-track" style={{ width: 220 }}>
                  <div
                    className={`lt-score-fill ${result.risk_level}`}
                    style={{ width: `${result.risk_score ?? 0}%` }}
                  />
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
                    <tr><th>Marker</th><th>Value</th><th>Reference</th><th>Status</th><th>Note</th></tr>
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
              <strong>⚠ Disclaimer:</strong> This AI triage is for informational purposes only.
              Not a substitute for clinical diagnosis. Always refer findings to a qualified physician.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
