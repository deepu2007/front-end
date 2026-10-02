// src/pages/NavigatorEscalationsPage.jsx
// Route: /escalations (health navigator)
//
// The navigator's working queue of CRITICAL escalations — what a doctor has
// handed over, what still needs a first response, and what is being worked.
// The navigator does the outreach: message the patient, book the specialist a
// doctor suggested, acknowledge, resolve. The mirror of DoctorEscalationsPage,
// which is the doctor's version of the same queue; they share EscalationQueue.
//
// The Dashboard no longer embeds the queue — it shows the counts and links here.
//
// The overdue count in the header is a light separate fetch, refreshed through
// the queue's onChanged callback.

import React, { useState, useEffect, useCallback } from 'react';
import { AppShell } from '../components/Layout';
import EscalationQueue from '../components/EscalationQueue';
import { doctorEscalationAPI } from '../services/doctorApi';
import { SLA_HOURS, isSlaBreached } from '../utils/escalationState';

export default function NavigatorEscalationsPage() {
  // null = unknown (loading, or the count could not be fetched): the badge is
  // simply omitted rather than showing a wrong zero.
  const [overdue, setOverdue] = useState(null);

  useEffect(() => {
    document.title = 'Escalations — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  const loadOverdue = useCallback(async () => {
    try {
      const res = await doctorEscalationAPI.list({ view: 'OPEN' });
      const rows = Array.isArray(res.data) ? res.data : [];
      setOverdue(rows.filter(isSlaBreached).length);
    } catch {
      setOverdue(null);
    }
  }, []);

  useEffect(() => { loadOverdue(); }, [loadOverdue]);

  return (
    <AppShell breadcrumbs={[{ label: 'Escalations' }]}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Escalations</div>
          <div className="page-subtitle">
            Critical results that need a response within {SLA_HOURS} hours. Contact the patient,
            and book any specialist a doctor has suggested.
          </div>
        </div>
      </div>

      <section className="card fade-in-up delay-1">
        <div className="card-title">
          Escalations
          {overdue > 0 && <span className="badge badge-critical">{overdue} overdue</span>}
        </div>
        <EscalationQueue mode="navigator" onChanged={loadOverdue} />
      </section>
    </AppShell>
  );
}
