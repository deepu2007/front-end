import React from 'react';
import { Link } from 'react-router-dom';
import EmptyState from './EmptyState';
import { dataQualityReason, heldFor, reportLabel } from '../utils/dataQuality';

// Lab values to check (audit F-15): the reports the lab data-quality gate is holding, on the Quality check screen. Resolve opens the
// report's checks and the release form on their own page.
export default function LabValueHolds({ holds, error }) {
  if (error) return <div className="alert alert-error" role="alert">{error}</div>;
  if (!holds) return <div className="skeleton" style={{ height: 120 }} aria-busy="true" />;
  if (holds.length === 0) {
    return <EmptyState framed icon="check" title="Nothing to check" description="No lab report is held for a data check right now." />;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Patient</th><th>Report</th><th>Reason</th><th>Held for</th><th /></tr></thead>
        <tbody>
          {holds.map(h => (
            <tr key={h.recordId}>
              <td>{h.patientName || 'Patient'}</td>
              <td>{reportLabel(h)}</td>
              <td>{dataQualityReason(h.reason)}</td>
              <td>{heldFor(h.heldSince)}</td>
              <td><Link className="btn btn-primary btn-sm" to={`/quality-check/lab/${h.patientId}/${h.recordId}`}>Resolve</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
