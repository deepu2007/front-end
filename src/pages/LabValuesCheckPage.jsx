// src/pages/LabValuesCheckPage.jsx
// Route: /quality-check/lab/:patientId/:recordId — health navigator / admin.
//
// One lab report the data-quality gate is holding (audit F-15): its checks, the decisions made so far and the release form, on a page
// of the Quality check screen. The same content opens as a dialog from the patient's records list.
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import DataQualityChecks from '../components/DataQualityChecks';
import { dataQualityAPI } from '../services/api';
import { heldFor, reportLabel } from '../utils/dataQuality';

export default function LabValuesCheckPage() {
  const { patientId, recordId } = useParams();
  const navigate = useNavigate();
  const [hold, setHold] = useState(null);

  useEffect(() => {
    document.title = 'Lab values to check — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  // The patient's name and when the report was held come from the holds list; a report that is no longer held simply has none.
  useEffect(() => {
    let live = true;
    dataQualityAPI.holds()
      .then(res => { if (live) setHold((Array.isArray(res.data) ? res.data : []).find(h => h.recordId === recordId) || null); })
      .catch(() => { /* the checks below still load */ });
    return () => { live = false; };
  }, [recordId]);

  const name = hold?.patientName || 'Lab report';
  const back = '/quality-check?tab=lab';
  return (
    <AppShell breadcrumbs={[
      { label: 'Quality check', to: '/quality-check' },
      { label: 'Lab values to check', to: back },
      { label: name },
    ]}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">{name}</div>
          {hold && <div className="page-subtitle">{reportLabel(hold)} · held for {heldFor(hold.heldSince)}</div>}
        </div>
        <div>
          <Link className="btn btn-ghost btn-sm" to={back}>← Back to Lab values to check</Link>{' '}
          <Link className="btn btn-ghost btn-sm" to={`/patients/${patientId}?tab=${encodeURIComponent('Health Records')}`}>Health records</Link>
        </div>
      </div>
      <DataQualityChecks patientId={patientId} recordId={recordId} onReleased={() => navigate(back, { replace: true })} />
    </AppShell>
  );
}
