// src/pages/LabTriagePage.js
// Standalone sidebar page — wrapped in AppShell for consistent header + nav

import React from 'react';
import { AppShell } from '../components/Layout';
import LabTriageEngine from '../components/labtriage/LabTriageEngine';
import '../components/labtriage/labtriage.css';

const REFERENCE_MARKERS = [
  { name: 'Troponin I/T',    range: '< 0.04 ng/mL', significance: 'AMI, myocardial injury' },
  { name: 'CK-MB',           range: '< 25 U/L',      significance: 'Heart muscle damage' },
  { name: 'BNP / NT-proBNP', range: '< 100 pg/mL',  significance: 'Heart failure strain' },
  { name: 'LDL Cholesterol', range: '< 100 mg/dL',  significance: 'Atherosclerosis risk' },
  { name: 'HDL Cholesterol', range: '> 60 mg/dL',   significance: 'Cardioprotective' },
  { name: 'hs-CRP',          range: '< 1.0 mg/L',   significance: 'Vascular inflammation' },
  { name: 'Homocysteine',    range: '< 15 µmol/L',  significance: 'Endothelial damage' },
  { name: 'HbA1c',           range: '< 5.7%',        significance: 'Glycaemic / CVD risk' },
  { name: 'Triglycerides',   range: '< 150 mg/dL',  significance: 'Dyslipidaemia' },
  { name: 'eGFR',            range: '> 60 mL/min',  significance: 'Cardiorenal risk' },
];

export default function LabTriagePage() {
  return (
    <AppShell breadcrumbs={[{ label: 'Lab Triage' }]}>

      {/* Page header — matches DashboardPage / AppointmentsPage style */}
      <div style={{ marginBottom: 28 }}>
        <div style={{
          fontSize: 11, fontWeight: 700, textTransform: 'uppercase',
          letterSpacing: '1.2px', color: 'var(--brand-accent)', marginBottom: 4,
          fontFamily: "'DM Sans', sans-serif"
        }}>
          AI-POWERED
        </div>
        <h1 style={{
          fontFamily: "'Playfair Display', serif",
          fontSize: 26, color: 'var(--brand-dark)', marginBottom: 4, fontWeight: 700,
          margin: '0 0 4px'
        }}>
          Cardiac Lab Triage
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: 0 }}>
          Upload a PDF, paste report text, or enter individual marker values — Claude AI flags variations and assesses cardiac risk.
        </p>
      </div>

      {/* Two-column layout */}
      <div className="lt-page-grid">

        {/* Left — triage engine */}
        <div>
          <div className="card">
            <div className="lt-card-label">Run Triage</div>
            <div className="card-title" style={{ marginBottom: 18 }}>Enter Lab Data</div>
            <LabTriageEngine patient={null} />
          </div>
        </div>

        {/* Right — reference + about */}
        <div>
          <div className="card" style={{ marginBottom: 18 }}>
            <div className="lt-card-label">Reference</div>
            <div className="card-title" style={{ marginBottom: 14 }}>Marker Ranges</div>
            <table className="lt-ref-table">
              <thead>
                <tr><th>Marker</th><th>Normal</th></tr>
              </thead>
              <tbody>
                {REFERENCE_MARKERS.map(m => (
                  <tr key={m.name}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--brand-dark)' }}>
                        {m.name}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {m.significance}
                      </div>
                    </td>
                    <td><span className="lt-ref-range">{m.range}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="lt-card-label">About This Tool</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.7 }}>
              <p style={{ marginBottom: 10 }}>
                <strong style={{ color: 'var(--brand-dark)' }}>How it works:</strong> Lab data is sent
                to Claude AI which detects out-of-range markers, scores overall cardiac risk, and
                generates a plain-English recommendation.
              </p>
              <p style={{ marginBottom: 10 }}>
                <strong style={{ color: 'var(--brand-dark)' }}>Accuracy:</strong> LLM-based triage
                achieves ~82% accuracy on structured cardiac data (AUC ≈ 0.85). Random Forest / XGBoost
                typically reaches 87–89% on the same data.
              </p>
              <p>
                <strong style={{ color: 'var(--brand-dark)' }}>Coming soon:</strong> Triage results
                will be saved automatically to the patient's Health Records once that feature is live.
              </p>
            </div>
          </div>
        </div>

      </div>
    </AppShell>
  );
}
