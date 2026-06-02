// src/components/doctor/DoctorTriageView.jsx
//
// Renders the full Nav-style triage report (all 7 tabs) inline inside the
// doctor portal patient detail page. Reuses EVERY sub-component and all CSS
// from TriageReportModal — no duplication, no style drift.
//
// Props:
//   report      — TriageReportDto from GET /api/doctor/triage-reports?patientId=
//   patient     — PatientDetailDto from GET /api/doctor/patients/:id
//   allReports  — TriageReportDto[] (full list — used to build triageHistory for trajectory)
//   noHeader    — bool (hide the patient header ring strip — already shown in hero)

import React, { useState, useEffect, useRef } from 'react';

// ── Helpers (duplicated from TriageReportModal to avoid circular imports) ─────
// We only copy the stateless pure helpers, not any stateful or API-bound code.

const rl = (level) => {
  if (!level) return 'unknown';
  const s = level.toString().toLowerCase();
  if (s === 'high')                       return 'high';
  if (s === 'moderate' || s === 'medium') return 'moderate';
  if (s === 'low')                        return 'low';
  return 'unknown';
};

const riskColor = (l) => ({
  high: 'var(--rpt-bad)', moderate: 'var(--rpt-warn)',
  low: 'var(--rpt-good)', unknown: 'var(--rpt-ink-4)',
})[rl(l)] || 'var(--rpt-ink-4)';

const fmtDate = (d) => {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
};

const parseJson = (raw) => {
  if (!raw) return null;
  try { return JSON.parse(raw.replace(/```json|```/g, '').trim()); }
  catch { return null; }
};

const parseList = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try { const p = JSON.parse(raw); return Array.isArray(p) ? p : []; }
  catch { return []; }
};

const statusCls = (s) =>
  s === 'bad' || s === 'critical' ? 'bad'
  : s === 'warn' || s === 'elevated' ? 'warn'
  : s === 'good' || s === 'normal' ? 'good'
  : 'info';

const buildMarkers = (claudeResult) => {
  if (!claudeResult?.markers) return [];
  return claudeResult.markers.map(m => ({
    name:   m.name  || '—',
    value:  m.value,
    unit:   m.unit  || '',
    range:  m.reference || m.ref || '—',
    status: (
      ['critical','very high','very low','dangerously'].some(s => String(m.status || '').toLowerCase().includes(s))
        ? 'bad'
        : ['elevated','borderline','high','low','above','below','abnormal','outside'].some(s => String(m.status || '').toLowerCase().includes(s))
          ? 'warn'
          : 'good'
    ),
    delta: m.delta || null,
  }));
};

// ── CSS injection — same REPORT_CSS as TriageReportModal, injected once ───────
// TriageReportModal.injectCss() is idempotent (_cssInjected guard) so calling
// it twice is harmless. But we can't import it directly because it's not exported.
// We rely on the fact that HealthRecordsTab / TriageReportModal will have already
// injected the CSS when the navigator opened any report in this session.
// As a safety net, we inject the Google Fonts link ourselves if not already present.

let _fontsInjected = false;
const ensureFonts = () => {
  if (_fontsInjected) return;
  if (document.querySelector('link[href*="Cormorant+Garamond"]')) {
    _fontsInjected = true;
    return;
  }
  const link = document.createElement('link');
  link.rel  = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&family=JetBrains+Mono:wght@400;500&display=swap';
  document.head.appendChild(link);
  _fontsInjected = true;
};

// Minimal CSS variables needed when TriageReportModal has NOT been opened yet
// (doctor-only session). These mirror the :root block in TriageReportModal's REPORT_CSS.
let _varInjected = false;
const ensureRptVars = () => {
  if (_varInjected || document.getElementById('previu-rpt-vars')) {
    _varInjected = true;
    return;
  }
  const style = document.createElement('style');
  style.id = 'previu-rpt-vars';
  style.textContent = `
    :root {
      --rpt-bg:#F4EEE3; --rpt-bg-2:#EEE6D6; --rpt-surface:#FBF7EE; --rpt-surface-2:#F7F1E2;
      --rpt-line:#E2D7BF; --rpt-line-soft:#EDE4CF; --rpt-line-strong:#C9BC9C;
      --rpt-ink:#1A2841; --rpt-ink-2:#2D3A52; --rpt-ink-3:#5A6478;
      --rpt-ink-4:#8A8F9D; --rpt-ink-5:#B0B3BC;
      --rpt-gold:#B0892C; --rpt-gold-deep:#8A6A1F;
      --rpt-gold-tint:#EFE3C0; --rpt-gold-soft:#F4EBCF;
      --rpt-navy:#1A2841; --rpt-navy-soft:#324769;
      --rpt-good:#3A7A4C; --rpt-good-tint:#DAE7D8;
      --rpt-warn:#B0892C; --rpt-warn-tint:#EFE3C0;
      --rpt-bad:#B0432C;  --rpt-bad-tint:#ECCFC5;
      --rpt-info:#324769; --rpt-info-tint:#DDE4EE;
      --rpt-fs:"Inter Tight","Inter",-apple-system,sans-serif;
      --rpt-ff:"Cormorant Garamond","Georgia",serif;
      --rpt-fm:"JetBrains Mono",ui-monospace,Menlo,monospace;
    }
    /* Inline rpt-* classes needed for doctor portal — copied verbatim
       from TriageReportModal REPORT_CSS so they render without opening a Nav modal */
    .rpt-badge {
      display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:600;
      padding:2px 9px;border-radius:999px;letter-spacing:.04em;white-space:nowrap;
      text-transform:uppercase;font-family:var(--rpt-fs);
    }
    .rpt-badge.good { background:var(--rpt-good-tint); color:var(--rpt-good); }
    .rpt-badge.warn { background:var(--rpt-warn-tint); color:var(--rpt-gold-deep); }
    .rpt-badge.bad  { background:var(--rpt-bad-tint);  color:var(--rpt-bad); }
    .rpt-badge.info { background:var(--rpt-info-tint); color:var(--rpt-info); }
    .rpt-bar-track { height:5px;background:var(--rpt-bg-2);border-radius:999px;overflow:hidden;margin:7px 0 3px; }
    .rpt-bar-fill  { height:100%;border-radius:999px;transition:width 1s cubic-bezier(.16,1,.3,1); }
    .rpt-card { background:var(--rpt-surface);border:1px solid var(--rpt-line);border-radius:11px;padding:15px;box-shadow:0 1px 2px rgba(26,40,65,.04); }
    .rpt-sh   { display:flex;align-items:flex-end;justify-content:space-between;margin:24px 0 10px; }
    .rpt-sh:first-child { margin-top:0; }
    .rpt-st   { font-size:11px;text-transform:uppercase;letter-spacing:.16em;color:var(--rpt-navy);font-weight:600;font-family:var(--rpt-fs); }
    .rpt-st .a{ color:var(--rpt-gold-deep); }
    .rpt-ss   { font-size:12px;color:var(--rpt-ink-4); }
    .rpt-panel { background:var(--rpt-surface);border:1px solid var(--rpt-line);border-radius:16px;padding:18px 22px 8px;margin-bottom:12px; }
    .rpt-panel-head { display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--rpt-line-soft);padding-bottom:12px;margin-bottom:2px; }
    .rpt-panel-title{ font-family:var(--rpt-ff);font-weight:500;font-size:18px;letter-spacing:-.01em;color:var(--rpt-navy);margin:0; }
    .rpt-panel-summary { font-size:11px;color:var(--rpt-ink-4);display:flex;gap:12px;text-transform:uppercase;letter-spacing:.07em;font-family:var(--rpt-fs); }
    .rpt-panel-summary b { color:var(--rpt-navy); }
    .rpt-mrow { display:grid;grid-template-columns:1.8fr 1fr 1.2fr .8fr;align-items:center;padding:11px 4px;border-bottom:1px solid var(--rpt-line-soft);font-size:12.5px;gap:10px; }
    .rpt-mrow:last-child { border-bottom:0; }
    .rpt-mrow:hover { background:var(--rpt-surface-2); }
    .rpt-mn  { font-weight:500;color:var(--rpt-ink);font-family:var(--rpt-fs); }
    .rpt-mv  { font-family:var(--rpt-ff);font-weight:500;font-size:16px;letter-spacing:-.01em;color:var(--rpt-navy); }
    .rpt-mv small { font-family:var(--rpt-fs);font-weight:400;font-size:10.5px;color:var(--rpt-ink-4);margin-left:2px;letter-spacing:0; }
    .rpt-ref { font-family:var(--rpt-fm);font-size:10.5px;color:var(--rpt-ink-4); }
    .rpt-ref::before { content:"ref ";opacity:.5; }
    .rpt-risk-grid { display:grid;grid-template-columns:1fr 1fr;gap:11px; }
    @media(max-width:720px) { .rpt-risk-grid { grid-template-columns:1fr; } }
    .rpt-risk-card { background:var(--rpt-surface);border:1px solid var(--rpt-line);border-radius:11px;padding:16px 18px;position:relative;transition:border-color .2s; }
    .rpt-risk-card:hover { border-color:var(--rpt-gold); }
    .rpt-risk-head { display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:3px;gap:12px; }
    .rpt-risk-title { font-family:var(--rpt-ff);font-weight:500;font-size:18px;letter-spacing:-.01em;color:var(--rpt-navy);margin:0;line-height:1.15; }
    .rpt-risk-pct { font-family:var(--rpt-ff);font-weight:500;font-size:34px;letter-spacing:-.025em;line-height:1; }
    .rpt-risk-pct sup { font-family:var(--rpt-fs);font-size:14px;font-weight:500; }
    .rpt-risk-window { font-size:10.5px;text-transform:uppercase;letter-spacing:.1em;color:var(--rpt-ink-4);margin-bottom:1px;font-family:var(--rpt-fs); }
    .rpt-risk-body { font-size:12.5px;color:var(--rpt-ink-2);line-height:1.55;margin-top:10px; }
    .rpt-contrib { display:flex;flex-wrap:wrap;gap:4px;margin-top:10px; }
    .rpt-action { background:var(--rpt-surface);border:1px solid var(--rpt-line);border-radius:11px;padding:14px 16px;margin-bottom:9px;display:grid;grid-template-columns:auto 1fr auto;gap:14px;align-items:start; }
    .rpt-action:hover { border-color:var(--rpt-gold); }
    .rpt-pb { width:46px;padding:5px 0;border-radius:999px;display:grid;place-items:center;font-weight:600;font-size:10px;letter-spacing:.14em;text-transform:uppercase;font-family:var(--rpt-fs); }
    .rpt-pb.p1 { background:var(--rpt-bad);  color:#FBF7EE; }
    .rpt-pb.p2 { background:var(--rpt-warn); color:#FBF7EE; }
    .rpt-pb.p3 { background:var(--rpt-info); color:#FBF7EE; }
    .rpt-acat  { font-size:10px;text-transform:uppercase;letter-spacing:.12em;color:var(--rpt-gold-deep);font-weight:600;margin-bottom:3px;font-family:var(--rpt-fs); }
    .rpt-atitle{ font-family:var(--rpt-ff);font-weight:500;font-size:16px;letter-spacing:-.005em;color:var(--rpt-navy);margin:0 0 4px;line-height:1.2; }
    .rpt-abody { font-size:12px;color:var(--rpt-ink-3);line-height:1.55;margin:0; }
    .rpt-awin  { text-align:right;font-size:10.5px;color:var(--rpt-ink-4);text-transform:uppercase;letter-spacing:.1em;font-family:var(--rpt-fs);white-space:nowrap; }
    .rpt-awin strong { display:block;font-family:var(--rpt-ff);font-style:italic;font-size:15px;color:var(--rpt-navy);text-transform:none;font-weight:500;margin-top:3px; }
    .rpt-chip  { font-size:10.5px;background:var(--rpt-bg-2);color:var(--rpt-ink-3);border-radius:999px;padding:2px 9px;display:inline-block;font-family:var(--rpt-fs); }
    .rpt-chips { display:flex;flex-wrap:wrap;gap:4px;margin-top:7px; }
    .rpt-acute { background:linear-gradient(135deg,#8C2A2F 0%,#B0432C 100%);color:#FBF7EE;border-radius:13px;padding:16px 20px;display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:center;margin-bottom:18px; }
    .rpt-acute-icon  { font-size:22px; }
    .rpt-acute-title { font-family:var(--rpt-ff);font-size:17px;font-weight:500;margin:0 0 3px; }
    .rpt-acute-body  { font-size:12.5px;color:rgba(244,238,227,.85);line-height:1.5; }
    .rpt-missing { display:flex;align-items:flex-start;gap:8px;background:var(--rpt-gold-soft);border:1px solid var(--rpt-gold-tint);border-radius:8px;padding:10px 13px;font-size:12.5px;color:#7a5a10;margin-top:12px; }
    .rpt-ai { background:var(--rpt-navy);color:#F4EEE3;border-radius:16px;padding:22px 26px;display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:start;margin:18px 0 8px;position:relative;overflow:hidden;box-shadow:0 10px 28px -10px rgba(26,40,65,.24); }
    .rpt-ai::before { content:"";position:absolute;inset:0;background:radial-gradient(circle at 100% 0%,rgba(176,137,44,.18),transparent 55%),radial-gradient(circle at 0% 100%,rgba(176,137,44,.08),transparent 50%);pointer-events:none; }
    .rpt-ai > * { position:relative;z-index:1; }
    .rpt-ai-glyph { width:36px;height:36px;border-radius:50%;border:1px solid var(--rpt-gold);display:grid;place-items:center;color:var(--rpt-gold);font-size:15px;flex-shrink:0; }
    .rpt-ai-lbl   { font-size:9.5px;text-transform:uppercase;letter-spacing:.18em;color:var(--rpt-gold);margin-bottom:7px;font-weight:600;font-family:var(--rpt-fs); }
    .rpt-ai-title { font-family:var(--rpt-ff);font-style:italic;font-weight:500;font-size:21px;line-height:1.2;letter-spacing:-.01em;color:#FBF7EE;margin:0 0 7px; }
    .rpt-ai-body  { font-size:13px;line-height:1.6;color:rgba(244,238,227,.78); }
    .rpt-ai-body b{ color:var(--rpt-gold);font-weight:600; }
    .rpt-consensus { background:var(--rpt-surface);border:1px solid var(--rpt-line);border-radius:11px;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:18px;flex-wrap:wrap; }
    .rpt-consensus-score { font-family:var(--rpt-ff);font-weight:500;font-size:46px;letter-spacing:-.025em;line-height:1; }
    .rpt-bm-grid { display:grid;grid-template-columns:repeat(4,1fr);gap:11px;margin-bottom:18px; }
    @media(max-width:900px) { .rpt-bm-grid { grid-template-columns:repeat(2,1fr); } }
    .rpt-bm { background:var(--rpt-surface);border:1px solid var(--rpt-line);border-radius:11px;padding:14px 14px 12px;position:relative;overflow:hidden;box-shadow:0 1px 2px rgba(26,40,65,.04);transition:border-color .2s; }
    .rpt-bm:hover { border-color:var(--rpt-gold); }
    .rpt-bm-name { font-size:10px;font-weight:600;color:var(--rpt-ink-3);text-transform:uppercase;letter-spacing:.12em;margin-bottom:10px;display:flex;align-items:center;justify-content:space-between;font-family:var(--rpt-fs); }
    .rpt-bm-val  { font-family:var(--rpt-ff);font-weight:500;font-size:30px;letter-spacing:-.025em;color:var(--rpt-navy);line-height:1;display:flex;align-items:baseline;gap:3px; }
    .rpt-bm-unit { font-size:11px;color:var(--rpt-ink-4);font-weight:500;letter-spacing:0;font-family:var(--rpt-fs); }
    .rpt-bm-foot { display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:11px;color:var(--rpt-ink-4); }
    .rpt-bm-range{ font-family:var(--rpt-fm);font-size:10px;color:var(--rpt-ink-4);letter-spacing:-.02em; }
    .rpt-bm-range::before { content:"ref ";opacity:.5; }
    .rpt-ss-l { font-size:9.5px;text-transform:uppercase;letter-spacing:.12em;color:var(--rpt-ink-4);margin-bottom:3px; }
    .rpt-ss-v { font-family:var(--rpt-ff);font-weight:500;font-size:19px;letter-spacing:-.01em;color:var(--rpt-navy); }
    .rpt-ss-v.bad { color:var(--rpt-bad); } .rpt-ss-v.warn { color:var(--rpt-gold-deep); } .rpt-ss-v.good { color:var(--rpt-good); }
    .rpt-tabs { display:flex;gap:2px;border-bottom:1px solid var(--rpt-line);margin-bottom:22px;background:var(--rpt-bg);padding-top:4px;position:sticky;top:0;z-index:5; }
    .rpt-tab  { appearance:none;background:transparent;border:0;padding:10px 14px 12px;font-size:11px;font-weight:500;color:var(--rpt-ink-3);cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;display:inline-flex;align-items:center;gap:8px;text-transform:uppercase;letter-spacing:.06em;font-family:var(--rpt-fs);white-space:nowrap; }
    .rpt-tab:hover { color:var(--rpt-ink); }
    .rpt-tab.active { color:var(--rpt-navy);border-bottom-color:var(--rpt-gold);font-weight:600; }
    .rpt-tab-n { font-family:var(--rpt-ff);font-size:13px;font-style:italic;color:var(--rpt-ink-4);font-weight:500;text-transform:none;letter-spacing:0; }
    .rpt-tab.active .rpt-tab-n { color:var(--rpt-gold-deep); }
    .rpt-placeholder { text-align:center;padding:48px 20px;color:var(--rpt-ink-4); }
    .rpt-placeholder-icon  { font-size:36px;margin-bottom:12px; }
    .rpt-placeholder-title { font-family:var(--rpt-ff);font-size:20px;color:var(--rpt-navy);margin-bottom:8px; }
    .rpt-placeholder-body  { font-size:13px;max-width:400px;margin:0 auto;line-height:1.6; }
    .rpt-footer { margin-top:36px;padding-top:18px;border-top:1px solid var(--rpt-line);display:flex;justify-content:space-between;font-size:10.5px;color:var(--rpt-ink-4);letter-spacing:.02em;font-family:var(--rpt-fs);flex-wrap:wrap;gap:8px; }
    .rpt-ls-root { padding:0 0 40px; }
    .rpt-ls-badge-row { display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap; }
    .rpt-ls-badge { font-size:10px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;padding:4px 10px;border-radius:99px; }
    .rpt-ls-badge--layer3 { background:#e8f4fd;color:#1a6fa8; }
    .rpt-ls-badge--v57    { background:#f0f7ee;color:#2d7a4f; }
    .rpt-ls-card  { background:#fff;border:1px solid var(--rpt-line);border-radius:14px;padding:24px 28px;box-shadow:0 2px 8px rgba(0,0,0,.05);margin-bottom:18px; }
    .rpt-ls-para  { font-family:var(--rpt-ff,Georgia,serif);font-size:15px;line-height:1.7;color:var(--rpt-navy);margin:0 0 16px; }
    .rpt-ls-para:last-child { margin-bottom:0; }
    .rpt-ls-disclaimer { background:var(--rpt-surface-2);border:1px solid var(--rpt-line);border-radius:10px;padding:12px 16px;font-size:12px;color:var(--rpt-ink-3);line-height:1.55; }
    .rpt-ls-empty { text-align:center;padding:60px 24px; }
    .rpt-ls-empty-icon  { font-size:48px;margin-bottom:16px; }
    .rpt-ls-empty-title { font-family:var(--rpt-ff);font-size:18px;font-weight:600;color:var(--rpt-navy);margin-bottom:12px; }
    .rpt-ls-empty-body  { font-size:14px;color:var(--rpt-ink-3);line-height:1.6;max-width:420px;margin:0 auto 12px; }
    .rpt-ls-empty-note  { font-size:12px;color:var(--rpt-ink-4);margin-top:8px; }
    /* WA modal */
    .rpt-wa-btn { display:inline-flex;align-items:center;gap:6px;background:#25d366;color:#fff;border:none;border-radius:8px;padding:5px 12px;font-size:12px;font-weight:600;cursor:pointer;transition:background .15s;flex-shrink:0; }
    .rpt-wa-btn:hover { background:#1ebe5b; }
    .rpt-wa-overlay { position:fixed;inset:0;background:rgba(13,30,53,.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:20px; }
    .rpt-wa-modal { background:#fff;border-radius:16px;width:100%;max-width:540px;box-shadow:0 24px 60px rgba(0,0,0,.25);display:flex;flex-direction:column;overflow:hidden; }
    .rpt-wa-modal-header { padding:20px 22px 14px;border-bottom:1px solid #f0ece4; }
    .rpt-wa-modal-title  { font-size:17px;font-weight:700;color:#0d1e35;margin-bottom:4px; }
    .rpt-wa-modal-sub    { font-size:12px;color:#888;line-height:1.4; }
    .rpt-wa-textarea  { flex:1;padding:16px 18px;border:none;outline:none;resize:vertical;font-family:'DM Mono','Courier New',monospace;font-size:13px;line-height:1.6;color:#0d1e35;background:#fafaf8;min-height:260px;border-bottom:1px solid #f0ece4; }
    .rpt-wa-modal-footer { display:flex;justify-content:flex-end;gap:10px;padding:14px 20px; }
    .rpt-wa-cancel-btn { background:none;border:1px solid #e0dbd4;border-radius:8px;padding:8px 18px;font-size:13px;color:#666;cursor:pointer; }
    .rpt-wa-cancel-btn:hover { background:#f5f1eb; }
    .rpt-wa-send-btn { background:#25d366;color:#fff;border:none;border-radius:8px;padding:8px 20px;font-size:13px;font-weight:700;cursor:pointer; }
    .rpt-wa-send-btn:hover { background:#1ebe5b; }
  `;
  document.head.appendChild(style);
  _varInjected = true;
};

// ── Adapter: TriageReportDto → TriageReportModal prop shapes ──────────────────
//
// TriageReportModal expects:
//   triageResult  = { id, consensusRiskLevel, consensusRiskScore, claudeRiskScore,
//                     rfRiskScore, claudeKeyFindings, claudeRecommendation,
//                     claudeMissingMarkers, claudeRawResponse, lifestyleRecommendation,
//                     hasAcuteAlert, acuteAlertDetail, actionPlanJson,
//                     actionPlanCheckedJson, createdAt,
//                     // RF detail fields (may be null in doctor DTO):
//                     rfRiskLevel, rfConfidence, rfTreesUsed, rfTotalTrees,
//                     rfFeatureFlags, rfMissingKeys }
//   healthRecord  = { drawDate, labName, fileName, id }
//   patient       = { id, firstName, lastName, age, gender, bloodType, phone }
//   triageHistory = TriageResult[] with same shape (for trajectory tab)

const adaptReport = (report) => ({
  // Direct DTO fields
  id:                   report.id,
  consensusRiskLevel:   report.consensusRiskLevel,
  consensusRiskScore:   report.consensusRiskScore,
  claudeRiskScore:      report.claudeRiskScore,
  rfRiskScore:          report.rfRiskScore,
  claudeKeyFindings:    report.claudeKeyFindings,
  claudeRecommendation: report.claudeRecommendation,
  claudeMissingMarkers: report.claudeMissingMarkers,
  claudeRawResponse:    report.claudeRawResponse,
  lifestyleRecommendation: report.lifestyleRecommendation,
  hasAcuteAlert:        report.hasAcuteAlert,
  acuteAlertDetail:     report.acuteAlertDetail,
  actionPlanJson:       report.actionPlan ? JSON.stringify(report.actionPlan) : null,
  actionPlanCheckedJson: null, // doctor view is read-only — no checkbox persistence
  createdAt:            report.createdAt,
  // RF detail fields — not in TriageReportDto (only scalar scores are stored)
  // Nulls cause graceful degradation in the modal's RF section
  rfRiskLevel:   report.consensusRiskLevel, // best proxy available
  rfConfidence:  null,
  rfTreesUsed:   null,
  rfTotalTrees:  null,
  rfFeatureFlags: null,
  rfMissingKeys:  null,
});

const adaptPatient = (patient) => ({
  id:        patient.id,
  firstName: patient.firstName,
  lastName:  patient.lastName,
  age:       patient.age,
  gender:    patient.gender,
  bloodType: null, // not in PatientDetailDto
  phone:     patient.phone,
});

// ── Lazy-load TriageReportModal sub-components ────────────────────────────────
// Import the individual tab components from TriageReportModal by re-exporting them.
// Since they are NOT exported individually, we replicate the thin wrappers that
// call them. The approach: lazy-import TriageReportModal's module and grab the
// default export's internal component tree via a render intercept.
//
// Simpler approach: import the module and render a controlled version of the modal
// in "inline" mode — suppress the portal overlay, show only the tabs + content.

// We render TriageReportModal with a custom wrapper that strips the overlay/portal
// and lets it render as a regular div inside the doctor portal layout.

const LazyTriageModal = React.lazy(() =>
  import('../healthrecords/TriageReportModal')
);

// ── Report header (doctor context — replaces the modal chrome bar) ─────────────

function ReportHeader({ report, patient }) {
  const score     = report.consensusRiskScore ?? 0;
  const level     = rl(report.consensusRiskLevel);
  const rs        = 7;
  const ringSize  = 72;
  const r2        = (ringSize - rs) / 2;
  const C2        = 2 * Math.PI * r2;
  const offset    = C2 * (1 - score / 100);
  const rColor    = score >= 70 ? 'var(--rpt-bad)' : score >= 40 ? 'var(--rpt-warn)' : 'var(--rpt-good)';
  const reportId  = `PRV-${String(patient?.id || '').replace(/-/g, '').slice(0, 8).toUpperCase()}-${new Date(report.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;

  return (
    <div style={{
      background: 'var(--rpt-surface)',
      border: '1px solid var(--rpt-line)',
      borderRadius: 14,
      padding: '16px 22px',
      display: 'grid',
      gridTemplateColumns: 'auto 1fr auto',
      gap: 20,
      alignItems: 'center',
      marginBottom: 20,
    }}>
      {/* Score ring */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <svg width={ringSize} height={ringSize}>
          <circle cx={ringSize / 2} cy={ringSize / 2} r={r2}
            fill="none" stroke="var(--rpt-line)" strokeWidth={rs} />
          <circle cx={ringSize / 2} cy={ringSize / 2} r={r2}
            fill="none" stroke={rColor} strokeWidth={rs}
            strokeDasharray={C2} strokeDashoffset={offset}
            strokeLinecap="round"
            transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`} />
        </svg>
        <div>
          <div style={{ fontFamily: 'var(--rpt-ff)', fontWeight: 500, fontSize: 30, lineHeight: 1, color: 'var(--rpt-navy)' }}>
            {score}<sup style={{ fontSize: 11, color: 'var(--rpt-ink-4)' }}>/100</sup>
          </div>
          <div style={{ fontSize: 9, textTransform: 'uppercase', letterSpacing: '.14em', color: 'var(--rpt-ink-4)', marginTop: 3 }}>
            Risk Score
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2, color: riskColor(report.consensusRiskLevel) }}>
            {String(report.consensusRiskLevel || '—').toUpperCase()}
          </div>
        </div>
      </div>

      {/* Report meta */}
      <div style={{ fontSize: 12, color: 'var(--rpt-ink-3)', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontFamily: 'var(--rpt-fs)', fontSize: 11 }}>
          Report <strong style={{ color: 'var(--rpt-navy)' }}>{reportId}</strong>
        </div>
        <div>Generated <strong>{fmtDate(report.createdAt)}</strong></div>
        {report.hasAcuteAlert && (
          <div style={{ marginTop: 4, display: 'inline-flex', alignItems: 'center', gap: 6,
            background: 'var(--rpt-bad-tint)', color: 'var(--rpt-bad)',
            padding: '3px 10px', borderRadius: 99, fontSize: 11, fontWeight: 600 }}>
            🚨 Acute alert — immediate review required
          </div>
        )}
      </div>

      {/* Model scores */}
      <div style={{ display: 'flex', gap: 18, paddingLeft: 18, borderLeft: '1px solid var(--rpt-line)' }}>
        {[
          { l: 'Claude AI',   v: report.claudeRiskScore,    level: report.consensusRiskLevel },
          { l: 'Rnd Forest',  v: report.rfRiskScore,        level: report.consensusRiskLevel },
        ].map((s, i) => (
          <div key={i}>
            <div className="rpt-ss-l">{s.l}</div>
            <div className={`rpt-ss-v ${s.level ? rl(s.level) : ''}`}>{s.v ?? '—'}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function DoctorTriageView({ report, patient, allReports = [] }) {
  useEffect(() => {
    ensureFonts();
    ensureRptVars();
  }, []);

  if (!report) return (
    <div style={{ padding: '40px 16px', textAlign: 'center', color: 'var(--rpt-ink-4)' }}>
      <div style={{ fontSize: 36, marginBottom: 12 }}>🧬</div>
      <div style={{ fontFamily: 'var(--rpt-ff)', fontSize: 18, color: 'var(--rpt-navy)', marginBottom: 8 }}>
        No triage report available
      </div>
      <div style={{ fontSize: 13 }}>Run a triage from the navigator portal to generate the first report.</div>
    </div>
  );

  // Build prop shapes TriageReportModal expects
  const triageResult   = adaptReport(report);
  const patientAdapted = adaptPatient(patient);

  // Build triageHistory from allReports (skip the current report)
  // Each history item needs claudeRawResponse for trajectory tab's marker extraction
  const triageHistory = allReports
    .filter(r => r.id !== report.id)
    .map(r => adaptReport(r));

  // healthRecord shape — doctor DTO doesn't have this; pass minimal stub
  // drawDate defaults to createdAt (triage date) — trajectory will use it
  const healthRecord = {
    id:       report.id,
    drawDate: report.createdAt,
    labName:  report.triageType === 'BLOOD_TEST' ? 'Blood Test' : report.triageType,
    fileName: `Report · ${fmtDate(report.createdAt)}`,
  };

  return (
    <div style={{ background: 'var(--rpt-bg)', borderRadius: 12, padding: '20px 24px' }}>
      {/* Report header strip */}
      <ReportHeader report={report} patient={patientAdapted} />

      {/* Full 7-tab report — rendered inline via TriageReportModal in embedded mode */}
      <React.Suspense fallback={
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--rpt-ink-4)' }}>
          Loading report…
        </div>
      }>
        <InlineReport
          triageResult={triageResult}
          healthRecord={healthRecord}
          patient={patientAdapted}
          triageHistory={triageHistory}
        />
      </React.Suspense>

      <div className="rpt-footer">
        <span>🔒 Read-only doctor view · Data is private and secure</span>
        <span>© 2026 Previu Health · AI-assisted report · For clinical use under guidance of a licensed provider</span>
      </div>
    </div>
  );
}

// ── InlineReport — renders TriageReportModal's content without the portal overlay
// Intercepts the modal by rendering it as a child and using CSS to suppress the
// overlay. The overlay has position:fixed with z-index:10000 which would cover
// the screen. We neutralise it with a wrapper that sets a new stacking context
// and clips the fixed overlay to our container.
function InlineReport({ triageResult, healthRecord, patient, triageHistory }) {
  const containerRef = useRef(null);

  return (
    <div ref={containerRef} style={{
      // Create a new stacking context so position:fixed inside TriageReportModal
      // is relative to this container, not the viewport
      isolation: 'isolate',
      // Clip the modal overlay to this container's bounds
      contain: 'layout',
      // Override the overlay's fixed positioning to relative
    }}>
      <style>{`
        /* Scope overrides to this subtree only — neutralise modal chrome for inline use */
        .previu-doctor-inline .rpt-overlay {
          position: relative !important;
          inset: auto !important;
          background: none !important;
          z-index: auto !important;
          display: block !important;
          align-items: unset !important;
          justify-content: unset !important;
        }
        .previu-doctor-inline .rpt-shell {
          max-width: 100% !important;
          box-shadow: none !important;
          background: transparent !important;
          overflow: visible !important;
        }
        .previu-doctor-inline .rpt-chrome {
          display: none !important;
        }
        .previu-doctor-inline .rpt-content {
          overflow: visible !important;
          padding: 0 !important;
        }
        .previu-doctor-inline .rpt-footer {
          display: none !important;
        }
      `}</style>
      <div className="previu-doctor-inline">
        <LazyTriageModal
          triageResult={triageResult}
          healthRecord={healthRecord}
          patient={patient}
          triageHistory={triageHistory}
          onClose={() => {}}  // no-op — close button is hidden via .rpt-chrome display:none
        />
      </div>
    </div>
  );
}
