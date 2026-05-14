// src/components/healthrecords/TriageReportModal.jsx
//
// Previu Smart Report — rendered from triage data saved in triage_results table.
// Shown as a fullscreen modal overlay with tabbed navigation.
// Download as PDF via window.print() with print-optimised CSS.
//
// Props:
//   triageResult  — TriageResultDTO.Response from GET /health-records/{id}/triage
//   healthRecord  — HealthRecordDTO.Response (for file metadata, draw date)
//   patient       — patient object from PatientDetailPage state
//   onClose       — callback to close the modal

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

// ── helpers ───────────────────────────────────────────────────────────────────

const riskLevel = (level) => {
  if (!level) return 'unknown';
  return level.toLowerCase();
};

const riskColor = (level) => ({
  low:      'var(--rpt-good)',
  moderate: 'var(--rpt-warn)',
  high:     'var(--rpt-bad)',
  unknown:  'var(--rpt-ink-4)',
})[riskLevel(level)] || 'var(--rpt-ink-4)';

const riskBg = (level) => ({
  low:      'var(--rpt-good-tint)',
  moderate: 'var(--rpt-warn-tint)',
  high:     'var(--rpt-bad-tint)',
  unknown:  'var(--rpt-bg-2)',
})[riskLevel(level)] || 'var(--rpt-bg-2)';

const scoreToStatus = (score) => {
  if (!score && score !== 0) return 'unknown';
  if (score >= 70) return 'high';
  if (score >= 40) return 'moderate';
  return 'low';
};

const formatDate = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};

const parseMissingMarkers = (raw) => {
  if (!raw) return [];
  try { return JSON.parse(raw); } catch { return []; }
};

const parseMarkers = (raw) => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
};

// Parse Claude's raw JSON response to extract structured markers
const parseClaudeResult = (raw) => {
  if (!raw) return null;
  try {
    const clean = raw.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch { return null; }
};

// Build scorecard items from claude result
const buildMarkersFromClaude = (claudeResult) => {
  if (!claudeResult?.markers) return [];
  return claudeResult.markers.map(m => ({
    name: m.name,
    value: m.value,
    unit: m.unit || '',
    range: m.reference || m.ref || '—',
    status: m.status === 'critical' ? 'bad' : m.status === 'elevated' ? 'warn' : m.status === 'normal' ? 'good' : 'warn',
  }));
};

// ── Report CSS injected once ──────────────────────────────────────────────────

const REPORT_CSS = `
  :root {
    --rpt-bg: #F4EEE3;
    --rpt-bg-2: #EEE6D6;
    --rpt-surface: #FBF7EE;
    --rpt-surface-2: #F7F1E2;
    --rpt-line: #E2D7BF;
    --rpt-line-soft: #EDE4CF;
    --rpt-line-strong: #C9BC9C;
    --rpt-ink: #1A2841;
    --rpt-ink-2: #2D3A52;
    --rpt-ink-3: #5A6478;
    --rpt-ink-4: #8A8F9D;
    --rpt-ink-5: #B0B3BC;
    --rpt-gold: #B0892C;
    --rpt-gold-deep: #8A6A1F;
    --rpt-gold-tint: #EFE3C0;
    --rpt-gold-soft: #F4EBCF;
    --rpt-navy: #1A2841;
    --rpt-navy-soft: #324769;
    --rpt-good: #3A7A4C;
    --rpt-good-tint: #DAE7D8;
    --rpt-warn: #B0892C;
    --rpt-warn-tint: #EFE3C0;
    --rpt-bad: #B0432C;
    --rpt-bad-tint: #ECCFC5;
    --rpt-info: #324769;
    --rpt-info-tint: #DDE4EE;
    --rpt-font-sans: "Inter Tight", "Inter", -apple-system, sans-serif;
    --rpt-font-serif: "Cormorant Garamond", "Georgia", serif;
    --rpt-font-mono: "JetBrains Mono", ui-monospace, Menlo, monospace;
  }

  .rpt-modal-overlay {
    position: fixed; inset: 0;
    background: rgba(26,40,65,0.65);
    z-index: 10000;
    display: flex; align-items: stretch; justify-content: center;
  }

  .rpt-modal-shell {
    background: var(--rpt-bg);
    width: 100%; max-width: 1240px;
    margin: 0 auto;
    display: flex; flex-direction: column;
    overflow: hidden;
    box-shadow: 0 32px 80px rgba(26,40,65,0.35);
  }

  /* top chrome */
  .rpt-chrome {
    background: var(--rpt-surface);
    border-bottom: 1px solid var(--rpt-line);
    padding: 14px 28px;
    display: flex; align-items: center; justify-content: space-between;
    flex-shrink: 0;
    gap: 16px;
  }
  .rpt-brand {
    display: flex; align-items: center; gap: 12px;
  }
  .rpt-brand-mark {
    width: 32px; height: 32px;
    border: 1.5px solid var(--rpt-gold);
    border-radius: 50%;
    display: grid; place-items: center;
    color: var(--rpt-gold-deep);
    font-family: var(--rpt-font-serif);
    font-style: italic; font-weight: 600;
    font-size: 18px; line-height: 1;
  }
  .rpt-brand-name {
    font-family: var(--rpt-font-serif);
    font-weight: 600; font-size: 18px;
    letter-spacing: -0.01em; color: var(--rpt-navy); line-height: 1;
  }
  .rpt-brand-sub {
    font-size: 10px; color: var(--rpt-ink-4);
    margin-top: 3px; text-transform: uppercase; letter-spacing: 0.14em;
  }
  .rpt-chrome-meta {
    font-size: 12px; color: var(--rpt-ink-3);
    display: flex; gap: 16px; align-items: center;
  }
  .rpt-chrome-meta strong { color: var(--rpt-ink); font-weight: 600; }
  .rpt-chrome-actions { display: flex; gap: 8px; align-items: center; }

  .rpt-btn {
    appearance: none;
    border: 1px solid var(--rpt-line-strong);
    background: var(--rpt-surface);
    border-radius: 8px;
    padding: 7px 14px;
    font-size: 12.5px; font-weight: 500;
    color: var(--rpt-ink); cursor: pointer;
    display: inline-flex; align-items: center; gap: 6px;
    font-family: var(--rpt-font-sans);
    transition: background .15s, border-color .15s, color .15s;
  }
  .rpt-btn:hover { background: var(--rpt-gold-tint); border-color: var(--rpt-gold); color: var(--rpt-gold-deep); }
  .rpt-btn.primary {
    background: var(--rpt-navy); color: #FBF7EE; border-color: var(--rpt-navy);
  }
  .rpt-btn.primary:hover { background: var(--rpt-ink-2); }
  .rpt-btn.ghost {
    background: transparent; border-color: transparent; color: var(--rpt-ink-3);
  }
  .rpt-btn.ghost:hover { background: var(--rpt-bg-2); border-color: var(--rpt-line); color: var(--rpt-ink); }

  /* scrollable content area */
  .rpt-content {
    flex: 1; overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 28px 36px 64px;
  }

  /* patient header */
  .rpt-patient-header {
    background: var(--rpt-surface);
    border: 1px solid var(--rpt-line);
    border-radius: 18px;
    padding: 22px 26px;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 28px;
    align-items: center;
    margin-bottom: 22px;
    box-shadow: 0 1px 0 rgba(26,40,65,.03), 0 1px 2px rgba(26,40,65,.04);
  }
  .rpt-patient-left { display: flex; align-items: center; gap: 20px; }
  .rpt-avatar {
    width: 60px; height: 60px; border-radius: 50%;
    background: var(--rpt-navy);
    display: grid; place-items: center;
    color: var(--rpt-gold);
    font-family: var(--rpt-font-serif);
    font-style: italic; font-weight: 600;
    font-size: 26px; border: 1.5px solid var(--rpt-gold);
    flex-shrink: 0;
  }
  .rpt-patient-name {
    font-family: var(--rpt-font-serif);
    font-weight: 500; font-size: 24px;
    letter-spacing: -0.01em; margin: 0 0 6px; color: var(--rpt-navy); line-height: 1;
  }
  .rpt-patient-meta {
    font-size: 12px; color: var(--rpt-ink-3);
    display: flex; gap: 12px; flex-wrap: wrap; align-items: center;
  }
  .rpt-dot { width: 3px; height: 3px; background: var(--rpt-ink-5); border-radius: 50%; }
  .rpt-patient-right { display: flex; gap: 32px; align-items: center; }

  /* score ring */
  .rpt-score-ring { display: flex; align-items: center; gap: 14px; }
  .rpt-score-ring svg { display: block; }
  .rpt-score-value {
    font-family: var(--rpt-font-serif);
    font-weight: 500; font-size: 40px;
    letter-spacing: -0.02em; line-height: 1; color: var(--rpt-navy);
  }
  .rpt-score-value sup {
    font-size: 13px; color: var(--rpt-ink-4); font-weight: 500;
    font-family: var(--rpt-font-sans); margin-left: 2px;
  }
  .rpt-score-label {
    font-size: 10px; text-transform: uppercase;
    letter-spacing: 0.14em; color: var(--rpt-ink-4); margin-top: 5px;
  }
  .rpt-score-band {
    font-size: 12px; margin-top: 5px; font-weight: 600;
  }
  .rpt-summary-stats {
    display: flex; gap: 20px;
    padding-left: 24px; border-left: 1px solid var(--rpt-line);
  }
  .rpt-stat-l { font-size: 10px; text-transform: uppercase; letter-spacing: 0.12em; color: var(--rpt-ink-4); margin-bottom: 4px; }
  .rpt-stat-v { font-family: var(--rpt-font-serif); font-weight: 500; font-size: 20px; letter-spacing: -0.01em; color: var(--rpt-navy); }
  .rpt-stat-v.bad { color: var(--rpt-bad); }
  .rpt-stat-v.warn { color: var(--rpt-gold-deep); }
  .rpt-stat-v.good { color: var(--rpt-good); }

  /* tabs */
  .rpt-tabs {
    display: flex; gap: 2px;
    border-bottom: 1px solid var(--rpt-line);
    margin-bottom: 24px;
    background: var(--rpt-bg);
    padding-top: 4px;
    position: sticky; top: 0; z-index: 5;
  }
  .rpt-tab {
    appearance: none; background: transparent; border: 0;
    padding: 12px 16px 14px;
    font-size: 11px; font-weight: 500; color: var(--rpt-ink-3);
    cursor: pointer;
    border-bottom: 2px solid transparent; margin-bottom: -1px;
    display: inline-flex; align-items: center; gap: 8px;
    text-transform: uppercase; letter-spacing: 0.06em;
    font-family: var(--rpt-font-sans);
    transition: color .15s;
  }
  .rpt-tab:hover { color: var(--rpt-ink); }
  .rpt-tab.active { color: var(--rpt-navy); border-bottom-color: var(--rpt-gold); font-weight: 600; }
  .rpt-tab-num {
    font-family: var(--rpt-font-serif); font-size: 13px;
    font-style: italic; color: var(--rpt-ink-4); font-weight: 500;
    text-transform: none; letter-spacing: 0;
  }
  .rpt-tab.active .rpt-tab-num { color: var(--rpt-gold-deep); }

  /* section titles */
  .rpt-section-head {
    display: flex; align-items: flex-end; justify-content: space-between;
    margin: 28px 0 12px;
  }
  .rpt-section-head:first-child { margin-top: 0; }
  .rpt-section-title {
    font-size: 11px; text-transform: uppercase;
    letter-spacing: 0.16em; color: var(--rpt-navy); font-weight: 600;
    font-family: var(--rpt-font-sans);
  }
  .rpt-section-title .rpt-accent { color: var(--rpt-gold-deep); }
  .rpt-section-sub { font-size: 12px; color: var(--rpt-ink-4); }

  /* cards */
  .rpt-card {
    background: var(--rpt-surface);
    border: 1px solid var(--rpt-line);
    border-radius: 12px; padding: 16px;
    box-shadow: 0 1px 0 rgba(26,40,65,.03), 0 1px 2px rgba(26,40,65,.04);
  }

  /* AI insight box */
  .rpt-ai-box {
    background: var(--rpt-navy);
    color: #F4EEE3;
    border-radius: 18px; padding: 24px 28px;
    display: grid; grid-template-columns: auto 1fr;
    gap: 20px; align-items: start;
    margin: 20px 0 8px;
    position: relative; overflow: hidden;
    box-shadow: 0 1px 0 rgba(26,40,65,.04), 0 10px 28px -10px rgba(26,40,65,.24);
  }
  .rpt-ai-box::before {
    content: "";
    position: absolute; inset: 0;
    background:
      radial-gradient(circle at 100% 0%, rgba(176,137,44,.18), transparent 55%),
      radial-gradient(circle at 0% 100%, rgba(176,137,44,.08), transparent 50%);
    pointer-events: none;
  }
  .rpt-ai-box > * { position: relative; z-index: 1; }
  .rpt-ai-glyph {
    width: 38px; height: 38px; border-radius: 50%;
    border: 1px solid var(--rpt-gold);
    display: grid; place-items: center;
    color: var(--rpt-gold); font-size: 16px;
    flex-shrink: 0;
  }
  .rpt-ai-label {
    font-size: 10px; text-transform: uppercase;
    letter-spacing: 0.18em; color: var(--rpt-gold);
    margin-bottom: 8px; font-weight: 600;
    font-family: var(--rpt-font-sans);
  }
  .rpt-ai-title {
    font-family: var(--rpt-font-serif);
    font-style: italic; font-weight: 500;
    font-size: 22px; line-height: 1.2;
    letter-spacing: -0.01em; color: #FBF7EE; margin: 0 0 8px;
  }
  .rpt-ai-body {
    font-size: 13px; line-height: 1.6;
    color: rgba(244,238,227,.78);
  }
  .rpt-ai-body b { color: var(--rpt-gold); font-weight: 600; }

  /* risk badge pill */
  .rpt-badge {
    display: inline-flex; align-items: center; gap: 4px;
    font-size: 10.5px; font-weight: 600;
    padding: 2px 10px; border-radius: 999px;
    letter-spacing: 0.04em; white-space: nowrap;
    text-transform: uppercase; font-family: var(--rpt-font-sans);
  }
  .rpt-badge.good { background: var(--rpt-good-tint); color: var(--rpt-good); }
  .rpt-badge.warn { background: var(--rpt-warn-tint); color: var(--rpt-gold-deep); }
  .rpt-badge.bad  { background: var(--rpt-bad-tint);  color: var(--rpt-bad); }
  .rpt-badge.info { background: var(--rpt-info-tint); color: var(--rpt-info); }

  /* model comparison cards */
  .rpt-model-grid {
    display: grid; grid-template-columns: 1fr 1fr; gap: 14px;
    margin-bottom: 20px;
  }
  @media (max-width: 720px) { .rpt-model-grid { grid-template-columns: 1fr; } }
  .rpt-model-card {
    background: var(--rpt-surface);
    border: 1px solid var(--rpt-line);
    border-radius: 14px; padding: 20px;
    box-shadow: 0 1px 2px rgba(26,40,65,.04);
  }
  .rpt-model-label {
    font-size: 10px; text-transform: uppercase;
    letter-spacing: 0.16em; font-weight: 600; margin-bottom: 4px;
    font-family: var(--rpt-font-sans);
  }
  .rpt-model-title {
    font-family: var(--rpt-font-serif);
    font-weight: 500; font-size: 19px; color: var(--rpt-navy);
    margin: 0 0 14px; letter-spacing: -0.01em;
    display: flex; align-items: center; justify-content: space-between;
    flex-wrap: wrap; gap: 8px;
  }
  .rpt-score-big {
    font-family: var(--rpt-font-serif);
    font-weight: 500; font-size: 44px;
    letter-spacing: -0.025em; line-height: 1; color: var(--rpt-navy);
    display: flex; align-items: baseline; gap: 4px;
  }
  .rpt-score-big sub {
    font-family: var(--rpt-font-sans);
    font-size: 12px; color: var(--rpt-ink-4); font-weight: 400;
  }
  .rpt-score-bar-track {
    height: 6px; background: var(--rpt-bg-2);
    border-radius: 999px; overflow: hidden; margin: 8px 0 4px;
  }
  .rpt-score-bar-fill {
    height: 100%; border-radius: 999px;
    transition: width 1s cubic-bezier(.16,1,.3,1);
  }

  /* marker rows */
  .rpt-marker-table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 8px; }
  .rpt-marker-table th {
    text-align: left; padding: 6px 8px;
    font-size: 10px; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.1em; color: var(--rpt-ink-4);
    border-bottom: 2px solid var(--rpt-line);
    font-family: var(--rpt-font-sans);
  }
  .rpt-marker-table td {
    padding: 10px 8px; border-bottom: 1px solid var(--rpt-line-soft);
    color: var(--rpt-ink); vertical-align: middle;
  }
  .rpt-marker-table tr:last-child td { border-bottom: 0; }
  .rpt-marker-table tr:hover td { background: var(--rpt-surface-2); }
  .rpt-marker-val {
    font-family: var(--rpt-font-serif);
    font-size: 16px; font-weight: 500;
    color: var(--rpt-navy); letter-spacing: -0.01em;
  }
  .rpt-marker-ref {
    font-family: var(--rpt-font-mono);
    font-size: 11px; color: var(--rpt-ink-4);
  }
  .rpt-marker-ref::before { content: "ref "; opacity: .5; }
  .rpt-marker-name { font-weight: 500; }
  .rpt-marker-name small { display: block; font-size: 11px; color: var(--rpt-ink-4); font-weight: 400; }

  /* missing markers */
  .rpt-missing {
    display: flex; align-items: flex-start; gap: 8px;
    background: var(--rpt-gold-soft);
    border: 1px solid var(--rpt-gold-tint);
    border-radius: 8px; padding: 10px 14px;
    font-size: 12.5px; color: #7a5a10; margin-top: 10px;
  }

  /* acute alert */
  .rpt-acute-alert {
    background: linear-gradient(135deg, #8C2A2F 0%, #B0432C 100%);
    color: #FBF7EE; border-radius: 14px;
    padding: 18px 22px;
    display: grid; grid-template-columns: auto 1fr;
    gap: 16px; align-items: center;
    margin-bottom: 20px;
    box-shadow: 0 1px 0 rgba(26,40,65,.04), 0 10px 28px -10px rgba(26,40,65,.24);
  }
  .rpt-acute-icon { font-size: 24px; }
  .rpt-acute-title { font-family: var(--rpt-font-serif); font-size: 18px; font-weight: 500; margin: 0 0 4px; }
  .rpt-acute-body { font-size: 13px; color: rgba(244,238,227,.85); line-height: 1.5; }

  /* action items */
  .rpt-action-item {
    background: var(--rpt-surface);
    border: 1px solid var(--rpt-line);
    border-radius: 12px; padding: 16px 18px;
    margin-bottom: 10px;
    display: grid; grid-template-columns: auto 1fr auto;
    gap: 16px; align-items: start;
    box-shadow: 0 1px 2px rgba(26,40,65,.04);
  }
  .rpt-action-item:hover { border-color: var(--rpt-gold); }
  .rpt-p-badge {
    width: 50px; padding: 5px 0;
    border-radius: 999px; display: grid; place-items: center;
    font-weight: 600; font-size: 10px;
    letter-spacing: 0.14em; text-transform: uppercase;
    font-family: var(--rpt-font-sans);
  }
  .rpt-p-badge.p1 { background: var(--rpt-bad); color: #FBF7EE; }
  .rpt-p-badge.p2 { background: var(--rpt-warn); color: #FBF7EE; }
  .rpt-p-badge.p3 { background: var(--rpt-info); color: #FBF7EE; }
  .rpt-action-cat {
    font-size: 10px; text-transform: uppercase; letter-spacing: 0.12em;
    color: var(--rpt-gold-deep); font-weight: 600; margin-bottom: 3px;
    font-family: var(--rpt-font-sans);
  }
  .rpt-action-title {
    font-family: var(--rpt-font-serif);
    font-weight: 500; font-size: 17px;
    letter-spacing: -0.005em; color: var(--rpt-navy); margin: 0 0 5px; line-height: 1.2;
  }
  .rpt-action-body { font-size: 12.5px; color: var(--rpt-ink-3); line-height: 1.55; margin: 0; }
  .rpt-action-window {
    text-align: right; font-size: 10.5px;
    color: var(--rpt-ink-4); text-transform: uppercase; letter-spacing: 0.1em;
    white-space: nowrap;
    font-family: var(--rpt-font-sans);
  }
  .rpt-action-window strong {
    display: block; font-family: var(--rpt-font-serif);
    font-style: italic; font-size: 15px; color: var(--rpt-navy);
    text-transform: none; font-weight: 500; margin-top: 3px;
  }

  /* chip tags */
  .rpt-chip {
    font-size: 10.5px; background: var(--rpt-bg-2);
    color: var(--rpt-ink-3); border-radius: 999px;
    padding: 2px 9px; display: inline-block;
    font-family: var(--rpt-font-sans);
  }
  .rpt-chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }

  /* footer */
  .rpt-footer {
    margin-top: 40px; padding-top: 20px;
    border-top: 1px solid var(--rpt-line);
    display: flex; justify-content: space-between;
    font-size: 11px; color: var(--rpt-ink-4);
    letter-spacing: 0.02em;
  }

  /* consensus banner */
  .rpt-consensus {
    background: var(--rpt-surface);
    border: 1px solid var(--rpt-line);
    border-radius: 12px; padding: 16px 20px;
    display: flex; align-items: center;
    justify-content: space-between;
    gap: 16px; margin-bottom: 20px;
    flex-wrap: wrap;
  }
  .rpt-consensus-score {
    font-family: var(--rpt-font-serif);
    font-size: 48px; font-weight: 500;
    letter-spacing: -0.025em; line-height: 1;
  }

  /* ── PRINT STYLES ── */
  @media print {
    .rpt-modal-overlay {
      position: static; background: none;
    }
    .rpt-modal-shell {
      box-shadow: none; max-width: 100%;
    }
    .rpt-chrome { display: none; }
    .rpt-content { overflow: visible; padding: 0; }
    .rpt-tabs { display: none; }
    .rpt-tab-panel { display: block !important; }
    .rpt-topbar-print {
      display: flex !important;
    }
    body { background: white; }
    .rpt-ai-box, .rpt-acute-alert { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    @page { margin: 1.5cm 2cm; }
  }
  .rpt-topbar-print { display: none; }
`;

// ── Inject CSS once ───────────────────────────────────────────────────────────

let cssInjected = false;
const injectCss = () => {
  if (cssInjected) return;
  const style = document.createElement('style');
  style.textContent = REPORT_CSS;
  // Add Google Fonts for report
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&family=JetBrains+Mono:wght@400;500&display=swap';
  document.head.appendChild(link);
  document.head.appendChild(style);
  cssInjected = true;
};

// ── Sub-components ────────────────────────────────────────────────────────────

function ScoreBar({ score, level }) {
  const color = level === 'high' ? 'linear-gradient(90deg,#B0432C,#D06040)'
              : level === 'moderate' ? 'linear-gradient(90deg,#B0892C,#D4A840)'
              : 'linear-gradient(90deg,#3A7A4C,#5A9A6C)';
  return (
    <div className="rpt-score-bar-track">
      <div className="rpt-score-bar-fill" style={{ width: `${score ?? 0}%`, background: color }} />
    </div>
  );
}

function Badge({ level, label }) {
  const cls = level === 'high' ? 'bad' : level === 'moderate' ? 'warn' : level === 'low' ? 'good' : 'info';
  return <span className={`rpt-badge ${cls}`}>{label || level?.toUpperCase()}</span>;
}

// ── Overview Tab ──────────────────────────────────────────────────────────────

function OverviewTab({ triage, markers, missing }) {
  const claudeResult = parseClaudeResult(triage.claudeRawResponse);
  const consensusLevel = riskLevel(triage.consensusRiskLevel);
  const consensusScore = triage.consensusRiskScore ?? 0;

  return (
    <div>
      {/* Acute alert */}
      {triage.hasAcuteAlert && (
        <div className="rpt-acute-alert">
          <div className="rpt-acute-icon">🚨</div>
          <div>
            <div className="rpt-acute-title">Acute Alert — Immediate Clinical Review Required</div>
            <div className="rpt-acute-body">{triage.acuteAlertDetail}</div>
          </div>
        </div>
      )}

      {/* Consensus score */}
      <div className="rpt-consensus">
        <div>
          <div style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.16em', color: 'var(--rpt-ink-4)', marginBottom: 6, fontFamily: 'var(--rpt-font-sans)' }}>
            Consensus Risk Score
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
            <div className="rpt-consensus-score" style={{ color: riskColor(triage.consensusRiskLevel) }}>
              {consensusScore}
              <sup style={{ fontSize: 16, color: 'var(--rpt-ink-4)', fontFamily: 'var(--rpt-font-sans)' }}>/100</sup>
            </div>
            <Badge level={consensusLevel} label={`${consensusLevel?.toUpperCase()} RISK`} />
          </div>
          <ScoreBar score={consensusScore} level={consensusLevel} />
          <div style={{ fontSize: 11, color: 'var(--rpt-ink-4)', marginTop: 4 }}>
            Conservative consensus of Claude AI + Random Forest · Triggered {triage.triggeredBy === 'AUTO_UPLOAD' ? 'automatically on upload' : 'manually'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 28 }}>
          <div>
            <div className="rpt-stat-l">Claude AI</div>
            <div className={`rpt-stat-v ${riskLevel(triage.claudeRiskLevel)}`}>{triage.claudeRiskScore ?? '—'}</div>
            <Badge level={riskLevel(triage.claudeRiskLevel)} label={triage.claudeRiskLevel || '—'} />
          </div>
          <div style={{ width: 1, background: 'var(--rpt-line)' }} />
          <div>
            <div className="rpt-stat-l">Random Forest</div>
            <div className={`rpt-stat-v ${riskLevel(triage.rfRiskLevel)}`}>{triage.rfRiskScore ?? '—'}</div>
            <Badge level={riskLevel(triage.rfRiskLevel)} label={triage.rfRiskLevel || '—'} />
          </div>
          <div style={{ width: 1, background: 'var(--rpt-line)' }} />
          <div>
            <div className="rpt-stat-l">RF Confidence</div>
            <div className="rpt-stat-v">{triage.rfConfidence ?? '—'}%</div>
            <div style={{ fontSize: 11, color: 'var(--rpt-ink-4)' }}>{triage.rfTreesUsed}/{triage.rfTotalTrees} trees</div>
          </div>
        </div>
      </div>

      {/* AI narrative */}
      {triage.claudeKeyFindings && (
        <div className="rpt-ai-box">
          <div className="rpt-ai-glyph">🧠</div>
          <div>
            <div className="rpt-ai-label">Claude AI · Clinical Intelligence</div>
            <div className="rpt-ai-title">Key Findings</div>
            <div className="rpt-ai-body">{triage.claudeKeyFindings}</div>
          </div>
        </div>
      )}

      {/* Recommendation */}
      {triage.claudeRecommendation && (
        <div style={{ marginTop: 14 }}>
          <div className="rpt-section-head">
            <div className="rpt-section-title">Clinical Recommendation</div>
          </div>
          <div className="rpt-card" style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--rpt-ink-2)' }}>
            {triage.claudeRecommendation}
          </div>
        </div>
      )}

      {/* Missing markers */}
      {missing.length > 0 && (
        <div className="rpt-missing" style={{ marginTop: 16 }}>
          <span>⚠</span>
          <div>
            <strong>Missing markers not included in scoring:</strong>{' '}
            {missing.join(', ')}
            <div style={{ marginTop: 4, fontSize: 12 }}>
              Adding these markers would improve accuracy. Consider requesting a full panel.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Markers Tab ───────────────────────────────────────────────────────────────

function MarkersTab({ markers, rfMarkers, triage }) {
  return (
    <div>
      <div className="rpt-model-grid">
        {/* Claude AI markers */}
        <div className="rpt-model-card">
          <div className="rpt-model-label" style={{ color: 'var(--rpt-navy)' }}>Claude AI · Detected Markers</div>
          <div className="rpt-model-title">
            Lab Analysis
            <Badge level={riskLevel(triage.claudeRiskLevel)} label={`Score ${triage.claudeRiskScore ?? '—'}`} />
          </div>
          {markers.length > 0 ? (
            <table className="rpt-marker-table">
              <thead>
                <tr>
                  <th>Marker</th>
                  <th>Value</th>
                  <th>Reference</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {markers.map((m, i) => (
                  <tr key={i}>
                    <td className="rpt-marker-name">{m.name}</td>
                    <td><span className="rpt-marker-val">{m.value ?? '—'}</span> <span style={{ fontSize: 11, color: 'var(--rpt-ink-4)' }}>{m.unit}</span></td>
                    <td><span className="rpt-marker-ref">{m.range}</span></td>
                    <td><Badge level={m.status === 'bad' ? 'high' : m.status === 'warn' ? 'moderate' : 'low'} label={m.status?.toUpperCase()} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div style={{ color: 'var(--rpt-ink-4)', fontSize: 13, padding: '8px 0' }}>
              Marker details not available for this report.
            </div>
          )}
        </div>

        {/* RF markers */}
        <div className="rpt-model-card">
          <div className="rpt-model-label" style={{ color: 'var(--rpt-gold-deep)' }}>Random Forest · Feature Flags</div>
          <div className="rpt-model-title">
            ML Analysis
            <Badge level={riskLevel(triage.rfRiskLevel)} label={`Score ${triage.rfRiskScore ?? '—'}`} />
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--rpt-ink-3)', marginBottom: 10, lineHeight: 1.5 }}>
            {triage.rfTreesUsed} of {triage.rfTotalTrees} trees voted · Confidence {triage.rfConfidence}%
          </div>
          {rfMarkers.length > 0 ? (
            <table className="rpt-marker-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Value</th>
                  <th>Status</th>
                  <th>Weight</th>
                </tr>
              </thead>
              <tbody>
                {rfMarkers.map((m, i) => (
                  <tr key={i}>
                    <td className="rpt-marker-name">{m.name || m.feature || '—'}</td>
                    <td><span className="rpt-marker-val">{typeof m.value === 'number' ? m.value.toFixed(2) : (m.value ?? '—')}</span></td>
                    <td><Badge level={m.status === 'critical' ? 'high' : m.status === 'elevated' ? 'moderate' : 'low'} label={m.status?.toUpperCase() || '—'} /></td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <div style={{ width: 48, height: 4, background: 'var(--rpt-bg-2)', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.min((m.contribution ?? 0) * 500, 100)}%`, height: '100%', background: 'var(--rpt-gold)', borderRadius: 2 }} />
                        </div>
                        <span style={{ fontSize: 11, color: 'var(--rpt-ink-4)', fontFamily: 'var(--rpt-font-mono)' }}>
                          {((m.contribution ?? 0) * 100).toFixed(0)}%
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div style={{ color: 'var(--rpt-ink-4)', fontSize: 13, padding: '8px 0' }}>
              RF feature details not available for this report.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Actions Tab ───────────────────────────────────────────────────────────────

function ActionsTab({ triage, missing }) {
  // Build action items from recommendation + missing markers
  const actions = [];

  if (triage.hasAcuteAlert) {
    actions.push({
      id: 'acute', priority: 'P1', category: 'Urgent',
      title: 'Immediate clinical review required',
      body: triage.acuteAlertDetail || 'Acute markers detected — refer to physician immediately.',
      window: 'Today', tags: ['Urgent', 'Clinical Review'],
    });
  }

  if (triage.claudeRecommendation) {
    actions.push({
      id: 'rec', priority: triage.hasAcuteAlert ? 'P2' : 'P1', category: 'Recommendation',
      title: 'Follow clinical recommendation',
      body: triage.claudeRecommendation,
      window: 'This week', tags: ['Clinical', 'Follow-up'],
    });
  }

  if (missing.length > 0) {
    actions.push({
      id: 'missing', priority: 'P2', category: 'Diagnostics',
      title: 'Order missing markers for complete assessment',
      body: `The following markers were not present in this report: ${missing.join(', ')}. A full panel would improve scoring accuracy.`,
      window: 'Next visit', tags: ['Lab Panel', 'Accuracy'],
    });
  }

  actions.push({
    id: 'recheck', priority: 'P3', category: 'Monitoring',
    title: 'Schedule follow-up blood test in 90 days',
    body: 'Re-panel to track marker trends and assess response to interventions. Compare with this baseline to compute trajectory.',
    window: '90 days', tags: ['Follow-up', 'Trending'],
  });

  const p1 = actions.filter(a => a.priority === 'P1');
  const p2 = actions.filter(a => a.priority === 'P2');
  const p3 = actions.filter(a => a.priority === 'P3');

  const groups = [
    { p: 'P1', items: p1, label: 'Immediate', color: 'p1', desc: 'Act within 48 hours' },
    { p: 'P2', items: p2, label: 'Short-term', color: 'p2', desc: 'Complete within 2 weeks' },
    { p: 'P3', items: p3, label: 'Ongoing', color: 'p3', desc: 'Schedule and monitor' },
  ].filter(g => g.items.length > 0);

  return (
    <div>
      <div className="rpt-section-head" style={{ marginTop: 0 }}>
        <div className="rpt-section-title">Action Plan <span className="rpt-accent">· {actions.length} items</span></div>
      </div>
      {groups.map(g => (
        <div key={g.p} style={{ marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span className={`rpt-p-badge ${g.color}`}>{g.p}</span>
            <div>
              <div style={{ fontFamily: 'var(--rpt-font-serif)', fontSize: 18, color: 'var(--rpt-navy)', fontWeight: 500 }}>{g.label}</div>
              <div style={{ fontSize: 11, color: 'var(--rpt-ink-4)' }}>{g.desc}</div>
            </div>
          </div>
          {g.items.map(a => (
            <div key={a.id} className="rpt-action-item">
              <div className={`rpt-p-badge ${g.color}`}>{g.p}</div>
              <div>
                <div className="rpt-action-cat">{a.category}</div>
                <h4 className="rpt-action-title">{a.title}</h4>
                <p className="rpt-action-body">{a.body}</p>
                <div className="rpt-chips">
                  {a.tags.map((t, i) => <span key={i} className="rpt-chip">{t}</span>)}
                </div>
              </div>
              <div className="rpt-action-window">
                Window
                <strong>{a.window}</strong>
              </div>
            </div>
          ))}
        </div>
      ))}

      <div style={{
        background: 'var(--rpt-surface-2)', border: '1px solid var(--rpt-line)',
        borderRadius: 12, padding: '14px 18px', marginTop: 10,
        fontSize: 13, color: 'var(--rpt-ink-3)', lineHeight: 1.55,
      }}>
        <strong style={{ color: 'var(--rpt-navy)' }}>Note:</strong> This action plan is AI-generated from lab markers and triage results. Always review with a qualified clinician before acting on recommendations. P1 items require immediate attention.
      </div>
    </div>
  );
}

// ── Main Modal ────────────────────────────────────────────────────────────────

export default function TriageReportModal({ triageResult, healthRecord, patient, onClose }) {
  const [tab, setTab] = useState('overview');

  useEffect(() => { injectCss(); }, []);

  // Lock body scroll
  useEffect(() => {
    const scrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = '100%';
    return () => {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, scrollY);
    };
  }, []);

  // ESC to close
  useEffect(() => {
    const handler = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleDownload = useCallback(() => {
    window.print();
  }, []);

  if (!triageResult) return null;

  // Parse data
  const claudeResult  = parseClaudeResult(triageResult.claudeRawResponse);
  const markers       = buildMarkersFromClaude(claudeResult);
  const rfMarkers     = parseMarkers(triageResult.rfFeatureFlags || triageResult.rfFeatureFlagsJson);
  const missingClaude = parseMissingMarkers(
    Array.isArray(triageResult.claudeMissingMarkers)
      ? JSON.stringify(triageResult.claudeMissingMarkers)
      : triageResult.claudeMissingMarkers
  );
  const missingRf     = parseMissingMarkers(
    Array.isArray(triageResult.rfMissingKeys)
      ? JSON.stringify(triageResult.rfMissingKeys)
      : triageResult.rfMissingKeys
  );
  const allMissing    = [...new Set([...missingClaude, ...missingRf])];

  const consensusLevel = riskLevel(triageResult.consensusRiskLevel);
  const consensusScore = triageResult.consensusRiskScore ?? 0;
  const ringSize = 88, ringStroke = 7;
  const r = (ringSize - ringStroke) / 2;
  const C = 2 * Math.PI * r;
  const offset = C * (1 - consensusScore / 100);
  const ringColor = consensusScore >= 70 ? 'var(--rpt-bad)' : consensusScore >= 40 ? 'var(--rpt-warn)' : 'var(--rpt-good)';

  const initials = `${patient?.firstName?.[0] || ''}${patient?.lastName?.[0] || ''}`.toUpperCase();
  const fullName = `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim() || 'Patient';

  const tabs = [
    { id: 'overview', n: '01', label: 'Overview' },
    { id: 'markers',  n: '02', label: 'Markers' },
    { id: 'actions',  n: '03', label: 'Action Plan' },
  ];

  const reportId = `PRV-${String(patient?.id || '').slice(0, 8).toUpperCase()}-${new Date(triageResult.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;

  const modal = (
    <div className="rpt-modal-overlay">
      <div className="rpt-modal-shell">

        {/* Chrome bar */}
        <div className="rpt-chrome">
          <div className="rpt-brand">
            <div className="rpt-brand-mark">P</div>
            <div>
              <div className="rpt-brand-name">Previu</div>
              <div className="rpt-brand-sub">Health AI Intelligence Report</div>
            </div>
          </div>

          <div className="rpt-chrome-meta">
            <span>Report <strong>{reportId}</strong></span>
            <span style={{ width: 1, height: 14, background: 'var(--rpt-line-strong)' }} />
            <span>Draw date <strong>{formatDate(healthRecord?.drawDate)}</strong></span>
            <span style={{ width: 1, height: 14, background: 'var(--rpt-line-strong)' }} />
            <span>Generated <strong>{formatDate(triageResult.createdAt)}</strong></span>
          </div>

          <div className="rpt-chrome-actions">
            <button className="rpt-btn" onClick={handleDownload}>
              ⬇ Download PDF
            </button>
            <button className="rpt-btn ghost" onClick={onClose} title="Close (Esc)">
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="rpt-content">

          {/* Patient header */}
          <div className="rpt-patient-header">
            <div className="rpt-patient-left">
              <div className="rpt-avatar">{initials}</div>
              <div>
                <div className="rpt-patient-name">{fullName}</div>
                <div className="rpt-patient-meta">
                  {patient?.age && <span>{patient.age}y</span>}
                  {patient?.age && patient?.gender && <span className="rpt-dot" />}
                  {patient?.gender && <span>{patient.gender}</span>}
                  {patient?.bloodType && <><span className="rpt-dot" /><span>Blood {patient.bloodType}</span></>}
                  <span className="rpt-dot" />
                  <span>{healthRecord?.labName || 'Lab Report'}</span>
                  <span className="rpt-dot" />
                  <span>{healthRecord?.fileName}</span>
                </div>
              </div>
            </div>
            <div className="rpt-patient-right">
              <div className="rpt-score-ring">
                <svg width={ringSize} height={ringSize}>
                  <circle cx={ringSize / 2} cy={ringSize / 2} r={r} fill="none" stroke="var(--rpt-line)" strokeWidth={ringStroke} />
                  <circle cx={ringSize / 2} cy={ringSize / 2} r={r} fill="none" stroke={ringColor} strokeWidth={ringStroke}
                    strokeDasharray={C} strokeDashoffset={offset} strokeLinecap="round"
                    transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`} />
                </svg>
                <div>
                  <div className="rpt-score-value">{consensusScore}<sup>/100</sup></div>
                  <div className="rpt-score-label">Risk Score</div>
                  <div className="rpt-score-band" style={{ color: riskColor(triageResult.consensusRiskLevel) }}>
                    {triageResult.consensusRiskLevel || '—'}
                  </div>
                </div>
              </div>
              <div className="rpt-summary-stats">
                <div>
                  <div className="rpt-stat-l">Claude AI</div>
                  <div className={`rpt-stat-v ${riskLevel(triageResult.claudeRiskLevel)}`}>{triageResult.claudeRiskScore ?? '—'}</div>
                </div>
                <div>
                  <div className="rpt-stat-l">Rnd Forest</div>
                  <div className={`rpt-stat-v ${riskLevel(triageResult.rfRiskLevel)}`}>{triageResult.rfRiskScore ?? '—'}</div>
                </div>
                <div>
                  <div className="rpt-stat-l">Markers</div>
                  <div className={`rpt-stat-v ${markers.filter(m => m.status === 'bad').length > 0 ? 'bad' : markers.filter(m => m.status === 'warn').length > 0 ? 'warn' : 'good'}`}>
                    {markers.length}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="rpt-tabs">
            {tabs.map(t => (
              <button key={t.id}
                className={`rpt-tab ${tab === t.id ? 'active' : ''}`}
                onClick={() => setTab(t.id)}>
                <span className="rpt-tab-num">{t.n}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* Tab panels */}
          <div className="rpt-tab-panel">
            {tab === 'overview' && (
              <OverviewTab triage={triageResult} markers={markers} missing={allMissing} />
            )}
            {tab === 'markers' && (
              <MarkersTab markers={markers} rfMarkers={rfMarkers} triage={triageResult} />
            )}
            {tab === 'actions' && (
              <ActionsTab triage={triageResult} missing={allMissing} />
            )}
          </div>

          {/* Footer */}
          <div className="rpt-footer">
            <span>🔒 Your data is private, secure, and protected.</span>
            <span>© 2026 Previu Health · AI-assisted report · For clinical use under guidance of a licensed provider</span>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
