// src/pages/DoctorEscalationsPage.jsx
// Route: /doctor/escalations
//
// The doctor's working queue of CRITICAL escalations — acknowledge, resolve,
// snooze, assign to a navigator, suggest a specialist. It used to be the last
// panel on the Analytics page; it is its own page (and sidebar item) so the
// queue is one click from anywhere and Analytics stays a read-only overview.
//
// EscalationQueue fetches its own rows and reloads itself after every action.
// The overdue count in the header is a separate light fetch of the open list,
// refreshed through the queue's onChanged callback.

import React, { useState, useEffect, useCallback } from 'react';
import { AppShell } from '../components/Layout';
import EscalationQueue from '../components/EscalationQueue';
import api from '../services/api';

// The Constitution §III: a CRITICAL escalation must be acknowledged within 2h.
// Mirrors CriticalEscalationService.SLA_HOURS and useNotifications' copy.
const SLA_HOURS = 2;

function isSlaBreached(escalation) {
  if (escalation.status === 'ACKNOWLEDGED') return false;
  if (escalation.status === 'ESCALATED') return true;
  if (!escalation.notifiedAt) return false;
  return (Date.now() - new Date(escalation.notifiedAt).getTime()) / 3_600_000 >= SLA_HOURS;
}

export default function DoctorEscalationsPage() {
  // null = unknown (still loading, or the count could not be fetched): the
  // badge is simply omitted rather than showing a wrong zero.
  const [overdue, setOverdue] = useState(null);

  useEffect(() => {
    document.title = 'Escalations — Previu';
    return () => { document.title = 'Previu — Patient Management'; };
  }, []);

  const loadOverdue = useCallback(async () => {
    try {
      const res = await api.get('/doctor/critical-escalations');
      const rows = Array.isArray(res.data) ? res.data : [];
      setOverdue(rows.filter(e => e.status !== 'ACKNOWLEDGED').filter(isSlaBreached).length);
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
            Critical results that need a response within {SLA_HOURS} hours.
          </div>
        </div>
      </div>

      <section className="card fade-in-up delay-1">
        <div className="card-title">
          Escalations
          {overdue > 0 && <span className="badge badge-critical">{overdue} overdue</span>}
        </div>
        <EscalationQueue mode="doctor" onChanged={loadOverdue} />
      </section>
    </AppShell>
  );
}
