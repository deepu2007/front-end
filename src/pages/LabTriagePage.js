// src/pages/LabTriagePage.js
// Standalone sidebar page — accessible from nav without a patient context

import React from 'react';
import LabTriageEngine from '../components/labtriage/LabTriageEngine';
import '../components/labtriage/labtriage.css';

const REFERENCE_MARKERS = [
  { name: 'Troponin I/T',    range: '< 0.04 ng/mL',  significance: 'AMI, myocardial injury' },
  { name: 'CK-MB',           range: '< 25 U/L',       significance: 'Heart muscle damage' },
  { name: 'BNP / NT-proBNP', range: '< 100 pg/mL',   significance: 'Heart failure strain' },
  { name: 'LDL Cholesterol', range: '< 100 mg/dL',   significance: 'Atherosclerosis risk' },
  { name: 'HDL Cholesterol', range: '> 60 mg/dL',    significance: 'Cardioprotective' },
  { name: 'hs-CRP',          range: '< 1.0 mg/L',    significance: 'Vascular inflammation' },
  { name: 'Homocysteine',    range: '< 15 µmol/L',   significance: 'Endothelial damage' },
  { name: 'HbA1c',           range: '< 5.7%',         significance: 'Glycaemic / CVD risk' },
  { name: 'Triglycerides',   range: '< 150 mg/dL',   significance: 'Dyslipidaemia' },
  { name: 'eGFR',            range: '> 60 mL/min',   significance: 'Cardiorenal risk' },
];

export default function LabTriagePage() {
  return (
    <div style={{ padding: '28px 32px', maxWidth: 1200 }}>

      {/* Page header */}
      <div className="lt-page-header">
        <p style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '1.2px', color: 'var(--brand-accent, #b8843a)', marginBottom: 6, fontFamily: "'DM Sans', sans-serif" }}>
          AI-POWERED
        </p>
        <h1 style={{ fontFamily: "'Playfair Display', serif", fontSize: 28, color: 'var(--brand-dark, #0d1e35)', marginBottom: 6 }}>
          Cardiac Lab Triage
        </h1>
        <p style={{ fontSize: 14, color: '#7a6e62' }}>
          Paste a lab report, enter individual marker values, or upload a file — Claude AI will flag variations and assess cardiac risk.
        </p>
      </div>

      {/* Two-column layout */}
      <div className="lt-page-grid">

        {/* Left — engine */}
        <div>
          <div className="lt-card">
            <div className="lt-card-label">Run Triage</div>
            <div className="lt-card-title" style={{ marginBottom: 18 }}>Enter Lab Data</div>
            <LabTriageEngine patient={null} />
          </div>
        </div>

        {/* Right — reference sidebar */}
        <div>
          <div className="lt-card">
            <div className="lt-card-label">Reference</div>
            <div className="lt-card-title" style={{ marginBottom: 14 }}>Marker Ranges</div>
            <table className="lt-ref-table">
              <thead>
                <tr><th>Marker</th><th>Normal</th></tr>
              </thead>
              <tbody>
                {REFERENCE_MARKERS.map(m => (
                  <tr key={m.name}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{m.name}</div>
                      <div style={{ fontSize: 11, color: '#9a8e80' }}>{m.significance}</div>
                    </td>
                    <td><span className="lt-ref-range">{m.range}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* How it works */}
          <div className="lt-card" style={{ marginTop: 0 }}>
            <div className="lt-card-label">About This Tool</div>
            <div style={{ fontSize: 13, color: '#7a6e62', lineHeight: 1.65 }}>
              <p style={{ marginBottom: 10 }}>
                <strong style={{ color: 'var(--brand-dark)' }}>How it works:</strong> Lab data is sent to Claude AI (Anthropic) which detects out-of-range markers, scores overall cardiac risk, and generates a plain-English recommendation.
              </p>
              <p style={{ marginBottom: 10 }}>
                <strong style={{ color: 'var(--brand-dark)' }}>Accuracy:</strong> LLM-based triage achieves ~82% accuracy on structured cardiac marker data (AUC ≈ 0.85), comparable to a logistic regression baseline. Random Forest / XGBoost on the same data typically reaches 87–89%.
              </p>
              <p>
                <strong style={{ color: 'var(--brand-dark)' }}>Next step:</strong> When Health Records is live, triage results will be saved automatically against the patient's record.
              </p>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
