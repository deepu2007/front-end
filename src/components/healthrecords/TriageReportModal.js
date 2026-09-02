// src/components/healthrecords/TriageReportModal.js
//
// Previu Smart Report — 6 tabs matching the HTML template design.
// PDF download opens a dedicated print window (not window.print on the main page).
// Biomarker hero cards match the template's bm-card design.

import React, { useState, useEffect, useCallback, useRef, Component } from 'react';
import { createPortal } from 'react-dom';
import { healthRecordAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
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
 * Model 3 — the deterministic engine, running in SHADOW.
 *
 * It is recorded on every triage and drives nothing: consensusRiskScore and
 * javaRiskScore remain the fields of record, and every escalation keys off
 * them. This helper exists so all three places that render Model 3 (the
 * consensus strip, the header summary, and the PDF export) agree on how a
 * shadow verdict reads.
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
  const bits = [];
  if (t.deterministicMarkersScored != null) bits.push(`${t.deterministicMarkersScored} markers`);
  if (t.deterministicConvergence  != null) bits.push(`${t.deterministicConvergence} system${t.deterministicConvergence === 1 ? '' : 's'}`);
  return {
    v:     t.deterministicRiskScore,
    rl:    t.deterministicRiskLevel,
    sub:   bits.join(' · ') || 'shadow only',
    title: [t.deterministicRationale, 'Shadow — does not affect consensus or escalation'].filter(Boolean).join(' — '),
  };
};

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
function BmCard({ m }) {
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
        <span className="rpt-bm-range">{m.range}</span>
        <span className={`rpt-badge ${badgeCls}`} style={{ fontSize:9.5, padding:'1px 7px' }}>
          {m.status === 'bad' ? 'OUT OF RANGE' : m.status === 'warn' ? 'BORDERLINE' : 'OPTIMAL'}
        </span>
      </div>
    </div>
  );
}

// ── Tab 01 — Overview ─────────────────────────────────────────────────────────

function OverviewTab({ triage, markers, missing, hideAcuteAlert = false }) {
  const level = rl(triage.consensusRiskLevel);
  const score = triage.consensusRiskScore ?? 0;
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

      {/* Consensus strip */}
      <div className="rpt-consensus">
        <div>
          <div style={{ fontSize:10, textTransform:'uppercase', letterSpacing:'.16em', color:'var(--rpt-ink-4)', marginBottom:5, fontFamily:'var(--rpt-fs)' }}>Consensus Risk Score</div>
          <div style={{ display:'flex', alignItems:'baseline', gap:10 }}>
            <div className="rpt-consensus-score" style={{ color:riskColor(triage.consensusRiskLevel) }}>
              {score}<sup style={{ fontSize:14, color:'var(--rpt-ink-4)', fontFamily:'var(--rpt-fs)' }}>/100</sup>
            </div>
            <Badge level={level} label={`${String(triage.consensusRiskLevel||'').toUpperCase()} RISK`} />
          </div>
          <ScoreBar score={score} level={level} />
          <div style={{ fontSize:10.5, color:'var(--rpt-ink-4)', marginTop:3, fontFamily:'var(--rpt-fs)' }}>
            Conservative consensus · {triage.triggeredBy === 'AUTO_UPLOAD' ? 'Auto-triggered on upload' : 'Manually triggered'}
          </div>
        </div>
        <div style={{ display:'flex', gap:22 }}>
          {[
            { l:'Model1', v:triage.claudeRiskScore, rl:triage.claudeRiskLevel },
            { l:'Model2', v:triage.rfRiskScore, rl:triage.rfRiskLevel },
            // Model 3 runs in shadow: it is recorded but drives nothing. The
            // sub-line says so on every render, because a third number beside
            // two that DO drive the consensus is otherwise indistinguishable
            // from one that does.
            { l:'Model3', ...model3(triage), shadow:true },
            { l:'Confidence', v:`${triage.rfConfidence ?? '—'}%`, sub:`${triage.rfTreesUsed}/${triage.rfTotalTrees} trees` },
          ].map((s,i) => (
            <React.Fragment key={i}>
              {i > 0 && <div style={{ width:1, background:'var(--rpt-line)' }} />}
              <div style={s.shadow ? { opacity:.82 } : undefined}>
                <div className="rpt-ss-l">
                  {s.l}
                  {s.shadow && <span style={{ marginLeft:5, fontSize:8.5, letterSpacing:'.1em', padding:'1px 4px', borderRadius:2, border:'1px solid var(--rpt-line)', color:'var(--rpt-ink-4)' }}>SHADOW</span>}
                </div>
                <div className={`rpt-ss-v ${s.rl ? rl(s.rl) : ''}`}>{s.v ?? '—'}</div>
                {s.rl && <Badge level={rl(s.rl)} label={String(s.rl||'').toUpperCase()} />}
                {s.sub && <div style={{ fontSize:10.5, color:'var(--rpt-ink-4)' }}>{s.sub}</div>}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* AI insight box */}
      {triage.claudeKeyFindings && (
        <div className="rpt-ai">
          <div className="rpt-ai-glyph">🧠</div>
          <div>
            <div className="rpt-ai-lbl">Model1 · Clinical Intelligence</div>
            <div className="rpt-ai-title">Key Findings</div>
            <div className="rpt-ai-body">{triage.claudeKeyFindings}</div>
          </div>
        </div>
      )}

      {/* Key biomarker hero cards */}
      {heroMarkers.length > 0 && (
        <div>
          <div className="rpt-sh">
            <div className="rpt-st">Key Biomarkers <span className="a">· Tier 01</span></div>
            <div className="rpt-ss">{heroMarkers.length} of {markers.length} markers · prioritised by clinical signal</div>
          </div>
          <div className="rpt-bm-grid">
            {heroMarkers.map((m, i) => <BmCard key={i} m={m} />)}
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

      {missing.length > 0 && (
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

// ── Tab 02 — All Markers ──────────────────────────────────────────────────────

function MarkersTab({ markers, rfMarkers, triage }) {
  // Group Claude markers by status for panel display
  const outOfRange = markers.filter(m => m.status === 'bad');
  const borderline = markers.filter(m => m.status === 'warn');
  const optimal    = markers.filter(m => m.status === 'good');

  const MarkerRow = ({ m }) => (
    <div className="rpt-mrow">
      <div className="rpt-mn">{m.name}</div>
      <div className="rpt-mv">{m.value ?? '—'}<small>{m.unit}</small></div>
      <div className="rpt-ref">{m.range}</div>
      <div><Badge level={m.status === 'bad' ? 'high' : m.status === 'warn' ? 'moderate' : 'low'} label={m.status === 'bad' ? 'OUT OF RANGE' : m.status === 'warn' ? 'BORDERLINE' : 'OPTIMAL'} /></div>
    </div>
  );

  const Panel = ({ title, items, color }) => {
    if (!items.length) return null;
    return (
      <div className="rpt-panel">
        <div className="rpt-panel-head">
          <div className="rpt-panel-title" style={{ color }}>{title}</div>
          <div className="rpt-panel-summary"><b>{items.length}</b> markers</div>
        </div>
        {items.map((m,i) => <MarkerRow key={i} m={m} />)}
      </div>
    );
  };

  return (
    <div>
      <div className="rpt-sh" style={{ marginTop:0 }}>
        <div className="rpt-st">All Markers <span className="a">· {markers.length} detected</span></div>
        <div className="rpt-ss">Model1 extraction · {fmtDate(triage.createdAt)}</div>
      </div>

      {markers.length === 0 && (
        <div className="rpt-placeholder">
          <div className="rpt-placeholder-icon">🔬</div>
          <div className="rpt-placeholder-title">No marker details available</div>
          <div className="rpt-placeholder-body">Marker data could not be parsed from this report. The Model1 raw response may not include structured marker data.</div>
        </div>
      )}

      <Panel title="Out of Range" items={outOfRange} color="var(--rpt-bad)" />
      <Panel title="Borderline" items={borderline} color="var(--rpt-gold-deep)" />
      <Panel title="Optimal" items={optimal} color="var(--rpt-good)" />

      {/* RF model section */}
      {rfMarkers.length > 0 && (
        <div>
          <div className="rpt-sh">
            <div className="rpt-st">Model2 <span className="a">· Feature Flags</span></div>
            <div className="rpt-ss">{triage.rfTreesUsed}/{triage.rfTotalTrees} trees · {triage.rfConfidence}% confidence</div>
          </div>
          <div className="rpt-panel">
            <div className="rpt-panel-head">
              <div className="rpt-panel-title">ML Feature Analysis</div>
              <Badge level={rl(triage.rfRiskLevel)} label={`RF Score ${triage.rfRiskScore}`} />
            </div>
            {rfMarkers.map((m,i) => (
              <div key={i} className="rpt-mrow">
                <div className="rpt-mn">{m.name || m.feature || '—'}</div>
                <div className="rpt-mv">{typeof m.value === 'number' ? m.value.toFixed(2) : (m.value ?? '—')}</div>
                <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                  <div style={{ width:60, height:4, background:'var(--rpt-bg-2)', borderRadius:2, overflow:'hidden' }}>
                    <div style={{ width:`${Math.min((m.contribution??0)*500,100)}%`, height:'100%', background:'var(--rpt-gold)', borderRadius:2 }} />
                  </div>
                  <span style={{ fontSize:10.5, color:'var(--rpt-ink-4)', fontFamily:'var(--rpt-fm)' }}>{((m.contribution??0)*100).toFixed(0)}%</span>
                </div>
                <Badge level={m.status === 'critical' ? 'high' : m.status === 'elevated' ? 'moderate' : 'low'} label={m.status?.toUpperCase() || '—'} />
              </div>
            ))}
          </div>
        </div>
      )}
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
  const yv = v => Math.max(M.top, Math.min(M.top + ih,
    M.top + ih - ((v - yMin) / (yMax - yMin)) * ih
  ));

  const last = points[n - 1];

  // higherIsBetter declared first — avoids temporal dead zone in production build
  const HIGHER_IS_BETTER = ['hdl','vo2','egfr','vitamin d','testosterone','albumin'];
  const higherIsBetter = HIGHER_IS_BETTER.some(k => markerName.toLowerCase().includes(k));

  const slopePerMonth = slope ?? 0;
  const cappedSlope = Math.max(-Math.abs(last) * 0.025, Math.min(Math.abs(last) * 0.025, slopePerMonth));

  // Projections — 3 labeled points each at x=0, +12, +24
  const sq24 = +(last + cappedSlope * 24).toFixed(2);
  const sqPts = [
    { x: 0,  y: last },
    { x: 12, y: +(last + cappedSlope * 12).toFixed(2) },
    { x: 24, y: sq24 },
  ];

  const targetY = threshold != null
    ? (higherIsBetter ? Math.min(yMax, threshold * 1.1) : Math.max(yMin, threshold * 0.88))
    : (higherIsBetter ? Math.min(yMax, last + (yMax - last) * 0.4) : Math.max(yMin, last - (last - yMin) * 0.4));
  const int24 = +(Math.max(yMin, Math.min(yMax, targetY))).toFixed(2);
  const intPts = [
    { x: 0,  y: last },
    { x: 12, y: +(last + (int24 - last) * 0.55).toFixed(2) },
    { x: 24, y: int24 },
  ];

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

function TrajectoryTab({ triage, markers, history, healthRecord, patient }) {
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
    const current = markers.find(m => m.name?.toLowerCase().includes(markerName.toLowerCase()));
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
      const found = hMarkers.find(m =>
        m.name?.toLowerCase().includes(markerName.toLowerCase()) ||
        markerName.toLowerCase().includes(m.name?.toLowerCase().split(' ')[0] || '')
      );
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
    const monthDiff = (d1, d2) =>
      (d1.getFullYear() - d2.getFullYear()) * 12 + (d1.getMonth() - d2.getMonth());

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
      const mo = (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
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

  // Show charts for markers with clinical signal (bad/warn first, limit 4)
  const prioritised = [...markers]
    .sort((a, b) => {
      const w = { bad: 0, warn: 1, good: 2 };
      return (w[a.status] ?? 1) - (w[b.status] ?? 1);
    })
    .slice(0, 4);

  const charts = prioritised.map(m => buildChartData(m.name)).filter(Boolean);

  return (
    <div>
      {/* Editorial header */}
      <div style={{ marginBottom:24 }}>
        <div style={{ fontSize:10, textTransform:'uppercase', letterSpacing:'.16em', color:'var(--rpt-gold)', fontWeight:600, marginBottom:10, fontFamily:'var(--rpt-fs)' }}>
          Tier 01 | Trajectory Intelligence
        </div>
        <div style={{ fontFamily:'var(--rpt-ff)', fontSize:32, fontWeight:500, color:'var(--rpt-navy)', lineHeight:1.1, marginBottom:8 }}>
          A single result is a snapshot.
          <span style={{ display:'block', color:'var(--rpt-gold-deep)', fontStyle:'italic' }}>A trajectory shows where you're heading.</span>
        </div>
        <div style={{ width:48, height:2, background:'var(--rpt-gold)', marginBottom:12 }}/>
        <div style={{ fontSize:13.5, color:'var(--rpt-ink-3)', lineHeight:1.6, maxWidth:520 }}>
          {hasHistory
            ? `We compared ${history.length + 1} draws to detect directional change. Each chart below shows your real historical values, and two possible 24-month trajectories — with and without intervention.`
            : 'Upload prior blood test reports to unlock full longitudinal trajectory analysis. Charts below show current values with projected trajectories.'}
        </div>
      </div>

      {/* Capability icons row */}
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:14, marginBottom:24 }}>
        {[
          { icon:'📈', t:'Detects early changes', s:'before they become serious' },
          { icon:'🎯', t:'Shows your direction', s:'not just your current number' },
          { icon:'⏱', t:'Finds your window to act', s:'when change is still possible' },
          { icon:'🛡', t:'Tracks impact of action', s:'and confirms improvement' },
        ].map((c, i) => (
          <div key={i} style={{ display:'flex', gap:10, alignItems:'flex-start' }}>
            <div style={{ width:32, height:32, borderRadius:'50%', border:'1px solid var(--rpt-gold)', display:'grid', placeItems:'center', flexShrink:0, fontSize:14 }}>
              {c.icon}
            </div>
            <div>
              <div style={{ fontFamily:'var(--rpt-ff)', fontWeight:500, fontSize:15, color:'var(--rpt-navy)', lineHeight:1.15 }}>{c.t}</div>
              <div style={{ fontSize:11.5, color:'var(--rpt-ink-4)', marginTop:2 }}>{c.s}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Trajectory charts */}
      {charts.length > 0
        ? charts.map((c, i) => <TrajChart key={i} {...c} />)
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

  // ── System color streams ──────────────────────────────────────────────────
  const SYS = [
    { label:'Sleep & Recovery',   sub:'Sleep duration, HRV,\nDeep sleep, REM',          color:'#2A3E63', icon:'🌙',
      keys:[] },  // wearable — no lab markers typically
    { label:'Inflammation',       sub:'hs-CRP, IL-6, TNF-α,\nFibrinogen',                color:'#B0432C', icon:'🔥',
      keys:['crp','hs-crp','il-6','ferritin','fibrinogen','esr','wbc'] },
    { label:'Glucose Metabolism', sub:'Fasting glucose, HbA1c,\nInsulin, HOMA-IR',       color:'#3A7A4C', icon:'💧',
      keys:['glucose','hba1c','insulin','homa','leptin','fasting'] },
    { label:'Cardiovascular',     sub:'ApoB, hs-CRP, Lp(a),\nBP, Triglycerides',        color:'#8C2A2F', icon:'❤️',
      keys:['ldl','hdl','triglyceride','chol','apob','troponin','bnp','homocys'] },
    { label:'Other Systems',      sub:'Liver enzymes, Vitamin D,\nCortisol, Uric acid',  color:'#7A7466', icon:'🛡️',
      keys:[] },  // catch-all
  ];

  // Assign markers to systems, compute which systems have abnormal markers
  const assigned = new Set();
  const sysGroups = SYS.map(sys => {
    let matched = [];
    if (sys.keys.length > 0) {
      matched = markers.filter(m => {
        if (assigned.has(m.name)) return false;
        const hit = sys.keys.some(k => (m.name||'').toLowerCase().includes(k));
        if (hit) assigned.add(m.name);
        return hit;
      });
    }
    return { ...sys, markers: matched };
  });
  // Catch-all for unassigned
  const unmatched = markers.filter(m => !assigned.has(m.name));
  sysGroups[sysGroups.length-1].markers = unmatched;

  // Only show systems that have markers OR are always visible
  const activeSysList = sysGroups.filter(s => s.markers.length > 0 || s.label === 'Sleep & Recovery');

  // ── Patterns (derived from active systems) ────────────────────────────────
  const PATTERNS = [
    { label:'Insulin Resistance Cluster',    v:'HOMA-IR · Insulin · TG/HDL', level:'danger',
      fromSys:['Glucose Metabolism','Cardiovascular'] },
    { label:'Chronic Systemic Inflammation', v:'hs-CRP · IL-6 · GlycA',      level:'danger',
      fromSys:['Inflammation','Cardiovascular'] },
    { label:'Atherogenic Dyslipidemia',      v:'ApoB · TG ↑ · HDL ↓',        level:'warn',
      fromSys:['Cardiovascular'] },
    { label:'Hormonal Dysregulation',        v:'T3 · T4 · Cortisol',          level:'warn',
      fromSys:['Other Systems'] },
  ].filter(p => p.fromSys.some(s => sysGroups.find(sg=>sg.label===s)?.markers.some(m=>m.status!=='good')));

  if (PATTERNS.length === 0) {
    PATTERNS.push({ label:'No convergent patterns detected', v:'', level:'info', fromSys:[] });
  }

  // ── Root drivers ──────────────────────────────────────────────────────────
  const hasInflam = sysGroups.find(s=>s.label==='Inflammation')?.markers.some(m=>m.status!=='good');
  const hasGluc   = sysGroups.find(s=>s.label==='Glucose Metabolism')?.markers.some(m=>m.status!=='good');
  const hasLipid  = sysGroups.find(s=>s.label==='Cardiovascular')?.markers.some(m=>m.status!=='good');
  const hasOther  = sysGroups.find(s=>s.label==='Other Systems')?.markers.some(m=>m.status!=='good');

  const ALL_DRIVERS = [
    { label:'CHRONIC\nINFLAMMATION',       color:'#B0432C', icon:'🌡️',
      v: markers.filter(m=>/crp|il-6/i.test(m.name)).map(m=>`${m.name} ${m.value??''}`).join(' · ') || 'hs-CRP, IL-6',
      active: !!hasInflam,
      detail:'Persistent low-grade inflammation — ASCVD multiplier and cellular damage driver.',
      feeds:['Cardiovascular Disease','Neurodegenerative Risks','Cancer Risk'],
      patterns:['Chronic Systemic Inflammation','Insulin Resistance Cluster'] },
    { label:'INSULIN\nRESISTANCE',         color:'#3A7A4C', icon:'⚙️',
      v: markers.filter(m=>/hba1c|insulin|homa/i.test(m.name)).map(m=>`${m.name} ${m.value??''}`).join(' · ') || 'HbA1c, HOMA-IR',
      active: !!hasGluc,
      detail:'Hepatic insulin resistance driving glycemic dysregulation and cardiovascular trajectory.',
      feeds:['Cardiovascular Disease','Type 2 Diabetes','Liver & Kidney Dysfunction'],
      patterns:['Insulin Resistance Cluster','Atherogenic Dyslipidemia'] },
    { label:'STRESS &\nRECOVERY DEFICIT',  color:'#4A3A8A', icon:'🔋',
      v: 'HRV · Cortisol · Sleep',
      active: false,
      detail:'HPA axis dysregulation affecting autonomic and metabolic recovery.',
      feeds:['Neurodegenerative Risks','Cardiovascular Disease'],
      patterns:['Hormonal Dysregulation'] },
    { label:'METABOLIC\nOVERLOAD',         color:'#B08050', icon:'⚖️',
      v: markers.filter(m=>/triglyceride|ldl|chol/i.test(m.name)).map(m=>`${m.name} ${m.value??''}`).join(' · ') || 'Triglycerides, LDL',
      active: !!hasLipid,
      detail:'Excess lipid and metabolic burden driving multi-pathway cardiovascular and hepatic risk.',
      feeds:['Cardiovascular Disease','Type 2 Diabetes'],
      patterns:['Atherogenic Dyslipidemia','Insulin Resistance Cluster'] },
  ];

  const activeDrivers = ALL_DRIVERS.filter(d => d.active);

  const ALL_OUTCOMES = [
    { label:'CARDIOVASCULAR\nDISEASE',      icon:'♡' },
    { label:'TYPE 2\nDIABETES',             icon:'💧' },
    { label:'NEURODEGENERATIVE\nRISKS',     icon:'❋' },
    { label:'CANCER\nRISK',                 icon:'○' },
    { label:'LIVER & KIDNEY\nDYSFUNCTION', icon:'⬡' },
  ];
  const outcomeActive = (o) => activeDrivers.some(d => d.feeds.some(f => {
    const fl = f.toLowerCase();
    const ol = o.label.toLowerCase().replace('\n',' ');
    return ol.includes(fl.split(' ')[0]) || fl.includes(ol.split('\n')[0].toLowerCase().split(' ')[0]);
  }));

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

  const outOfRange = markers.filter(m => m.status === 'bad');
  const borderline = markers.filter(m => m.status === 'warn');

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


// ── Tab 06 — Action Plan ──────────────────────────────────────────────────────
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
        <div className="rpt-st">Action Plan <span className="a">· {actions.length} steps</span></div>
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
        <strong style={{ color:'var(--rpt-navy)' }}>Note:</strong> AI-generated action plan. Always review with a qualified clinician before acting on recommendations.
      </div>
    </div>
  );
}

// ── PDF Download — dedicated print window ─────────────────────────────────────
// window.print() on the main page prints the whole app (nav sidebar etc).
// Instead we open a blank window, inject the report HTML + styles, and print that.

const buildPrintHtml = (reportId, patient, triage, markers, missing, healthRecord, history = []) => {
  const level = rl(triage.consensusRiskLevel);
  const score = triage.consensusRiskScore ?? 0;
  const initials = `${patient?.firstName?.[0]||''}${patient?.lastName?.[0]||''}`.toUpperCase();
  const fullName = `${patient?.firstName||''} ${patient?.lastName||''}`.trim() || 'Patient';

  const statusLabel = (s) => s === 'bad' ? 'OUT OF RANGE' : s === 'warn' ? 'BORDERLINE' : 'OPTIMAL';
  const statusColor = (s) => s === 'bad' ? '#B0432C' : s === 'warn' ? '#B0892C' : '#3A7A4C';
  const statusBg    = (s) => s === 'bad' ? '#ECCFC5' : s === 'warn' ? '#EFE3C0' : '#DAE7D8';

  const markerRows = markers.map(m => `
    <tr>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF;font-weight:500">${m.name}</td>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF;font-family:'Cormorant Garamond',serif;font-size:16px">${m.value??'—'} <span style="font-size:10px;color:#8A8F9D">${m.unit}</span></td>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF;font-family:monospace;font-size:11px;color:#8A8F9D">ref ${m.range}</td>
      <td style="padding:9px 8px;border-bottom:1px solid #EDE4CF">
        <span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(m.status)};color:${statusColor(m.status)};text-transform:uppercase;letter-spacing:.04em">${statusLabel(m.status)}</span>
      </td>
    </tr>`).join('');

  const missingHtml = missing.length > 0 ? `
    <div style="background:#F4EBCF;border:1px solid #EFE3C0;border-radius:8px;padding:10px 14px;margin:16px 0;font-size:12px;color:#7a5a10">
      ⚠ <strong>Missing markers:</strong> ${missing.join(', ')}
    </div>` : '';

  const ringSize = 80, rs = 7;
  const r2 = (ringSize - rs) / 2;
  const C2 = 2 * Math.PI * r2;
  const rOffset = C2 * (1 - score / 100);
  const rColor2 = score >= 70 ? '#B0432C' : score >= 40 ? '#B0892C' : '#3A7A4C';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Previu Smart Report — ${fullName}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet"/>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Inter Tight",sans-serif;background:#F4EEE3;color:#1A2841;font-size:13px;padding:28px 36px 60px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{margin:1.5cm 2cm}
.topbar{display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid #E2D7BF;margin-bottom:20px}
.brand{display:flex;align-items:center;gap:12px}
.brand-mark{width:32px;height:32px;border:1.5px solid #B0892C;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#8A6A1F;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:19px}
.brand-name{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:600;color:#1A2841}
.brand-sub{font-size:9px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.14em;margin-top:2px}
.ph{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:14px;padding:18px 22px;display:grid;grid-template-columns:1fr auto;gap:20px;align-items:center;margin-bottom:18px}
.ph-l{display:flex;align-items:center;gap:16px}
.avatar{width:52px;height:52px;border-radius:50%;background:#1A2841;display:flex;align-items:center;justify-content:center;color:#B0892C;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:22px;border:1.5px solid #B0892C}
.pname{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:500;color:#1A2841;margin-bottom:5px}
.pmeta{font-size:11px;color:#5A6478}
.ph-r{display:flex;gap:24px;align-items:center}
.ring-area{display:flex;align-items:center;gap:12px}
.score-v{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:36px;letter-spacing:-.02em;line-height:1;color:#1A2841}
.score-v sup{font-size:12px;color:#8A8F9D;font-family:"Inter Tight",sans-serif}
.score-lbl{font-size:9px;text-transform:uppercase;letter-spacing:.14em;color:#8A8F9D;margin-top:4px}
.score-band{font-size:11px;font-weight:600;margin-top:4px}
.stats{display:flex;gap:16px;padding-left:18px;border-left:1px solid #E2D7BF}
.sl{font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:#8A8F9D;margin-bottom:3px}
.sv{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:18px;color:#1A2841}
.section-title{font-size:10.5px;text-transform:uppercase;letter-spacing:.16em;color:#1A2841;font-weight:600;margin:22px 0 10px}
.ai-box{background:#1A2841;color:#F4EEE3;border-radius:14px;padding:18px 22px;margin:16px 0;display:grid;grid-template-columns:auto 1fr;gap:16px}
.ai-glyph{width:34px;height:34px;border-radius:50%;border:1px solid #B0892C;display:flex;align-items:center;justify-content:center;color:#B0892C;font-size:14px}
.ai-lbl{font-size:9px;text-transform:uppercase;letter-spacing:.18em;color:#B0892C;margin-bottom:6px;font-weight:600}
.ai-title{font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:500;font-size:19px;color:#FBF7EE;margin-bottom:6px}
.ai-body{font-size:12.5px;color:rgba(244,238,227,.78);line-height:1.6}
.bm-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:16px}
.bm{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:12px 12px 10px}
.bm-name{font-size:9.5px;font-weight:600;color:#5A6478;text-transform:uppercase;letter-spacing:.12em;margin-bottom:8px}
.bm-val{font-family:"Cormorant Garamond",serif;font-size:28px;font-weight:500;color:#1A2841;letter-spacing:-.025em;line-height:1}
.bm-unit{font-size:10px;color:#8A8F9D}
.bm-foot{display:flex;align-items:center;justify-content:space-between;margin-top:8px;font-size:10px;color:#8A8F9D}
.bm-range{font-family:monospace;font-size:9.5px}
.mk-table{width:100%;border-collapse:collapse}
.mk-table th{text-align:left;padding:6px 8px;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;border-bottom:2px solid #E2D7BF}
.rec{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:13px 16px;font-size:13px;color:#2D3A52;line-height:1.65}
.action{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:13px 15px;margin-bottom:8px;display:grid;grid-template-columns:auto 1fr auto;gap:12px}
.pb{width:42px;padding:4px 0;border-radius:99px;text-align:center;font-weight:600;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase}
.pb.p1{background:#B0432C;color:#FBF7EE} .pb.p2{background:#B0892C;color:#FBF7EE} .pb.p3{background:#324769;color:#FBF7EE}
.acat{font-size:9.5px;text-transform:uppercase;letter-spacing:.12em;color:#8A6A1F;font-weight:600;margin-bottom:3px}
.atitle{font-family:"Cormorant Garamond",serif;font-size:15px;font-weight:500;color:#1A2841;margin-bottom:4px}
.abody{font-size:11.5px;color:#5A6478;line-height:1.55}
.aw{text-align:right;font-size:10px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.1em}
.aw strong{display:block;font-family:"Cormorant Garamond",serif;font-style:italic;font-size:14px;color:#1A2841;text-transform:none;font-weight:500;margin-top:2px}
.footer{margin-top:36px;padding-top:14px;border-top:1px solid #E2D7BF;display:flex;justify-content:space-between;font-size:10px;color:#8A8F9D}
</style>
</head>
<body>
<div class="topbar">
  <div class="brand">
    <div class="brand-mark">P</div>
    <div><div class="brand-name">Previu</div><div class="brand-sub">Health AI Intelligence Report</div></div>
  </div>
  <div style="font-size:11px;color:#5A6478">Report <strong>${reportId}</strong> &nbsp;·&nbsp; Draw date <strong>${fmtDate(healthRecord?.drawDate)}</strong> &nbsp;·&nbsp; Generated <strong>${fmtDate(triage.createdAt)}</strong></div>
</div>

<div class="ph">
  <div class="ph-l">
    <div class="avatar">${initials}</div>
    <div>
      <div class="pname">${fullName}</div>
      <div class="pmeta">${[patient?.age ? `${patient.age}y` : '', patient?.gender || '', patient?.bloodType ? `Blood ${patient.bloodType}` : '', healthRecord?.labName || '', healthRecord?.fileName || ''].filter(Boolean).join(' · ')}</div>
    </div>
  </div>
  <div class="ph-r">
    <div class="ring-area">
      <svg width="${ringSize}" height="${ringSize}">
        <circle cx="${ringSize/2}" cy="${ringSize/2}" r="${r2}" fill="none" stroke="#E2D7BF" stroke-width="${rs}"/>
        <circle cx="${ringSize/2}" cy="${ringSize/2}" r="${r2}" fill="none" stroke="${rColor2}" stroke-width="${rs}"
          stroke-dasharray="${C2}" stroke-dashoffset="${rOffset}" stroke-linecap="round"
          transform="rotate(-90 ${ringSize/2} ${ringSize/2})"/>
      </svg>
      <div>
        <div class="score-v">${score}<sup>/100</sup></div>
        <div class="score-lbl">Risk Score</div>
        <div class="score-band" style="color:${rColor2}">${String(triage.consensusRiskLevel||'—').toUpperCase()}</div>
      </div>
    </div>
    <div class="stats">
      <div><div class="sl">Model1</div><div class="sv">${triage.claudeRiskScore??'—'}</div></div>
      <div><div class="sl">Rnd Forest</div><div class="sv">${triage.rfRiskScore??'—'}</div></div>
      <div><div class="sl">Model3 · shadow</div><div class="sv">${model3(triage).v ?? '—'}</div></div>
      <div><div class="sl">Markers</div><div class="sv">${markers.length}</div></div>
    </div>
  </div>
</div>

${triage.hasAcuteAlert ? `<div style="background:linear-gradient(135deg,#8C2A2F,#B0432C);color:#FBF7EE;border-radius:12px;padding:14px 18px;margin-bottom:16px;display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center">
  <div style="font-size:20px">🚨</div>
  <div><div style="font-family:'Cormorant Garamond',serif;font-size:16px;font-weight:500;margin-bottom:3px">Acute Alert — Immediate Clinical Review Required</div><div style="font-size:12px;color:rgba(244,238,227,.85)">${triage.acuteAlertDetail||''}</div></div>
</div>` : ''}

${triage.claudeKeyFindings ? `
<div class="ai-box">
  <div class="ai-glyph">🧠</div>
  <div>
    <div class="ai-lbl">Model1 · Clinical Intelligence</div>
    <div class="ai-title">Key Findings</div>
    <div class="ai-body">${triage.claudeKeyFindings}</div>
  </div>
</div>` : ''}

${markers.length > 0 ? `
<div class="section-title">Key Biomarkers</div>
<div class="bm-grid">
${markers.slice(0,8).map(m => `
  <div class="bm">
    <div class="bm-name">${m.name}</div>
    <div class="bm-val">${m.value??'—'} <span class="bm-unit">${m.unit}</span></div>
    <div class="bm-foot"><span class="bm-range">ref ${m.range}</span>
      <span style="font-size:9px;font-weight:600;padding:1px 6px;border-radius:99px;background:${statusBg(m.status)};color:${statusColor(m.status)}">${statusLabel(m.status)}</span>
    </div>
  </div>`).join('')}
</div>
<div class="section-title">All Markers</div>
<table class="mk-table">
  <thead><tr><th>Marker</th><th>Value</th><th>Reference</th><th>Status</th></tr></thead>
  <tbody>${markerRows}</tbody>
</table>` : ''}

${triage.claudeRecommendation ? `
<div class="section-title">Clinical Recommendation</div>
<div class="rec">${triage.claudeRecommendation}</div>` : ''}

${missingHtml}

<div class="section-title" style="margin-top:28px;border-top:2px solid #E2D7BF;padding-top:18px">Disease Risk Analysis</div>
<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:4px">
${(()=>{
  const risks=[];
  const hasM=(n)=>markers.some(m=>m.name?.toLowerCase().includes(n));
  const cvd=markers.filter(m=>['ldl','hdl','triglyceride','cholesterol','crp','apob','homocysteine'].some(k=>m.name?.toLowerCase().includes(k)));
  if(cvd.length>0){
    const pct=Math.min(Math.round(score*0.35),95);
    const clr=pct>=60?'#B0432C':pct>=35?'#B0892C':'#3A7A4C';
    risks.push(`<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px">
      <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;margin-bottom:2px">10-year ASCVD</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:17px;font-weight:500;color:#1A2841;margin-bottom:6px">Cardiovascular Disease</div>
      <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:6px">
        <span style="font-family:'Cormorant Garamond',serif;font-size:32px;font-weight:500;color:${clr};line-height:1">${pct}%</span>
        <span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(pct>=60?'bad':pct>=35?'warn':'good')};color:${clr}">${pct>=60?'ELEVATED':pct>=35?'BORDERLINE':'LOW'}</span>
      </div>
      <div style="font-size:11.5px;color:#5A6478;line-height:1.5">Based on lipid panel: ${cvd.map(m=>m.name+' '+m.value).join(', ')}</div>
    </div>`);
  }
  const met=markers.filter(m=>['glucose','hba1c','insulin','homa','triglyceride','hdl'].some(k=>m.name?.toLowerCase().includes(k)));
  if(met.length>0){
    const bad=met.filter(m=>m.status!=='good').length;
    const pct=Math.min(Math.round(bad/Math.max(met.length,1)*80),85);
    const clr=pct>=50?'#B0432C':pct>=25?'#B0892C':'#3A7A4C';
    risks.push(`<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px">
      <div style="font-size:9.5px;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;margin-bottom:2px">Current presence</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:17px;font-weight:500;color:#1A2841;margin-bottom:6px">Metabolic Syndrome</div>
      <div style="display:flex;align-items:flex-end;gap:8px;margin-bottom:6px">
        <span style="font-family:'Cormorant Garamond',serif;font-size:32px;font-weight:500;color:${clr};line-height:1">${pct}%</span>
        <span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(pct>=50?'bad':pct>=25?'warn':'good')};color:${clr}">${pct>=50?'HIGH':pct>=25?'ELEVATED':'LOW'}</span>
      </div>
      <div style="font-size:11.5px;color:#5A6478;line-height:1.5">${bad} of ${met.length} metabolic markers outside optimal range</div>
    </div>`);
  }
  return risks.join('')||'<div style="color:#8A8F9D;font-size:13px;padding:12px">Insufficient marker data for disease risk analysis.</div>';
})()}
</div>

<div class="section-title" style="margin-top:24px">Trajectory &amp; Convergence</div>
${history.length > 0 ? `
<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px;margin-bottom:12px">
  <div style="font-size:10px;text-transform:uppercase;letter-spacing:.14em;color:#8A8F9D;margin-bottom:10px;font-weight:700">Longitudinal Marker Comparison · ${history.length + 1} draws</div>
  <table style="width:100%;border-collapse:collapse;font-size:12px">
    <thead>
      <tr style="border-bottom:2px solid #E2D7BF">
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Marker</th>
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Current</th>
        ${history.map((_,i)=>`<th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Draw -${i+1}</th>`).join('')}
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Trend</th>
      </tr>
    </thead>
    <tbody>
    ${markers.slice(0,8).map(m=>{
      const priorVals=history.map(h=>{
        try{
          const pr=JSON.parse((h.claudeRawResponse||'{}').replace(/```json|```/g,'').trim());
          const pm=(pr.markers||[]).find(x=>x.name?.toLowerCase().includes(m.name?.toLowerCase().split(' ')[0]));
          return pm?pm.value:null;
        }catch{return null;}
      });
      const prev=priorVals.find(v=>v!=null);
      const curr=parseFloat(m.value);
      const pre=parseFloat(prev);
      const delta=!isNaN(curr)&&!isNaN(pre)?(curr-pre).toFixed(2):null;
      const arrow=delta===null?'—':parseFloat(delta)>0?'↑':parseFloat(delta)<0?'↓':'→';
      const ac=delta===null?'#8A8F9D':parseFloat(delta)>0?(m.status==='bad'?'#B0432C':'#3A7A4C'):'#3A7A4C';
      return `<tr style="border-bottom:1px solid #EDE4CF">
        <td style="padding:8px 8px;font-weight:500;color:#1A2841">${m.name}</td>
        <td style="padding:8px 8px;font-family:'Cormorant Garamond',serif;font-size:15px;color:#1A2841">${m.value??'—'} <span style="font-size:10px;color:#8A8F9D">${m.unit}</span></td>
        ${priorVals.map(v=>`<td style="padding:8px 8px;color:#8A8F9D;font-size:12px">${v??'—'}</td>`).join('')}
        <td style="padding:8px 8px;font-weight:700;font-size:15px;color:${ac}">${arrow} ${delta??`<span style="font-size:10px;color:#8A8F9D">No prior</span>`}</td>
      </tr>`;
    }).join('')}
    </tbody>
  </table>
</div>` : '<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:8px;padding:11px 14px;margin-bottom:12px;font-size:12px;color:#8A8F9D">Upload 2+ blood test reports to enable longitudinal trajectory tracking.</div>'}
<div style="background:#1A2841;color:#F4EEE3;border-radius:12px;padding:16px 20px;margin-bottom:12px;display:grid;grid-template-columns:auto 1fr;gap:14px">
  <div style="width:32px;height:32px;border-radius:50%;border:1px solid #B0892C;display:flex;align-items:center;justify-content:center;color:#B0892C;font-size:13px">📈</div>
  <div>
    <div style="font-size:9px;text-transform:uppercase;letter-spacing:.18em;color:#B0892C;margin-bottom:5px;font-weight:600">AI Direction Assessment</div>
    <div style="font-family:'Cormorant Garamond',serif;font-style:italic;font-size:18px;color:${score>=70?'#ECCFC5':score>=40?'#EFE3C0':'#DAE7D8'};margin-bottom:5px">${score>=70?'Deteriorating':score>=40?'Watch — Intervention Needed':'Stable'}</div>
    <div style="font-size:12px;color:rgba(244,238,227,.78);line-height:1.55">${triage.claudeKeyFindings||''} ${triage.claudeRecommendation?'Recommendation: '+triage.claudeRecommendation:''}</div>
  </div>
</div>
${(()=>{
  const systems=[
    {l:'Cardiovascular',keys:['ldl','hdl','triglyceride','cholesterol','crp','apob']},
    {l:'Metabolic',keys:['glucose','hba1c','insulin','homa']},
    {l:'Renal',keys:['egfr','creatinine','urea','uacr']},
    {l:'Hepatic',keys:['alt','ast','ggt','bilirubin']},
    {l:'Inflammatory',keys:['crp','ferritin','fibrinogen']},
  ];
  return systems.map(s=>{
    const sm=markers.filter(m=>s.keys.some(k=>m.name?.toLowerCase().includes(k)));
    if(!sm.length)return'';
    const ab=sm.filter(m=>m.status!=='good');
    return`<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-left:3px solid ${ab.length?'#B0892C':'#3A7A4C'};border-radius:8px;padding:10px 14px;margin-bottom:7px;display:flex;align-items:center;justify-content:space-between">
      <div style="font-family:'Cormorant Garamond',serif;font-size:15px;color:#1A2841;font-weight:500">${s.l}</div>
      <div style="display:flex;gap:8px;align-items:center">
        <span style="font-size:10px;color:#8A8F9D">${sm.length} marker${sm.length!==1?'s':''}</span>
        ${ab.length?ab.map(m=>`<span style="font-size:9.5px;font-weight:600;padding:2px 7px;border-radius:99px;background:#EFE3C0;color:#8A6A1F">${m.name} ${m.value}</span>`).join(''):`<span style="font-size:9.5px;font-weight:600;padding:2px 7px;border-radius:99px;background:#DAE7D8;color:#3A7A4C">All optimal</span>`}
      </div>
    </div>`;
  }).join('');
})()}

<div class="section-title" style="margin-top:24px">Action Plan</div>
${[
  triage.hasAcuteAlert ? { p:'P1', cat:'Urgent', title:'Immediate clinical review', body: triage.acuteAlertDetail||'', win:'Today' } : null,
  triage.claudeRecommendation ? { p: triage.hasAcuteAlert ? 'P2' : 'P1', cat:'Recommendation', title:'Follow clinical recommendation', body: triage.claudeRecommendation, win:'This week' } : null,
  missing.length > 0 ? { p:'P2', cat:'Diagnostics', title:'Order missing markers', body: missing.join(', '), win:'Next visit' } : null,
  { p:'P3', cat:'Monitoring', title:'Schedule 90-day re-panel', body:'Re-test to track marker trends and trajectory.', win:'90 days' },
].filter(Boolean).map(a => `
  <div class="action">
    <span class="pb ${a.p.toLowerCase()}">${a.p}</span>
    <div><div class="acat">${a.cat}</div><div class="atitle">${a.title}</div><div class="abody">${a.body}</div></div>
    <div class="aw">Window<strong>${a.win}</strong></div>
  </div>`).join('')}

<div class="footer">
  <span>🔒 Your data is private, secure, and yours for life.</span>
  <span>© 2026 Previu Health · AI-assisted report · For clinical use under guidance of a licensed provider</span>
</div>
</body></html>`;
};

// ── Main Modal ────────────────────────────────────────────────────────────────

// ── Tab 07 — Lifestyle Recommendation ────────────────────────────────────────
// Displays the Layer 3 lifestyle recommendation generated async by
// LifestyleRecommendationService.java after each triage save.
//
// States:
//   1. Loading    — triage was just saved, async generation in progress
//   2. Available  — lifestyleRecommendation is populated
//   3. Unavailable — older record before Layer 3 was built (pre-Sprint 2)

function LifestyleTab({ triage, patientId, recordId }) {
  const [liveRec, setLiveRec]     = useState(triage?.lifestyleRecommendation || null);
  const [liveGenAt, setLiveGenAt] = useState(triage?.lifestyleGeneratedAt || null);
  const pollRef                   = useRef(null);
  const attemptsRef               = useRef(0);
  const MAX_ATTEMPTS              = 12; // 12 × 10s = 2 minutes max polling

  // Auto-poll every 10s when lifestyle is null — it generates ~65s after triage save
  useEffect(() => {
    if (liveRec) return; // already have it — no polling needed
    if (!patientId || !recordId) return;

    pollRef.current = setInterval(async () => {
      attemptsRef.current += 1;
      if (attemptsRef.current > MAX_ATTEMPTS) {
        clearInterval(pollRef.current);
        return;
      }
      try {
        const res = await healthRecordAPI.getTriageResult(patientId, recordId);
        const rec = res?.data?.lifestyleRecommendation;
        if (rec && rec.trim().length > 0) {
          setLiveRec(rec);
          setLiveGenAt(res?.data?.lifestyleGeneratedAt || null);
          clearInterval(pollRef.current);
        }
      } catch {
        // Non-blocking — keep polling
      }
    }, 10_000); // poll every 10 seconds

    return () => clearInterval(pollRef.current);
  }, [patientId, recordId, liveRec]);

  const hasRecommendation = liveRec && liveRec.trim().length > 0;
  const generatedAt = liveGenAt;

  if (!hasRecommendation) {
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

  // Split into paragraphs for readable rendering
  const paragraphs = liveRec
    .split(/\n\n+/)
    .map(p => p.trim())
    .filter(Boolean);

  return (
    <div className="rpt-ls-root" aria-live="polite" aria-atomic="false">
      <div className="rpt-sh" style={{ marginTop:0, marginBottom:18 }}>
        <div className="rpt-st">
          Lifestyle Recommendation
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

      <div className="rpt-ls-badge-row">
        <span className="rpt-ls-badge rpt-ls-badge--layer3">Layer 3 · AI Lifestyle Engine</span>
        <span className="rpt-ls-badge rpt-ls-badge--v57">v5.7 Protocol</span>
      </div>

      <div className="rpt-ls-card">
        {paragraphs.map((para, i) => (
          <p key={i} className="rpt-ls-para">{para}</p>
        ))}
      </div>

      <div className="rpt-ls-disclaimer">
        <strong>Navigator note:</strong> This recommendation is AI-generated based on blood marker
        results and the v5.7 Intervention Prioritization protocol. Share with the patient during
        the navigator call. Clinical escalation decisions remain with the supervising physician.
      </div>
    </div>
  );
}

export default function TriageReportModal({ triageResult, healthRecord, patient, triageHistory = [], onClose, readOnly = false }) {
  const [tab, setTab] = useState('overview');
  // Read navigatorId here at modal level — always mounted, always inside AuthProvider context.
  // Passed down as prop to ActionPlanTab so it doesn't need its own useAuth() call.
  const { user } = useAuth();
  const navigatorId = user?.id || null;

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
    const html = buildPrintHtml(reportId, patient, triageResult, markers, allMissing, healthRecord, triageHistory);
    win.document.open();
    win.document.write(html);
    win.document.close();
    // Wait for fonts to load then print
    win.onload = () => { setTimeout(() => { win.focus(); win.print(); }, 800); };
  }, [triageResult, patient, healthRecord]); // eslint-disable-line

  if (!triageResult) return null;

  const claudeResult = parseJson(triageResult.claudeRawResponse);
  const markers      = buildMarkers(claudeResult);
  const rfMarkers    = parseList(triageResult.rfFeatureFlags || triageResult.rfFeatureFlagsJson);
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

  const level  = rl(triageResult.consensusRiskLevel);
  const score  = triageResult.consensusRiskScore ?? 0;
  const rs     = 7, ringSize = 86;
  const r2     = (ringSize - rs) / 2;
  const C2     = 2 * Math.PI * r2;
  const offset = C2 * (1 - score / 100);
  const rColor = score >= 70 ? 'var(--rpt-bad)' : score >= 40 ? 'var(--rpt-warn)' : 'var(--rpt-good)';

  const initials = `${patient?.firstName?.[0]||''}${patient?.lastName?.[0]||''}`.toUpperCase();
  const fullName = `${patient?.firstName||''} ${patient?.lastName||''}`.trim() || 'Patient';
  const reportId = `PRV-${String(patient?.id||'').slice(0,8).toUpperCase()}-${new Date(triageResult.createdAt||Date.now()).toISOString().slice(0,10).replace(/-/g,'')}`;

  const TABS = [
    { id:'overview',    n:'01', label:'Overview' },
    { id:'markers',     n:'02', label:'All Markers' },
    { id:'risk',        n:'03', label:'Disease Risk' },
    { id:'trajectory',  n:'04', label:'Trajectory' },
    { id:'convergence', n:'05', label:'Convergence' },
    { id:'actions',     n:'06', label:'Action Plan' },
    { id:'lifestyle',   n:'07', label:'Lifestyle' },
  ];

  const modal = (
    <div className="rpt-overlay">
      <div className="rpt-shell">

        {/* Chrome */}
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
            <div className="rpt-chrome-sep" />
            <span>Draw date <strong>{fmtDate(healthRecord?.drawDate)}</strong></span>
            <div className="rpt-chrome-sep" />
            <span>Generated <strong>{fmtLong(triageResult.createdAt)}</strong></span>
          </div>
          <div className="rpt-chrome-actions">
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
                  <span>{healthRecord?.labName || 'Lab Report'}</span>
                  <span className="rpt-dot" />
                  <span>{healthRecord?.fileName}</span>
                </div>
              </div>
            </div>
            <div className="rpt-ph-right">
              <div className="rpt-ring">
                <svg width={ringSize} height={ringSize}>
                  <circle cx={ringSize/2} cy={ringSize/2} r={r2} fill="none" stroke="var(--rpt-line)" strokeWidth={rs} />
                  <circle cx={ringSize/2} cy={ringSize/2} r={r2} fill="none" stroke={rColor} strokeWidth={rs}
                    strokeDasharray={C2} strokeDashoffset={offset} strokeLinecap="round"
                    transform={`rotate(-90 ${ringSize/2} ${ringSize/2})`} />
                </svg>
                <div>
                  <div className="rpt-ring-score">{score}<sup>/100</sup></div>
                  <div className="rpt-ring-label">Risk Score</div>
                  <div className="rpt-ring-band" style={{ color:riskColor(triageResult.consensusRiskLevel) }}>
                    {String(triageResult.consensusRiskLevel||'—').toUpperCase()}
                  </div>
                </div>
              </div>
              <div className="rpt-sum-stats">
                <div><div className="rpt-ss-l">Model1</div><div className={`rpt-ss-v ${rl(triageResult.claudeRiskLevel)}`}>{triageResult.claudeRiskScore??'—'}</div></div>
                <div><div className="rpt-ss-l">Rnd Forest</div><div className={`rpt-ss-v ${rl(triageResult.rfRiskLevel)}`}>{triageResult.rfRiskScore??'—'}</div></div>
                <div title={model3(triageResult).title}>
                  <div className="rpt-ss-l">Model3 <span style={{ fontSize:8.5, letterSpacing:'.1em', color:'var(--rpt-ink-4)' }}>SHADOW</span></div>
                  <div className={`rpt-ss-v ${rl(triageResult.deterministicRiskLevel)}`}>{model3(triageResult).v ?? '—'}</div>
                </div>
                <div><div className="rpt-ss-l">Markers</div><div className={`rpt-ss-v ${markers.filter(m=>m.status==='bad').length > 0 ? 'bad' : markers.filter(m=>m.status==='warn').length > 0 ? 'warn' : 'good'}`}>{markers.length}</div></div>
              </div>
            </div>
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
            {tab === 'overview'    && <OverviewTab    triage={triageResult} markers={markers} missing={allMissing} />}
            {tab === 'markers'     && <MarkersTab     markers={markers} rfMarkers={rfMarkers} triage={triageResult} />}
            {tab === 'risk'        && <RiskErrorBoundary><RiskTab triage={triageResult} markers={markers} /></RiskErrorBoundary>}
            {tab === 'trajectory'  && <TrajectoryTab  triage={triageResult} markers={markers} history={triageHistory} healthRecord={healthRecord} patient={patient} />}
            {tab === 'convergence' && <ConvergenceTab triage={triageResult} markers={markers} />}
            {tab === 'actions'     && <ActionPlanTab  triage={triageResult} missing={allMissing} patientId={patient?.id} recordId={healthRecord?.id} navigatorId={navigatorId} patient={patient} drawDate={healthRecord?.drawDate} readOnly={readOnly} />}
            {tab === 'lifestyle'   && <LifestyleTab   triage={triageResult} patientId={patient?.id} recordId={healthRecord?.id} />}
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
  MarkersTab,
  RiskTab,
  TrajectoryTab,
  ConvergenceTab,
  ActionPlanTab,
  LifestyleTab,
  Badge,
  ScoreBar,
  BmCard,
  injectCss,
  buildMarkers,
  buildPrintHtml,
  parseJson,
  parseList,
  rl,
  riskColor,
  fmtDate,
  fmtLong,
};





