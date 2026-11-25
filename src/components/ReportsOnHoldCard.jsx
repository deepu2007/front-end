import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dataQualityAPI } from '../services/api';
import { dataQualityReason, heldFor } from '../utils/dataQuality';

// Reports the lab data-quality gate has held for a navigator (audit F-15). Shown only when something is on hold, so a quiet day
// has no card. A doctor sees their own caseload, navigators and admins every patient. patientPath(item) is the portal's own
// route to the patient's records.
export default function ReportsOnHoldCard({ patientPath }) {
  const [holds, setHolds] = useState([]);

  useEffect(() => {
    let live = true;
    dataQualityAPI.holds()
      .then(res => { if (live) setHolds(Array.isArray(res.data) ? res.data : []); })
      .catch(() => { /* the card is a convenience: a failed load shows nothing rather than an error on the dashboard */ });
    return () => { live = false; };
  }, []);

  if (holds.length === 0) return null;
  return (
    <section className="card" aria-labelledby="reports-on-hold-title">
      <div className="card-title" id="reports-on-hold-title">
        Reports on hold
        <span className="badge badge-inactive" style={{ marginLeft: 'auto' }}>{holds.length}</span>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Patient</th><th>Reason</th><th>Held for</th></tr></thead>
          <tbody>
            {holds.map(h => (
              <tr key={h.recordId}>
                <td><Link to={patientPath(h)} style={{ color: 'inherit', textDecoration: 'none' }}><strong>{h.patientName || 'Patient'}</strong></Link></td>
                <td>{dataQualityReason(h.reason)}</td>
                <td>{heldFor(h.heldSince)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
