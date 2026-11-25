import React, { useEffect, useState } from 'react';
import { dataQualityAPI } from '../services/api';
import { checkResult, dataQualityReason } from '../utils/dataQuality';

// The result of each lab data-quality check for one report (audit F-15): a banner while the report is held, then one row per
// finding. Used as the report view's Data quality tab and in the held record's dialog.
export default function DataQualityChecks({ patientId, recordId }) {
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setReport(null);
    setFailed(false);
    if (!patientId || !recordId) return undefined;
    dataQualityAPI.forRecord(patientId, recordId)
      .then(res => { if (live) setReport(res.data); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [patientId, recordId]);

  if (failed) return <div className="alert alert-error" role="alert">The quality checks could not be loaded.</div>;
  if (!report) return <div className="skeleton" style={{ height: 160 }} aria-busy="true" />;

  const checks = report.checks || [];
  return (
    <>
      {report.holdReason && (
        <div className="alert alert-error" role="alert" style={{ marginBottom: 16 }}>
          On hold. {dataQualityReason(report.holdReason)}
        </div>
      )}
      <div className="card">
        <div className="card-title">Data quality checks</div>
        {checks.length === 0 ? (
          <div className="empty-state"><p>No quality checks were recorded for this report.</p></div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Check</th><th>Result</th><th>Marker</th><th>Detail</th></tr></thead>
              <tbody>
                {checks.map((c, i) => {
                  const r = checkResult(c.outcome);
                  return (
                    <tr key={`${c.checkNo}-${c.marker || ''}-${i}`}>
                      <td>{c.check}</td>
                      <td style={{ whiteSpace: 'nowrap' }}><span className={`badge ${r.cls}`}>{r.label}</span></td>
                      <td>{c.marker || '—'}</td>
                      <td>{c.outcome === 'NOT_RUN' ? '—' : (c.detail || '—')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
