// src/components/healthrecords/TriageReportModal.js
//
// Previu Smart Report — 6 tabs matching the HTML template design.
// PDF download opens a dedicated print window (not window.print on the main page).
// Biomarker hero cards match the template's bm-card design.

import React, { useState, useEffect, useCallback, useRef, Component } from 'react';
import { createPortal } from 'react-dom';
import { healthRecordAPI } from '../../services/api';
import Sparkline from '../Sparkline';
import { useAuth } from '../../context/AuthContext';
import { resolveNavigatorId } from '../../utils/currentNavigator';
import PatientConfoundsTab from './PatientConfoundsTab';
import { buildPrintHtml } from '../../utils/triageReportPrint';
import {
  buildConvergence,
  buildTrajectoryProjection,
  buildYScale,
  isHigherBetter,
  priorDraws,
  buildHeadingInfo,
  MIN_PROJECTION_GAP_MONTHS,
  matchesMarkerName,
  buildActionPlan,
  deserializeActionPlan,
  deserializeCheckedState,
  toggleCheckedState,
  groupByPriority,
  serializeActionPlan,
} from '../../utils/triageUtils';
import { buildWhatsAppDraft, openWhatsAppDraft } from '../../utils/whatsappUtils';
import { watiAPI } from '../../services/api';

// ErrorBoundary for Disease Risk tab — Layer 1 IP surface.
// claudeRawResponse parsing involves multiple steps; any failure degrades gracefully.
class RiskErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { hasError: false }; }
  static getDerivedStateFromError() { return { hasError: true }; }
  componentDidCatch(err, info) { console.error('RiskTab render error:', err, info); }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding:'32px', textAlign:'center', borderRadius:8,
          background:'var(--rpt-bg)', border:'1px solid var(--rpt-rule)',
        }}>
          <div style={{ fontSize:28, marginBottom:10 }}>&#9888;&#65039;</div>
          <div style={{ fontWeight:700, color:'var(--rpt-navy)', marginBottom:6 }}>
            Disease risk could not be rendered
          </div>
          <div style={{ fontSize:12, color:'var(--rpt-ink-4)' }}>
            The AI analysis data could not be parsed. Please re-run triage to regenerate this report.
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const rl = (level) => {
  if (!level) return 'unknown';
  const s = level.toString().toLowerCase();
  if (s === 'high') return 'high';
  if (s === 'moderate' || s === 'medium') return 'moderate';
  if (s === 'low') return 'low';
  return 'unknown';
};

/**
 * V105: which model actually decides consensus for THIS triage.
 * 'CLAUDE' | 'DETERMINISTIC' | null (row predates V105 — always Claude/RF
 * under the old hardcoded rule, so callers should treat null like 'CLAUDE').
 *
 * Mirrors the backend's RiskModelConfig.resolve(): activeModels=BOTH defers
 * to escalationModel; a single active model IS the escalation model.
 */
const resolvedRiskModel = (t) => {
  if (!t?.activeModels) return null;
  return t.activeModels === 'BOTH' ? t.escalationModel : t.activeModels;
};

/**
 * Model 3 — the deterministic engine.
 *
 * UPDATE (Sep 2026, V105): no longer unconditionally shadow. It is recorded
 * on every triage, but now drives consensusRiskScore/consensusRiskLevel
 * whenever THIS triage's resolved model (see resolvedRiskModel above) is
 * DETERMINISTIC — a per-triage choice, not a platform-wide one. This helper
 * exists so all three places that render Model 3 (the consensus strip, the
 * header summary, and the PDF export) agree on how a verdict reads either
 * way.
 *
 * THE NULL CASE IS THE IMPORTANT ONE. deterministicEvaluatedAt is null when
 * the evaluation never ran — the triage predates the feature, or the
 * evaluator failed open. That must render as "not evaluated" and NEVER as a
 * score, because a missing verdict and a low verdict mean opposite things to
 * a navigator. Returning v:null lets each call site fall back to its own
 * em-dash rather than inventing a zero.
 */
const model3 = (t) => {
  if (!t || !t.deterministicEvaluatedAt) {
    return { v: null, rl: null, sub: 'not evaluated', title: 'Deterministic engine did not run for this triage' };
  }
  // Read alongside the score: a low score from 3 markers means something
  // different from a low score from 39.
  // Whether this triage's resolved model is DETERMINISTIC vs Claude is
  // deliberately NOT surfaced here — governance sign-off (Dr Ajay Kumar +
  // Rakesh Menon) on the Deterministic Model is still pending, and they've
  // asked that the report not editorialise its consensus status until
  // that sign-off lands. It still affects the *actual* consensus
  // computation server-side; this UI just doesn't call attention to it.
  const bits = [];
  if (t.deterministicMarkersScored != null) bits.push(`${t.deterministicMarkersScored} markers`);
  if (t.deterministicConvergence  != null) bits.push(`${t.deterministicConvergence} system${t.deterministicConvergence === 1 ? '' : 's'}`);
  return {
    v:     t.deterministicRiskScore,
    rl:    t.deterministicRiskLevel,
    sub:   bits.length ? bits.join(' · ') : null,
    title: t.deterministicRationale || '',
  };
};

/** Headline risk score: the deterministic model's only. Null when it never ran. */
const headlineScore = (t) =>
  t?.deterministicEvaluatedAt && t.deterministicRiskScore != null ? t.deterministicRiskScore : null;

/**
 * Parses deterministic_feature_flags (V95) into { scored, unscored, systems }.
 *
 * Always returns the three keys so callers never branch on shape — an absent
 * or unparseable document is an empty panel, not a crash. Older triages have
 * a verdict but no evidence (evaluated before V95), which renders as the
 * score with no marker list rather than as an error.
 */
const parseModel3Evidence = (raw, claudeRaw) => {
  const empty = { scored: [], unscored: [], systems: {} };
  if (!raw) return empty;
  try {
    const doc = typeof raw === 'string' ? JSON.parse(raw) : raw;
    const scored   = Array.isArray(doc?.scored)   ? doc.scored   : [];
    const unscored = Array.isArray(doc?.unscored) ? doc.unscored : [];
    return {
      scored:   fillMissingValues(scored, claudeRaw),
      unscored: fillMissingValues(unscored, claudeRaw),
      systems:  doc?.systems && typeof doc.systems === 'object' ? doc.systems : {},
    };
  } catch { return empty; }
};

/**
 * Evidence rows saved before the value/unit fields were added (early Sep 2026
 * evaluations) have a code and severity but no reading. Fill them from the SAME
 * triage's own extracted markers, joined on canonical_code, so a row never shows
 * another draw's number. Only an unambiguous join is used: if two extracted
 * markers share a code (e.g. a ratio mis-tagged with a component's code) the
 * row stays blank rather than guessing.
 */
const fillMissingValues = (rows, claudeRaw) => {
  if (!rows.some(r => r && r.value == null && r.code)) return rows;
  const markers = parseJson(claudeRaw)?.markers;
  if (!Array.isArray(markers)) return rows;
  const byCode = {};
  markers.forEach(m => { if (m?.canonical_code) (byCode[m.canonical_code] ||= []).push(m); });
  return rows.map(r => {
    if (!r || r.value != null || !r.code) return r;
    const hits = byCode[r.code];
    if (!hits || hits.length !== 1 || hits[0].value == null) return r;
    return { ...r, value: hits[0].value, unit: r.unit ?? hits[0].unit ?? null };
  });
};

/** Why a marker could not be scored, in words a clinician reads rather than an enum. */
const UNSCORED_REASON = {
  UNMAPPED_CODE:         'no canonical code',
  EXCLUDED_FROM_SCORING: 'excluded by rule',
  SEVERITY_UNRESOLVED:   'could not be classified',
};

/** Registry SeverityLevel -> the report's three badge tones. */
const sevLevel = (sev) => {
  const v = String(sev || '').toUpperCase();
  if (v === 'CRITICAL' || v === 'CRISIS' || v === 'RED' || v === 'POSITIVE') return 'high';
  if (v === 'AMBER' || v === 'FLAG' || v === 'WATCHFUL') return 'moderate';
  return 'low';
};

/** Badge tone for a severity word. Same as sevLevel() (so AMBER and WATCHFUL
 *  still group together as Borderline) except WATCHFUL gets its own cool
 *  'info' tone — the two gold pills were hard to tell apart. */
const sevBadgeLevel = (sev) => (String(sev || '').toUpperCase() === 'WATCHFUL' ? 'info' : sevLevel(sev));

const riskColor  = (l) => ({ high:'var(--rpt-bad)', moderate:'var(--rpt-warn)', low:'var(--rpt-good)', unknown:'var(--rpt-ink-4)' })[rl(l)] || 'var(--rpt-ink-4)';
const riskTint   = (l) => ({ high:'var(--rpt-bad-tint)', moderate:'var(--rpt-warn-tint)', low:'var(--rpt-good-tint)', unknown:'var(--rpt-bg-2)' })[rl(l)] || 'var(--rpt-bg-2)';
const statusCls  = (s) => s === 'bad' || s === 'critical' ? 'bad' : s === 'warn' || s === 'elevated' ? 'warn' : s === 'good' || s === 'normal' ? 'good' : 'info';

const fmtDate = (d) => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }); };
const fmtLong = (d) => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' }); };

const parseJson = (raw) => {
  if (!raw) return null;
  try { return JSON.parse(raw.replace(/```json|```/g,'').trim()); } catch { return null; }
};
const parseList = (raw) => {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try { const p = JSON.parse(raw); return Array.isArray(p) ? p : []; } catch { return []; }
};

const buildMarkers = (claudeResult) => {
  if (!claudeResult?.markers) return [];
  return claudeResult.markers.map(m => ({
    name: m.name || '—',
    value: m.value,
    unit: m.unit || '',
    range: m.reference || m.ref || '—',
    // Map Claude's status strings to our 3 tiers: bad / warn / good
    // Claude returns: critical, elevated, borderline, normal, optimal, low, high, abnormal
    status: (['critical','very high','very low','dangerously'].some(s => String(m.status||'').toLowerCase().includes(s))
      ? 'bad'
      : (['elevated','borderline','high','low','above','below','abnormal','outside'].some(s => String(m.status||'').toLowerCase().includes(s))
        ? 'warn'
        : 'good')),
    delta: m.delta || null,
  }));
};

// ── CSS ───────────────────────────────────────────────────────────────────────

const REPORT_CSS = `
:root {
  --rpt-bg:#f0ece4; --rpt-bg-2:#e8e2d8; --rpt-surface:#ffffff; --rpt-surface-2:#f7f4ef;
  --rpt-line:#ddd8cf; --rpt-line-soft:#e8e2d8; --rpt-line-strong:#b8b0a4;
  --rpt-ink:#1a1a2e; --rpt-ink-2:#2d3748; --rpt-ink-3:#4a5568;
  --rpt-ink-4:#8a8f9a; --rpt-ink-5:#b0b3bc;
  /* Aligned with index.css brand tokens — was #b0892c (gold) and #1a2841 (navy) */
  --rpt-gold:#b8843a; --rpt-gold-deep:#8a6020; --rpt-gold-tint:#f5ead8; --rpt-gold-soft:#fdf3e3;
  --rpt-navy:#0d1e35; --rpt-navy-soft:#152844;
  /* Aligned with dp-green #1a7a4a and dp-red #9b2c2c — was #3a7a4c and #b0432c */
  --rpt-good:#1a7a4a; --rpt-good-tint:#e8f5ee;
  --rpt-warn:#b8843a; --rpt-warn-tint:#fdf3e3;
  --rpt-bad:#9b2c2c;  --rpt-bad-tint:#fdf0f0;
  --rpt-info:#152844; --rpt-info-tint:#e8edf5;
  /* Font stacks — Inter Tight + Cormorant Garamond now preloaded in index.html */
  --rpt-fs:"Inter Tight","DM Sans",-apple-system,sans-serif;
  --rpt-ff:"Cormorant Garamond","Playfair Display","Georgia",serif;
  --rpt-fm:"JetBrains Mono","DM Mono",ui-monospace,Menlo,monospace;
}
.rpt-overlay {
  position:fixed; inset:0; background:rgba(26,40,65,.65);
  z-index:10000; display:flex; align-items:stretch; justify-content:center;
  /* Requires viewport-fit=cover in public/index.html's viewport meta tag —
     without it these resolve to 0px and this is a silent no-op. */
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
}
.rpt-shell {
  background:var(--rpt-bg); width:100%; max-width:1200px;
  display:flex; flex-direction:column; overflow:hidden;
  box-shadow:0 32px 80px rgba(26,40,65,.35);
}
/* chrome */
.rpt-chrome {
  background:var(--rpt-surface); border-bottom:1px solid var(--rpt-line);
  padding:12px 28px; display:flex; align-items:center; justify-content:space-between;
  flex-shrink:0; gap:14px; font-family:var(--rpt-fs);
}
.rpt-brand { display:flex; align-items:center; gap:12px; }
.rpt-brand-mark {
  width:30px; height:30px; border:1.5px solid var(--rpt-gold); border-radius:50%;
  display:grid; place-items:center; color:var(--rpt-gold-deep);
  font-family:var(--rpt-ff); font-style:italic; font-weight:600; font-size:17px; line-height:1;
}
.rpt-brand-name { font-family:var(--rpt-ff); font-weight:600; font-size:17px; letter-spacing:-.01em; color:var(--rpt-navy); }
.rpt-brand-sub { font-size:9.5px; color:var(--rpt-ink-4); text-transform:uppercase; letter-spacing:.14em; margin-top:2px; }
.rpt-chrome-meta { font-size:11.5px; color:var(--rpt-ink-3); display:flex; gap:14px; align-items:center; }
.rpt-chrome-meta strong { color:var(--rpt-ink); font-weight:600; }
.rpt-chrome-sep { width:1px; height:12px; background:var(--rpt-line-strong); }
.rpt-chrome-actions { display:flex; gap:8px; }
.rpt-btn {
  appearance:none; border:1px solid var(--rpt-line-strong); background:var(--rpt-surface);
  border-radius:7px; padding:6px 13px; font-size:12px; font-weight:500; color:var(--rpt-ink);
  cursor:pointer; display:inline-flex; align-items:center; gap:6px; font-family:var(--rpt-fs);
  transition:background .15s,border-color .15s,color .15s;
}
.rpt-btn:hover { background:var(--rpt-gold-tint); border-color:var(--rpt-gold); color:var(--rpt-gold-deep); }
.rpt-btn.primary { background:var(--rpt-navy); color:#FBF7EE; border-color:var(--rpt-navy); }
.rpt-btn.primary:hover { background:var(--rpt-ink-2); }
.rpt-btn.ghost { background:transparent; border-color:transparent; color:var(--rpt-ink-3); }
.rpt-btn.ghost:hover { background:var(--rpt-bg-2); border-color:var(--rpt-line); color:var(--rpt-ink); }
/* scrollable area */
.rpt-content { flex:1; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:24px 32px 60px; }
/* patient header */
.rpt-ph {
  background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:16px;
  padding:20px 24px; display:grid; grid-template-columns:1fr auto; gap:24px;
  align-items:center; margin-bottom:20px;
}
.rpt-ph-left { display:flex; align-items:center; gap:18px; }
.rpt-avatar {
  width:56px; height:56px; border-radius:50%; background:var(--rpt-navy);
  display:grid; place-items:center; color:var(--rpt-gold);
  font-family:var(--rpt-ff); font-style:italic; font-weight:600; font-size:24px;
  border:1.5px solid var(--rpt-gold); flex-shrink:0;
}
.rpt-pname { font-family:var(--rpt-ff); font-weight:500; font-size:22px; letter-spacing:-.01em; margin:0 0 5px; color:var(--rpt-navy); }
.rpt-pmeta { font-size:12px; color:var(--rpt-ink-3); display:flex; gap:10px; flex-wrap:wrap; align-items:center; font-family:var(--rpt-fs); }
.rpt-dot { width:3px; height:3px; background:var(--rpt-ink-5); border-radius:50%; }
.rpt-ph-right { display:flex; gap:28px; align-items:center; }
.rpt-ring { display:flex; align-items:center; gap:12px; }
.rpt-ring svg { display:block; }
.rpt-ring-score { font-family:var(--rpt-ff); font-weight:500; font-size:38px; letter-spacing:-.02em; line-height:1; color:var(--rpt-navy); }
.rpt-ring-score sup { font-size:12px; color:var(--rpt-ink-4); font-weight:500; font-family:var(--rpt-fs); }
.rpt-ring-label { font-size:9.5px; text-transform:uppercase; letter-spacing:.14em; color:var(--rpt-ink-4); margin-top:4px; }
.rpt-ring-band { font-size:11.5px; margin-top:4px; font-weight:600; }
.rpt-sum-stats { display:flex; gap:18px; padding-left:20px; border-left:1px solid var(--rpt-line); }
.rpt-ss-l { font-size:9.5px; text-transform:uppercase; letter-spacing:.12em; color:var(--rpt-ink-4); margin-bottom:3px; }
.rpt-ss-v { font-family:var(--rpt-ff); font-weight:500; font-size:19px; letter-spacing:-.01em; color:var(--rpt-navy); }
.rpt-ss-v.bad { color:var(--rpt-bad); } .rpt-ss-v.warn { color:var(--rpt-gold-deep); } .rpt-ss-v.good { color:var(--rpt-good); }
/* tabs */
.rpt-tabs {
  display:flex; gap:2px; border-bottom:1px solid var(--rpt-line);
  margin-bottom:22px; background:var(--rpt-bg); padding-top:4px;
  position:sticky; top:0; z-index:5;
  /* 20 Jul 2026: horizontal scroll + snap so this doesn't overflow on
     mobile — 7-9 tabs never fit a phone width no matter how small the
     font gets (confirmed by every "shrink to fit" attempt this project
     has tried elsewhere). Scroll-snap is the same native pattern iOS/
     Android tab bars use once there are more tabs than fit — familiar
     without instruction. Shared here rather than doctor-only since this
     stylesheet is injected by BOTH the navigator's modal and the doctor's
     inline view (injectCss()) — the navigator's tab bar had this exact
     same latent overflow risk, just never surfaced yet on mobile. */
  overflow-x: auto; -webkit-overflow-scrolling: touch;
  scroll-snap-type: x proximity;
  scrollbar-width: none; /* Firefox */
  /* flex:1/min-width:0 only take effect when .rpt-tabs is actually a flex
     item — true for the doctor view's new .rpt-tabs-bar wrapper below,
     a no-op for the navigator's modal, which renders .rpt-tabs directly
     with no flex parent. Purely additive, nothing removed. */
  flex: 1; min-width: 0;
}
.rpt-tabs::-webkit-scrollbar { display: none; } /* Chrome/Safari/Edge */
.rpt-tab {
  appearance:none; background:transparent; border:0; padding:10px 14px 12px;
  font-size:11px; font-weight:500; color:var(--rpt-ink-3); cursor:pointer;
  border-bottom:2px solid transparent; margin-bottom:-1px;
  display:inline-flex; align-items:center; gap:8px;
  text-transform:uppercase; letter-spacing:.06em; font-family:var(--rpt-fs);
  white-space:nowrap;
  flex-shrink: 0; scroll-snap-align: start; /* never let a tab wrap/shrink — let the row scroll instead */
}
.rpt-tab:hover { color:var(--rpt-ink); }
.rpt-tab.active { color:var(--rpt-navy); border-bottom-color:var(--rpt-gold); font-weight:600; }
.rpt-tab-n { font-family:var(--rpt-ff); font-size:13px; font-style:italic; color:var(--rpt-ink-4); font-weight:500; text-transform:none; letter-spacing:0; }
.rpt-tab.active .rpt-tab-n { color:var(--rpt-gold-deep); }
/* section */
.rpt-sh { display:flex; align-items:flex-end; justify-content:space-between; margin:24px 0 10px; }
.rpt-sh:first-child { margin-top:0; }
.rpt-st { font-size:11px; text-transform:uppercase; letter-spacing:.16em; color:var(--rpt-navy); font-weight:600; font-family:var(--rpt-fs); }
.rpt-st .a { color:var(--rpt-gold-deep); }
.rpt-ss { font-size:12px; color:var(--rpt-ink-4); }
/* card */
.rpt-card { background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:11px; padding:15px; box-shadow:0 1px 2px rgba(26,40,65,.04); }
/* badge */
.rpt-badge {
  display:inline-flex; align-items:center; gap:4px; font-size:10px; font-weight:600;
  padding:2px 9px; border-radius:999px; letter-spacing:.04em; white-space:nowrap;
  text-transform:uppercase; font-family:var(--rpt-fs);
}
.rpt-badge.good { background:var(--rpt-good-tint); color:var(--rpt-good); }
.rpt-badge.warn { background:var(--rpt-warn-tint); color:var(--rpt-gold-deep); }
.rpt-badge.bad  { background:var(--rpt-bad-tint);  color:var(--rpt-bad); }
.rpt-badge.info { background:var(--rpt-info-tint); color:var(--rpt-info); }
/* score bar */
.rpt-bar-track { height:5px; background:var(--rpt-bg-2); border-radius:999px; overflow:hidden; margin:7px 0 3px; }
.rpt-bar-fill  { height:100%; border-radius:999px; transition:width 1s cubic-bezier(.16,1,.3,1); }
/* AI box */
.rpt-ai {
  background:var(--rpt-navy); color:#F4EEE3; border-radius:16px; padding:22px 26px;
  display:grid; grid-template-columns:auto 1fr; gap:18px; align-items:start;
  margin:18px 0 8px; position:relative; overflow:hidden;
  box-shadow:0 10px 28px -10px rgba(26,40,65,.24);
}
.rpt-ai::before {
  content:""; position:absolute; inset:0;
  background:radial-gradient(circle at 100% 0%,rgba(176,137,44,.18),transparent 55%),
             radial-gradient(circle at 0% 100%,rgba(176,137,44,.08),transparent 50%);
  pointer-events:none;
}
.rpt-ai > * { position:relative; z-index:1; }
.rpt-ai-glyph { width:36px; height:36px; border-radius:50%; border:1px solid var(--rpt-gold); display:grid; place-items:center; color:var(--rpt-gold); font-size:15px; flex-shrink:0; }
.rpt-ai-lbl { font-size:9.5px; text-transform:uppercase; letter-spacing:.18em; color:var(--rpt-gold); margin-bottom:7px; font-weight:600; font-family:var(--rpt-fs); }
.rpt-ai-title { font-family:var(--rpt-ff); font-style:italic; font-weight:500; font-size:21px; line-height:1.2; letter-spacing:-.01em; color:#FBF7EE; margin:0 0 7px; }
.rpt-ai-body { font-size:13px; line-height:1.6; color:rgba(244,238,227,.78); }
.rpt-ai-body b { color:var(--rpt-gold); font-weight:600; }
/* consensus strip */
.rpt-consensus {
  background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:11px;
  padding:16px 20px; display:flex; align-items:center; justify-content:space-between;
  gap:16px; margin-bottom:18px; flex-wrap:wrap;
}
.rpt-consensus-score { font-family:var(--rpt-ff); font-weight:500; font-size:46px; letter-spacing:-.025em; line-height:1; }
/* ── BIOMARKER HERO CARDS (template bm-card) ── */
.rpt-bm-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:11px; margin-bottom:18px; }
@media(max-width:900px) { .rpt-bm-grid { grid-template-columns:repeat(2,1fr); } }
/* doctor portal inline report header — ReportHeader in DoctorTriageView.jsx.
   Its 3-column grid (score ring | report meta | Claude score + PDF button)
   doesn't wrap on its own, and the report id is one unbroken string with no
   spaces — on a phone width that forced the whole grid wider than the
   viewport, clipping the score ring on the left instead of visibly
   overflowing. Stack to one column and let the report id wrap instead. */
@media(max-width:560px) {
  .rpt-dr-header { grid-template-columns:1fr !important; gap:14px !important; }
  .rpt-dr-stats-col {
    border-left:none !important; padding-left:0 !important;
    border-top:1px solid var(--rpt-line); padding-top:12px;
  }
}
.rpt-bm {
  background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:11px;
  padding:14px 14px 12px; position:relative; overflow:hidden; box-shadow:0 1px 2px rgba(26,40,65,.04);
  transition:border-color .2s;
}
.rpt-bm:hover { border-color:var(--rpt-gold); }
.rpt-bm-name {
  font-size:10px; font-weight:600; color:var(--rpt-ink-3); text-transform:uppercase;
  letter-spacing:.12em; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between;
  font-family:var(--rpt-fs);
}
.rpt-bm-val {
  font-family:var(--rpt-ff); font-weight:500; font-size:30px; letter-spacing:-.025em;
  color:var(--rpt-navy); line-height:1; display:flex; align-items:baseline; gap:3px;
}
.rpt-bm-unit { font-size:11px; color:var(--rpt-ink-4); font-weight:500; letter-spacing:0; font-family:var(--rpt-fs); }
.rpt-bm-foot { display:flex; align-items:center; justify-content:space-between; margin-top:10px; font-size:11px; color:var(--rpt-ink-4); }
.rpt-bm-range { font-family:var(--rpt-fm); font-size:10px; color:var(--rpt-ink-4); letter-spacing:-.02em; }
.rpt-bm-range::before { content:"ref "; opacity:.5; }
/* marker rows (full table) */
.rpt-panel { background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:16px; padding:18px 22px 8px; margin-bottom:12px; }
.rpt-panel-head { display:flex; align-items:center; justify-content:space-between; border-bottom:1px solid var(--rpt-line-soft); padding-bottom:12px; margin-bottom:2px; }
.rpt-panel-title { font-family:var(--rpt-ff); font-weight:500; font-size:18px; letter-spacing:-.01em; color:var(--rpt-navy); margin:0; }
.rpt-panel-summary { font-size:11px; color:var(--rpt-ink-4); display:flex; gap:12px; text-transform:uppercase; letter-spacing:.07em; font-family:var(--rpt-fs); }
.rpt-panel-summary b { color:var(--rpt-navy); }
.rpt-mrow {
  display:grid; grid-template-columns:1.8fr 1fr 1.2fr .8fr; align-items:center;
  padding:11px 4px; border-bottom:1px solid var(--rpt-line-soft); font-size:12.5px; gap:10px;
}
.rpt-mrow:last-child { border-bottom:0; }
.rpt-mrow:hover { background:var(--rpt-surface-2); }
/* Marker row (Markers tab cards): two lines on a phone — name + badge, then
   value + reference range — and the four-column table row on wide screens.
   No marker codes (CARD.HCY etc.): they were noise to the reader. */
.rpt-mk {
  display:grid; grid-template-columns:minmax(0,1fr) auto;
  grid-template-areas:"name badge" "value ref";
  align-items:center; gap:5px 14px;
  padding:13px 4px; border-bottom:1px solid var(--rpt-line-soft); font-size:12.5px;
}
.rpt-mk:last-child { border-bottom:0; }
.rpt-mk:hover { background:var(--rpt-surface-2); }
.rpt-mk-name  { grid-area:name; font-weight:500; color:var(--rpt-ink); font-family:var(--rpt-fs); font-size:13px; letter-spacing:.01em; }
.rpt-mk-value { grid-area:value; font-family:var(--rpt-ff); font-weight:500; font-size:18px; letter-spacing:-.01em; color:var(--rpt-navy); }
.rpt-mk-value small { font-family:var(--rpt-fs); font-weight:400; font-size:11px; color:var(--rpt-ink-4); margin-left:3px; letter-spacing:0; }
.rpt-mk-ref   { grid-area:ref; justify-self:end; text-align:right; font-family:var(--rpt-fm); font-size:10.5px; color:var(--rpt-ink-4); }
.rpt-mk-ref::before { content:"ref "; opacity:.5; }
.rpt-mk-badge { grid-area:badge; justify-self:end; }
@media (min-width:720px) {
  .rpt-mk { grid-template-columns:1.8fr 1fr 1.2fr .8fr; grid-template-areas:"name value ref badge"; gap:10px; padding:11px 4px; }
  .rpt-mk-ref { justify-self:start; text-align:left; }
}
.rpt-mn { font-weight:500; color:var(--rpt-ink); font-family:var(--rpt-fs); }
.rpt-mn small { display:block; font-size:10.5px; color:var(--rpt-ink-4); font-weight:400; margin-top:1px; }
.rpt-mv { font-family:var(--rpt-ff); font-weight:500; font-size:16px; letter-spacing:-.01em; color:var(--rpt-navy); }
.rpt-mv small { font-family:var(--rpt-fs); font-weight:400; font-size:10.5px; color:var(--rpt-ink-4); margin-left:2px; letter-spacing:0; }
.rpt-ref { font-family:var(--rpt-fm); font-size:10.5px; color:var(--rpt-ink-4); }
.rpt-ref::before { content:"ref "; opacity:.5; }
/* risk cards */
.rpt-risk-grid { display:grid; grid-template-columns:1fr 1fr; gap:11px; }
@media(max-width:720px) { .rpt-risk-grid { grid-template-columns:1fr; } }
.rpt-risk-card { background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:11px; padding:16px 18px; position:relative; transition:border-color .2s; }
.rpt-risk-card:hover { border-color:var(--rpt-gold); }
.rpt-risk-head { display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:3px; gap:12px; }
.rpt-risk-title { font-family:var(--rpt-ff); font-weight:500; font-size:18px; letter-spacing:-.01em; color:var(--rpt-navy); margin:0; line-height:1.15; }
.rpt-risk-pct { font-family:var(--rpt-ff); font-weight:500; font-size:34px; letter-spacing:-.025em; line-height:1; }
.rpt-risk-pct sup { font-family:var(--rpt-fs); font-size:14px; font-weight:500; }
.rpt-risk-window { font-size:10.5px; text-transform:uppercase; letter-spacing:.1em; color:var(--rpt-ink-4); margin-bottom:1px; font-family:var(--rpt-fs); }
.rpt-risk-body { font-size:12.5px; color:var(--rpt-ink-2); line-height:1.55; margin-top:10px; }
.rpt-contrib { display:flex; flex-wrap:wrap; gap:4px; margin-top:10px; }
/* action plan */
.rpt-action {
  background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:11px;
  padding:14px 16px; margin-bottom:9px;
  display:grid; grid-template-columns:auto 1fr auto; gap:14px; align-items:start;
}
.rpt-action:hover { border-color:var(--rpt-gold); }
.rpt-pb { width:46px; padding:5px 0; border-radius:999px; display:grid; place-items:center; font-weight:600; font-size:10px; letter-spacing:.14em; text-transform:uppercase; font-family:var(--rpt-fs); }
.rpt-pb.p1 { background:var(--rpt-bad); color:#FBF7EE; }
.rpt-pb.p2 { background:var(--rpt-warn); color:#FBF7EE; }
.rpt-pb.p3 { background:var(--rpt-info); color:#FBF7EE; }
.rpt-acat { font-size:10px; text-transform:uppercase; letter-spacing:.12em; color:var(--rpt-gold-deep); font-weight:600; margin-bottom:3px; font-family:var(--rpt-fs); }
.rpt-atitle { font-family:var(--rpt-ff); font-weight:500; font-size:16px; letter-spacing:-.005em; color:var(--rpt-navy); margin:0 0 4px; line-height:1.2; }
.rpt-abody { font-size:12px; color:var(--rpt-ink-3); line-height:1.55; margin:0; }
.rpt-awin { text-align:right; font-size:10.5px; color:var(--rpt-ink-4); text-transform:uppercase; letter-spacing:.1em; font-family:var(--rpt-fs); white-space:nowrap; }
.rpt-awin strong { display:block; font-family:var(--rpt-ff); font-style:italic; font-size:15px; color:var(--rpt-navy); text-transform:none; font-weight:500; margin-top:3px; }
/* chips */
.rpt-chip { font-size:10.5px; background:var(--rpt-bg-2); color:var(--rpt-ink-3); border-radius:999px; padding:2px 9px; display:inline-block; font-family:var(--rpt-fs); }
.rpt-chips { display:flex; flex-wrap:wrap; gap:4px; margin-top:7px; }
/* Trajectory tab — one compact card per marker (TrajectoryCard) */
.rpt-traj { background:var(--rpt-surface); border:1px solid var(--rpt-line); border-radius:16px; padding:18px 20px; margin-bottom:12px; }
.rpt-traj-head { display:flex; align-items:baseline; justify-content:space-between; gap:14px; }
.rpt-traj-name { font-family:var(--rpt-ff); font-weight:500; font-size:19px; letter-spacing:-.01em; color:var(--rpt-navy); text-transform:capitalize; line-height:1.2; min-width:0; }
.rpt-traj-now { font-family:var(--rpt-ff); font-weight:500; font-size:26px; line-height:1; white-space:nowrap; }
.rpt-traj-now small { font-family:var(--rpt-fs); font-size:11px; font-weight:400; margin-left:4px; color:var(--rpt-ink-4); }
.rpt-traj-flag { display:inline-block; font-size:9px; font-weight:600; text-transform:uppercase; letter-spacing:.08em; color:var(--rpt-gold-deep); background:var(--rpt-gold-soft); border-radius:999px; padding:1px 8px; margin-top:6px; font-family:var(--rpt-fs); }
.rpt-traj-spark { margin:14px 0 4px; max-width:720px; }
.rpt-traj-spark svg { display:block; width:100%; max-width:none; }
.rpt-traj-span { max-width:720px; display:flex; justify-content:space-between; gap:10px; font-size:10.5px; color:var(--rpt-ink-4); font-family:var(--rpt-fs); margin-bottom:12px; }
.rpt-traj-note { font-size:12px; color:var(--rpt-ink-3); background:var(--rpt-surface-2); border-radius:10px; padding:10px 12px; margin:12px 0; }
.rpt-traj-stats { display:grid; grid-template-columns:1fr; gap:8px; padding:12px 14px; background:var(--rpt-bg-2); border-radius:10px; }
.rpt-traj-stats > div { display:flex; justify-content:space-between; align-items:baseline; gap:12px; }
.rpt-traj-stat-l { font-size:9.5px; text-transform:uppercase; letter-spacing:.08em; color:var(--rpt-ink-4); margin-bottom:3px; font-family:var(--rpt-fs); line-height:1.3; }
.rpt-traj-stat-v { font-family:var(--rpt-ff); font-size:17px; font-weight:500; line-height:1.15; }
.rpt-fc-k { font-size:9.5px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:var(--rpt-ink-4); font-family:var(--rpt-fs); margin:16px 0 6px; }
.rpt-fc-plan { display:inline-flex; align-items:center; gap:6px; font-size:11px; font-weight:600; color:var(--rpt-gold-deep); background:var(--rpt-gold-soft); border:1px solid var(--rpt-gold-tint); border-radius:999px; padding:3px 10px; font-family:var(--rpt-fs); }
.rpt-fc-plan i { width:6px; height:6px; border-radius:50%; background:var(--rpt-gold); }
.rpt-fc-svg { display:block; width:100%; margin-top:8px; }
.rpt-fc-svg .ax { font-size:9px; fill:var(--rpt-ink-4); font-family:var(--rpt-fs); }
.rpt-fc-tiles { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:6px; }
.rpt-fc-tile { border-radius:12px; padding:10px 12px; border:1px solid transparent; min-width:0; }
.rpt-fc-tile.bad { background:var(--rpt-bad-tint); border-color:var(--rpt-bad-line, var(--rpt-bad-tint)); }
.rpt-fc-tile.good { background:var(--rpt-good-tint); border-color:var(--rpt-good-line, var(--rpt-good-tint)); }
.rpt-fc-tile-l { font-size:9.5px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; font-family:var(--rpt-fs); }
.rpt-fc-tile.bad .rpt-fc-tile-l, .rpt-fc-tile.bad .rpt-fc-tile-d { color:var(--rpt-bad); }
.rpt-fc-tile.good .rpt-fc-tile-l, .rpt-fc-tile.good .rpt-fc-tile-d { color:var(--rpt-good); }
.rpt-fc-tile-v { font-family:var(--rpt-ff); font-size:24px; font-weight:500; line-height:1.1; margin:3px 0 1px; color:var(--rpt-ink); }
.rpt-fc-tile-v small { font-family:var(--rpt-fs); font-size:11px; font-weight:400; color:var(--rpt-ink-4); margin-left:3px; }
.rpt-fc-tile-d { font-size:11px; font-weight:600; font-family:var(--rpt-fs); }
.rpt-fc-same { display:flex; gap:8px; align-items:center; background:var(--rpt-surface-2); border-radius:12px; padding:10px 12px; margin-top:8px; font-size:12px; color:var(--rpt-ink-3); font-family:var(--rpt-fs); }
.rpt-fc-same b { font-family:var(--rpt-ff); font-size:20px; font-weight:500; color:var(--rpt-good); }
@media (max-width:520px) {
  .rpt-traj { padding:16px 14px; }
  .rpt-traj-stat-l { margin:0; }
}
/* Scored Markers group filter — one marker card at a time */
.rpt-filter { display:flex; flex-wrap:wrap; gap:8px; margin:0 0 12px; }
.rpt-filter-btn {
  appearance:none; cursor:pointer; display:inline-flex; align-items:center; gap:7px;
  background:var(--rpt-surface); color:var(--rpt-ink-3); border:1px solid var(--rpt-line);
  border-radius:999px; padding:7px 14px; font-family:var(--rpt-fs); font-size:12px; font-weight:500;
}
.rpt-filter-btn:hover { border-color:var(--rpt-line-strong); color:var(--rpt-ink); }
.rpt-filter-btn.active { background:var(--rpt-navy); border-color:var(--rpt-navy); color:var(--rpt-surface); font-weight:600; }
.rpt-filter-n { font-family:var(--rpt-fm); font-size:11px; opacity:.75; }
/* acute alert */
.rpt-acute { background:linear-gradient(135deg,#8C2A2F 0%,#B0432C 100%); color:#FBF7EE; border-radius:13px; padding:16px 20px; display:grid; grid-template-columns:auto 1fr; gap:14px; align-items:center; margin-bottom:18px; }
.rpt-acute-icon { font-size:22px; }
.rpt-acute-title { font-family:var(--rpt-ff); font-size:17px; font-weight:500; margin:0 0 3px; }
.rpt-acute-body { font-size:12.5px; color:rgba(244,238,227,.85); line-height:1.5; }
/* missing */
.rpt-missing { display:flex; align-items:flex-start; gap:8px; background:var(--rpt-gold-soft); border:1px solid var(--rpt-gold-tint); border-radius:8px; padding:10px 13px; font-size:12.5px; color:#7a5a10; margin-top:12px; }
/* placeholder tab */
.rpt-placeholder { text-align:center; padding:48px 20px; color:var(--rpt-ink-4); }
.rpt-placeholder-icon { font-size:36px; margin-bottom:12px; }
.rpt-placeholder-title { font-family:var(--rpt-ff); font-size:20px; color:var(--rpt-navy); margin-bottom:8px; }
.rpt-placeholder-body { font-size:13px; max-width:400px; margin:0 auto; line-height:1.6; }
/* footer */
.rpt-footer { margin-top:36px; padding-top:18px; border-top:1px solid var(--rpt-line); display:flex; justify-content:space-between; font-size:10.5px; color:var(--rpt-ink-4); letter-spacing:.02em; font-family:var(--rpt-fs); flex-wrap:wrap; gap:8px; }
/* ── PRINT ── */
@media print {
  .rpt-overlay, .rpt-shell { position:static!important; background:none!important; box-shadow:none!important; max-width:100%!important; display:block!important; overflow:visible!important; }
  .rpt-chrome { display:none!important; }
  .rpt-content { overflow:visible!important; padding:0!important; }
  .rpt-tabs { display:none!important; }
  .rpt-tab-panel { display:block!important; }
  body { background:white!important; }
  .rpt-ai, .rpt-acute { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  @page { margin:1.5cm 2cm; }
}

/* ── WhatsApp Draft ── */
.rpt-wa-btn {
  display: inline-flex; align-items: center; gap: 6px;
  background: #25d366; color: #fff;
  border: none; border-radius: 8px;
  padding: 5px 12px; font-size: 12px; font-weight: 600;
  cursor: pointer; transition: background .15s; flex-shrink: 0;
}
.rpt-wa-btn:hover { background: #1ebe5b; }

.rpt-wa-overlay {
  position: fixed; inset: 0;
  background: rgba(13,30,53,.55);
  display: flex; align-items: center; justify-content: center;
  z-index: 9999; padding: 20px;
}
.rpt-wa-modal {
  background: #fff; border-radius: 16px;
  width: 100%; max-width: 540px;
  box-shadow: 0 24px 60px rgba(0,0,0,.25);
  display: flex; flex-direction: column; overflow: hidden;
}
.rpt-wa-modal-header {
  padding: 20px 22px 14px;
  border-bottom: 1px solid #f0ece4;
}
.rpt-wa-modal-title {
  font-size: 17px; font-weight: 700; color: #0d1e35; margin-bottom: 4px;
}
.rpt-wa-modal-sub {
  font-size: 12px; color: #888; line-height: 1.4;
}
.rpt-wa-textarea {
  flex: 1; padding: 16px 18px;
  border: none; outline: none; resize: vertical;
  font-family: 'DM Mono', 'Courier New', monospace;
  font-size: 13px; line-height: 1.6; color: #0d1e35;
  background: #fafaf8; min-height: 260px;
  border-bottom: 1px solid #f0ece4;
}
.rpt-wa-modal-footer {
  display: flex; justify-content: flex-end; gap: 10px;
  padding: 14px 20px;
}
.rpt-wa-cancel-btn {
  background: none; border: 1px solid #e0dbd4;
  border-radius: 8px; padding: 8px 18px;
  font-size: 13px; color: #666; cursor: pointer;
}
.rpt-wa-cancel-btn:hover { background: #f5f1eb; }
.rpt-wa-send-btn {
  background: #25d366; color: #fff; border: none;
  border-radius: 8px; padding: 8px 20px;
  font-size: 13px; font-weight: 700; cursor: pointer;
}
.rpt-wa-send-btn:hover { background: #1ebe5b; }
/* ── Lifestyle Tab (Tab 07) ── */
.rpt-ls-root { padding: 0 0 40px; }
.rpt-ls-badge-row { display: flex; gap: 8px; margin-bottom: 20px; flex-wrap: wrap; }
.rpt-ls-badge {
  font-size: 10px; font-weight: 700; letter-spacing: .07em; text-transform: uppercase;
  padding: 4px 10px; border-radius: 99px;
}
.rpt-ls-badge--layer3 { background: #e8f4fd; color: #1a6fa8; }
.rpt-ls-badge--v57 { background: #f0f7ee; color: #2d7a4f; }
.rpt-ls-card {
  background: #fff; border: 1px solid var(--rpt-line);
  border-radius: 14px; padding: 24px 28px;
  box-shadow: 0 2px 8px rgba(0,0,0,.05); margin-bottom: 18px;
}
.rpt-ls-para {
  font-family: var(--rpt-ff-body, Georgia, serif);
  font-size: 15px; line-height: 1.7; color: var(--rpt-navy);
  margin: 0 0 16px;
}
.rpt-ls-para:last-child { margin-bottom: 0; }
.rpt-ls-disclaimer {
  background: var(--rpt-surface-2); border: 1px solid var(--rpt-line);
  border-radius: 10px; padding: 12px 16px;
  font-size: 12px; color: var(--rpt-ink-3); line-height: 1.55;
}
.rpt-ls-empty { text-align: center; padding: 60px 24px; }
.rpt-ls-empty-icon { font-size: 48px; margin-bottom: 16px; }
.rpt-ls-empty-title {
  font-family: var(--rpt-ff); font-size: 18px; font-weight: 600;
  color: var(--rpt-navy); margin-bottom: 12px;
}
.rpt-ls-empty-body {
  font-size: 14px; color: var(--rpt-ink-3); line-height: 1.6;
  max-width: 420px; margin: 0 auto 12px;
}
.rpt-ls-empty-note { font-size: 12px; color: var(--rpt-ink-4); margin-top: 8px; }

`;

let _cssInjected = false;
const injectCss = () => {
  if (_cssInjected) return;
  // Fonts (Inter Tight, Cormorant Garamond, JetBrains Mono) are preloaded
  // in public/index.html — no runtime injection needed.
  const style = document.createElement('style');
  style.textContent = REPORT_CSS;
  document.head.appendChild(style);
  _cssInjected = true;
};

// ── Sub-components ────────────────────────────────────────────────────────────

function Badge({ level, label }) {
  const cls = rl(level) === 'high' ? 'bad' : rl(level) === 'moderate' ? 'warn' : rl(level) === 'low' ? 'good' : 'info';
  return <span className={`rpt-badge ${cls}`}>{label || String(level || '—').toUpperCase()}</span>;
}

function ScoreBar({ score, level }) {
  const bg = level === 'high' ? 'linear-gradient(90deg,#B0432C,#D06040)'
           : level === 'moderate' ? 'linear-gradient(90deg,#B0892C,#D4A840)'
           : 'linear-gradient(90deg,#3A7A4C,#5A9A6C)';
  return (
    <div className="rpt-bar-track">
      <div className="rpt-bar-fill" style={{ width:`${score ?? 0}%`, background:bg }} />
    </div>
  );
}

// Biomarker hero card — matches template .bm-card design
function BmCard({ m, readOnly = false }) {
  const badgeCls = statusCls(m.status);
  const trendColor = m.status === 'bad' ? 'var(--rpt-bad)' : m.status === 'warn' ? 'var(--rpt-gold)' : 'var(--rpt-good)';
  return (
    <div className="rpt-bm">
      <div className="rpt-bm-name">
        {m.name}
        {m.delta && <span style={{ fontSize:10.5, color:trendColor, fontWeight:600 }}>{m.delta}</span>}
      </div>
      <div className="rpt-bm-val">
        {m.value ?? '—'}
        {m.unit && <span className="rpt-bm-unit">{m.unit}</span>}
      </div>
      <div className="rpt-bm-foot">
        {!readOnly && <span className="rpt-bm-range">{m.range}</span>}
        <span className={`rpt-badge ${badgeCls}`} style={{ fontSize:9.5, padding:'1px 7px', marginLeft: readOnly ? 'auto' : undefined }}>
          {m.status === 'bad' ? 'OUT OF RANGE' : m.status === 'warn' ? 'BORDERLINE' : 'OPTIMAL'}
        </span>
      </div>
    </div>
  );
}

// ── Tab 01 — Overview ─────────────────────────────────────────────────────────

/** Ring + score + band + Markers count. Shared by the report header and the
 *  Overview tab. showScore=false (patient view) shows nothing at all: the
 *  ring and number are staff-only, and the Markers count alone was dropped
 *  from the patient header. */
function RiskSummary({ triage, markers, showScore = true }) {
  if (!showScore) return null;
  const headScore = headlineScore(triage);
  const score  = headScore ?? 0;
  const rs = 7, ringSize = 86;
  const r2 = (ringSize - rs) / 2;
  const C2 = 2 * Math.PI * r2;
  const offset = C2 * (1 - score / 100);
  const rColor = score >= 70 ? 'var(--rpt-bad)' : score >= 40 ? 'var(--rpt-warn)' : 'var(--rpt-good)';
  const nBad = markers.filter(m => m.status === 'bad').length;
  const nWarn = markers.filter(m => m.status === 'warn').length;
  return (
    <div className="rpt-ph-right">
      {showScore && (
        <div className="rpt-ring">
          <svg width={ringSize} height={ringSize}>
            <circle cx={ringSize/2} cy={ringSize/2} r={r2} fill="none" stroke="var(--rpt-line)" strokeWidth={rs} />
            <circle cx={ringSize/2} cy={ringSize/2} r={r2} fill="none" stroke={rColor} strokeWidth={rs}
              strokeDasharray={C2} strokeDashoffset={offset} strokeLinecap="round"
              transform={`rotate(-90 ${ringSize/2} ${ringSize/2})`} />
          </svg>
          <div>
            <div className="rpt-ring-score">{headScore ?? '—'}<sup>/100</sup></div>
            <div className="rpt-ring-label">Risk Score</div>
            <div className="rpt-ring-band" style={{ color:riskColor(triage.deterministicRiskLevel) }}>
              {headScore != null ? String(triage.deterministicRiskLevel||'—').toUpperCase() : '—'}
            </div>
          </div>
        </div>
      )}
      <div className="rpt-sum-stats">
        {/* Random Forest tile removed (Sep 2026, RF disabled). */}
        <div><div className="rpt-ss-l">Markers</div><div className={`rpt-ss-v ${nBad > 0 ? 'bad' : nWarn > 0 ? 'warn' : 'good'}`}>{markers.length}</div></div>
      </div>
    </div>
  );
}

/** "Flagged by (your/the) doctor": the markers the treating doctor flagged on
 *  this report (triage.highlightedMarkers), shown on the Overview tab in place
 *  of Key Biomarkers. Each is joined to its scored row (m3.scored, by canonical
 *  code) for value / range / severity; a flagged marker the engine did not score
 *  still appears, by name only. Renders nothing when none are flagged. */
function FlaggedMarkersCard({ triage, m3, readOnly = false }) {
  const flagged = (triage?.highlightedMarkers || []).map(h => ({
    h,
    row: (m3?.scored || []).find(m => h.canonicalCode && m.code === h.canonicalCode) || null,
  }));
  if (flagged.length === 0) return null;
  return (
    <div className="rpt-panel" style={{ marginBottom:10 }}>
      <div className="rpt-panel-head">
        <div className="rpt-panel-title" style={{ color:'var(--rpt-gold-deep)' }}>
          {readOnly ? 'Flagged by your doctor' : 'Flagged by the doctor'}
        </div>
        <div className="rpt-panel-summary"><b>{flagged.length}</b> marker{flagged.length === 1 ? '' : 's'}</div>
      </div>
      {flagged.map(({ h, row }, i) => (
        <MarkerRow
          key={h.canonicalCode || h.markerName || i}
          name={(h.markerName || row?.name || h.canonicalCode || '—').toUpperCase()}
          value={row ? (row.value ?? '—') : ''}
          unit={row ? row.unit : null}
          refText={row ? (row.range || '—') : null}
          badge={row ? <Badge level={sevBadgeLevel(row.severity)} label={row.severity || '—'} /> : null}
        />
      ))}
    </div>
  );
}

function OverviewTab({ triage, markers, missing, m3, hideAcuteAlert = false, readOnly = false }) {
  // When the doctor has flagged markers, those replace the generic Key
  // Biomarkers cards; otherwise the Key Biomarkers show as before.
  const hasFlagged = (triage?.highlightedMarkers || []).length > 0;
  // Show top 8 markers as hero cards (worst status first)
  const sorted = [...markers].sort((a,b) => {
    const w = { bad:0, warn:1, good:2 };
    return (w[a.status] ?? 1) - (w[b.status] ?? 1);
  });
  const heroMarkers = sorted.slice(0, 8);

  return (
    <div>
      {/* 20 Jul 2026: hideAcuteAlert — DoctorTriageView.jsx already shows an
          identical acute-alert banner persistently above its tabs
          (always visible, not just on Overview), so passes true here to
          avoid showing it twice. Defaults to false so the navigator's
          TriageReportModal usage (which has no equivalent persistent
          banner of its own) is completely unaffected. */}
      {triage.hasAcuteAlert && !hideAcuteAlert && (
        <div className="rpt-acute">
          <div className="rpt-acute-icon">🚨</div>
          <div>
            <div className="rpt-acute-title">Acute Alert — Immediate Clinical Review Required</div>
            <div className="rpt-acute-body">{triage.acuteAlertDetail}</div>
          </div>
        </div>
      )}

      {/* Same graphic as the report header; patients get no score, so nothing
          extra here (their header shows no summary either). */}
      {!readOnly && (
        <div style={{ marginBottom:20 }}>
          <RiskSummary triage={triage} markers={markers} />
        </div>
      )}

      {/* Doctor-flagged markers, or (when none are flagged) the key biomarker cards */}
      {hasFlagged && <FlaggedMarkersCard triage={triage} m3={m3} readOnly={readOnly} />}
      {!hasFlagged && heroMarkers.length > 0 && (
        <div>
          <div className="rpt-sh">
            <div className="rpt-st">Key Biomarkers{!readOnly && <span className="a"> · Tier 01</span>}</div>
          </div>
          <div className="rpt-bm-grid">
            {heroMarkers.map((m, i) => <BmCard key={i} m={m} readOnly={readOnly} />)}
          </div>
        </div>
      )}

      {/* Clinical recommendation */}
      {triage.claudeRecommendation && (
        <div>
          <div className="rpt-sh"><div className="rpt-st">Clinical Recommendation</div></div>
          <div className="rpt-card" style={{ fontSize:13.5, lineHeight:1.65, color:'var(--rpt-ink-2)' }}>
            {triage.claudeRecommendation}
          </div>
        </div>
      )}

      {!readOnly && missing.length > 0 && (
        <div className="rpt-missing">
          <span>⚠</span>
          <div>
            <strong>Missing markers not included in scoring:</strong> {missing.join(', ')}
            <div style={{ marginTop:4, fontSize:11.5 }}>Adding these markers would improve accuracy. Consider requesting a full panel.</div>
          </div>
        </div>
      )}
    </div>
  );
}

/** One marker row in the Markers tab cards. `refText` of null/'' hides the
 *  reference cell; `badge` is a ready-made node (severity Badge or a note). */
function MarkerRow({ name, value, unit, refText, badge }) {
  return (
    <div className="rpt-mk">
      <div className="rpt-mk-name">{name}</div>
      <div className="rpt-mk-value">{value}{unit ? <small>{unit}</small> : null}</div>
      {refText ? <div className="rpt-mk-ref">{refText}</div> : <div />}
      <div className="rpt-mk-badge">{badge}</div>
    </div>
  );
}

// ── Tab 03 — Scored Markers (formerly folded into "All
//    Markers"/Tab 02 as a bolted-on subsection — split out into its own tab
//    so a reader isn't left guessing whether it's a subset of, or the same
//    list as, the Claude-scored markers above it) ─────────────────────────

function DeterministicMarkersTab({ m3, triage, readOnly = false }) {
  // Which marker group is showing. null = "first group that has markers", so
  // the default is Out of Range when there is any, else Borderline, else
  // Optimal. A pick that stops existing (new data) falls back the same way.
  const [pickedGroup, setPickedGroup] = useState(null);
  // The engine formerly labelled "Model 3". V105: shown for review always;
  // whether it also drives THIS triage's consensus depends on the
  // per-triage model selection — see resolvedRiskModel()/model3() above.
  // When there is no evidence document, say so rather than rendering
  // nothing: a silently absent panel is indistinguishable from a broken
  // feature, and every triage evaluated before V95 is in that state.
  if (m3.scored.length === 0 && m3.unscored.length === 0) {
    return (
      <div>
        <div className="rpt-sh" style={{ marginTop:0 }}>
          <div className="rpt-st">Markers</div>
          <div className="rpt-ss">
            {triage.deterministicEvaluatedAt ? 'evaluated before evidence capture' : 'not evaluated'}
          </div>
        </div>
        <div className="rpt-panel" style={{ opacity:.85 }}>
          <div className="rpt-mrow">
            <div className="rpt-mn" style={{ color:'var(--rpt-ink-4)' }}>
              {triage.deterministicEvaluatedAt
                ? 'This report has a risk verdict but no marker list.'
                : 'The risk model did not run for this report.'}
            </div>
            <div className="rpt-ref" style={{ gridColumn:'2 / -1' }}>
              {triage.deterministicEvaluatedAt
                ? 'Its markers were not recorded at the time it was scored. The panel '
                  + 'appears on reports scored since, and on this one once an '
                  + 'administrator runs the evidence backfill.'
                : 'Nothing was recorded for this triage, so there is no verdict to '
                  + 'check and no markers to list.'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="rpt-sh" style={{ marginTop:0 }}>
        <div className="rpt-st">Markers</div>
        <div className="rpt-ss">
          {m3.scored.length} scored · {Object.keys(m3.systems).length} system{Object.keys(m3.systems).length === 1 ? '' : 's'}
        </div>
      </div>

      {/* Constitution §"Recalibration Framework" score bands — internal
          reference for interpreting the "Deterministic Model NN" badge
          below and the per-system severity badges (both derived from the
          same 0.00–1.00 PREVIU_PRIORITY_SCORE, ×100 here to match what's
          on screen). Nav/Doctor only: a patient reading their own report
          should not be shown the internal scoring rubric, and this never
          reaches the exported PDF since triageReportPrint.js builds that
          section from its own separate HTML template, not this component. */}
      {!readOnly && (
        <div style={{
          background:'var(--rpt-info-tint)', border:'1px solid var(--rpt-info)',
          borderRadius:10, padding:'9px 14px', marginBottom:10,
          fontSize:11, color:'var(--rpt-info)', lineHeight:1.6,
        }}>
          <strong>Recalibration Framework score bands</strong> (internal reference,
          not shown to patients): GREEN 0&ndash;20 &middot; WATCHFUL 21&ndash;35 &middot;
          AMBER 36&ndash;55 &middot; RED 56&ndash;79 &middot; CRITICAL 80&ndash;100.
        </div>
      )}

      {Object.keys(m3.systems).length > 0 && (
        <div className="rpt-panel" style={{ marginBottom:10 }}>
          <div className="rpt-panel-head">
            <div className="rpt-panel-title">Organ Systems</div>
            {!readOnly && <Badge level={rl(triage.deterministicRiskLevel)} label={`Score ${triage.deterministicRiskScore ?? '—'}`} />}
          </div>
          {Object.entries(m3.systems).map(([sys, sev]) => (
            <div key={sys} className="rpt-mrow">
              <div className="rpt-mn">{sys.charAt(0) + sys.slice(1).toLowerCase()}</div>
              <div className="rpt-mv" />
              {/* Empty cell (not .rpt-ref, whose ::before adds a "ref " prefix):
                  keeps the badge in the same grid column as the marker rows. */}
              <div />
              <Badge level={sevBadgeLevel(sev)} label={sev} />
            </div>
          ))}
        </div>
      )}

      {(m3.scored.length > 0 || (!readOnly && m3.unscored.length > 0)) && (() => {
        // Grouped Out of Range / Borderline / Optimal rather than one flat
        // "Markers Behind the Score" list, and filtered so only one group's
        // card shows at a time. sevLevel() maps the Deterministic Model's
        // severity vocabulary onto the same high/moderate/low tiers Claude's
        // own bad/warn/good status uses.
        const outOfRange = m3.scored.filter(m => sevLevel(m.severity) === 'high');
        const borderline = m3.scored.filter(m => sevLevel(m.severity) === 'moderate');
        const optimal    = m3.scored.filter(m => sevLevel(m.severity) === 'low');
        const unscored   = readOnly ? [] : m3.unscored;

        const groups = [
          { key:'out',      title:'Out of Range',        items:outOfRange, color:'var(--rpt-bad)' },
          { key:'border',   title:'Borderline',          items:borderline, color:'var(--rpt-gold-deep)' },
          { key:'optimal',  title:'Optimal',             items:optimal,    color:'var(--rpt-good)' },
          { key:'unscored', title:'Shown but Not Scored', label:'Not scored', items:unscored, color:'var(--rpt-ink-4)' },
        ].filter(g => g.items.length > 0);
        const active = groups.find(g => g.key === pickedGroup) || groups[0];

        const M3Row = ({ m }) => (
          <MarkerRow
            name={(m.name || m.code || '—').toUpperCase()}
            value={m.value ?? '—'}
            unit={m.unit}
            refText={m.range || (m.system ? m.system.charAt(0) + m.system.slice(1).toLowerCase() : '—')}
            badge={<Badge level={sevBadgeLevel(m.severity)} label={m.severity || '—'} />}
          />
        );

        // Shown, not scored. "We don't recognise this" and "policy forbids
        // this from scoring" are different statements to a clinician, and
        // the outgoing model made them indistinguishable.
        const UnscoredRow = ({ m }) => (
          <MarkerRow
            name={(m.name || m.code || '—').toUpperCase()}
            value={m.value ?? '—'}
            unit={m.unit}
            refText={UNSCORED_REASON[m.reason] || m.reason || '—'}
            badge={<span style={{ fontSize:10.5, color:'var(--rpt-ink-4)' }}>not counted</span>}
          />
        );

        if (!active) return null;
        return (
          <>
            <div className="rpt-filter" role="group" aria-label="Filter markers">
              {groups.map(g => (
                <button
                  key={g.key}
                  type="button"
                  className={`rpt-filter-btn${g.key === active.key ? ' active' : ''}`}
                  aria-pressed={g.key === active.key}
                  onClick={() => setPickedGroup(g.key)}
                >
                  {g.label || g.title} <span className="rpt-filter-n">{g.items.length}</span>
                </button>
              ))}
            </div>
            <div className="rpt-panel" style={{ marginBottom:10, ...(active.key === 'unscored' ? { opacity:.85 } : null) }}>
              <div className="rpt-panel-head">
                <div className="rpt-panel-title" style={{ color:active.color }}>{active.title}</div>
                <div className="rpt-panel-summary"><b>{active.items.length}</b> markers</div>
              </div>
              {active.key === 'unscored'
                ? active.items.map((m,i) => <UnscoredRow key={i} m={m} />)
                : active.items.map((m,i) => <M3Row key={i} m={m} />)}
            </div>
          </>
        );
      })()}

    </div>
  );
}

// ── Tab 03 — Disease Risk ─────────────────────────────────────────────────────

function RiskTab({ triage, markers }) {
  // Derive risk estimates from marker data
  const score = triage.consensusRiskScore ?? 0;
  const level = rl(triage.consensusRiskLevel);

  const badCount  = markers.filter(m => m.status === 'bad').length;
  const warnCount = markers.filter(m => m.status === 'warn').length;

  // ── Disease Risk: prefer claudeRawResponse.diseaseRisks when available ──────
  // v5.4 prompt instructs Claude to include a diseaseRisks array in the response.
  // This provides AI-computed risk probabilities per disease category.
  // Falls back to marker-derived logic for legacy records (v5.3 and earlier).
  const claudeResult   = parseJson(triage.claudeRawResponse);
  const organThreat    = claudeResult?.organ_threat;
  const claudeRisks    = claudeResult?.diseaseRisks || claudeResult?.disease_risks || [];

  const buildFromClaude = (claudeRisks.length >= 1);

  // Build disease risk cards from claudeRawResponse when available
  let risks = [];

  if (buildFromClaude) {
    risks = claudeRisks.map(r => {
      const pct = typeof r.probability === 'number' ? Math.round(r.probability * 100)
                : typeof r.risk        === 'number' ? Math.round(r.risk)
                : typeof r.percentage  === 'number' ? Math.round(r.percentage)
                : 0;
      const band  = pct >= 70 ? 'High' : pct >= 40 ? 'Elevated' : pct >= 20 ? 'Borderline' : 'Low';
      const color = pct >= 70 ? 'high' : pct >= 40 ? 'moderate' : 'low';
      // Map drivers from marker names if provided
      const drivers = (r.markers || r.drivers || r.contributors || [])
        .slice(0, 5)
        .map(m => {
          if (typeof m === 'string') return { name: m, w: 'info' };
          const mObj  = markers.find(mk => mk.name?.toLowerCase().includes((m.name || m).toLowerCase()));
          return { name: m.name || m.marker || m, w: mObj ? statusCls(mObj.status) : 'info' };
        });
      return {
        name: r.disease || r.name || r.category,
        pct,
        band,
        color,
        window: r.window || r.timeframe || '10-year estimated',
        baseline: r.baseline || r.populationAvg || 'Population average',
        summary: r.summary || r.description || r.detail || '',
        contributors: drivers,
      };
    }).filter(r => r.name);
  }

  // Build disease risk cards from available marker signals (legacy fallback)
  const hasMarker = (name) => markers.some(m => m.name?.toLowerCase().includes(name.toLowerCase()));
  const getMarker = (name) => markers.find(m => m.name?.toLowerCase().includes(name.toLowerCase()));

  if (!buildFromClaude) {

  // CVD
  const cvdDrivers = markers.filter(m =>
    ['ldl','hdl','triglyceride','cholesterol','crp','troponin','bnp','apob','homocysteine'].some(k => m.name?.toLowerCase().includes(k))
  );
  if (cvdDrivers.length > 0 || hasMarker('ldl') || hasMarker('crp')) {
    risks.push({
      name: 'Cardiovascular Disease',
      pct: Math.min(Math.round(score * 0.35), 95),
      band: level === 'high' ? 'Elevated' : level === 'moderate' ? 'Borderline' : 'Low',
      color: level,
      window: '10-year ASCVD',
      baseline: '8% population avg',
      summary: triage.claudeKeyFindings || 'Based on available lipid and inflammatory markers.',
      contributors: cvdDrivers.slice(0,5).map(m => ({ name:`${m.name} ${m.value ?? ''}`, w: statusCls(m.status) })),
    });
  }

  // Metabolic
  const metDrivers = markers.filter(m =>
    ['glucose','hba1c','insulin','homa','triglyceride','hdl'].some(k => m.name?.toLowerCase().includes(k))
  );
  if (metDrivers.length > 0) {
    const metScore = metDrivers.filter(m => m.status !== 'good').length;
    const metLevel = metScore >= 3 ? 'high' : metScore >= 1 ? 'moderate' : 'low';
    risks.push({
      name: 'Metabolic Syndrome',
      pct: Math.min(Math.round(metScore / Math.max(metDrivers.length,1) * 80), 90),
      band: metLevel === 'high' ? 'High' : metLevel === 'moderate' ? 'Elevated' : 'Low',
      color: metLevel,
      window: 'Estimated risk',
      baseline: 'NCEP criteria',
      summary: `${metScore} of ${metDrivers.length} metabolic markers are outside optimal range.`,
      contributors: metDrivers.slice(0,4).map(m => ({ name:`${m.name} ${m.value ?? ''}`, w: statusCls(m.status) })),
    });
  }

  // Renal
  const renalDrivers = markers.filter(m => ['egfr','creatinine','urea','kidney','uacr'].some(k => m.name?.toLowerCase().includes(k)));
  if (renalDrivers.length > 0) {
    const rBad = renalDrivers.filter(m => m.status !== 'good').length;
    risks.push({
      name: 'Chronic Kidney Disease',
      pct: Math.min(Math.round(rBad / Math.max(renalDrivers.length,1) * 40), 60),
      band: rBad > 0 ? 'Low–Moderate' : 'Low',
      color: rBad > 0 ? 'moderate' : 'low',
      window: '10-year CKD-3',
      baseline: '7% age-matched',
      summary: `${rBad} renal marker${rBad !== 1 ? 's' : ''} outside optimal range.`,
      contributors: renalDrivers.map(m => ({ name:`${m.name} ${m.value ?? ''}`, w: statusCls(m.status) })),
    });
  }

  } // end if (!buildFromClaude)

  // Organ threat banner — shown when v5.4 organ_threat.present = true
  const showOrganThreat = organThreat?.present === true;

  // Fallback if no data at all
  if (risks.length === 0) {
    return (
      <div className="rpt-placeholder">
        <div className="rpt-placeholder-icon">&#x1F4CA;</div>
        <div className="rpt-placeholder-title">Disease risk not available</div>
        <div className="rpt-placeholder-body">Insufficient marker data to compute individual disease risk scores. Please ensure marker data was extracted correctly.</div>
      </div>
    );
  }

  // Gap 2: Confidence level — use backend draw-count value when available.
  // Backend now sets triage.confidenceLevel = LOW/MODERATE/HIGH based on
  // number of prior draws (The Constitution §I.1).
  // Falls back to marker-count heuristic for legacy records without the field.
  const totalMarkers = markers.length;
  const confidenceLevel = triage.confidenceLevel
    ? triage.confidenceLevel                           // backend draw-count value (preferred)
    : totalMarkers >= 11 ? 'HIGH'                      // legacy fallback: marker count
    : totalMarkers >= 6  ? 'MODERATE'
    : totalMarkers >= 3  ? 'LOW'
    : 'INSUFFICIENT';
  const confColor = confidenceLevel === 'HIGH'         ? 'var(--rpt-good)'
                  : confidenceLevel === 'MODERATE'     ? '#b8843a'
                  : confidenceLevel === 'LOW'          ? 'var(--rpt-warn)'
                  :                                      'var(--rpt-bad)';
  // LOW confidence label includes draw context when backend value is present
  const confLabel = triage.confidenceLevel === 'LOW'
    ? `LOW CONFIDENCE · FIRST DRAW · ${totalMarkers} MARKERS`
    : `${confidenceLevel} CONFIDENCE · ${totalMarkers} MARKERS`;

  return (
    <div>
      {showOrganThreat && (
        <div style={{
          display:'flex', alignItems:'center', gap:8, marginBottom:12,
          background:'rgba(192,57,43,0.06)', border:'1px solid rgba(192,57,43,0.3)',
          borderLeft:'3px solid #c0392b', borderRadius:8, padding:'8px 12px',
        }}>
          <span style={{ fontSize:14 }}>🫀</span>
          <div>
            <div style={{ fontSize:11, fontWeight:700, textTransform:'uppercase',
              letterSpacing:'.08em', color:'#c0392b', fontFamily:'var(--rpt-fs)' }}>
              Organ threat confirmed — {organThreat.organ}
            </div>
            {organThreat.evidence && (
              <div style={{ fontSize:11, color:'var(--rpt-ink-3)', marginTop:2 }}>
                {organThreat.evidence}
              </div>
            )}
          </div>
        </div>
      )}
      <div className="rpt-sh" style={{ marginTop:0 }}>
        <div className="rpt-st">Disease Risk <span className="a">
          {buildFromClaude ? '· AI-computed from report' : '· Estimated from markers'}
        </span></div>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div className="rpt-ss">{risks.length} risk categories computed</div>
          <span style={{
            padding:'2px 9px', borderRadius:100, fontSize:10, fontWeight:700,
            letterSpacing:'0.5px', textTransform:'uppercase',
            background: confColor + '22', color: confColor,
            border: '1px solid ' + confColor + '50',
          }}>
            {confLabel}
          </span>
        </div>
      </div>
      <div className="rpt-risk-grid">
        {risks.map((r,i) => (
          <div key={i} className="rpt-risk-card">
            <div className="rpt-risk-head">
              <div>
                <div className="rpt-risk-window">{r.window}</div>
                <div className="rpt-risk-title">{r.name}</div>
              </div>
              <div style={{ textAlign:'right' }}>
                <div className={`rpt-risk-pct`} style={{ color:riskColor(r.color) }}>
                  {r.pct}<sup>%</sup>
                </div>
                <Badge level={r.color} label={r.band} />
              </div>
            </div>
            <div style={{ fontSize:11, color:'var(--rpt-ink-4)', marginTop:3 }}>vs {r.baseline}</div>
            <div className="rpt-risk-body">{r.summary}</div>
            {r.contributors.length > 0 && (
              <div className="rpt-contrib">
                {r.contributors.map((c,j) => (
                  <span key={j} className={`rpt-badge ${c.w}`} style={{ fontSize:10 }}>{c.name}</span>
                ))}
              </div>
            )}
            {/* Change 4: Per-card Constitution disclaimer — AI Prohibition Zone */}
            <div style={{
              marginTop:10, paddingTop:8,
              borderTop:'1px solid var(--rpt-rule)',
              fontSize:10, color:'var(--rpt-ink-4)',
              fontStyle:'italic', lineHeight:1.5,
            }}>
              AI-estimated from available markers only. Not a clinical diagnosis.
              Physician confirmation required before any treatment decision.
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Tab 04 — Trajectory ───────────────────────────────────────────────────────

// "Where it's heading": the intervention date and the 24-month prediction with
// and without action. Predictions need two draws at least MIN_PROJECTION_GAP_MONTHS
// apart; otherwise only the plan start is shown. Numbers come from
// buildHeadingInfo so the PDF quotes the same ones.
function HeadingBlock({ info, last, unit, yMin, yMax }) {
  const mon = (d) => d.toLocaleDateString('en-IN', { month:'short', year:'numeric' });
  const day = (d) => d.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
  const u = unit ? ` ${unit}` : '';
  const dec = info.decimals ?? (yMax < 20 ? 1 : 0);
  const f = (v) => Number(v).toFixed(dec);
  if (!info.canProject && !info.planStart) return null;

  const plan = info.planStart && (
    <div className="rpt-fc-plan"><i />Plan started {day(info.planStart)} · review by {mon(info.planEnd)}</div>
  );
  let body = null;
  if (!info.canProject) {
    body = (
      <div className="rpt-traj-note">
        Not enough history to project yet. Predictions appear once your last two draws are at least {MIN_PROJECTION_GAP_MONTHS} months apart.
      </div>
    );
  } else if (info.same) {
    const improving = info.sq24 !== last;
    body = (
      <div className="rpt-fc-same">
        <b>{f(info.sq24)}</b>
        <span>{unit} by {mon(info.endDate)} — {improving ? 'already moving the right way; expected to keep going with or without action.' : 'expected to hold steady with or without action.'}</span>
      </div>
    );
  } else {
    // y-scale fitted to now + both predictions, with room for labels.
    const vals = [last, info.sq24, info.int24];
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi === lo) { hi += 1; lo -= 1; }
    const pad = (hi - lo) * 0.18; lo -= pad; hi += pad;
    const y = (v) => 14 + (1 - (v - lo) / (hi - lo)) * 78;
    const X = (m) => 26 + (m / 24) * 274;
    const x0 = X(0), xe = X(24) - 6;
    const sx = X(Math.min(info.startOffset, 23)), wx = X(Math.min(24, info.startOffset + 12)) - sx;
    const tx = X(info.todayOffset);
    const delta = (v) => { const d = v - last; return `${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(dec)} ${d > 0 ? 'higher' : 'lower'}`; };
    const year = (m) => new Date(info.lastDraw.getFullYear(), info.lastDraw.getMonth() + m, 1).getFullYear();
    body = (
      <>
        <svg className="rpt-fc-svg" viewBox="0 0 320 128" role="img"
          aria-label={`Without action ${f(info.sq24)}${u}, with action ${f(info.int24)}${u} by ${mon(info.endDate)}`}>
          {info.planStart && <>
            <rect x={sx} y="6" width={wx} height="92" rx="8" fill="var(--rpt-gold-soft)" />
            <text x={sx + wx / 2} y="17" fontSize="8.5" textAnchor="middle" fill="var(--rpt-gold-deep)" fontWeight="700" letterSpacing=".6">PLAN WINDOW · 12 MONTHS</text>
          </>}
          <line x1={tx} x2={tx} y1="22" y2="98" stroke="var(--rpt-ink)" strokeWidth="1" strokeDasharray="2 3" opacity=".5" />
          <text x={tx + 4} y="30" fontSize="8.5" fontWeight="600" fill="var(--rpt-ink)">Today</text>
          <path d={`M${x0},${y(last)} L${X(12)},${y(last + (info.sq24 - last) / 2)} L${xe},${y(info.sq24)}`} stroke="var(--rpt-bad)" strokeWidth="2.4" strokeDasharray="6 4" fill="none" />
          <path d={`M${x0},${y(last)} L${X(12)},${y(last + (info.int24 - last) * 0.55)} L${xe},${y(info.int24)}`} stroke="var(--rpt-good)" strokeWidth="2.6" fill="none" strokeLinejoin="round" />
          <circle cx={x0} cy={y(last)} r="5.5" fill="var(--rpt-ink)" />
          <circle cx={xe} cy={y(info.sq24)} r="5" fill="var(--rpt-bad)" />
          <text x={xe - 8} y={y(info.sq24) + (info.sq24 > info.int24 ? -8 : 16)} fontSize="12" fontWeight="700" textAnchor="end" fill="var(--rpt-bad)">{f(info.sq24)}</text>
          <circle cx={xe} cy={y(info.int24)} r="5" fill="var(--rpt-good)" />
          <text x={xe - 8} y={y(info.int24) + (info.sq24 > info.int24 ? 16 : -8)} fontSize="12" fontWeight="700" textAnchor="end" fill="var(--rpt-good)">{f(info.int24)}</text>
          <line x1="10" x2="310" y1="104" y2="104" stroke="var(--rpt-line)" />
          <text className="ax" x={x0} y="118" textAnchor="start">{mon(info.lastDraw)}</text>
          <text className="ax" x={X(12)} y="118" textAnchor="middle">{year(12)}</text>
          <text className="ax" x="304" y="118" textAnchor="end">{mon(info.endDate)}</text>
        </svg>
        <div className="rpt-fc-tiles">
          <div className="rpt-fc-tile bad">
            <div className="rpt-fc-tile-l">Without action</div>
            <div className="rpt-fc-tile-v">{f(info.sq24)}<small>{unit}</small></div>
            <div className="rpt-fc-tile-d">By {mon(info.endDate)} · {delta(info.sq24)}</div>
          </div>
          <div className="rpt-fc-tile good">
            <div className="rpt-fc-tile-l">With action</div>
            <div className="rpt-fc-tile-v">{f(info.int24)}<small>{unit}</small></div>
            <div className="rpt-fc-tile-d">By {mon(info.endDate)} · {delta(info.int24)}</div>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="rpt-fc-k">Where it's heading · 24 months</div>
      {plan}
      {body}
    </>
  );
}

// ── Trajectory card ───────────────────────────────────────────────────────────
//
// One card per prioritised marker: its current value, the SAME Sparkline the
// Today screen / Current Markers use for the real history (hover or tap a dot
// for its date and value), and a three-figure summary of where it is heading.
// This replaced a 920px custom SVG with axes, shaded zones and a four-row
// legend that was unreadable on a phone; the PDF still draws the full chart
// (triageReportPrint.js). The projections come from triageUtils so the card,
// the chart and the PDF quote the same numbers.
function TrajectoryCard({ markerName, unit, points, drawDates, interventionDate, yMin, yMax, threshold, band, velocity, slope, flagged = false, readOnly = false }) {
  const n = points.length;
  const last = points[n - 1];
  const higherIsBetter = isHigherBetter(markerName);
  const fmtDate = (d) => (d instanceof Date ? d : new Date(d))
    .toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });

  const worsening = higherIsBetter ? slope < 0 : slope > 0;
  const lineColor = band === 'bad' ? 'var(--red)' : band === 'warn' ? 'var(--amber)' : 'var(--teal)';
  const stats = [
    { l:'Trend', v: velocity, c: worsening ? 'var(--rpt-bad)' : 'var(--rpt-good)' },
  ];

  const info = buildHeadingInfo({ markerName, drawDates, last, slope, threshold, yMin, yMax, interventionDate });

  return (
    <div className="rpt-traj">
      <div className="rpt-traj-head">
        <div className="rpt-traj-name">{markerName}</div>
        <div className="rpt-traj-now" style={{ color: lineColor }}>
          {last}{unit ? <small>{unit}</small> : null}
        </div>
      </div>
      {flagged && <div className="rpt-traj-flag">Flagged</div>}

      {n >= 2 ? (
        <>
          <div className="rpt-traj-spark">
            <Sparkline points={points} color={lineColor} width={560} height={84}
              uid={`traj-${markerName.replace(/\W+/g, '_')}`}
              labels={points.map((v, i) => `${fmtDate(drawDates[i])} · ${v}${unit ? ` ${unit}` : ''}`)} />
          </div>
          <div className="rpt-traj-span">
            <span>{fmtDate(drawDates[0])} · {points[0]}{unit ? ` ${unit}` : ''}</span>
            <span>{fmtDate(drawDates[n - 1])} · {last}{unit ? ` ${unit}` : ''}</span>
          </div>
        </>
      ) : (
        <div className="rpt-traj-note">First reading for this marker. Add another report to see how it is changing.</div>
      )}

      <div className="rpt-traj-stats">
        {stats.map((st, i) => (
          <div key={i}>
            <div className="rpt-traj-stat-l">{st.l}</div>
            <div className="rpt-traj-stat-v" style={{ color: st.c }}>{st.v}</div>
          </div>
        ))}
      </div>

      <HeadingBlock info={info} last={last} unit={unit} yMin={yMin} yMax={yMax} />
    </div>
  );
}


// ── Tab 04 — Trajectory ───────────────────────────────────────────────────────

// ── SVG Trajectory Chart — matches template TrajChart exactly ─────────────────

function TrajChart({ markerName, unit, points, xPositions, drawDates, currentDrawDate, interventionDate, yMin, yMax, threshold, band, velocity, slope }) {
  const W = 920, H = 320;
  const M = { top: 56, right: 180, bottom: 60, left: 72 };
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;

  const n = points.length;
  const xPts = xPositions && xPositions.length === n
    ? xPositions
    : points.map((_, i) => (i - (n - 1)) * 12);

  const xMin = Math.min(...xPts, -2);
  const xMax = 24;
  const xv = v => M.left + ((v - xMin) / (xMax - xMin)) * iw;

  const last = points[n - 1];

  // Projections come from triageUtils so the PDF export can quote the same
  // numbers this chart plots. They used to be computed here, which left the
  // export with no way to reach them — it could only omit the projections or
  // invent its own, and a report disagreeing with the chart it came from is
  // worse than one that stays silent.
  const { higherIsBetter, cappedSlope, sq24, int24, sqPts, intPts } =
    buildTrajectoryProjection({ markerName, last, slope, threshold, yMin, yMax });

  // Shared with the PDF export's trajectory SVG (triageReportPrint.js) so
  // both plot every marker on the identical y-scale — see buildYScale()'s
  // own doc comment in triageUtils.js for why this needs to be piecewise
  // rather than plain linear.
  const yv = buildYScale({ yMin, yMax, last, sq24, int24, threshold, top: M.top, height: ih });

  const buildLinePath = pts =>
    pts.map((p, i) => `${i ? 'L' : 'M'}${xv(p.x).toFixed(1)} ${yv(p.y).toFixed(1)}`).join(' ');

  const pastPath = xPts.map((x, i) =>
    `${i ? 'L' : 'M'}${xv(x).toFixed(1)} ${yv(points[i]).toFixed(1)}`
  ).join(' ');

  const yTicks = Array.from({ length: 6 }, (_, i) => +(yMin + (yMax - yMin) * i / 5).toFixed(1));
  const decimals = yMax < 20 ? 1 : 0;
  const key = markerName.replace(/\W+/g, '_');
  const nowDate = currentDrawDate instanceof Date ? currentDrawDate : new Date(currentDrawDate || Date.now());

  // The intervention marker used to sit at xv(0) — the chart's origin, which is
  // the latest DRAW date. So a report generated in August from a July draw told
  // the patient to act on a date already past, and an old uploaded report
  // pointed at last year.
  //
  // The origin stays the draw (that is when the measurement was true); the
  // marker now has its own x, from the stored intervention date. They coincide
  // when a report is uploaded within a month of its draw — the common case —
  // and separate when it is not.
  //
  // null means the patient has no report drawn since they registered, so there
  // is no measured trajectory to act on. The marker and the intervention window
  // are then not drawn at all rather than defaulting to a date the chart made
  // up. See InterventionDateService in the backend for the rule.
  const ivDate = interventionDate
    ? (interventionDate instanceof Date ? interventionDate : new Date(interventionDate))
    : null;
  const hasIntervention = ivDate != null && !Number.isNaN(ivDate.getTime());
  const ivX = hasIntervention
    ? (ivDate.getFullYear() - nowDate.getFullYear()) * 12 + (ivDate.getMonth() - nowDate.getMonth())
    : 0;

  // X axis labels
  const xTicksPast   = [...new Set(xPts)];
  const CLOSE_THRESHOLD = 3;
  const closeToPresentTicks = new Set(xTicksPast.filter(v => v !== 0 && Math.abs(v) <= CLOSE_THRESHOLD));
  const axisTicks = [...new Set([...xTicksPast.filter(v => !closeToPresentTicks.has(v)), 12])].sort((a,b)=>a-b);

  const getAxisLabel = (xVal) => {
    if (xVal === 0) {
      return nowDate.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
    }
    if (xVal > 0) {
      const d = new Date(nowDate); d.setMonth(d.getMonth() + xVal);
      return String(d.getFullYear());
    }
    const pi = xPts.indexOf(xVal);
    if (pi !== -1 && drawDates?.[pi]) {
      const dd = drawDates[pi] instanceof Date ? drawDates[pi] : new Date(drawDates[pi]);
      return dd.toLocaleDateString('en-IN', { day:'numeric', month:'short' });
    }
    return '';
  };

  // End label positions — stagger if needed
  const sqEndY  = yv(sqPts[2].y);
  const intEndY = yv(intPts[2].y);
  const labelX  = xv(24) + 14;
  const overlap = Math.abs(sqEndY - intEndY) < 52;
  const sqLblY  = overlap ? Math.min(sqEndY, intEndY) - 10 : sqEndY;
  const intLblY = overlap ? Math.max(sqEndY, intEndY) + 36 : intEndY;

  // Sub-text for end labels
  const sqBad = higherIsBetter ? cappedSlope < 0 : cappedSlope > 0;
  const sqSubText = sqBad ? 'Risk increases over time' : 'Maintains current trajectory';
  const intSubText = higherIsBetter ? 'Risk reduces and stays controlled' : 'Risk reduces and stays controlled';

  return (
    <div style={{ background:'var(--rpt-surface)', border:'1px solid var(--rpt-line)', borderRadius:16, padding:'20px 20px 16px', marginBottom:20 }}>

      {/* Header */}
      <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:16 }}>
        <div>
          <div style={{ fontFamily:'var(--rpt-ff)', fontWeight:500, fontSize:20, color:'var(--rpt-navy)', lineHeight:1.1 }}>{markerName}</div>
          {threshold != null && (
            <div style={{ fontSize:11.5, color:'var(--rpt-ink-4)', marginTop:3 }}>
              {higherIsBetter ? 'Target above' : 'Threshold'}: {threshold} {unit}
            </div>
          )}
        </div>
        <div style={{ textAlign:'right' }}>
          <span style={{ fontFamily:'var(--rpt-ff)', fontWeight:500, fontSize:28, lineHeight:1,
            color: band === 'bad' ? 'var(--rpt-bad)' : band === 'warn' ? 'var(--rpt-warn)' : 'var(--rpt-good)' }}>
            {last}
          </span>
          <span style={{ fontSize:12, color:'var(--rpt-ink-4)', fontFamily:'var(--rpt-fs)', marginLeft:3 }}>{unit}</span>
        </div>
      </div>

      {/* SVG — horizontal scroll on mobile so labels don't clip at 390px */}
      <div style={{ overflowX:'auto', overflowY:'visible', WebkitOverflowScrolling:'touch' }}>
        <div style={{ minWidth: 560 }}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width:'100%', height:'auto', display:'block', overflow:'visible' }}>
        <defs>
          <clipPath id={`clip-${key}`}>
            <rect x={M.left} y={M.top - 20} width={iw} height={ih + 20}/>
          </clipPath>
          <linearGradient id={`iz-${key}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#EFE3C0" stopOpacity="0.6"/>
            <stop offset="100%" stopColor="#EFE3C0" stopOpacity="0.15"/>
          </linearGradient>
        </defs>

        {/* Zone backgrounds */}
        <rect x={M.left} y={M.top} width={Math.max(0, xv(0) - M.left)} height={ih} fill="#EEEAE0" opacity="0.5" rx="2"/>
        {hasIntervention && (
          <rect x={xv(ivX)} y={M.top} width={Math.max(0, xv(ivX + 12) - xv(ivX))} height={ih}
            fill={`url(#iz-${key})`} rx="2"/>
        )}
        <rect x={xv(12)} y={M.top} width={Math.max(0, M.left + iw - xv(12))} height={ih} fill="#F5F1E8" opacity="0.4" rx="2"/>

        {/* Zone header labels */}
        {xv(0) > M.left + 50 && (
          <g>
            <text x={(M.left + xv(0)) / 2} y={M.top - 30} textAnchor="middle"
              style={{ fontSize:10, letterSpacing:'.12em', fill:'#5A6478', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
              EARLY CHANGE
            </text>
            <text x={(M.left + xv(0)) / 2} y={M.top - 16} textAnchor="middle"
              style={{ fontSize:9.5, fill:'#8A8F9D', fontFamily:'var(--rpt-fs)' }}>
              Subtle shifts begin
            </text>
          </g>
        )}
        {hasIntervention && (
          <g>
            <text x={(xv(ivX) + xv(ivX + 12)) / 2} y={M.top - 30} textAnchor="middle"
              style={{ fontSize:10, letterSpacing:'.12em', fill:'#8A6A1F', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
              INTERVENTION WINDOW
            </text>
            <text x={(xv(ivX) + xv(ivX + 12)) / 2} y={M.top - 16} textAnchor="middle"
              style={{ fontSize:9.5, fill:'#B0892C', fontFamily:'var(--rpt-fs)' }}>
              Best time to act
            </text>
          </g>
        )}
        <g>
          <text x={(xv(12) + M.left + iw) / 2} y={M.top - 30} textAnchor="middle"
            style={{ fontSize:10, letterSpacing:'.12em', fill:'#5A6478', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
            FUTURE TRAJECTORY
          </text>
          <text x={(xv(12) + M.left + iw) / 2} y={M.top - 16} textAnchor="middle"
            style={{ fontSize:9.5, fill:'#8A8F9D', fontFamily:'var(--rpt-fs)' }}>
            Two possible paths
          </text>
        </g>

        {/* Y axis label */}
        <text transform={`translate(${M.left - 52}, ${M.top + ih / 2}) rotate(-90)`}
          textAnchor="middle"
          style={{ fontSize:10.5, fill:'#5A6478', fontFamily:'var(--rpt-fs)', fontWeight:500 }}>
          {markerName}{unit ? ` (${unit})` : ''}
        </text>

        {/* Threshold line */}
        {threshold != null && threshold >= yMin && threshold <= yMax && (
          <g>
            <line x1={M.left} x2={M.left + iw} y1={yv(threshold)} y2={yv(threshold)}
              stroke="#B0432C" strokeWidth="1.5" strokeDasharray="5 4" opacity="0.55"/>
            <text x={M.left - 6} y={yv(threshold) + 4} textAnchor="end"
              style={{ fontSize:10, fill:'#B0432C', fontWeight:600 }}>{threshold}</text>
          </g>
        )}

        {/* Y gridlines */}
        {yTicks.map((v, i) => (
          <g key={i}>
            <line x1={M.left} x2={M.left + iw} y1={yv(v)} y2={yv(v)}
              stroke="#E2D7BF" strokeWidth={i === 0 ? 1.5 : 1}
              strokeDasharray={i === 0 ? '' : '3 5'} opacity={i === 0 ? 1 : 0.7}/>
            <text x={M.left - 8} y={yv(v) + 4} textAnchor="end"
              style={{ fontSize:10.5, fill:'#8A8F9D' }}>{v.toFixed(decimals)}</text>
          </g>
        ))}

        {/* X axis baseline */}
        <line x1={M.left} x2={M.left + iw} y1={M.top + ih} y2={M.top + ih}
          stroke="#C9BC9C" strokeWidth="1.5"/>

        {/* X axis labels */}
        {axisTicks.map((xVal, i) => (
          <g key={`xl-${i}`}>
            <line x1={xv(xVal)} x2={xv(xVal)} y1={M.top + ih} y2={M.top + ih + 6} stroke="#C9BC9C" strokeWidth="1.5"/>
            <text x={xv(xVal)} y={M.top + ih + 22} textAnchor="middle"
              style={{ fontSize: xVal === 0 ? 11.5 : 10.5,
                fill: xVal === 0 ? '#1A2841' : xVal > 0 ? '#B0B3BC' : '#7A7A88',
                fontWeight: xVal === 0 ? 700 : 400 }}>
              {getAxisLabel(xVal)}
            </text>
          </g>
        ))}

        {/* "Intervention starts here" callout — only when a date exists */}
        {hasIntervention && (
          <g>
            <line x1={xv(ivX)} x2={xv(ivX)} y1={yv(last) + 14} y2={M.top + ih - 36}
              stroke="#B0892C" strokeWidth="1.5" strokeDasharray="4 3"/>
            <g transform={`translate(${xv(ivX)}, ${M.top + ih - 22})`}>
              <rect x="-74" y="-11" width="148" height="22" rx="11"
                fill="#FBF7EE" stroke="#B0892C" strokeWidth="1.5"/>
              <text x="0" y="5" textAnchor="middle"
                style={{ fontSize:10.5, fill:'#8A6A1F', fontWeight:600, letterSpacing:'.04em', fontFamily:'var(--rpt-fs)' }}>
                Intervention starts here
              </text>
            </g>
          </g>
        )}

        {/* Projection lines — clipped */}
        <g clipPath={`url(#clip-${key})`}>
          {/* Status quo — navy dashed */}
          <path d={buildLinePath(sqPts)} fill="none"
            stroke="#1A2841" strokeWidth="2.5" strokeDasharray="7 5" strokeLinecap="round" opacity="0.8"/>
          {/* Intervention — green dashed */}
          <path d={buildLinePath(intPts)} fill="none"
            stroke="#3A7A4C" strokeWidth="2.5" strokeDasharray="7 5" strokeLinecap="round"/>
        </g>

        {/* History line — solid, on top */}
        <path d={pastPath} fill="none" stroke="#1A2841" strokeWidth="3"
          strokeLinecap="round" strokeLinejoin="round"/>

        {/* Projection dots with value labels — every point */}
        {sqPts.slice(1).map((p, i) => (
          <g key={`sq-${i}`}>
            <circle cx={xv(p.x)} cy={yv(p.y)} r="5"
              fill="#1A2841" stroke="#FBF7EE" strokeWidth="1.5"/>
            <text x={xv(p.x)} y={yv(p.y) - 11} textAnchor="middle"
              style={{ fontSize:10.5, fill:'#1A2841', fontWeight:600 }}>
              {p.y.toFixed(decimals)}
            </text>
          </g>
        ))}
        {intPts.slice(1).map((p, i) => (
          <g key={`int-${i}`}>
            <circle cx={xv(p.x)} cy={yv(p.y)} r="5"
              fill="#3A7A4C" stroke="#FBF7EE" strokeWidth="1.5"/>
            <text x={xv(p.x)} y={yv(p.y) - 11} textAnchor="middle"
              style={{ fontSize:10.5, fill:'#3A7A4C', fontWeight:600 }}>
              {p.y.toFixed(decimals)}
            </text>
          </g>
        ))}

        {/* History data points */}
        {xPts.map((x, i) => {
          const isLatest = i === n - 1;
          const nextX = i < xPts.length - 1 ? xPts[i + 1] : null;
          const tooClose = nextX !== null && Math.abs(xv(nextX) - xv(x)) < 40;
          return (
            <g key={`dp-${i}`}>
              <circle cx={xv(x)} cy={yv(points[i])}
                r={isLatest ? 8 : 6}
                fill={isLatest ? '#FBF7EE' : '#1A2841'}
                stroke="#1A2841"
                strokeWidth={isLatest ? 3 : 0}/>
              {!tooClose && (
                <text x={xv(x)} y={yv(points[i]) - 13} textAnchor="middle"
                  style={{ fontSize:11, fill:'#1A2841', fontWeight:700 }}>
                  {points[i]}
                </text>
              )}
            </g>
          );
        })}

        {/* End labels with sub-text — right side */}
        <g>
          <text x={labelX} y={sqLblY} style={{ fontSize:12, fill:'#1A2841', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
            Without
          </text>
          <text x={labelX} y={sqLblY + 15} style={{ fontSize:12, fill:'#1A2841', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
            intervention
          </text>
          <text x={labelX} y={sqLblY + 30} style={{ fontSize:10, fill:'#8A8F9D', fontFamily:'var(--rpt-fs)' }}>
            {sqSubText}
          </text>
        </g>
        <g>
          <text x={labelX} y={intLblY} style={{ fontSize:12, fill:'#3A7A4C', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
            With timely
          </text>
          <text x={labelX} y={intLblY + 15} style={{ fontSize:12, fill:'#3A7A4C', fontWeight:700, fontFamily:'var(--rpt-fs)' }}>
            intervention
          </text>
          <text x={labelX} y={intLblY + 30} style={{ fontSize:10, fill:'#8A8F9D', fontFamily:'var(--rpt-fs)' }}>
            {intSubText}
          </text>
        </g>
      </svg>
        </div>{/* minWidth wrapper */}
      </div>{/* overflow scroll wrapper */}

      {/* Draw dates row */}
      {drawDates && drawDates.length > 0 && (
        <div style={{ display:'flex', gap:20, marginTop:10, flexWrap:'wrap', fontSize:11, color:'var(--rpt-ink-4)', fontFamily:'var(--rpt-fs)', paddingBottom:6, borderBottom:'1px solid var(--rpt-line-soft)' }}>
          {drawDates.map((d, i) => {
            const isLatest = i === drawDates.length - 1;
            const dd = d instanceof Date ? d : new Date(d);
            return (
              <span key={i} style={{ display:'flex', alignItems:'center', gap:5 }}>
                <svg width="14" height="10">
                  <line x1="0" y1="5" x2="14" y2="5" stroke="#1A2841" strokeWidth={isLatest ? 2 : 1.5}/>
                  <circle cx="7" cy="5" r="3"
                    fill={isLatest ? '#FBF7EE' : '#1A2841'}
                    stroke="#1A2841" strokeWidth={isLatest ? 1.5 : 0}/>
                </svg>
                <span style={{ fontWeight: isLatest ? 600 : 400, color: isLatest ? '#1A2841' : '#8A8F9D' }}>
                  {dd.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
                </span>
                <span style={{ fontFamily:'var(--rpt-ff)', fontSize:13, color: isLatest ? '#1A2841' : '#8A8F9D', fontWeight:500 }}>
                  {points[i]}
                  {unit && <span style={{ fontSize:9, marginLeft:2, fontFamily:'var(--rpt-fs)' }}>{unit}</span>}
                </span>
              </span>
            );
          })}
        </div>
      )}

      {/* Velocity card */}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8, marginTop:10, padding:'10px 14px', background:'var(--rpt-bg-2)', borderRadius:10 }}>
        {[
          { l:'Trajectory velocity', v: velocity,
            c: (higherIsBetter ? slope < 0 : slope > 0) ? 'var(--rpt-bad)' : 'var(--rpt-good)' },
          { l:'Without action · 24mo', v: `${sq24.toFixed(decimals)} ${unit}`,
            c: (higherIsBetter ? sq24 < last : sq24 > last) ? 'var(--rpt-bad)' : 'var(--rpt-good)' },
          { l:'With intervention · 24mo', v: `${int24.toFixed(decimals)} ${unit}`,
            c: (higherIsBetter ? int24 > last : int24 < last) ? 'var(--rpt-good)' : 'var(--rpt-bad)' },
        ].map((s, i) => (
          <div key={i}>
            <div style={{ fontSize:9, textTransform:'uppercase', letterSpacing:'.1em', color:'var(--rpt-ink-4)', marginBottom:3, fontFamily:'var(--rpt-fs)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{s.l}</div>
            <div style={{ fontFamily:'var(--rpt-ff)', fontSize:18, fontWeight:500, color:s.c }}>{s.v}</div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div style={{ display:'flex', gap:20, marginTop:10, fontSize:11, color:'var(--rpt-ink-3)', flexWrap:'wrap', fontFamily:'var(--rpt-fs)' }}>
        {[
          { color:'#1A2841', dash:false, label:'Historical data' },
          { color:'#1A2841', dash:true,  label:'Without intervention' },
          { color:'#3A7A4C', dash:true,  label:'With timely intervention' },
          { color:'#B0432C', dash:true,  label:'Diagnostic threshold' },
        ].map((l, i) => (
          <span key={i} style={{ display:'flex', alignItems:'center', gap:5 }}>
            <svg width="24" height="10">
              <line x1="0" y1="5" x2="24" y2="5" stroke={l.color} strokeWidth="2"
                strokeDasharray={l.dash ? '5 3' : ''}/>
            </svg>
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}


// ── Tab 04 — Trajectory ───────────────────────────────────────────────────────

function TrajectoryTab({ triage, markers, history, healthRecord, patient, readOnly = false }) {
  const score = triage.consensusRiskScore ?? 0;
  const hasHistory = history && history.length > 0;

  // Debug: log history to confirm data is flowing (remove after verification)
  if (process.env.NODE_ENV !== 'production') {
    console.log('[Trajectory] history items:', history.length,
      history.map(h => ({
        id: h.id,
        drawDate: h.drawDate,
        createdAt: h.createdAt,
        hasClaudeRaw: !!h.claudeRawResponse,
        consensusScore: h.consensusRiskScore,
      }))
    );
  }

  // Build chart data per marker using history + current draw.
  // Uses actual draw dates (healthRecord.drawDate / h.drawDate) not triage creation dates.
  // X axis positions are computed from real month differences between draws.
  const buildChartData = (markerName) => {
    const current = markers.find(m => matchesMarkerName(m.name, markerName));
    if (!current || current.value === undefined || current.value === null) return null;

    const currVal = parseFloat(current.value);
    if (isNaN(currVal)) return null;

    // Current draw date — prefer healthRecord.drawDate, fall back to triage.createdAt
    const currentDrawDate = healthRecord?.drawDate
      ? new Date(healthRecord.drawDate)
      : new Date(triage.createdAt);

    // Collect prior draws oldest → newest.
    // h.drawDate is now populated by HealthRecordService.toTriageResponse() from the
    // health_records.draw_date column — this is the actual blood draw date, not triage date.
    // h.claudeRawResponse contains the full Claude JSON to extract marker values from.
    const historicalPts = history.map(h => {
      // Parse marker values from Claude's raw response stored in triage_results table
      const parsed = parseJson(h.claudeRawResponse);
      const hMarkers = buildMarkers(parsed);
      const found = hMarkers.find(m => matchesMarkerName(m.name, markerName));
      if (!found) return null;
      const val = parseFloat(found.value);
      if (isNaN(val)) return null;
      // Use drawDate (from health record) — populated by backend fix
      // Fall back to createdAt if drawDate not present (old records)
      const drawDate = h.drawDate
        ? new Date(h.drawDate)
        : new Date(h.createdAt);
      return { val, drawDate };
    }).filter(Boolean).reverse(); // oldest first (reverse since history is newest-first)

    const allPoints  = [...historicalPts.map(p => p.val), currVal];
    const allDates   = [...historicalPts.map(p => p.drawDate), currentDrawDate];

    // Compute x positions as REAL month offsets from the current draw (x=0)
    // e.g. a draw 8 months ago → x = -8
    // Fractional months so same-month draws don't collapse onto one x.
    const monthDiff = (d1, d2) => (d1 - d2) / (30.4375 * 24 * 3600 * 1000);

    const xPositions = allDates.map(d => monthDiff(d, currentDrawDate));
    // xPositions last element is always 0 (current draw)

    // Auto-scale Y: must accommodate historical values AND projections AND threshold.
    // We estimate the worst-case projection endpoint here to ensure it fits in the chart.
    const minVal = Math.min(...allPoints);
    const maxVal = Math.max(...allPoints);
    const range  = maxVal - minVal || maxVal * 0.2 || 1;

    // Estimate slope for projection (simplified — same logic as TrajChart)
    let estSlope = 0;
    if (allDates.length > 1) {
      const d1 = allDates[allDates.length - 2];
      const d2 = allDates[allDates.length - 1];
      const mo = monthDiff(d2, d1);
      estSlope = mo > 0 ? (allPoints[allPoints.length-1] - allPoints[allPoints.length-2]) / mo : 0;
    }
    const cappedEst = Math.max(-Math.abs(currVal)*0.025, Math.min(Math.abs(currVal)*0.025, estSlope));
    const projMax = currVal + cappedEst * 24;   // worst-case status-quo at 24mo
    const projMin = currVal - Math.abs(cappedEst) * 24; // worst-case intervention at 24mo

    // Threshold might be outside historical range — include it
    const thresholdVal = (() => {
      if (!current.range) return null;
      const m = current.range.match(/[\d.]+/);
      return m ? parseFloat(m[0]) : null;
    })();

    const allVals = [...allPoints, projMax, projMin, thresholdVal].filter(v => v != null && !isNaN(v));
    const trueMin = Math.min(...allVals);
    const trueMax = Math.max(...allVals);
    const trueRange = trueMax - trueMin || trueMax * 0.2 || 1;

    // 20% padding above and below the full range (historical + projections + threshold)
    const pad = Math.max(trueRange * 0.20, currVal * 0.05, 0.3);
    const yMin = +(Math.max(0, trueMin - pad)).toFixed(1);
    const yMax = +(trueMax + pad).toFixed(1);

    // Extract threshold from range string e.g. "<5.7" → 5.7, ">60" → 60, "30-60" → 30
    let threshold = null;
    if (current.range) {
      const m = current.range.match(/[\d.]+/);
      if (m) threshold = parseFloat(m[0]);
    }

    // Slope per month using REAL date difference between last two draws
    // Use allDates directly (Date objects) — more reliable than xPositions
    let slope = 0;
    if (allDates.length > 1) {
      const d1 = allDates[allDates.length - 2];
      const d2 = allDates[allDates.length - 1]; // current draw date
      const monthsApart = (d2.getFullYear() - d1.getFullYear()) * 12
                        + (d2.getMonth() - d1.getMonth());
      const dy = allPoints[allPoints.length - 1] - allPoints[allPoints.length - 2];
      slope = monthsApart > 0 ? dy / monthsApart : 0;
    } else {
      slope = currVal * 0.01; // ~1% per month if only one draw
    }

    const velocity = Math.abs(slope) < 0.001
      ? 'Stable'
      : `${slope > 0 ? '+' : ''}${(slope * 6).toFixed(2)} ${current.unit} / 6mo`;

    return {
      markerName: current.name,
      unit: current.unit || '',
      points: allPoints,
      xPositions,          // real month offsets from current draw
      drawDates: allDates, // actual Date objects for X axis labels
      currentDrawDate,
      // V89 — the stored intervention date, set once by the first report drawn
      // since the patient registered and overridable by a navigator. Null when
      // no report qualifies; the chart then draws no marker and no window.
      interventionDate: patient?.interventionStartDate || null,
      yMin, yMax, threshold,
      band: current.status === 'bad' ? 'bad' : current.status === 'warn' ? 'warn' : 'good',
      velocity,
      slope,
    };
  };

  // Markers the doctor flagged come first (all of them), then the markers with
  // the most clinical signal (bad/warn first) fill the list up to 4 in total.
  const flaggedMarkers = [];
  (triage.highlightedMarkers || []).forEach(h => {
    const m = markers.find(x => matchesMarkerName(x.name, h.markerName));
    if (m && !flaggedMarkers.includes(m)) flaggedMarkers.push(m);
  });
  const otherMarkers = [...markers]
    .filter(m => !flaggedMarkers.includes(m))
    .sort((a, b) => {
      const w = { bad: 0, warn: 1, good: 2 };
      return (w[a.status] ?? 1) - (w[b.status] ?? 1);
    })
    .slice(0, Math.max(0, 4 - flaggedMarkers.length));

  const charts = [
    ...flaggedMarkers.map(m => ({ data: buildChartData(m.name), flagged: true })),
    ...otherMarkers.map(m => ({ data: buildChartData(m.name), flagged: false })),
  ].filter(c => c.data).map(c => ({ ...c.data, flagged: c.flagged }));

  return (
    <div>
      {/* The editorial intro ("A single result is a snapshot…" + the four
          capability icons) is PDF-only — see the Trajectory section in
          triageReportPrint.js. The screen goes straight to the charts. */}

      {/* Trajectory charts */}
      {charts.length > 0
        ? charts.map((c, i) => <TrajectoryCard key={i} {...c} readOnly={readOnly} />)
        : (
          <div style={{ background:'var(--rpt-surface-2)', border:'1px solid var(--rpt-line)', borderRadius:11, padding:'20px', fontSize:13, color:'var(--rpt-ink-3)', lineHeight:1.6, textAlign:'center' }}>
            No numeric marker values could be parsed for chart generation.
          </div>
        )
      }
    </div>
  );
}


// ── Tab 05 — Convergence ──────────────────────────────────────────────────────

function ConvergenceTab({ triage, markers }) {

  // The systems / patterns / root drivers / outcome model now comes from
  // triageUtils.buildConvergence, so the PDF export renders the same chain.
  // It was derived inline here, which the export could not reach — so the
  // export shipped a five-row system summary that appears nowhere in this UI,
  // and the exported report was a different document rather than a shorter one.
  const { systems: sysGroups, patterns: PATTERNS, drivers: ALL_DRIVERS,
          outcomes: OUTCOMES_MODEL, outOfRange, borderline } = buildConvergence(markers);

  const activeSysList = sysGroups.filter(s => s.markers.length > 0 || s.label === 'Sleep & Recovery');
  const activeDrivers = ALL_DRIVERS.filter(d => d.active);
  const ALL_OUTCOMES  = OUTCOMES_MODEL;
  const DISEASES      = OUTCOMES_MODEL;
  // buildConvergence has already resolved which outcomes an active driver feeds.
  const outcomeActive = (o) => !!o.active;

  // ── SVG flow layout — matching template exactly ───────────────────────────
  // Biomarkers: system groups with icons
  // Patterns: intermediate cluster pills
  // Root Drivers: driver pills in bordered box
  // Outcomes: circle icon + label + arrow
  const bioItems     = activeSysList;
  const patItems     = PATTERNS;
  const driverItems  = ALL_DRIVERS;
  const outcomeItems = ALL_OUTCOMES;

  const flowCols = [bioItems, patItems, driverItems, outcomeItems];
  const NCOLS = 4;
  const W = 900;
  const ROW_H = 48, ROW_GAP = 10;

  const colH = (ci) => flowCols[ci].length * (ROW_H + ROW_GAP);
  const H = Math.max(...flowCols.map((_,ci) => colH(ci))) + 40;

  const posY = (ci, ii) => {
    const arr = flowCols[ci];
    const total = arr.length * (ROW_H + ROW_GAP);
    const startY = (H - total) / 2;
    return startY + ii * (ROW_H + ROW_GAP) + ROW_H / 2;
  };
  const colW = W / NCOLS;

  const makePath = (fc, fi, tc, ti, color, thin=false) => {
    const x1 = fc * colW + colW * 0.78;
    const x2 = tc * colW + colW * 0.22;
    const y1 = posY(fc, fi);
    const y2 = posY(tc, ti);
    const dx = (x2 - x1) * 0.45;
    return { d:`M${x1.toFixed(1)} ${y1.toFixed(1)} C${(x1+dx).toFixed(1)} ${y1.toFixed(1)},${(x2-dx).toFixed(1)} ${y2.toFixed(1)},${x2.toFixed(1)} ${y2.toFixed(1)}`, color, thin };
  };

  // Build connectors
  const connectors = [];

  // Bio → Pattern
  bioItems.forEach((sys, bi) => {
    const sysHasIssue = sys.markers.some(m => m.status !== 'good');
    if (!sysHasIssue) return;
    patItems.forEach((p, pi) => {
      if (p.fromSys?.includes(sys.label)) {
        connectors.push(makePath(0, bi, 1, pi, sys.color, false));
      }
    });
    if (!patItems.some(p => p.fromSys?.includes(sys.label))) {
      connectors.push(makePath(0, bi, 1, 0, sys.color, false));
    }
  });

  // Pattern → Driver
  patItems.forEach((p, pi) => {
    driverItems.forEach((d, di) => {
      if (!d.active) return;
      if (d.patterns?.some(dp => dp === p.label)) {
        connectors.push(makePath(1, pi, 2, di, '#B08050', false));
      }
    });
  });

  // Driver → Outcome
  driverItems.forEach((d, di) => {
    if (!d.active) return;
    outcomeItems.forEach((o, oi) => {
      if (outcomeActive(o)) {
        const match = d.feeds.some(f => o.label.toLowerCase().replace('\n',' ').includes(f.toLowerCase().split(' ')[0]));
        if (match) connectors.push(makePath(2, di, 3, oi, '#B08050', true));
      }
    });
  });

  const colTitles = ['BIOMARKERS','PATTERNS','ROOT DRIVERS','OUTCOME RISKS'];
  const colSubs   = ['Multiple systems','Hidden connections',"What's really causing",'Where it can lead'];

  // outOfRange / borderline now come from buildConvergence above.

  return (
    <div>
      {/* Editorial header — full width, matching template */}
      <div style={{ marginBottom:24 }}>
        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
          <div style={{ fontSize:9, fontWeight:700, textTransform:'uppercase', letterSpacing:'.16em',
            color:'#FBF7EE', background:'var(--rpt-navy)', padding:'3px 9px', borderRadius:3,
            fontFamily:'var(--rpt-fs)' }}>TIER 02</div>
          <span style={{ color:'var(--rpt-line-strong)', fontSize:12 }}>|</span>
          <div style={{ fontSize:9.5, fontWeight:600, textTransform:'uppercase', letterSpacing:'.14em',
            color:'var(--rpt-gold-deep)', fontFamily:'var(--rpt-fs)' }}>CONVERGENCE INTELLIGENCE</div>
        </div>
        <div style={{ fontFamily:'var(--rpt-ff)', lineHeight:1.05, marginBottom:10 }}>
          <div style={{ fontSize:30, fontWeight:500, color:'var(--rpt-navy)' }}>Biomarkers don't move alone.</div>
          <div style={{ fontSize:30, fontWeight:500, color:'var(--rpt-gold-deep)', fontStyle:'italic' }}>We read the pattern beneath.</div>
        </div>
        <div style={{ width:48, height:2.5, background:'var(--rpt-gold)', borderRadius:2, marginBottom:16 }}/>

        {/* 3-col below headline: copy left, stats mid, callout right */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:24, alignItems:'start' }}>
          <div style={{ fontSize:13, color:'var(--rpt-ink-3)', lineHeight:1.65 }}>
            <p style={{ margin:'0 0 10px' }}>Your biomarkers do not change in isolation.</p>
            <p style={{ margin:'0 0 10px' }}>Sleep, inflammation, glucose and cardiovascular risk move together long before symptoms appear.</p>
            <p style={{ margin:0 }}>Previu identifies the <strong style={{ color:'var(--rpt-gold-deep)' }}>root drivers</strong> underneath the pattern.</p>
          </div>
          <div style={{ fontSize:13, color:'var(--rpt-ink-3)', lineHeight:1.8 }}>
            {outOfRange.length > 0 && <div><strong style={{ color:'var(--rpt-bad)' }}>{outOfRange.length} critical</strong>: {outOfRange.map(m=>m.name).join(', ')}</div>}
            {borderline.length > 0 && <div><strong style={{ color:'var(--rpt-gold-deep)' }}>{borderline.length} borderline</strong>: {borderline.map(m=>m.name).join(', ')}</div>}
            <div><strong style={{ color:'var(--rpt-good)' }}>{markers.filter(m=>m.status==='good').length} optimal</strong> · {markers.length} total markers</div>
            {activeDrivers.length > 0 && <div style={{ marginTop:6 }}><strong style={{ color:'var(--rpt-navy)' }}>{activeDrivers.length} root driver{activeDrivers.length!==1?'s':''}</strong> identified</div>}
          </div>
          {/* "Convergence is the earliest truth" callout */}
          <div style={{ display:'flex', alignItems:'flex-start', gap:12,
            background:'var(--rpt-surface)', border:'1px solid var(--rpt-line)',
            borderRadius:12, padding:'13px 15px' }}>
            <div style={{ width:36, height:36, borderRadius:'50%', background:'var(--rpt-gold-soft)',
              border:'1px solid var(--rpt-gold)', display:'grid', placeItems:'center',
              fontSize:14, color:'var(--rpt-gold-deep)', flexShrink:0 }}>⚡</div>
            <div>
              <div style={{ fontFamily:'var(--rpt-ff)', fontWeight:500, fontSize:14, color:'var(--rpt-navy)', marginBottom:4, lineHeight:1.2 }}>
                Convergence is<br/>the earliest truth.
              </div>
              <div style={{ fontSize:11.5, color:'var(--rpt-ink-3)', lineHeight:1.5 }}>
                The earliest signals are rarely isolated. They converge. Then they surface.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Convergence alert */}
      {activeDrivers.length >= 2 && (
        <div style={{ background:'linear-gradient(135deg,#8C2A2F,#B0432C)', color:'#FBF7EE',
          borderRadius:13, padding:'16px 20px', marginBottom:18,
          display:'grid', gridTemplateColumns:'auto 1fr', gap:14, alignItems:'start' }}>
          <div style={{ width:34,height:34,borderRadius:'50%',border:'1px solid #B0892C',
            display:'grid',placeItems:'center',color:'#B0892C',fontSize:15,flexShrink:0 }}>⚡</div>
          <div>
            <div style={{ fontSize:9.5,textTransform:'uppercase',letterSpacing:'.16em',color:'#B0892C',
              fontWeight:600,marginBottom:5,fontFamily:'var(--rpt-fs)' }}>
              CONVERGENCE ALERT · {activeDrivers.length} OF {ALL_DRIVERS.length} DRIVERS ACTIVE
            </div>
            <div style={{ fontFamily:'var(--rpt-ff)',fontStyle:'italic',fontSize:18,color:'#FBF7EE',marginBottom:5 }}>
              {activeDrivers.length} root drivers simultaneously elevated.
            </div>
            <div style={{ fontSize:12.5,color:'rgba(244,238,227,.80)',lineHeight:1.55 }}>
              Multi-system convergence across {[...new Set(activeDrivers.flatMap(d=>d.patterns||[]))].length} pattern clusters.
              Each driver reinforces the others — fixing one in isolation rarely holds.
            </div>
          </div>
        </div>
      )}

      {/* ── THE FLOW DIAGRAM ── */}
      <div style={{ background:'var(--rpt-surface)', border:'1px solid var(--rpt-line)',
        borderRadius:16, padding:'18px 20px 16px', marginBottom:16,
        position:'relative', overflow:'hidden' }}>

        {/* Column headers */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:0,
          marginBottom:10, position:'relative', zIndex:2 }}>
          {colTitles.map((t,i) => (
            <div key={i} style={{ paddingLeft: i===0 ? 0 : 6 }}>
              <div style={{ fontSize:11, textTransform:'uppercase', letterSpacing:'.14em',
                color: i===2 ? 'var(--rpt-gold-deep)' : 'var(--rpt-navy)',
                fontWeight:700, marginBottom:3, fontFamily:'var(--rpt-fs)',
                display:'flex', alignItems:'center', gap:5 }}>
                {t}
                {i < 3 && <span style={{ color:'var(--rpt-ink-4)',fontSize:10,fontWeight:400 }}>›</span>}
              </div>
              <div style={{ fontFamily:'var(--rpt-ff)',fontStyle:'italic',
                fontSize:12.5,color:'var(--rpt-ink-3)' }}>{colSubs[i]}</div>
            </div>
          ))}
        </div>

        {/* Single SVG + absolute pills — exact template architecture */}
        <div style={{ position:'relative' }}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
            style={{ width:'100%', height:H, display:'block' }}>
            {connectors.map((c,i) => (
              <path key={i} d={c.d} fill="none" stroke={c.color}
                strokeWidth={c.thin ? 0.9 : 1.3}
                opacity={c.thin ? 0.45 : 0.40}
                strokeLinecap="round"/>
            ))}
          </svg>

          {/* Absolutely positioned item pills — same coordinate system as SVG */}
          <div style={{ position:'absolute', inset:0, pointerEvents:'none' }}>
            {flowCols.map((arr, ci) => (
              <div key={ci} style={{ position:'absolute',
                left:`${(ci/NCOLS)*100}%`, width:`${100/NCOLS}%`,
                top:0, bottom:0 }}>
                {arr.map((item, ii) => {
                  const yPct = (posY(ci, ii) / H) * 100;
                  const isO  = ci === 3;
                  const isD  = ci === 2;
                  const isB  = ci === 0;
                  const dActive  = isD && item.active;
                  const dInactive = isD && !item.active;

                  return (
                    <div key={ii} style={{
                      position:'absolute',
                      top:`calc(${yPct}% - ${ROW_H/2}px)`,
                      left: isO ? '6px' : '4px',
                      right: isO ? '4px' : '8px',
                      height: ROW_H,
                      opacity: dInactive ? 0.20 : 1,
                      pointerEvents:'auto',
                    }}>
                      {isB ? (
                        /* Biomarker system row — circle icon + label + subtitle */
                        <div style={{ display:'flex', alignItems:'center', gap:10,
                          height:'100%', paddingRight:6 }}>
                          <div style={{ width:38, height:38, borderRadius:'50%', flexShrink:0,
                            background:`${item.color}15`,
                            border:`1.5px solid ${item.markers.some(m=>m.status!=='good') ? item.color : 'var(--rpt-line)'}`,
                            display:'grid', placeItems:'center',
                            fontSize:16, color:item.color }}>
                            {item.icon}
                          </div>
                          <div style={{ minWidth:0 }}>
                            <div style={{ fontSize:11, fontWeight:700, textTransform:'uppercase',
                              letterSpacing:'.06em', color: item.markers.some(m=>m.status!=='good') ? item.color : 'var(--rpt-ink-3)',
                              fontFamily:'var(--rpt-fs)', lineHeight:1.1, marginBottom:1 }}>
                              {item.label}
                            </div>
                            <div style={{ fontSize:9.5, color:'var(--rpt-ink-4)', lineHeight:1.3,
                              overflow:'hidden', display:'-webkit-box',
                              WebkitLineClamp:2, WebkitBoxOrient:'vertical' }}>
                              {item.markers.length > 0
                                ? item.markers.slice(0,3).map(m=>m.name).join(', ')
                                : item.sub.replace('\n',' ')}
                            </div>
                          </div>
                        </div>
                      ) : isO ? (
                        /* Outcome — circle icon + uppercase label + gold arrow */
                        <div style={{ display:'flex', alignItems:'center', gap:8, height:'100%' }}>
                          <div style={{ width:42, height:42, borderRadius:'50%', flexShrink:0,
                            background:'var(--rpt-surface)',
                            border:`1.5px solid ${outcomeActive(item) ? 'var(--rpt-line-strong)' : 'var(--rpt-line)'}`,
                            display:'grid', placeItems:'center',
                            fontSize:16,
                            color: outcomeActive(item) ? 'var(--rpt-navy)' : 'var(--rpt-ink-4)',
                            opacity: outcomeActive(item) ? 1 : 0.3 }}>
                            {item.icon}
                          </div>
                          <div style={{ fontSize:10.5, fontWeight:700,
                            color: outcomeActive(item) ? 'var(--rpt-navy)' : 'var(--rpt-ink-4)',
                            textTransform:'uppercase', letterSpacing:'.05em', lineHeight:1.3,
                            fontFamily:'var(--rpt-fs)', flex:1,
                            opacity: outcomeActive(item) ? 1 : 0.3 }}>
                            {/* Split label on \n — NO string replace, proper JSX */}
                            {item.label.split('\n').map((line,li) => (
                              <span key={li} style={{ display:'block' }}>{line}</span>
                            ))}
                          </div>
                          {outcomeActive(item) && (
                            <svg width="18" height="12" style={{ flexShrink:0 }}>
                              <line x1="0" y1="6" x2="11" y2="6" stroke="#B08050" strokeWidth="1.5"/>
                              <path d="M8 3 L13 6 L8 9" fill="none" stroke="#B08050" strokeWidth="1.5" strokeLinecap="round"/>
                            </svg>
                          )}
                        </div>
                      ) : isD ? (
                        /* Root driver — circle icon + label lines */
                        <div style={{ display:'flex', alignItems:'center', gap:8,
                          height:'100%', paddingRight:4 }}>
                          <div style={{ width:36, height:36, borderRadius:'50%', flexShrink:0,
                            background: dActive ? `${item.color}18` : 'var(--rpt-bg-2)',
                            border:`1.5px solid ${dActive ? item.color : 'var(--rpt-line)'}`,
                            display:'grid', placeItems:'center',
                            fontSize:14, color: dActive ? item.color : 'var(--rpt-ink-4)' }}>
                            {item.icon}
                          </div>
                          <div style={{ minWidth:0 }}>
                            {item.label.split('\n').map((line,li) => (
                              <div key={li} style={{ fontSize:10.5, fontWeight:700,
                                color: dActive ? 'var(--rpt-navy)' : 'var(--rpt-ink-4)',
                                textTransform:'uppercase', letterSpacing:'.05em',
                                lineHeight:1.2, fontFamily:'var(--rpt-fs)' }}>
                                {line}
                              </div>
                            ))}
                            <div style={{ fontSize:9, color:'var(--rpt-ink-4)', marginTop:2,
                              overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                              {item.v}
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* Pattern pill */
                        <div style={{ background:'var(--rpt-surface)',
                          border:'1px solid var(--rpt-line)',
                          borderLeft:`3px solid #B08050`,
                          borderRadius:7, boxShadow:'0 1px 3px rgba(26,40,65,.07)',
                          padding:'5px 8px', display:'flex', alignItems:'center',
                          justifyContent:'space-between', gap:5,
                          height:'100%', boxSizing:'border-box' }}>
                          <span style={{ fontSize:10.5, fontWeight:600, color:'var(--rpt-navy)',
                            overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                            fontFamily:'var(--rpt-fs)' }}>
                            {item.label}
                          </span>
                          <span style={{ fontSize:9, color:'var(--rpt-ink-4)',
                            fontFamily:'var(--rpt-fm)', whiteSpace:'nowrap',
                            overflow:'hidden', textOverflow:'ellipsis', maxWidth:70, flexShrink:0 }}>
                            {item.v}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Highlighted box around Root Drivers column */}
          <div style={{ position:'absolute',
            left:`${(2/NCOLS)*100}%`, width:`${100/NCOLS}%`,
            top:0, bottom:0,
            border:'1px solid var(--rpt-line-strong)',
            borderRadius:10,
            background:'rgba(244,235,207,0.22)',
            pointerEvents:'none' }}/>
        </div>

        {/* System stream legend */}
        <div style={{ display:'flex', gap:14, marginTop:14, paddingTop:12,
          borderTop:'1px solid var(--rpt-line-soft)',
          fontSize:11, color:'var(--rpt-ink-3)', flexWrap:'wrap', fontFamily:'var(--rpt-fs)' }}>
          <span style={{ textTransform:'uppercase', letterSpacing:'.1em',
            color:'var(--rpt-ink-4)', fontWeight:600 }}>System streams:</span>
          {[['Inflammation','#B0432C'],['Glucose Metabolism','#3A7A4C'],
            ['Cardiovascular','#8C2A2F'],['Thyroid','#4A3A8A'],['Other','#7A7466']
          ].map(([label,color]) => (
            <span key={label} style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
              <span style={{ width:14, height:2, background:color, borderRadius:1, display:'inline-block' }}/>
              {label}
            </span>
          ))}
        </div>
      </div>

      {/* Root driver deep-dive cards — 2-col grid */}
      <div style={{ fontSize:11,textTransform:'uppercase',letterSpacing:'.14em',
        fontWeight:700,fontFamily:'var(--rpt-fs)',marginBottom:10 }}>
        <span style={{ color:'var(--rpt-navy)' }}>Root Drivers</span>
        <span style={{ color:'var(--rpt-gold-deep)' }}> · Deep dive</span>
        <div style={{ fontSize:12,color:'var(--rpt-ink-4)',textTransform:'none',letterSpacing:0,
          fontWeight:400,fontFamily:'var(--rpt-ff)',fontStyle:'italic',marginTop:2 }}>
          Each driver explained · contributing biomarkers · downstream pathways
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:12, marginBottom:16 }}>
        {ALL_DRIVERS.map((d,i) => (
          <div key={i} style={{ background:'var(--rpt-surface)', borderRadius:13, padding:'15px 17px',
            border:`1px solid ${d.active ? 'var(--rpt-gold)' : 'var(--rpt-line)'}`,
            boxShadow: d.active ? '0 2px 12px rgba(176,137,44,.10)' : 'none',
            opacity: d.active ? 1 : 0.35 }}>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:7 }}>
              <div style={{ width:36,height:36,borderRadius:'50%',
                border:`1px solid ${d.active ? 'var(--rpt-gold)' : 'var(--rpt-line)'}`,
                background: d.active ? 'var(--rpt-gold-soft)' : 'var(--rpt-bg-2)',
                display:'grid',placeItems:'center',
                fontSize:15,color:'var(--rpt-gold-deep)',flexShrink:0 }}>
                {d.icon}
              </div>
              <div style={{ flex:1 }}>
                <div style={{ fontFamily:'var(--rpt-ff)',fontWeight:500,fontSize:16,
                  color:'var(--rpt-navy)',letterSpacing:'-.005em',lineHeight:1.15 }}>
                  {d.label.split('\n').map((line,li) => (
                    <span key={li}>{line}{li < d.label.split('\n').length-1 ? ' ' : ''}</span>
                  ))}
                </div>
                <div style={{ fontFamily:'var(--rpt-fm)',fontSize:10,color:'var(--rpt-ink-4)',marginTop:1 }}>{d.v}</div>
              </div>
              <span className={`rpt-badge ${d.active ? 'warn' : 'info'}`}>{d.active ? 'Active' : 'Inactive'}</span>
            </div>
            <p style={{ fontSize:12,lineHeight:1.55,color:'var(--rpt-ink-2)',margin:'0 0 9px' }}>{d.detail}</p>
            <div style={{ fontSize:10,color:'var(--rpt-ink-3)',textTransform:'uppercase',
              letterSpacing:'.1em',marginBottom:5,fontFamily:'var(--rpt-fs)' }}>
              Feeds downstream into
            </div>
            <div style={{ display:'flex',flexWrap:'wrap',gap:4 }}>
              {d.feeds.map((f,j) => (
                <span key={j} className="rpt-badge warn" style={{ fontSize:9.5 }}>→ {f}</span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Pattern summary footer */}
      {markers.filter(m=>m.status!=='good').length > 0 && (
        <div style={{ padding:'10px 14px', background:'var(--rpt-surface-2)',
          border:'1px solid var(--rpt-line)', borderRadius:9,
          fontSize:12.5, color:'var(--rpt-ink-3)', lineHeight:1.6 }}>
          <strong style={{ color:'var(--rpt-navy)' }}>Pattern summary: </strong>
          {outOfRange.length > 0 && <span><strong style={{ color:'var(--rpt-bad)' }}>{outOfRange.length} critical</strong>: {outOfRange.map(m=>m.name).join(', ')}. </span>}
          {borderline.length > 0 && <span><strong style={{ color:'var(--rpt-gold-deep)' }}>{borderline.length} borderline</strong>: {borderline.map(m=>m.name).join(', ')}. </span>}
          {triage.claudeRecommendation && <span>{triage.claudeRecommendation}</span>}
        </div>
      )}
    </div>
  );
}


// ── Tab 06 — Your Action Items (internal id: 'actions'; formerly "Action Plan" —
//    renamed so it reads distinctly from the Clinical Detail tab below and
//    from the separate patient-facing /patient/care-plan page, see
//    PatientCarePlanPage.jsx) ──
// Persistent: checkbox state is saved to backend on every toggle (debounced 800ms).
// Backward compat: if triageResult.actionPlanJson is null (pre-V6 record),
// falls back to building the plan live from triage fields — same as the old behaviour.

function ActionPlanTab({ triage, missing, patientId, recordId, navigatorId, patient, drawDate, readOnly = false }) {
  const saveTimerRef = useRef(null);

  // Resolve action plan items — prefer stored (post-V6), fall back to live build
  const actions = React.useMemo(() => {
    if (triage?.actionPlanJson) return deserializeActionPlan(triage.actionPlanJson);
    return buildActionPlan(triage, missing);
  }, [triage, missing]);

  // Checkbox state — initialised from stored backend state
  const [done, setDone] = useState(() => deserializeCheckedState(triage?.actionPlanCheckedJson));

  // Persist checkbox state to backend — debounced 800ms
  const persistState = useCallback((newState) => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      if (!patientId || !recordId) return;
      try {
        await healthRecordAPI.updateActionPlanChecks(patientId, recordId, JSON.stringify(newState));
      } catch (err) {
        // Non-blocking — navigator can keep working; state syncs on next open
        console.warn('[ActionPlanTab] Checkbox save failed:', err?.response?.data || err.message);
      }
    }, 800);
  }, [patientId, recordId]);

  const handleToggle = useCallback((itemId) => {
    if (readOnly) return; // Patient view: action plan is view-only, no navigator-checkbox writes
    setDone(prev => {
      const currentlyChecked = prev[itemId]?.checked || false;
      const newState = toggleCheckedState(prev, itemId, !currentlyChecked, navigatorId);
      persistState(newState);
      return newState;
    });
  }, [navigatorId, persistState, readOnly]);

  const groups = [
    { p:'P1', label:'Immediate', desc:'Act within 48 hours', cls:'p1', items: actions.filter(a=>a.priority==='P1') },
    { p:'P2', label:'Short-term', desc:'Within 2 weeks', cls:'p2', items: actions.filter(a=>a.priority==='P2') },
    { p:'P3', label:'Ongoing', desc:'Schedule and monitor', cls:'p3', items: actions.filter(a=>a.priority==='P3') },
  ].filter(g => g.items.length > 0);

  const checkedCount = Object.values(done).filter(v => v?.checked).length;

  // WhatsApp draft state
  const [showWaDraft, setShowWaDraft] = useState(false);
  const [waDraft, setWaDraft]         = useState('');
  const [waSending, setWaSending]     = useState(false);
  const [waSent, setWaSent]           = useState(false);

  const handleOpenWaDraft = useCallback(() => {
    const draft = buildWhatsAppDraft(patient, triage, actions, drawDate);
    setWaDraft(draft);
    setShowWaDraft(true);
  }, [patient, triage, actions, drawDate]);

  const handleSendWhatsApp = useCallback(async () => {
    setWaSending(true);
    const phone = patient?.phone || patient?.mobile || null;

    // 1. Send via WATI backend (session message — delivers in WhatsApp)
    if (phone) {
      try {
        await watiAPI.sendActionPlan(phone, patient?.firstName || 'Patient', waDraft);
        setWaSent(true);
        setTimeout(() => setWaSent(false), 3000);
      } catch (err) {
        // WATI send failed — still open WhatsApp Web as fallback
        console.warn('[WhatsApp] WATI send failed, falling back to wa.me:', err?.response?.data || err.message);
      }
    }

    // 2. Always open WhatsApp Web so navigator can confirm delivery
    openWhatsAppDraft(phone, waDraft);
    setWaSending(false);
  }, [patient, waDraft]);

  return (
    <div>
      <div className="rpt-sh" style={{ marginTop:0, marginBottom:14 }}>
        <div className="rpt-st">Your Action Items <span className="a">· {actions.length} steps</span></div>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div className="rpt-ss">{checkedCount} of {actions.length} completed</div>
          {!readOnly && (
            <button
              type="button"
              className="rpt-wa-btn"
              onClick={handleOpenWaDraft}
              title="Draft a WhatsApp message for this patient"
            >
              <span>💬</span> WhatsApp Draft
            </button>
          )}
        </div>
      </div>

      {/* WhatsApp draft modal — navigator-only, never rendered in readOnly (patient) mode */}
      {!readOnly && showWaDraft && (
        <div className="rpt-wa-overlay" onClick={() => setShowWaDraft(false)}>
          <div className="rpt-wa-modal" onClick={e => e.stopPropagation()}>
            <div className="rpt-wa-modal-header">
              <div className="rpt-wa-modal-title">💬 WhatsApp Draft</div>
              <div className="rpt-wa-modal-sub">
                Review and edit before sending. Opens WhatsApp — you send it.
              </div>
            </div>
            <textarea
              className="rpt-wa-textarea"
              value={waDraft}
              onChange={e => setWaDraft(e.target.value)}
              rows={16}
              spellCheck
            />
            <div className="rpt-wa-modal-footer">
              <button type="button" className="rpt-wa-cancel-btn" onClick={() => setShowWaDraft(false)}>
                Cancel
              </button>
              <button type="button" className="rpt-wa-send-btn"
                onClick={handleSendWhatsApp} disabled={waSending}>
                {waSending ? 'Sending…' : waSent ? '✓ Sent!' : 'Open in WhatsApp →'}
              </button>
            </div>
          </div>
        </div>
      )}

      {groups.map(g => (
        <div key={g.p} style={{ marginBottom:22 }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:10 }}>
            <span className={`rpt-pb ${g.cls}`}>{g.p}</span>
            <div>
              <div style={{ fontFamily:'var(--rpt-ff)', fontSize:17, color:'var(--rpt-navy)', fontWeight:500 }}>{g.label}</div>
              <div style={{ fontSize:10.5, color:'var(--rpt-ink-4)' }}>{g.desc}</div>
            </div>
          </div>
          {g.items.map(a => {
            const isChecked = done[a.id]?.checked || false;
            const checkedAt = done[a.id]?.checkedAt;
            return (
              <div key={a.id} className="rpt-action" style={{ opacity: isChecked ? .55 : 1, cursor: readOnly ? 'default' : 'pointer' }}
                   onClick={() => handleToggle(a.id)}>
                <div
                  role={readOnly ? undefined : 'checkbox'} aria-checked={readOnly ? undefined : isChecked} tabIndex={readOnly ? -1 : 0}
                  onKeyDown={e => !readOnly && e.key === ' ' && handleToggle(a.id)}
                  style={{ width:22, height:22, borderRadius:'50%', border:`1.5px solid ${isChecked ? 'var(--rpt-gold)' : 'var(--rpt-line-strong)'}`, background: isChecked ? 'var(--rpt-gold)' : 'var(--rpt-surface)', cursor: readOnly ? 'default' : 'pointer', display:'grid', placeItems:'center', marginTop:2, flexShrink:0 }}>
                  {isChecked && <span style={{ color:'#fff', fontSize:12, fontWeight:700 }}>✓</span>}
                </div>
                <div>
                  <div className="rpt-acat">{a.category}</div>
                  <div className="rpt-atitle" style={{ textDecoration: isChecked ? 'line-through' : 'none' }}>{a.title}</div>
                  <div className="rpt-abody">{a.body}</div>
                  {isChecked && checkedAt && (
                    <div style={{ fontSize:11, color:'var(--rpt-good)', marginTop:4, fontWeight:500 }}>
                      ✓ Completed {new Date(checkedAt).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })}
                    </div>
                  )}
                  <div className="rpt-chips">{(a.tags || []).map((t,i) => <span key={i} className="rpt-chip">{t}</span>)}</div>
                </div>
                <div className="rpt-awin">Window<strong>{a.window}</strong></div>
              </div>
            );
          })}
        </div>
      ))}
      <div style={{ background:'var(--rpt-surface-2)', border:'1px solid var(--rpt-line)', borderRadius:11, padding:'12px 16px', marginTop:8, fontSize:12.5, color:'var(--rpt-ink-3)', lineHeight:1.55 }}>
        <strong style={{ color:'var(--rpt-navy)' }}>Note:</strong> AI-generated checklist. Always review with a qualified clinician before acting on recommendations.
      </div>
    </div>
  );
}

// ── PDF Download — dedicated print window ─────────────────────────────────────
// window.print() on the main page prints the whole app (nav sidebar etc).
// Instead we open a blank window, inject the report HTML + styles, and print that.

// buildPrintHtml lives in src/utils/triageReportPrint.js and is imported above.
//
// It used to be duplicated here — the util's own header said the two copies
// were "copied verbatim ... keep both copies in sync, or take on the (real, but
// riskier) refactor". They did not stay in sync, and the cost showed up as an
// exported PDF missing whole tabs. One copy now, so a section added to the
// report reaches both the Download PDF button and the patient-chat download.

// ── Main Modal ────────────────────────────────────────────────────────────────

// ── Tab 07 — Clinical Detail (internal id: 'careplan'; formerly "Care Plan" —
//    renamed to stop colliding with the separate patient-facing "Care Plan"
//    page at /patient/care-plan, PatientCarePlanPage.jsx, which is a
//    different feature: navigator-assigned action items, not Layers 11-16) ──
// Sep 2026: this is the second Claude call's output (claudeRawResponse.
// layers_11_18) — intervention_plan (Layer 11), clinical_briefing (Layer 12),
// safety_flags (Layer 13). Generated on every triage since the L11-18 split
// (2 Jul 2026) but never read by anything until now — see the two prompt
// files (triage-system-prompt-l11-18-intervention-briefing-v1.0.txt,
// ...-safety-monitoring-v1.0.txt) for the exact schema each field comes from.
//
// doctor_urgency/south_asian_risk_context (clinical_briefing) and
// red_flags_present/red_flag_details (safety_flags) are Java-injected after
// Claude's call returns — see TriageService.computeDoctorUrgency()/
// computeRedFlags(). The red-flag check here is informational only: the
// acute-alert banner patients/navigators actually see (OverviewTab's
// rpt-acute) comes from a separate mechanism, AcuteAlertDetector.
const DOCTOR_URGENCY_LEVEL = { IMMEDIATE: 'high', THIS_WEEK: 'moderate', NONE: 'low' };
const PRIORITY_LEVEL       = { P1: 'high', P2: 'moderate', P3: 'low' };
const CHANNEL_LABEL        = { NAVIGATOR_WHATSAPP: 'Navigator WhatsApp', IN_APP: 'In-app message', NONE: 'None' };

function CarePlanTab({ triage }) {
  const claudeResult = parseJson(triage.claudeRawResponse);
  const l11 = claudeResult?.layers_11_18 || null;

  if (!l11 || (!l11.intervention_plan && !l11.clinical_briefing && !l11.safety_flags && !l11.monitoring_protocol && !l11.memory_integration && !l11.communication_protocol)) {
    return (
      <div className="rpt-panel" style={{ opacity: .85 }}>
        <div className="rpt-mrow">
          <div className="rpt-mn" style={{ color: 'var(--rpt-ink-4)' }}>No clinical detail generated for this report.</div>
          <div className="rpt-ref" style={{ gridColumn: '2 / -1' }}>
            This triage predates the Layer 11-18 enrichment call, or that call failed and the report kept its Layer 9/10 verdict unchanged.
          </div>
        </div>
      </div>
    );
  }

  const intervention = l11.intervention_plan || {};
  const briefing      = l11.clinical_briefing || {};
  const safety         = l11.safety_flags || {};
  const monitoring      = l11.monitoring_protocol || {};
  const memory           = l11.memory_integration || {};
  const actions            = Array.isArray(intervention.navigator_actions) ? intervention.navigator_actions : [];
  const contraindications  = Array.isArray(safety.contraindications_noted) ? safety.contraindications_noted : [];
  const redFlagDetails     = Array.isArray(safety.red_flag_details) ? safety.red_flag_details : [];
  const repeatBiomarkers   = Array.isArray(monitoring.repeat_biomarkers) ? monitoring.repeat_biomarkers : [];
  const wearableParams     = Array.isArray(monitoring.wearable_parameters) ? monitoring.wearable_parameters : [];
  const symptomTriggers    = Array.isArray(monitoring.symptom_log_triggers) ? monitoring.symptom_log_triggers : [];
  const hasMonitoring      = repeatBiomarkers.length > 0 || wearableParams.length > 0 || symptomTriggers.length > 0;
  const commProtocol      = l11.communication_protocol || {};

  return (
    <div>
      {/* Intervention Plan — Layer 11 */}
      <div className="rpt-sh">
        <div className="rpt-st">Navigator Actions <span className="a">· Layer 11</span></div>
        <div className="rpt-ss">
          {actions.length} action{actions.length === 1 ? '' : 's'}
          {intervention.follow_up_recommended_days != null &&
            ` · Follow up in ${intervention.follow_up_recommended_days} day${intervention.follow_up_recommended_days === 1 ? '' : 's'}`}
        </div>
      </div>
      <div className="rpt-panel" style={{ marginBottom: 18, opacity: actions.length ? 1 : .85 }}>
        {actions.length > 0 ? (
          actions.map((a, i) => (
            <div key={i} className="rpt-mrow">
              <div className="rpt-mn">{a.action || '—'}</div>
              <div className="rpt-mv" style={{ fontSize: 11 }}>{a.timeframe || '—'}</div>
              <div className="rpt-ref" style={{ gridColumn: '3 / -1' }}>{a.rationale || '—'}</div>
              <Badge level={PRIORITY_LEVEL[a.priority] || 'unknown'} label={a.priority || '—'} />
            </div>
          ))
        ) : (
          <div className="rpt-mrow">
            <div className="rpt-mn" style={{ color: 'var(--rpt-ink-4)' }}>No navigator actions recommended.</div>
          </div>
        )}
      </div>

      {/* Clinical Briefing — Layer 12 */}
      {(briefing.headline || briefing.key_concern) && (
        <div className="rpt-ai" style={{ marginBottom: 18 }}>
          <div className="rpt-ai-glyph">🩺</div>
          <div>
            <div className="rpt-ai-lbl">Clinical Briefing <span style={{ opacity: .6 }}>· Layer 12</span></div>
            {briefing.headline && <div className="rpt-ai-title">{briefing.headline}</div>}
            {briefing.key_concern && <div className="rpt-ai-body">{briefing.key_concern}</div>}
            {briefing.doctor_urgency && briefing.doctor_urgency !== 'NONE' && (
              <div style={{ marginTop: 8 }}>
                <Badge level={DOCTOR_URGENCY_LEVEL[briefing.doctor_urgency] || 'unknown'}
                       label={`Doctor review: ${String(briefing.doctor_urgency).replace('_', ' ')}`} />
              </div>
            )}
            {briefing.south_asian_risk_context && (
              <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--rpt-ink-3)' }}>{briefing.south_asian_risk_context}</div>
            )}
          </div>
        </div>
      )}

      {/* Safety Screening — Layer 13 */}
      <div className="rpt-sh">
        <div className="rpt-st">Safety Screening <span className="a">· Layer 13</span></div>
        <div className="rpt-ss">
          {safety.red_flags_present ? 'Red flags present' : 'No red flags'}
          {safety.medication_review_needed != null && ` · Medication review ${safety.medication_review_needed ? 'needed' : 'not needed'}`}
        </div>
      </div>
      <div className="rpt-panel" style={{ marginBottom: 18 }}>
        {safety.red_flags_present && redFlagDetails.length > 0 && (
          <div className="rpt-missing" style={{ marginBottom: contraindications.length ? 10 : 0 }}>
            <span>🚩</span>
            <div>
              <strong>Red flags (Layer 13's own check — informational; any acute-alert banner above comes from a separate mechanism):</strong>
              <div style={{ marginTop: 4 }}>{redFlagDetails.join('; ')}</div>
            </div>
          </div>
        )}
        {contraindications.length > 0 ? (
          contraindications.map((c, i) => (
            <div key={i} className="rpt-mrow">
              <div className="rpt-mn">{c}</div>
              <div className="rpt-ref" style={{ gridColumn: '2 / -1' }}>Contraindication</div>
            </div>
          ))
        ) : (
          <div className="rpt-mrow">
            <div className="rpt-mn" style={{ color: 'var(--rpt-ink-4)' }}>No contraindications noted.</div>
          </div>
        )}
      </div>

      {/* Memory Integration — Layer 14 */}
      {memory.continuity_note && (
        <div style={{ marginBottom: 18 }}>
          <div className="rpt-sh"><div className="rpt-st">Continuity <span className="a">· Layer 14</span></div></div>
          <div className="rpt-card" style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--rpt-ink-2)' }}>
            {memory.continuity_note}
          </div>
        </div>
      )}

      {/* Communication Protocol — Layer 15, step 1: routing decision only,
          not yet wired to an actual send. See TriageService.computeCommunicationProtocol(). */}
      {commProtocol.channel && (
        <div style={{ marginBottom: 18 }}>
          <div className="rpt-sh"><div className="rpt-st">Communication Protocol <span className="a">· Layer 15</span></div></div>
          <div className="rpt-card" style={{ fontSize: 11.5, color: 'var(--rpt-ink-4)' }}>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <span>Channel: <strong style={{ color: 'var(--rpt-ink-2)' }}>{CHANNEL_LABEL[commProtocol.channel] || commProtocol.channel}</strong></span>
              <span>Timing: <strong style={{ color: 'var(--rpt-ink-2)' }}>{commProtocol.send_immediately ? 'Immediate' : 'Queued'}</strong></span>
              {commProtocol.physician_notify && <span style={{ color: 'var(--rpt-warn)' }}>⚑ Physician notification recommended</span>}
            </div>
            <div style={{ marginTop: 6, fontStyle: 'italic' }}>Routing decision only — not yet wired to an automatic send.</div>
          </div>
        </div>
      )}

      {/* Monitoring Protocol — Layer 16 */}
      <div className="rpt-sh">
        <div className="rpt-st">Monitoring Protocol <span className="a">· Layer 16</span></div>
        <div className="rpt-ss">
          {monitoring.repeat_frequency_days != null
            ? `Repeat in ${monitoring.repeat_frequency_days} day${monitoring.repeat_frequency_days === 1 ? '' : 's'}`
            : null}
        </div>
      </div>
      <div className="rpt-panel" style={{ marginBottom: 18, opacity: hasMonitoring ? 1 : .85 }}>
        {repeatBiomarkers.length > 0 && (
          <div className="rpt-mrow">
            <div className="rpt-mn">Repeat biomarkers</div>
            <div className="rpt-ref" style={{ gridColumn: '2 / -1' }}>{repeatBiomarkers.join(', ')}</div>
          </div>
        )}
        {wearableParams.length > 0 && (
          <div className="rpt-mrow">
            <div className="rpt-mn">Wearable parameters</div>
            <div className="rpt-ref" style={{ gridColumn: '2 / -1' }}>{wearableParams.join(', ')}</div>
          </div>
        )}
        {symptomTriggers.length > 0 && (
          <div className="rpt-mrow">
            <div className="rpt-mn">Watch for</div>
            <div className="rpt-ref" style={{ gridColumn: '2 / -1' }}>{symptomTriggers.join(', ')}</div>
          </div>
        )}
        {!hasMonitoring && (
          <div className="rpt-mrow">
            <div className="rpt-mn" style={{ color: 'var(--rpt-ink-4)' }}>No monitoring protocol specified.</div>
          </div>
        )}
      </div>

      {intervention.patient_message_summary && (
        <div>
          <div className="rpt-sh"><div className="rpt-st">Patient Message</div></div>
          <div className="rpt-card" style={{ fontSize: 13.5, lineHeight: 1.65, color: 'var(--rpt-ink-2)' }}>
            {intervention.patient_message_summary}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Tab 07 — Lifestyle Recommendation ────────────────────────────────────────
// Displays the Layer 3 lifestyle recommendation generated async by
// LifestyleRecommendationService.java after each triage save.
//
// States:
//   1. Loading    — triage was just saved, async generation in progress
//   2. Available  — lifestyleRecommendation is populated
//   3. Unavailable — older record before Layer 3 was built (pre-Sprint 2)

// Sep 2026: lifestyle recommendations became 5-6 structured, individually
// doctor-reviewed points (LifestyleRecommendationItem) instead of one
// AI-written paragraph shown straight to the patient. This endpoint
// (healthRecordAPI.getTriageResult, shared by both the patient self-view and
// the navigator view — see TriageResultController) now only ever returns
// ACCEPTED points — a doctor reviews every point in the Doctor Portal's
// Lifestyle tab before it can appear here. triage.lifestyleRecommendation
// (the old paragraph) is left populated only on historical pre-migration
// rows, so it's kept as a read-only fallback rather than dropped outright.
//
// `audience` ('staff' default | 'patient') only changes copy, never data or
// polling — 'staff' is what TriageReportModal/DoctorTriageView already pass
// implicitly (by omitting the prop). 'patient' drops the "v5.7 Protocol"
// jargon badge and swaps the disclaimer: the default one reads "Navigator
// note: ... share with the patient during the call", which is instructions
// TO a navigator ABOUT the patient — showing that verbatim to the patient
// themselves (PatientLifestylePage) would read as a leaked internal note.
function LifestyleTab({ triage, patientId, recordId, audience = 'staff', onLoaded }) {
  const isPatient = audience === 'patient';
  const [liveItems, setLiveItems]   = useState(triage?.lifestyleItems || []);
  const [liveLegacy, setLiveLegacy] = useState(triage?.lifestyleRecommendation || null);
  const [liveGenAt, setLiveGenAt]   = useState(triage?.lifestyleGeneratedAt || null);
  const pollRef                     = useRef(null);
  const attemptsRef                 = useRef(0);
  const MAX_ATTEMPTS                = 12; // 12 × 10s = 2 minutes max polling

  const hasItems  = liveItems && liveItems.length > 0;
  const hasLegacy = !hasItems && liveLegacy && liveLegacy.trim().length > 0;

  // Auto-poll every 10s while nothing has reached this view yet — generation
  // finishes ~65s after triage save, but a point can also sit PENDING_REVIEW
  // (invisible here) until a doctor accepts it, so this keeps polling for the
  // same 2-minute window as before rather than waiting on review indefinitely.
  useEffect(() => {
    if (hasItems || hasLegacy) return;
    if (!patientId || !recordId) return;

    pollRef.current = setInterval(async () => {
      attemptsRef.current += 1;
      if (attemptsRef.current > MAX_ATTEMPTS) {
        clearInterval(pollRef.current);
        return;
      }
      try {
        const res = await healthRecordAPI.getTriageResult(patientId, recordId);
        const items  = res?.data?.lifestyleItems;
        const legacy = res?.data?.lifestyleRecommendation;
        if ((items && items.length > 0) || (legacy && legacy.trim().length > 0)) {
          setLiveItems(items || []);
          setLiveLegacy(legacy || null);
          setLiveGenAt(res?.data?.lifestyleGeneratedAt || null);
          // Lets the report's Download PDF include what this tab just fetched.
          if (onLoaded) onLoaded({
            lifestyleItems: items || [],
            lifestyleRecommendation: legacy || null,
            lifestyleGeneratedAt: res?.data?.lifestyleGeneratedAt || null,
          });
          clearInterval(pollRef.current);
        }
      } catch {
        // Non-blocking — keep polling
      }
    }, 10_000); // poll every 10 seconds

    return () => clearInterval(pollRef.current);
  }, [patientId, recordId, hasItems, hasLegacy]); // eslint-disable-line react-hooks/exhaustive-deps

  const generatedAt = liveGenAt;

  if (!hasItems && !hasLegacy) {
    // Generation already finished (lifestyleGeneratedAt is set) but nothing
    // has been accepted yet — that's a doctor-review wait, not a generation
    // wait, and copy should say so rather than implying the AI is still working.
    if (generatedAt) {
      return (
        <div className="rpt-ls-empty" aria-live="polite">
          <div className="rpt-ls-empty-icon">🩺</div>
          <div className="rpt-ls-empty-title">Lifestyle Recommendations Under Review</div>
          <div className="rpt-ls-empty-body">
            Personalised lifestyle recommendations have been generated for this report.
            Your care team reviews each point before it appears here.
          </div>
        </div>
      );
    }
    return (
      <div className="rpt-ls-empty" aria-live="polite" aria-busy="true">
        <div className="rpt-ls-empty-icon">🌱</div>
        <div className="rpt-ls-empty-title">Lifestyle Recommendation Generating…</div>
        <div className="rpt-ls-empty-body">
          The personalised lifestyle plan is being prepared by the AI engine.
          This typically takes 90 seconds after a new triage is saved.
          This tab will update automatically — no need to reopen the report.
        </div>
        <div className="rpt-ls-empty-note">
          {attemptsRef.current > 0 && `Checking for update… (attempt ${attemptsRef.current}/${MAX_ATTEMPTS})`}
        </div>
      </div>
    );
  }

  return (
    <div className="rpt-ls-root" aria-live="polite" aria-atomic="false">
      <div className="rpt-sh" style={{ marginTop:0, marginBottom:18 }}>
        <div className="rpt-st">
          Lifestyle Recommendations
          <span className="a"> · Personalised</span>
        </div>
        {generatedAt && (
          <div className="rpt-ss">
            Generated {new Date(generatedAt).toLocaleDateString('en-IN', {
              day: 'numeric', month: 'short', year: 'numeric',
            })}
          </div>
        )}
      </div>

      {/* Uses the shared .badge system (index.css) rather than the private
          rpt-ls-* pills, matching the AI/Doctor source badges Care Plan
          already shows (PatientCarePlanPage.jsx's AUTHOR_CONFIG). Every
          point reaching this view has already been through doctor review
          (see the file-level comment above) when hasItems is true. */}
      <div className="rpt-ls-badge-row">
        <span
          className="badge badge-purple"
          title={hasItems
            ? 'AI-generated, reviewed and approved by your doctor'
            : 'Generated automatically — not written by a doctor or navigator'}
        >
          {hasItems ? '🤖 AI Generated · ✓ Doctor Reviewed' : '🤖 AI Generated'}
        </span>
        {!isPatient && <span className="rpt-ls-badge rpt-ls-badge--v57">v5.7 Protocol</span>}
      </div>

      {hasItems ? (
        <div className="rpt-ls-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {liveItems.map((item, i) => (
            <div key={item.id || i} className="field-group">
              <div className="field-label">
                {item.domain}{item.timeWindow ? ` · ${item.timeWindow}` : ''}
              </div>
              <p className="rpt-ls-para" style={{ margin: 0, fontWeight: 500 }}>{item.habitChange}</p>
              {item.rationale && (
                <p className="rpt-ls-para" style={{ margin: '4px 0 0', fontSize: 13, opacity: 0.85 }}>
                  {item.rationale}
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        // Legacy fallback — a pre-migration triage run only ever has the old
        // single paragraph, never structured items.
        <div className="rpt-ls-card">
          {liveLegacy.split(/\n\n+/).map(p => p.trim()).filter(Boolean).map((para, i) => (
            <p key={i} className="rpt-ls-para">{para}</p>
          ))}
        </div>
      )}

      <div className="rpt-ls-disclaimer">
        {isPatient ? (
          <>This plan is generated automatically from your recent blood test results and reviewed
          by your doctor before appearing here. It's a helpful starting point — always check with
          your care team before making a major change.</>
        ) : (
          <><strong>Navigator note:</strong> These recommendations are AI-generated based on blood marker
          results and the v5.7 Intervention Prioritization protocol, and reviewed by your doctor before
          appearing here. Share with the patient during the navigator call. Clinical escalation decisions
          remain with the supervising physician.</>
        )}
      </div>
    </div>
  );
}

export default function TriageReportModal({
  triageResult, healthRecord, patient, triageHistory: rawTriageHistory = [], onClose, readOnly: readOnlyProp = false,
  onReevaluated,
}) {
  const [tab, setTab] = useState('overview');
  // Earlier draws only — never the report being viewed or another row for the same draw day.
  const triageHistory = priorDraws(rawTriageHistory, triageResult, healthRecord?.drawDate || triageResult?.drawDate || triageResult?.createdAt);
  // Lifestyle points the Lifestyle tab fetched after the report opened (see LifestyleTab's onLoaded).
  const [lifestyleLive, setLifestyleLive] = useState(null);
  // Staff (navigator/doctor) can preview the report exactly as the patient sees
  // it. The patient login passes readOnly itself and gets no toggle. Everything
  // downstream keys off the derived `readOnly`, so the preview is the real
  // patient render, not a lookalike.
  const [viewAsPatient, setViewAsPatient] = useState(false);
  const readOnly = readOnlyProp || viewAsPatient;
  const switchView = (asPatient) => { setViewAsPatient(asPatient); setTab('overview'); };
  // Read navigatorId here at modal level — always mounted, always inside AuthProvider context.
  // Passed down as prop to ActionPlanTab so it doesn't need its own useAuth() call.
  const { user } = useAuth();
  const navigatorId = user?.id || null;

  // Separate from navigatorId above: this one feeds PatientConfoundsTab's
  // recordedByStaffId, a real UUID column, and navigator JWTs carry the
  // account's EMAIL as `sub`, not a UUID (see currentNavigator.js) — the
  // same gap PatientDetailPage.js already had to work around. Resolved only
  // in navigator mode; readOnly (patient) mode has no staff id to resolve.
  const [confoundStaffId, setConfoundStaffId] = useState(null);
  useEffect(() => {
    if (readOnly) return;
    resolveNavigatorId(user).then(setConfoundStaffId).catch(() => setConfoundStaffId(null));
  }, [user, readOnly]);

  useEffect(() => { injectCss(); }, []);

  useEffect(() => {
    const y = window.scrollY;
    document.body.style.overflow = 'hidden';
    document.body.style.position = 'fixed';
    document.body.style.top = `-${y}px`;
    document.body.style.width = '100%';
    return () => {
      document.body.style.overflow = '';
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
      window.scrollTo(0, y);
    };
  }, []);

  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const handleDownload = useCallback(() => {
    // Open a dedicated print window — never print the main app page
    const win = window.open('', '_blank', 'width=1000,height=700');
    if (!win) { alert('Pop-up blocked. Please allow pop-ups for this site and try again.'); return; }
    // The Lifestyle tab polls for points that arrive after the report opens;
    // fold in what it fetched so the PDF matches the screen.
    const printTriage = lifestyleLive ? { ...triageResult, ...lifestyleLive } : triageResult;
    const html = buildPrintHtml(reportId, patient, printTriage, markers, allMissing,
                                healthRecord, triageHistory, m3Evidence, readOnly);
    win.document.open();
    win.document.write(html);
    win.document.close();
    // Wait for fonts to load then print
    win.onload = () => { setTimeout(() => { win.focus(); win.print(); }, 800); };
  }, [triageResult, lifestyleLive, patient, healthRecord, readOnly]); // eslint-disable-line

  if (!triageResult) return null;

  const claudeResult = parseJson(triageResult.claudeRawResponse);
  const markers      = buildMarkers(claudeResult);
  // Model 3's evidence (V95). Shape differs from rfFeatureFlags: an object
  // with scored/unscored/systems rather than a flat array, because a marker
  // that could NOT count is as informative to a reviewer as one that did.
  const m3Evidence   = parseModel3Evidence(triageResult.deterministicFeatureFlags, triageResult.claudeRawResponse);
  const missingC     = parseList(triageResult.claudeMissingMarkers);
  const missingRf    = parseList(triageResult.rfMissingKeys);
  // Deduplicate missing markers case-insensitively (e.g. "Troponin I" and "troponin" are the same)
  const _seen = new Set();
  const allMissing = [...missingC, ...missingRf].filter(m => {
    const key = m.toLowerCase().trim();
    if (_seen.has(key)) return false;
    _seen.add(key);
    return true;
  });

  const level  = rl(triageResult.deterministicRiskLevel);
  const initials = `${patient?.firstName?.[0]||''}${patient?.lastName?.[0]||''}`.toUpperCase();
  const fullName = `${patient?.firstName||''} ${patient?.lastName||''}`.trim() || 'Patient';
  const reportId = `PRV-${String(patient?.id||'').slice(0,8).toUpperCase()}-${new Date(triageResult.createdAt||Date.now()).toISOString().slice(0,10).replace(/-/g,'')}`;

  // Clinical Detail (Layer 11 "Navigator Actions" — internal escalation
  // directives written for a navigator/physician to act on, e.g. "Flag for
  // same-day physician review") is Nav/Doctor/Admin only, same as Claude
  // Model-Scored Markers, Disease Risk, Convergence and Confounds — all five
  // are internal clinical-detail views, not something a patient (or a
  // subscriber, who never reaches this modal at all today — their portal
  // only shows the compact TriageBody summary in
  // SubscriberBeneficiaryDetailPage.jsx) should see. readOnly is set
  // exclusively by PatientTriageResultPage, so gating on it here covers both
  // audiences without touching the navigator/doctor tab set at all.
  const ALL_TABS = readOnly
    ? [
        { id:'overview',      n:'01', label:'Overview' },
        { id:'deterministic', n:'02', label:'Markers' },
        { id:'trajectory',    n:'03', label:'Trajectory' },
        { id:'actions',       n:'04', label:'Your Action Items' },
        { id:'lifestyle',     n:'05', label:'Lifestyle' },
      ]
    : [
        { id:'overview',      n:'01', label:'Overview' },
        { id:'deterministic', n:'02', label:'Markers' },
        { id:'risk',          n:'03', label:'Disease Risk' },
        { id:'trajectory',    n:'04', label:'Trajectory' },
        { id:'convergence',   n:'05', label:'Convergence' },
        { id:'actions',       n:'06', label:'Your Action Items' },
        { id:'careplan',      n:'07', label:'Clinical Detail' },
        { id:'lifestyle',     n:'08', label:'Lifestyle' },
        { id:'confounds',     n:'09', label:'Confounds' },
      ];
  // The Trajectory tab compares this draw with earlier ones; with no earlier
  // draw there is nothing to show, so it is hidden for every audience. The
  // remaining tabs are renumbered so the strip never skips a number.
  const hasPriorDraws = Array.isArray(triageHistory) && triageHistory.length > 0;
  const TABS = ALL_TABS
    .filter(t => t.id !== 'trajectory' || hasPriorDraws)
    .map((t, idx) => ({ ...t, n: String(idx + 1).padStart(2, '0') }));

  const modal = (
    <div className="rpt-overlay">
      <div className="rpt-shell">

        {/* Chrome */}
        <div className="rpt-chrome">
          <div className="rpt-brand">
            <div className="rpt-brand-mark">P</div>
            <div>
              <div className="rpt-brand-name">Previu</div>
              <div className="rpt-brand-sub">Health Intelligence Report</div>
            </div>
          </div>
          <div className="rpt-chrome-meta">
            <span>Draw date <strong>{fmtDate(healthRecord?.drawDate)}</strong></span>
            <div className="rpt-chrome-sep" />
            <span>Generated <strong>{fmtLong(triageResult.createdAt)}</strong></span>
          </div>
          <div className="rpt-chrome-actions">
            {!readOnlyProp && (
              <div role="group" aria-label="Report view" style={{ display:'inline-flex', gap:4, marginRight:6 }}>
                <button type="button" className={`rpt-btn ${viewAsPatient ? '' : 'primary'}`} aria-pressed={!viewAsPatient} onClick={() => switchView(false)}>Staff view</button>
                <button type="button" className={`rpt-btn ${viewAsPatient ? 'primary' : ''}`} aria-pressed={viewAsPatient} onClick={() => switchView(true)}>Patient view</button>
              </div>
            )}
            <button type="button" className="rpt-btn primary" onClick={handleDownload}>⬇ Download PDF</button>
            <button type="button" className="rpt-btn ghost" onClick={onClose} title="Close (Esc)">✕</button>
          </div>
        </div>

        {/* Scrollable content */}
        <div className="rpt-content">

          {/* Patient header */}
          <div className="rpt-ph">
            <div className="rpt-ph-left">
              <div className="rpt-avatar">{initials}</div>
              <div>
                <div className="rpt-pname">{fullName}</div>
                <div className="rpt-pmeta">
                  {patient?.age && <span>{patient.age}y</span>}
                  {patient?.age && <span className="rpt-dot" />}
                  {patient?.gender && <span>{patient.gender}</span>}
                  {patient?.bloodType && <><span className="rpt-dot" /><span>Blood {patient.bloodType}</span></>}
                  <span className="rpt-dot" />
                  <span>{/thyrocare/i.test(healthRecord?.labName || '') ? 'Lab Report' : (healthRecord?.labName || 'Lab Report')}</span>
                </div>
              </div>
            </div>
            <RiskSummary triage={triageResult} markers={markers} showScore={!readOnly} />
          </div>

          {/* Tabs */}
          <div className="rpt-tabs">
            {TABS.map(t => (
              <button type="button" key={t.id} className={`rpt-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                <span className="rpt-tab-n">{t.n}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* Tab panels */}
          <div className="rpt-tab-panel">
            {tab === 'overview'    && <OverviewTab    triage={triageResult} markers={markers} missing={allMissing} m3={m3Evidence} readOnly={readOnly} />}
            {tab === 'deterministic' && <DeterministicMarkersTab m3={m3Evidence} triage={triageResult} readOnly={readOnly} />}
            {tab === 'risk' && !readOnly && <RiskErrorBoundary><RiskTab triage={triageResult} markers={markers} /></RiskErrorBoundary>}
            {tab === 'trajectory'  && <TrajectoryTab  triage={triageResult} markers={markers} history={triageHistory} healthRecord={healthRecord} patient={patient} readOnly={readOnly} />}
            {tab === 'convergence' && !readOnly && <ConvergenceTab triage={triageResult} markers={markers} />}
            {tab === 'actions'     && <ActionPlanTab  triage={triageResult} missing={allMissing} patientId={patient?.id} recordId={healthRecord?.id} navigatorId={navigatorId} patient={patient} drawDate={healthRecord?.drawDate} readOnly={readOnly} />}
            {tab === 'careplan' && !readOnly && <CarePlanTab triage={triageResult} />}
            {tab === 'lifestyle'   && <LifestyleTab   triage={triageResult} patientId={patient?.id} recordId={healthRecord?.id} audience={readOnly ? 'patient' : 'staff'} onLoaded={setLifestyleLive} />}
            {tab === 'confounds' && !readOnly && (
              <PatientConfoundsTab
                patient={patient}
                currentUserId={confoundStaffId}
                source="NAVIGATOR"
                report={{ id: triageResult.id, drawDate: healthRecord?.drawDate }}
                onReevaluated={onReevaluated}
              />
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


// ── Named exports for doctor portal inline rendering ─────────────────────────
// These allow DoctorTriageView to render tab content directly without the
// portal overlay. Each export is the raw tab component — no modal chrome.
export {
  OverviewTab,
  DeterministicMarkersTab,
  RiskTab,
  TrajectoryTab,
  ConvergenceTab,
  ActionPlanTab,
  CarePlanTab,
  LifestyleTab,
  Badge,
  ScoreBar,
  BmCard,
  injectCss,
  buildMarkers,
  buildPrintHtml,
  parseJson,
  parseList,
  parseModel3Evidence,
  rl,
  riskColor,
  fmtDate,
  fmtLong,
};





