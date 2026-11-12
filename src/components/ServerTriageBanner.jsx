// src/components/ServerTriageBanner.jsx
// Shown under a health record the server is triaging (a re-run, a report released after a quality check, or a doctor's reversibility
// change). The status lives on the server, so every screen shows the same progress by reading the record's processingStatus.
import React from 'react';
import Icon from './Icon';

export const SERVER_RUNNING = ['EXTRACTING', 'READING_SCAN'];

export default function ServerTriageBanner() {
  return (
    <div role="status" style={{
      display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
      background: 'var(--amber-bg)', border: '1px solid var(--amber)', borderRadius: 8, fontSize: 12.5, marginTop: 8,
    }}>
      <span style={{ fontSize: 16, flexShrink: 0 }}><Icon name="clock" size={16} /></span>
      <div style={{ flex: 1 }}>
        <span style={{ fontWeight: 600, color: 'var(--amber-text)' }}>Triage in progress…</span>
        <span style={{ color: 'var(--text-secondary)', marginLeft: 6 }}>Running on the server. You can leave this page; it will show here when it finishes.</span>
        <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>This can take a few minutes. Please check back after some time.</div>
        <div className="progress-indeterminate" />
      </div>
    </div>
  );
}
