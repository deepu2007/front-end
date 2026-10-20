// src/pages/PatientTriageReportPage.jsx
// Route: /patient/results/:triageId/report
//
// The full clinical report as its own page for the patient portal (it used to
// open as a modal over the results screen). Same report component, read-only.
import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import TriageReportModal from '../components/healthrecords/TriageReportModal';
import { healthRecordAPI } from '../services/api';
import { priorDraws } from '../utils/triageUtils';

export default function PatientTriageReportPage() {
  const { triageId } = useParams();
  const navigate = useNavigate();
  const { patient } = usePatient();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!patient?.id) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const all = (await healthRecordAPI.getTriageHistory(patient.id)).data || [];
        const requested = all.find(r => r.id === triageId);
        if (!requested) throw new Error('Result not found');
        // A re-run saves a new row for the same record; always show the newest one.
        const result = requested.healthRecordId
          ? all.filter(r => r.healthRecordId === requested.healthRecordId)
              .reduce((a, b) => (new Date(b.createdAt) > new Date(a.createdAt) ? b : a), requested)
          : requested;
        const record = (await healthRecordAPI.get(patient.id, result.healthRecordId)).data;
        // The draws just before THIS report, not the newest overall.
        const history = priorDraws(
          all.filter(t => t.healthRecordId !== result.healthRecordId),
          result, record?.drawDate || result.drawDate || result.createdAt,
        ).slice(0, 8);
        if (!cancelled) setData({ result, record, history });
      } catch {
        if (!cancelled) setError('Could not load the full report. Please try again.');
      }
    })();
    return () => { cancelled = true; };
  }, [patient?.id, triageId]);

  const back = () => navigate(`/patient/results/${triageId}`);

  return (
    <PatientAppShell breadcrumbs={[
      { label: 'My Results', to: '/patient/results' },
      { label: 'Full report' },
    ]}>
      <div style={{ padding: '12px 0 60px' }}>
        <span className="back-link" onClick={back}>← Back to my results</span>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {!data && !error && (
          <div className="loading-state" style={{ padding: 40 }}>
            <div className="dot-loader"><span /><span /><span /></div>
            <div style={{ fontSize: 13 }}>Loading report…</div>
          </div>
        )}
        {data && (
          <TriageReportModal
            asPage
            readOnly
            triageResult={data.result}
            healthRecord={data.record}
            patient={patient}
            triageHistory={data.history}
            onClose={back}
          />
        )}
      </div>
    </PatientAppShell>
  );
}
