// src/components/labtriage/LabTriageTab.js
// Used as the 6th tab inside PatientDetailPage
// Props: patient — the full patient object from PatientDetailPage state

import React from 'react';
import LabTriageEngine from './LabTriageEngine';
import './labtriage.css';

export default function LabTriageTab({ patient }) {
  return (
    <div style={{ padding: '8px 0' }}>
      <LabTriageEngine patient={patient} />
    </div>
  );
}
