// src/pages/PatientCurrentMarkersPage.jsx
// Route: /patient/markers
//
// Patient-facing mount of EffectivePanelTab, in patientView mode — Current
// + Recommended Retests only. The navigator and doctor portals mount the
// same component without patientView and keep the full fresh/stale/
// never-tested breakdown; patients found "Stale (4)" and "Never Tested (9)"
// sitting next to "Recommended Retests (6)" read as three separate
// problems rather than one, when Recommended already is the actionable
// subset of exactly those two buckets. See EffectivePanelTab.jsx's own
// header comment for the full reasoning.
//
// Reached via a link from My Health Story (and from a follow-up report's
// result page) rather than its own sidebar item — same "dedicated page,
// not a nav slot" pattern PatientPreviuAgePage already uses for My
// Biological Age (see PatientLayout.js's Aug 2026 IA cleanup comment for
// why the sidebar stays intentionally small).
//
// This is the piece that was missing for patients: the backend has always
// computed a full, per-draw effective panel regardless of how narrow any
// single report is, but until this page existed a patient had no way to
// see it — only navigators and doctors could.

import React from 'react';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import EffectivePanelTab from '../components/healthrecords/EffectivePanelTab';

export default function PatientCurrentMarkersPage() {
  const { patient } = usePatient();

  return (
    <PatientAppShell
      breadcrumbs={[
        { label: 'My Health Story', to: '/patient/timeline' },
        { label: 'Current Markers' },
      ]}
    >
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '24px 16px 60px' }}>
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 22,
          color: 'var(--text-primary)', margin: '0 0 6px',
        }}>
          Your current markers
        </h1>
        <p style={{
          fontSize: 13.5, color: 'var(--text-secondary)',
          fontFamily: 'var(--font-body)', lineHeight: 1.6, margin: '0 0 20px',
        }}>
          A single report doesn't retest everything you've ever had checked. This pulls
          together your most recent value for every marker across all your reports, so a
          small follow-up test never makes the rest of your history look like it's gone.
        </p>
        <EffectivePanelTab patient={patient} patientView />
      </div>
    </PatientAppShell>
  );
}
