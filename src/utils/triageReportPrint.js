// src/utils/triageReportPrint.js
//
// 15 Jul 2026: extracted for the new patient-chat "download my triage report"
// capability (get_triage_report tool). The existing "Download PDF" button in
// TriageReportModal.js is NOT a server-generated PDF — it's entirely
// client-side: build an HTML string, open a blank browser window, inject it,
// call the browser's native window.print(). There is no PDF file, no
// download URL, nothing a backend tool call can hand back as a link. So the
// chat flow has to trigger this exact same client-side mechanism itself.
//
// These functions are copied verbatim from TriageReportModal.js (not
// refactored out of it) — deliberately, to avoid any risk of changing
// behavior in the already-working, heavily-relied-on modal while adding a
// new caller. If you touch the report layout/logic, keep both copies in
// sync, or take on the (real, but riskier) refactor to have the modal import
// from here instead.
//
// KNOWN UX RISK: window.open() here is triggered from an async callback
// (chat tool_result arriving after an SSE stream), not a direct synchronous
// click handler — some browsers' popup blockers are more aggressive about
// blocking window.open() calls that aren't in the direct call stack of a
// user gesture. TriageReportModal's own handleDownload already defends
// against this (checks `if (!win)` and alerts the user) — downloadTriageReportPdf
// below does the same, returning a structured result so the chat can tell
// the patient explicitly to check their popup blocker rather than failing
// silently.

import {
  buildActionPlan,
  deserializeActionPlan,
  deserializeCheckedState,
  buildConvergence,
  buildMarkerChartData,
  buildTrajectoryProjection,
  buildYScale,
  matchesMarkerName,
  isHigherBetter,
  priorDraws,
  buildHeadingInfo,
  MIN_PROJECTION_GAP_MONTHS,
} from './triageUtils';
import { buildPatientPrintHtml } from './patientReportPrint';

// Section headings mirror the modal's tab strip, numbers included, so a reader
// holding the PDF and a reader looking at the screen are talking about the same
// thing. The export used to carry a different, shorter set of headings than the
// tabs it was exported from, which is how whole tabs went missing unnoticed.
const TAB_SECTIONS = [
  ['01', 'Overview'], ['02', 'Markers'],
  ['03', 'Disease Risk'], ['04', 'Trajectory'], ['05', 'Convergence'],
  ['06', 'Your Action Items'], ['07', 'Clinical Detail'], ['08', 'Lifestyle'],
];
const tabHead = (n, label, extra = '') => `
<div class="tab-head" style="${extra}">
  <span class="tab-num">${n}</span>
  <span class="tab-name">${label}</span>
</div>`;
// Passed as `extra` to tabHead() for the sections long enough to force
// their own fresh page — see the .tab-head CSS comment for why this isn't
// just a CSS rule on .tab-head itself.
const PAGE_BREAK = 'break-before:page;page-break-before:always';

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const rl = (level) => {
  if (!level) return 'unknown';
  const s = level.toString().toLowerCase();
  if (s === 'high') return 'high';
  if (s === 'moderate' || s === 'medium') return 'moderate';
  if (s === 'low') return 'low';
  return 'unknown';
};

const riskColor  = (l) => ({ high:'var(--rpt-bad)', moderate:'var(--rpt-warn)', low:'var(--rpt-good)', unknown:'var(--rpt-ink-4)' })[rl(l)] || 'var(--rpt-ink-4)';
const riskTint   = (l) => ({ high:'var(--rpt-bad-tint)', moderate:'var(--rpt-warn-tint)', low:'var(--rpt-good-tint)', unknown:'var(--rpt-bg-2)' })[rl(l)] || 'var(--rpt-bg-2)';
const statusCls  = (s) => s === 'bad' || s === 'critical' ? 'bad' : s === 'warn' || s === 'elevated' ? 'warn' : s === 'good' || s === 'normal' ? 'good' : 'info';

const fmtDate = (d) => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }); };
// Same short format as fmtDate so one report never mixes "15 Sept" and "15 September".
const fmtLong = (d) => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }); };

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

/** Why a marker could not be scored, in words a clinician reads rather than an enum. */
const M3_UNSCORED = {
  UNMAPPED_CODE:         'no canonical code',
  EXCLUDED_FROM_SCORING: 'excluded by rule',
  SEVERITY_UNRESOLVED:   'could not be classified',
};

/**
 * The trajectory SVG line chart, as a markup string — the PDF export used to
 * show only a numeric projections table here (Current/Velocity/Without
 * action/With intervention/Threshold), never the chart itself, so a reader
 * comparing the PDF to the on-screen report saw numbers where the screen
 * shows a picture. Same historical line + two projected paths + threshold
 * line + zone labelling + intervention-window callout as TrajChart in
 * TriageReportModal.js, same y-scale (buildYScale(), so a tight "without vs
 * with intervention" cluster stays readable here too), built from the
 * identical cd/pr inputs the table used — just rendered as an SVG string
 * instead of JSX. A faithful port of TrajChart's visual content, not a
 * pixel-for-pixel one (font sizes, spacing and a few label-collision rules
 * are simplified for a narrower, fixed-width print column).
 *
 * @param interventionDate  patient.interventionStartDate, or null/undefined.
 *        Same rule as TrajChart: null means no report has been drawn since
 *        the patient registered, so there is no measured trajectory to
 *        anchor an intervention window to — the window is then omitted
 *        entirely rather than drawn against a made-up date.
 */
export const buildTrajectoryChartSvg = (cd, pr, interventionDate) => {
  const W = 620, H = 300;
  const M = { top: 58, right: 150, bottom: 38, left: 50 };
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const d = pr.decimals;

  const xPts = cd.xPositions;
  const n = cd.points.length;
  const xMin = Math.min(...xPts, -2);
  const xMax = 24;
  const xv = (v) => M.left + ((v - xMin) / (xMax - xMin)) * iw;
  const yv = buildYScale({
    yMin: cd.yMin, yMax: cd.yMax, last: cd.last,
    sq24: pr.sq24, int24: pr.int24, threshold: cd.threshold,
    top: M.top, height: ih,
  });

  const pastPath = xPts.map((x, i) => `${i ? 'L' : 'M'}${xv(x).toFixed(1)} ${yv(cd.points[i]).toFixed(1)}`).join(' ');
  const buildLinePath = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${xv(p.x).toFixed(1)} ${yv(p.y).toFixed(1)}`).join(' ');
  const sqPath = buildLinePath(pr.sqPts);
  const intPath = buildLinePath(pr.intPts);

  const yTicks = Array.from({ length: 6 }, (_, i) => +(cd.yMin + (cd.yMax - cd.yMin) * i / 5).toFixed(2));

  const nowDate = cd.currentDrawDate instanceof Date ? cd.currentDrawDate : new Date(cd.currentDrawDate || Date.now());
  const oldestDate = cd.drawDates?.[0] instanceof Date ? cd.drawDates[0] : new Date(cd.drawDates?.[0] || nowDate);
  const futureYear = new Date(nowDate.getFullYear(), nowDate.getMonth() + 24, 1).getFullYear();
  const dateLabel = (dt) => dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const axisY = M.top + ih + 16;

  const ivDate = interventionDate
    ? (interventionDate instanceof Date ? interventionDate : new Date(interventionDate))
    : null;
  const hasIntervention = ivDate != null && !Number.isNaN(ivDate.getTime());
  const ivX = hasIntervention
    ? (ivDate.getFullYear() - nowDate.getFullYear()) * 12 + (ivDate.getMonth() - nowDate.getMonth())
    : 0;
  const ivXPixel = xv(ivX);

  const zoneEarlyX = Math.max(0, xv(0) - M.left);
  const zoneFutureX = xv(12);
  const zoneFutureW = Math.max(0, M.left + iw - zoneFutureX);
  const zoneIvX = hasIntervention ? xv(ivX) : 0;
  const zoneIvW = hasIntervention ? Math.max(0, xv(ivX + 12) - xv(ivX)) : 0;
  const showEarlyLabel = xv(0) > M.left + 45;

  const sq24X = xv(24), sq24Y = yv(pr.sq24), int24Y = yv(pr.int24);
  const overlap = Math.abs(sq24Y - int24Y) < 40;
  const sqLabelY  = overlap ? Math.min(sq24Y, int24Y) - 7 : sq24Y - 5;
  const intLabelY = overlap ? Math.max(sq24Y, int24Y) + 30 : int24Y - 5;
  const labelX = sq24X + 8;

  // When the marker is already heading the right way on its own, both projections
  // land on the same value: draw ONE path and label it as such rather than two
  // overlapping lines and a doubled number.
  const sameProjection = Math.abs(pr.sq24 - pr.int24) < 1e-6;
  const sqTitle = sameProjection ? 'With or without action' : 'Without intervention';
  const sqSubText = pr.sqIsBad ? 'Risk rises over time' : (sameProjection ? 'Already moving the right way' : 'Stays on current path');
  const intSubText = pr.int24 === cd.last ? 'Holds current level' : 'Moves toward target';

  return `
<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block;overflow:visible">
  <rect x="${M.left}" y="${M.top}" width="${zoneEarlyX.toFixed(1)}" height="${ih}" fill="#EEEAE0" opacity="0.5" rx="2"/>
  ${hasIntervention ? `<rect x="${zoneIvX.toFixed(1)}" y="${M.top}" width="${zoneIvW.toFixed(1)}" height="${ih}" fill="#EFE3C0" opacity="0.35" rx="2"/>` : ''}
  <rect x="${zoneFutureX.toFixed(1)}" y="${M.top}" width="${zoneFutureW.toFixed(1)}" height="${ih}" fill="#F5F1E8" opacity="0.4" rx="2"/>

  ${showEarlyLabel ? `
  <text x="${((M.left + xv(0)) / 2).toFixed(1)}" y="${M.top - 30}" text-anchor="middle" style="font-size:9.5px;letter-spacing:.08em;fill:#5A6478;font-weight:700">EARLY CHANGE</text>
  <text x="${((M.left + xv(0)) / 2).toFixed(1)}" y="${M.top - 18}" text-anchor="middle" style="font-size:9px;fill:#6B7280">Subtle shifts begin</text>` : ''}
  ${hasIntervention ? `
  <text x="${((zoneIvX + zoneIvX + zoneIvW) / 2).toFixed(1)}" y="${M.top - 30}" text-anchor="middle" style="font-size:9.5px;letter-spacing:.08em;fill:#8A6A1F;font-weight:700">INTERVENTION WINDOW</text>
  <text x="${((zoneIvX + zoneIvX + zoneIvW) / 2).toFixed(1)}" y="${M.top - 18}" text-anchor="middle" style="font-size:9px;fill:#B0892C">Best time to act</text>` : ''}
  <text x="${((zoneFutureX + M.left + iw) / 2).toFixed(1)}" y="${M.top - 30}" text-anchor="middle" style="font-size:9.5px;letter-spacing:.08em;fill:#5A6478;font-weight:700">FUTURE TRAJECTORY</text>
  <text x="${((zoneFutureX + M.left + iw) / 2).toFixed(1)}" y="${M.top - 18}" text-anchor="middle" style="font-size:9px;fill:#6B7280">Two possible paths</text>

  <text transform="translate(${M.left - 36}, ${(M.top + ih / 2).toFixed(1)}) rotate(-90)" text-anchor="middle" style="font-size:9px;fill:#5A6478;font-weight:600">${esc(cd.markerName)}${cd.unit ? esc(` (${cd.unit})`) : ''}</text>

  ${yTicks.map((v, i) => `
  <line x1="${M.left}" x2="${(M.left + iw).toFixed(1)}" y1="${yv(v).toFixed(1)}" y2="${yv(v).toFixed(1)}" stroke="#E2D7BF" stroke-width="${i === 0 ? 1.25 : 0.75}" stroke-dasharray="${i === 0 ? '' : '3 4'}"/>
  <text x="${M.left - 6}" y="${(yv(v) + 2.5).toFixed(1)}" text-anchor="end" style="font-size:9px;fill:#6B7280;font-family:'JetBrains Mono',monospace">${v.toFixed(d)}</text>`).join('')}
  ${(cd.threshold != null && cd.threshold >= cd.yMin && cd.threshold <= cd.yMax) ? `
  <line x1="${M.left}" x2="${(M.left + iw).toFixed(1)}" y1="${yv(cd.threshold).toFixed(1)}" y2="${yv(cd.threshold).toFixed(1)}" stroke="#B0432C" stroke-width="1.25" stroke-dasharray="4 3" opacity="0.6"/>
  <text x="${M.left - 6}" y="${(yv(cd.threshold) + 2.5).toFixed(1)}" text-anchor="end" style="font-size:9px;fill:#B0432C;font-weight:700">${cd.threshold}</text>` : ''}

  <line x1="${M.left}" x2="${(M.left + iw).toFixed(1)}" y1="${(M.top + ih).toFixed(1)}" y2="${(M.top + ih).toFixed(1)}" stroke="#C9BC9C" stroke-width="1.25"/>
  ${(xv(0) - M.left) > 90 ? `<text x="${M.left}" y="${axisY.toFixed(1)}" style="font-size:9px;fill:#6B7280">${esc(dateLabel(oldestDate))}</text>` : ''}
  <text x="${xv(0).toFixed(1)}" y="${axisY.toFixed(1)}" text-anchor="middle" style="font-size:8px;font-weight:700;fill:#1A2841">${esc(dateLabel(nowDate))}</text>
  <text x="${(M.left + iw).toFixed(1)}" y="${axisY.toFixed(1)}" text-anchor="end" style="font-size:9px;fill:#6B7280">${futureYear}</text>

  ${hasIntervention ? `
  <line x1="${ivXPixel.toFixed(1)}" x2="${ivXPixel.toFixed(1)}" y1="${(yv(cd.last) + 10).toFixed(1)}" y2="${(M.top + ih - 22).toFixed(1)}" stroke="#B0892C" stroke-width="1.25" stroke-dasharray="3 2"/>
  <rect x="${(ivXPixel - 56).toFixed(1)}" y="${(M.top + ih - 17).toFixed(1)}" width="112" height="15" rx="7.5" fill="#FBF7EE" stroke="#B0892C" stroke-width="1"/>
  <text x="${ivXPixel.toFixed(1)}" y="${(M.top + ih - 5.5).toFixed(1)}" text-anchor="middle" style="font-size:8px;fill:#8A6A1F;font-weight:700;letter-spacing:.02em">Intervention starts here</text>` : ''}

  <path d="${sqPath}" fill="none" stroke="#1A2841" stroke-width="1.75" stroke-dasharray="5 3.5" opacity="0.85"/>
  ${sameProjection ? '' : `<path d="${intPath}" fill="none" stroke="#3A7A4C" stroke-width="1.75" stroke-dasharray="5 3.5"/>`}
  <path d="${pastPath}" fill="none" stroke="#1A2841" stroke-width="2"/>

  ${pr.sqPts.slice(1).map((p) => `
  <circle cx="${xv(p.x).toFixed(1)}" cy="${yv(p.y).toFixed(1)}" r="3" fill="#1A2841" stroke="#FBF7EE" stroke-width="1"/>
  <text x="${xv(p.x).toFixed(1)}" y="${(yv(p.y) - 6).toFixed(1)}" text-anchor="middle" style="font-size:9px;fill:#1A2841;font-weight:700">${p.y.toFixed(d)}</text>`).join('')}
  ${sameProjection ? '' : pr.intPts.slice(1).map((p) => `
  <circle cx="${xv(p.x).toFixed(1)}" cy="${yv(p.y).toFixed(1)}" r="3" fill="#3A7A4C" stroke="#FBF7EE" stroke-width="1"/>
  <text x="${xv(p.x).toFixed(1)}" y="${(yv(p.y) - 6).toFixed(1)}" text-anchor="middle" style="font-size:9px;fill:#3A7A4C;font-weight:700">${p.y.toFixed(d)}</text>`).join('')}}
  ${xPts.map((x, i) => `
  <circle cx="${xv(x).toFixed(1)}" cy="${yv(cd.points[i]).toFixed(1)}" r="${i === n - 1 ? 4.5 : 3.5}" fill="${i === n - 1 ? '#FBF7EE' : '#1A2841'}" stroke="#1A2841" stroke-width="${i === n - 1 ? 1.75 : 0}"/>`).join('')}

  <text x="${labelX.toFixed(1)}" y="${sqLabelY.toFixed(1)}" style="font-size:11px;font-weight:700;fill:#1A2841">${sqTitle}</text>
  <text x="${labelX.toFixed(1)}" y="${(sqLabelY + 12).toFixed(1)}" style="font-size:8.5px;fill:#6B7280">${esc(sqSubText)}</text>
  ${sameProjection ? '' : `<text x="${labelX.toFixed(1)}" y="${intLabelY.toFixed(1)}" style="font-size:11px;font-weight:700;fill:#3A7A4C">With timely intervention</text>
  <text x="${labelX.toFixed(1)}" y="${(intLabelY + 12).toFixed(1)}" style="font-size:8.5px;fill:#6B7280">${esc(intSubText)}</text>`}
</svg>`;
};

export const buildPrintHtml = (reportId, patient, triage, markers, missing, healthRecord, rawHistory = [], m3 = { scored: [], unscored: [], systems: {} }, readOnly = false) => {
  const history = priorDraws(rawHistory, triage, healthRecord?.drawDate || triage.drawDate || triage.createdAt);
  const level = rl(triage.consensusRiskLevel);
  const score = triage.consensusRiskScore ?? 0;
  // Clinical Detail (08, Layer 11 "Navigator Actions") is Nav/Doctor/Admin
  // only — a patient-downloaded PDF must not carry internal escalation
  // directives any more than the on-screen tab does (TriageReportModal.js
  // hides the tab itself the same way, off the same flag). Section 08 is
  // simply skipped below when readOnly, and Lifestyle renumbers to fill the
  // gap rather than leaving "07, 09" with no 08 in a patient's PDF.
  // Section numbers follow the on-screen tab strip, which has no Trajectory tab
  // when there is no earlier draw to compare with (so no Trajectory section
  // here either) and skips the staff-only sections for a patient. Numbered in
  // order so a number is never skipped.
  const hasTrajectory = Array.isArray(history) && history.length > 0;
  // Markers shown in the Trajectory section: the ones the doctor flagged first,
  // then the highest-signal markers, up to `limit` in total (same rule as the
  // on-screen Trajectory tab).
  const pickTrajectoryMarkers = (limit) => {
    const flagged = [];
    (triage.highlightedMarkers || []).forEach(h => {
      const m = markers.find(x => matchesMarkerName(x.name, h.markerName));
      if (m && !flagged.includes(m)) flagged.push(m);
    });
    const rank = { bad: 0, warn: 1, good: 2 };
    const rest = [...markers].filter(m => !flagged.includes(m))
      .sort((a, b) => (rank[a.status] ?? 1) - (rank[b.status] ?? 1));
    return [...flagged, ...rest].slice(0, Math.max(limit, flagged.length));
  };

  // The patient's download is its own document (cover, plain-language summary,
  // severity key, About Previu page…), built in patientReportPrint.js. The
  // layout below is the staff report.
  if (readOnly) {
    return buildPatientPrintHtml({
      reportId, patient, triage, markers, missing, healthRecord, history, m3,
      helpers: {
        parseHistoryMarkers: (h) => buildMarkers(parseJson(h.claudeRawResponse)),
        pickTrajectoryMarkers,
      },
    });
  }
  let _n = 2; // 01 Overview and 02 Markers are always present
  const nextNum = () => String(++_n).padStart(2, '0');
  const detNum   = '02';
  const riskNum  = readOnly ? null : nextNum();
  const trajNum  = hasTrajectory ? nextNum() : null;
  const convNum  = readOnly ? null : nextNum();
  const checkNum = nextNum();
  const clinNum  = readOnly ? null : nextNum();
  const lifestyleNum = nextNum();
  // V105 introduced a per-triage resolved model (which of Claude/
  // Deterministic actually decided consensus for THIS triage), but the
  // report deliberately does not call that distinction out — governance
  // sign-off on the Deterministic Model (Dr Ajay Kumar + Rakesh Menon) is
  // still pending, and they've asked that the report not editorialise its
  // consensus status until that lands. The score itself is still shown;
  // only the live/review-only framing is withheld.
  const initials = `${patient?.firstName?.[0]||''}${patient?.lastName?.[0]||''}`.toUpperCase();
  const fullName = `${patient?.firstName||''} ${patient?.lastName||''}`.trim() || 'Patient';

  const statusLabel = (s) => s === 'bad' ? 'OUT OF RANGE' : s === 'warn' ? 'BORDERLINE' : 'OPTIMAL';
  const statusColor = (s) => s === 'bad' ? '#B0432C' : s === 'warn' ? '#B0892C' : s === 'info' ? '#152844' : '#3A7A4C';
  const statusBg    = (s) => s === 'bad' ? '#ECCFC5' : s === 'warn' ? '#EFE3C0' : s === 'info' ? '#DDE6F3' : '#DAE7D8';

  // Registry SeverityLevel (Deterministic Model) -> the same three badge tones
  // as `status` above, so its table can share statusColor/statusBg. Mirrors
  // sevLevel() in TriageReportModal.js — keep both in sync.
  const sevTone = (sev) => {
    const v = String(sev || '').toUpperCase();
    if (v === 'CRITICAL' || v === 'CRISIS' || v === 'RED' || v === 'POSITIVE') return 'bad';
    if (v === 'AMBER' || v === 'FLAG' || v === 'WATCHFUL') return 'warn';
    return 'good';
  };
  // WATCHFUL gets its own cool tone (same as the screen) so it is not mistaken
  // for AMBER; sevTone() itself stays 3-way because the marker groups use it.
  const sevPillTone = (sev) => (String(sev || '').toUpperCase() === 'WATCHFUL' ? 'info' : sevTone(sev));
  const sevPill = (sev) => `<span style="font-size:10px;font-weight:600;padding:2px 8px;border-radius:99px;background:${statusBg(sevPillTone(sev))};color:${statusColor(sevPillTone(sev))};text-transform:uppercase;letter-spacing:.04em">${esc(sev || '—')}</span>`;
  const mkCell = (content) => `<td style="padding:9px 8px;border-bottom:1px solid #EDE4CF">${content}</td>`;

  // "Flagged by the doctor" table: the markers the doctor flagged, joined to
  // their scored row by canonical code for value / range / severity. Shown on
  // the Overview (as on screen) in place of Key Biomarkers; '' when none.
  const flaggedHtml = (() => {
  // Same card as the screen: markers the doctor flagged, joined to their scored
  // row by canonical code for value / range / severity. Omitted when none.
  const flagged = Array.isArray(triage.highlightedMarkers) ? triage.highlightedMarkers : [];
  if (flagged.length === 0) return '';
  const rows = flagged.map(h => {
    const row = m3.scored.find(m => h.canonicalCode && m.code === h.canonicalCode) || null;
    return `<tr>${mkCell(`${esc((h.markerName || row?.name || h.canonicalCode || '—').toUpperCase())}`)}${mkCell(row ? `${esc(row.value ?? '—')} <span style="font-size:10px;color:#8A8F9D">${esc(row.unit || '')}</span>` : '')}${mkCell(row ? `<span style="font-family:monospace;font-size:11px;color:#8A8F9D">${esc(row.range || '—')}</span>` : '')}${mkCell(row ? sevPill(row.severity) : '')}</tr>`;
  }).join('');
  return `
<div class="section-title keep" style="margin-top:6px;color:#8A6020">${readOnly ? 'Flagged by your doctor' : 'Flagged by the doctor'} <span style="color:#8A8F9D;font-weight:500;letter-spacing:.06em">· ${flagged.length} marker${flagged.length === 1 ? '' : 's'}</span></div>
<table class="mk-table keep"><thead><tr><th>Marker</th><th>Value</th><th>Reference Range</th><th>Severity</th></tr></thead><tbody>
${rows}
</tbody></table>`;
  })();

  const missingHtml = !readOnly && missing.length > 0 ? `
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
/*
  @page margin MUST stay 0.
  Chrome draws its own header and footer — the document URL, the print
  timestamp and "N/M" page numbers — inside the page margin box. Because this
  report is printed from a window.open('') document, that URL is the literal
  string "about:blank", so every page carried "about:blank 3/4" and
  "02/09/2026, 12:04" above the content. With a zero page margin there is no
  margin box to draw them into and Chrome omits them.
  The page's own breathing room therefore comes from body padding below, not
  from @page. Do not "tidy" this by moving the margin back here.
  NOTE: the print dialog's "Headers and footers" checkbox is ultimately the
  viewer's, so this is the strongest lever CSS has, not an absolute guarantee.
  A server-rendered PDF is the only way to remove the possibility entirely.
*/
@page{margin:0;size:A4}
body{font-family:"Inter Tight",sans-serif;background:#F4EEE3;color:#1A2841;font-size:13px;padding:0 2cm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
/* Repeating running header/footer, done the old (but still the only fully
   reliable) way: a <table> whose <thead>/<tfoot> rows repeat on every
   physical page a <table> spans, in every browser's print engine —
   including Chrome's. This is NOT the same as position:fixed: a fixed
   element is painted on top of every page but reserves no layout space, so
   on any page other than the very first it just overlapped/clipped the
   first line of that page's content. A repeated table row is a real row —
   the browser pushes page N's body content down to start below it (and
   stops page N's content above the footer row) automatically, on every
   page, which is the actual guarantee we need. Do not go back to
   position:fixed for this — it looks identical on page 1 and is broken on
   every page after that. */
/* table-layout:fixed matters here, not just as tidiness: the default auto
   layout sizes the table from its content's preferred width rather than
   strictly honoring width:100%, which was quietly shrinking the tbody
   cell everything else lives in — the topbar's date line was wrapping
   mid-word ("...2026 20260904\n2026") and, worse, flex children like the
   round avatar were having their width shrunk against a fixed height,
   turning circles into ovals. Fixed layout removes that guesswork. */
.print-table{width:100%;table-layout:fixed;border-collapse:collapse}
.print-table>thead>tr>td,.print-table>tfoot>tr>td,.print-table>tbody>tr>td{padding:0}
.rep-hdr{display:flex;align-items:center;justify-content:space-between;padding:14px 0;margin-bottom:18px;border-bottom:1px solid #E2D7BF;font-size:9px;color:#8A8F9D;letter-spacing:.03em}
.rep-hdr b{color:#1A2841;font-weight:600}
.rep-ftr{display:flex;align-items:center;justify-content:space-between;padding:12px 0;margin-top:18px;border-top:1px solid #E2D7BF;font-size:8.5px;color:#8A8F9D}
/* Keep a section and its heading together rather than orphaning a title at a
   page foot — with seven sections in tab order this happens constantly. */
.section-title{break-after:avoid;page-break-after:avoid}
/* Sections long enough to run multiple pages on their own (Claude Model-
   Scored Markers, Deterministic Model Scored Markers, Trajectory,
   Convergence, Your Action Items, Clinical Detail) force a fresh page via
   the extra argument to tabHead() below, so a page never mixes the tail
   of one of those with the start of the next. Short sections (Overview,
   Disease Risk, Lifestyle) deliberately do NOT force a break — they're a
   page or less, and forcing one just prints a mostly-blank page.
   NOTE: .tab-head:first-of-type looks like it would exempt whichever
   section renders first, but doesn't — :first-of-type matches the first
   div of ANY class at this nesting level (the topbar/.ph markup earlier
   in body are also divs), so it never actually matches a .tab-head. Do
   not rely on it; a section that must never force a break (Overview) gets
   no forcing style passed in the first place. */
.tab-head{display:flex;align-items:baseline;gap:9px;margin:26px 0 12px;padding-top:14px;border-top:2px solid #E2D7BF;break-after:avoid;page-break-after:avoid}
.tab-head:first-of-type{border-top:0;padding-top:0}
.tab-num{font-family:"JetBrains Mono",monospace;font-size:10px;font-weight:500;color:#B0892C;letter-spacing:.08em}
.tab-name{font-family:"Cormorant Garamond",serif;font-size:22px;font-weight:600;color:#1A2841}
.kicker{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.16em;color:#8A6A1F;margin-bottom:8px}
.headline{font-family:"Cormorant Garamond",serif;font-size:24px;font-weight:500;color:#1A2841;line-height:1.12}
.headline em{display:block;color:#8A6A1F;font-style:italic}
.rule{width:48px;height:2px;background:#B0892C;margin:10px 0 12px}
.lede{font-size:12.5px;color:#5A6478;line-height:1.6;max-width:560px}
.cap-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;margin:14px 0 4px}
.cap{display:flex;gap:9px;align-items:flex-start;break-inside:avoid}
.cap-i{width:26px;height:26px;border-radius:50%;border:1px solid #B0892C;display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0}
.cap-t{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:14px;color:#1A2841;line-height:1.15}
.cap-s{font-size:10.5px;color:#8A8F9D;margin-top:1px}
.chain{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-top:12px}
.chain-col-h{font-size:8.5px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#1A2841;margin-bottom:2px}
.chain-col-s{font-size:9px;color:#8A8F9D;margin-bottom:7px;font-style:italic}
.chip{background:#FBF7EE;border:1px solid #E2D7BF;border-left:3px solid #B0892C;border-radius:7px;padding:7px 9px;margin-bottom:6px;break-inside:avoid}
.chip.off{opacity:.45;border-left-color:#C9C2B2}
.chip.bad{border-left-color:#B0432C}
.chip.warn{border-left-color:#B0892C}
.chip-t{font-size:10.5px;font-weight:600;color:#1A2841;line-height:1.25}
.chip-v{font-size:9.5px;color:#8A8F9D;margin-top:2px;line-height:1.35}
.chip-d{font-size:9.5px;color:#5A6478;margin-top:4px;line-height:1.4}
.phase-row{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:12px 0}
.phase{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:8px;padding:10px 12px;break-inside:avoid}
.phase-t{font-size:9.5px;font-weight:700;letter-spacing:.11em;text-transform:uppercase;margin-bottom:3px}
.phase-s{font-size:10.5px;color:#8A8F9D}
.legend{display:flex;gap:16px;flex-wrap:wrap;font-size:10.5px;color:#5A6478;margin-top:9px}
.legend span{display:flex;align-items:center;gap:5px}
.ap-group{margin-bottom:14px;break-inside:avoid}
.ap-gh{display:flex;align-items:baseline;gap:8px;margin-bottom:7px}
.ap-gl{font-family:"Cormorant Garamond",serif;font-size:16px;font-weight:600;color:#1A2841}
.ap-gd{font-size:10px;color:#8A8F9D}
.ls-badges{display:flex;gap:7px;margin-bottom:10px}
.ls-badge{font-size:9px;font-weight:600;text-transform:uppercase;letter-spacing:.1em;padding:3px 9px;border-radius:99px;background:#DAE7D8;color:#2F6B3E}
.ls-badge.alt{background:#F4EBCF;color:#8A6A1F}
.ls-card{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:11px;padding:15px 18px;break-inside:avoid;page-break-inside:avoid}
.ls-card p{font-size:12.5px;color:#3A4459;line-height:1.65;margin-bottom:9px}
.ls-card p:last-child{margin-bottom:0}
.ls-point{margin-bottom:13px;break-inside:avoid;page-break-inside:avoid}
.ls-point:last-child{margin-bottom:0}
.ls-point-label{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;margin-bottom:3px}
.ls-card .ls-point-main{font-size:12.5px;font-weight:600;color:#1A2841;margin-bottom:3px}
.ls-card .ls-point-why{font-size:11.5px;color:#5A6478;margin-bottom:0}
.ls-disc{font-size:10px;color:#8A8F9D;margin-top:9px;font-style:italic;line-height:1.5}
.rf-row{display:grid;grid-template-columns:1fr auto 90px auto;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid #EDE4CF;font-size:11.5px;break-inside:avoid}
.rf-bar{height:4px;background:#EDE4CF;border-radius:2px;overflow:hidden}
.rf-bar>i{display:block;height:100%;background:#B0892C;border-radius:2px}
.stat-line{font-size:11.5px;color:#5A6478;line-height:1.8}
.note{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:8px;padding:10px 13px;font-size:11.5px;color:#5A6478;line-height:1.55}
.tab-sec{break-inside:auto}
.keep{break-inside:avoid;page-break-inside:avoid}
.topbar{display:flex;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid #E2D7BF;margin-bottom:20px}
.brand{display:flex;align-items:center;gap:12px}
.brand-mark{width:32px;height:32px;border:1.5px solid #B0892C;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#8A6A1F;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:19px;flex-shrink:0}
.brand-name{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:600;color:#1A2841}
.brand-sub{font-size:9px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.14em;margin-top:2px}
.ph{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:14px;padding:18px 22px;display:grid;grid-template-columns:1fr auto;gap:20px;align-items:center;margin-bottom:18px}
.ph-l{display:flex;align-items:center;gap:16px}
.avatar{width:52px;height:52px;border-radius:50%;background:#1A2841;display:flex;align-items:center;justify-content:center;color:#B0892C;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:22px;border:1.5px solid #B0892C;flex-shrink:0}
.pname{font-family:"Cormorant Garamond",serif;font-size:20px;font-weight:500;color:#1A2841;margin-bottom:5px}
.pmeta{font-size:11px;color:#5A6478}
.ph-r{display:flex;gap:24px;align-items:center}
/* The ring's stroke is drawn right to the edge of its own SVG box (radius +
   half stroke-width == half the box size, on purpose, so the ring fills its
   80x80 box) — so the gap here is the ONLY breathing room between the ring
   and the score number next to it. 12px read as the ring nearly touching/
   cutting into the "68". */
.ring-area{display:flex;align-items:center;gap:22px}
.score-v{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:36px;letter-spacing:-.02em;line-height:1;color:#1A2841}
.score-v sup{font-size:12px;color:#8A8F9D;font-family:"Inter Tight",sans-serif}
.score-lbl{font-size:9px;text-transform:uppercase;letter-spacing:.14em;color:#8A8F9D;margin-top:4px}
.score-band{font-size:11px;font-weight:600;margin-top:4px}
.stats{display:flex;gap:16px;padding-left:18px;border-left:1px solid #E2D7BF}
.sl{font-size:9px;text-transform:uppercase;letter-spacing:.12em;color:#8A8F9D;margin-bottom:3px}
.sv{font-family:"Cormorant Garamond",serif;font-weight:500;font-size:18px;color:#1A2841}
.section-title{font-size:10.5px;text-transform:uppercase;letter-spacing:.16em;color:#1A2841;font-weight:600;margin:22px 0 10px}
.ai-box{background:#1A2841;color:#F4EEE3;border-radius:14px;padding:18px 22px;margin:16px 0;display:grid;grid-template-columns:auto 1fr;gap:16px}
.ai-glyph{width:34px;height:34px;border-radius:50%;border:1px solid #B0892C;display:flex;align-items:center;justify-content:center;color:#B0892C;font-size:14px;flex-shrink:0}
.ai-lbl{font-size:9px;text-transform:uppercase;letter-spacing:.18em;color:#B0892C;margin-bottom:6px;font-weight:600}
.ai-title{font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:500;font-size:19px;color:#FBF7EE;margin-bottom:6px}
.ai-body{font-size:12.5px;color:rgba(244,238,227,.78);line-height:1.6}
/* break-inside:avoid on the grid itself, not just each .bm card — otherwise
   the 8-card grid (2 rows of 4) can split between rows, e.g. 4 cards on
   page 1 and the other 4 on page 2. Keeping the whole grid intact means a
   page break before it just moves the entire block to the next page,
   rather than cutting it in half. */
.bm-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:16px;break-inside:avoid;page-break-inside:avoid}
.bm{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:12px 12px 10px}
.bm-name{font-size:9.5px;font-weight:600;color:#5A6478;text-transform:uppercase;letter-spacing:.12em;margin-bottom:8px}
.bm-val{font-family:"Cormorant Garamond",serif;font-size:28px;font-weight:500;color:#1A2841;letter-spacing:-.025em;line-height:1}
.bm-unit{font-size:10px;color:#8A8F9D}
.bm-foot{display:flex;align-items:center;justify-content:space-between;margin-top:8px;font-size:10px;color:#8A8F9D}
.bm-range{font-family:monospace;font-size:9.5px}
.mk-table{width:100%;border-collapse:collapse}
.mk-table th{text-align:left;padding:6px 8px;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#8A8F9D;border-bottom:2px solid #E2D7BF}
.rec{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:13px 16px;font-size:13px;color:#2D3A52;line-height:1.65}
.action{background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:13px 15px;margin-bottom:8px;display:grid;grid-template-columns:auto 1fr auto;gap:12px;break-inside:avoid;page-break-inside:avoid}
.pb{width:42px;padding:4px 0;border-radius:99px;text-align:center;font-weight:600;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase}
.pb.p1{background:#B0432C;color:#FBF7EE} .pb.p2{background:#B0892C;color:#FBF7EE} .pb.p3{background:#324769;color:#FBF7EE}
/* The fixed 42px width above fits "P1"/"P2"/"✓" — the doctor_urgency label
   ("IMMEDIATE", "THIS WEEK") is longer text reusing the same p1/p2 color
   classes, and was overflowing past the pill's own rounded background. */
.pb-wide{width:auto;display:inline-block;padding:4px 12px;white-space:nowrap}
.acat{font-size:9.5px;text-transform:uppercase;letter-spacing:.12em;color:#8A6A1F;font-weight:600;margin-bottom:3px}
.atitle{font-family:"Cormorant Garamond",serif;font-size:15px;font-weight:500;color:#1A2841;margin-bottom:4px}
.abody{font-size:11.5px;color:#5A6478;line-height:1.55}
.aw{text-align:right;font-size:10px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.1em}
.aw strong{display:block;font-family:"Cormorant Garamond",serif;font-style:italic;font-size:14px;color:#1A2841;text-transform:none;font-weight:500;margin-top:2px}
</style>
</head>
<body>
<table class="print-table"><thead><tr><td>
  <div class="rep-hdr">
    <span><b>Previu</b> · Health Intelligence Report</span>
    <span><b>${esc(fullName)}</b> &nbsp;·&nbsp; Report ${esc(reportId)}</span>
  </div>
</td></tr></thead>
<tfoot><tr><td>
  <div class="rep-ftr">
    <span>🔒 Your data is private, secure, and yours for life.</span>
    <span>© 2026 Previu Health · AI-assisted report · For clinical use under guidance of a licensed provider</span>
  </div>
</td></tr></tfoot>
<tbody><tr><td>
<div class="topbar">
  <div class="brand">
    <div class="brand-mark">P</div>
    <div><div class="brand-name">Previu</div><div class="brand-sub">Health Intelligence Report</div></div>
  </div>
  <div style="font-size:11px;color:#5A6478">Report <strong>${reportId}</strong> &nbsp;·&nbsp; Draw date <strong>${fmtDate(healthRecord?.drawDate)}</strong> &nbsp;·&nbsp; Generated <strong>${fmtDate(triage.createdAt)}</strong></div>
</div>

<div class="ph">
  <div class="ph-l">
    <div class="avatar">${initials}</div>
    <div>
      <div class="pname">${fullName}</div>
      <div class="pmeta">${[patient?.age ? `${patient.age}y` : '', patient?.gender || '', patient?.bloodType ? `Blood ${patient.bloodType}` : '', healthRecord?.labName || '', healthRecord?.fileName || ''].filter(x => x && !/thyrocare/i.test(x)).join(' · ')}</div>
    </div>
  </div>
  <div class="ph-r">
    ${readOnly ? '' : `<div class="ring-area">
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
    </div>`}
    ${readOnly ? '' : `<div class="stats">
      <!-- Random Forest tile removed (Sep 2026, RF disabled). -->
      <div><div class="sl">Deterministic Model</div><div class="sv">${triage.deterministicEvaluatedAt ? (triage.deterministicRiskScore ?? '—') : '—'}</div></div>
      <div><div class="sl">Markers</div><div class="sv">${markers.length}</div></div>
    </div>`}
  </div>
</div>

${triage.hasAcuteAlert ? `<div style="background:linear-gradient(135deg,#8C2A2F,#B0432C);color:#FBF7EE;border-radius:12px;padding:14px 18px;margin-bottom:16px;display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center">
  <div style="font-size:20px">🚨</div>
  <div><div style="font-family:'Cormorant Garamond',serif;font-size:16px;font-weight:500;margin-bottom:3px">Acute Alert — Immediate Clinical Review Required</div><div style="font-size:12px;color:rgba(244,238,227,.85)">${triage.acuteAlertDetail||''}</div></div>
</div>` : ''}

${tabHead('01','Overview')}
${!readOnly && triage.consensusRiskScore != null ? `
<div class="note keep" style="margin-bottom:12px">
  <strong>Consensus Risk Score ${score}/100 · ${level.toUpperCase()}</strong> —
  ${triage.deterministicRiskScore != null ? `Deterministic Model ${triage.deterministicRiskScore} · ` : ''}${markers.length} markers analysed.
  ${triage.activeModels ? `<br/><span style="font-size:11px;color:#8A8F9D">Model selection: ${
    triage.activeModels === 'BOTH'
      ? `Both · escalates via ${triage.escalationModel === 'DETERMINISTIC' ? 'Deterministic Model' : 'Claude'}`
      : triage.activeModels === 'DETERMINISTIC' ? 'Deterministic Model only' : 'Claude only'
  }</span>` : ''}
</div>` : ''}

${flaggedHtml ? flaggedHtml : markers.length > 0 ? `
<div class="section-title">Key Biomarkers</div>
<div class="bm-grid">
${markers.slice(0,8).map(m => `
  <div class="bm">
    <div class="bm-name">${m.name}</div>
    <div class="bm-val">${m.value??'—'} <span class="bm-unit">${m.unit}</span></div>
    <div class="bm-foot">${readOnly ? '<span></span>' : `<span class="bm-range">ref ${m.range}</span>`}
      <span style="font-size:9px;font-weight:600;padding:1px 6px;border-radius:99px;background:${statusBg(m.status)};color:${statusColor(m.status)}">${statusLabel(m.status)}</span>
    </div>
  </div>`).join('')}
</div>` : ''}

${/* Random Forest Feature Flags panel removed (Sep 2026, RF disabled). */ ''}

${triage.claudeRecommendation ? `
<div class="section-title">Clinical Recommendation</div>
<div class="rec">${triage.claudeRecommendation}</div>` : ''}

${missingHtml}

${tabHead(detNum,'Markers', PAGE_BREAK)}
${(m3.scored.length > 0 || m3.unscored.length > 0) ? `
<div class="note keep" style="margin-bottom:8px">
  ${m3.scored.length} scored · ${Object.keys(m3.systems).length} system${Object.keys(m3.systems).length === 1 ? '' : 's'} converged${readOnly ? '' : ` · Deterministic Model Score ${triage.deterministicRiskScore ?? '—'}${triage.deterministicRiskLevel ? ` · ${String(triage.deterministicRiskLevel).toUpperCase()}` : ''}`}.
</div>
${Object.keys(m3.systems).length > 0 ? `
<table class="mk-table"><thead><tr><th>Organ System</th><th>Worst Severity</th></tr></thead><tbody>
${Object.entries(m3.systems).map(([sys, sev]) =>
  `<tr>${mkCell(esc(sys.charAt(0) + sys.slice(1).toLowerCase()))}${mkCell(sevPill(sev))}</tr>`).join('')}
</tbody></table>` : ''}
${(() => {
  // Same three groups as the on-screen Scored Markers tab (Out of Range /
  // Borderline / Optimal). The screen shows one group at a time behind a
  // filter; a printed report can't filter, so every non-empty group is
  // printed in turn, in the same order.
  const markerRow = (m) =>
    `<tr>${mkCell(`${esc((m.name || m.code || '—').toUpperCase())}`)}${mkCell(`${esc(m.value ?? '—')} <span style="font-size:10px;color:#8A8F9D">${esc(m.unit || '')}</span>`)}${mkCell(`<span style="font-family:monospace;font-size:11px;color:#8A8F9D">${esc(m.range || (m.system ? m.system.charAt(0) + m.system.slice(1).toLowerCase() : '—'))}</span>`)}${mkCell(sevPill(m.severity))}</tr>`;
  const groups = [
    { title: 'Out of Range', color: '#B0432C', items: m3.scored.filter(m => sevTone(m.severity) === 'bad') },
    { title: 'Borderline',   color: '#8A6020', items: m3.scored.filter(m => sevTone(m.severity) === 'warn') },
    { title: 'Optimal',      color: '#3A7A4C', items: m3.scored.filter(m => sevTone(m.severity) === 'good') },
  ].filter(g => g.items.length > 0);
  return groups.map(g => `
<div class="section-title" style="margin-top:16px;color:${g.color}">${g.title} <span style="color:#8A8F9D;font-weight:500;letter-spacing:.06em">· ${g.items.length} marker${g.items.length === 1 ? '' : 's'}</span></div>
<table class="mk-table"><thead><tr><th>Marker</th><th>Value</th><th>Reference Range</th><th>Severity</th></tr></thead><tbody>
${g.items.map(markerRow).join('')}
</tbody></table>`).join('');
})()}
${!readOnly && m3.unscored.length > 0 ? `
<div class="note keep" style="margin-top:8px">Shown but not scored — listed because "not recognised" and "excluded by rule" are different findings.</div>
<table class="mk-table" style="margin-top:6px"><thead><tr><th>Marker</th><th>Value</th><th>Why not counted</th></tr></thead><tbody>
${m3.unscored.map(m =>
  `<tr>${mkCell(`${esc((m.name || m.code || '—').toUpperCase())}`)}${mkCell(`${esc(m.value ?? '—')} <span style="font-size:10px;color:#8A8F9D">${esc(m.unit || '')}</span>`)}${mkCell(esc(M3_UNSCORED[m.reason] || m.reason || '—'))}</tr>`).join('')}
</tbody></table>` : ''}` : `
<div class="note keep" style="margin-bottom:8px">
  ${triage.deterministicEvaluatedAt
    ? 'This report has a Deterministic Model verdict but no marker list — its markers were not '
      + 'recorded at the time it was scored. The panel appears on reports scored '
      + 'since, and on this one once an administrator runs the Deterministic Model evidence backfill.'
    : 'The Deterministic Model did not run for this report, so there is no verdict to check and no '
      + 'markers to list.'}
</div>`}

${readOnly ? '' : tabHead(riskNum,'Disease Risk')}
${readOnly ? '' : `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:4px">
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
</div>`}

${readOnly ? '' : (()=>{
  // The three phases the trajectory chart labels across its x-axis. On screen
  // they sit above the plot as zone headers; in print the plot is not redrawn,
  // so they are stated as their own row — otherwise the report loses the entire
  // "when is the window to act" framing, which is the point of the chart.
  const ivDate = triage.interventionStartDate || patient?.interventionStartDate || null;
  // keep wraps the title + phase row + note as one unit — without it, the
  // phase row could fit at the bottom of the Disease Risk page while only
  // the note (which had its own, separate .keep) got pushed to a fresh
  // page by itself, splitting one short block across two pages.
  return `
<div class="keep">
<div class="section-title" style="margin-top:18px">Intervention Window</div>
<div class="phase-row">
  <div class="phase"><div class="phase-t" style="color:#5A6478">Early Change</div><div class="phase-s">Subtle shifts begin</div></div>
  <div class="phase" style="border-color:#E2C98F;background:#FBF6E6"><div class="phase-t" style="color:#8A6A1F">Intervention Window</div><div class="phase-s">Best time to act</div></div>
  <div class="phase"><div class="phase-t" style="color:#5A6478">Future Trajectory</div><div class="phase-s">Two possible paths</div></div>
</div>
<div class="note">
  ${ivDate
    ? `<strong>Intervention starts here: ${fmtLong(ivDate)}.</strong> The 12 months from that date are the intervention window — the period in which a change of direction is still straightforward.`
    : `<strong>No intervention date is set.</strong> That means no report has been drawn since this patient registered, so there is no measured trajectory to anchor a window to. A navigator can set the date by hand.`}
</div>
</div>`;
})()}

${hasTrajectory ? `${tabHead(trajNum,'Trajectory', PAGE_BREAK)}
<div class="keep">
  <div class="kicker">${readOnly ? 'Trajectory Intelligence' : 'Tier 01 | Trajectory Intelligence'}</div>
  <div class="headline">A single result is a snapshot.<em>A trajectory shows where you're heading.</em></div>
  <div class="rule"></div>
  <div class="lede">${history.length > 0
    ? `We compared ${history.length + 1} draws to detect directional change. Each marker below shows real historical values and two possible 24-month trajectories — with and without intervention.`
    : 'Upload prior blood test reports to unlock full longitudinal trajectory analysis. Figures below show current values with projected trajectories.'}</div>
  <div class="cap-grid">
    <div class="cap"><div class="cap-i">📈</div><div><div class="cap-t">Detects early changes</div><div class="cap-s">before they become serious</div></div></div>
    <div class="cap"><div class="cap-i">🎯</div><div><div class="cap-t">Shows your direction</div><div class="cap-s">not just your current number</div></div></div>
    <div class="cap"><div class="cap-i">⏱</div><div><div class="cap-t">Finds your window to act</div><div class="cap-s">when change is still possible</div></div></div>
    <div class="cap"><div class="cap-i">🛡</div><div><div class="cap-t">Tracks impact of action</div><div class="cap-s">and confirms improvement</div></div></div>
  </div>
</div>
${history.length > 0 ? `
<div style="background:#FBF7EE;border:1px solid #E2D7BF;border-radius:10px;padding:14px 16px;margin-bottom:12px">
  <div style="font-size:10px;text-transform:uppercase;letter-spacing:.14em;color:#8A8F9D;margin-bottom:10px;font-weight:700">Longitudinal Marker Comparison · ${history.length + 1} draws</div>
  <table style="width:100%;border-collapse:collapse;font-size:12px">
    <thead>
      <tr style="border-bottom:2px solid #E2D7BF">
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Marker</th>
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Current</th>
        ${history.map((_,i)=>`<th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#6B7280;text-transform:uppercase;letter-spacing:.08em">${fmtDate(history[i]?.drawDate || history[i]?.createdAt)}</th>`).join('')}
        <th style="text-align:left;padding:5px 8px;font-size:9.5px;color:#8A8F9D;text-transform:uppercase;letter-spacing:.08em">Trend</th>
      </tr>
    </thead>
    <tbody>
    ${pickTrajectoryMarkers(8).map(m=>{
      const priorVals=history.map(h=>{
        try{
          const pr=JSON.parse((h.claudeRawResponse||'{}').replace(/```json|```/g,'').trim());
          const pm=(pr.markers||[]).find(x=>matchesMarkerName(x.name, m.name));
          return pm?pm.value:null;
        }catch{return null;}
      });
      const prev=priorVals.find(v=>v!=null);
      const curr=parseFloat(m.value);
      const pre=parseFloat(prev);
      const delta=!isNaN(curr)&&!isNaN(pre)?(curr-pre).toFixed(2):null;
      const arrow=delta===null?'—':parseFloat(delta)>0?'↑':parseFloat(delta)<0?'↓':'→';
      // Green only when the change is in the healthy direction FOR THIS MARKER
      // (HDL falling is bad, uric acid falling is good); red when it is the
      // wrong way; grey when unchanged or there is no prior reading.
      const dnum=delta===null?0:parseFloat(delta);
      const ac=delta===null||dnum===0?'#6B7280':((isHigherBetter(m.name)?dnum>0:dnum<0)?'#3A7A4C':'#B0432C');
      return `<tr style="border-bottom:1px solid #EDE4CF">
        <td style="padding:8px 8px;font-weight:500;color:#1A2841">${m.name}</td>
        <td style="padding:8px 8px;font-family:'Cormorant Garamond',serif;font-size:15px;color:#1A2841">${m.value??'—'} <span style="font-size:10px;color:#8A8F9D">${m.unit}</span></td>
        ${priorVals.map(v=>`<td style="padding:8px 8px;color:#8A8F9D;font-size:12px">${v??'—'}</td>`).join('')}
        <td style="padding:8px 8px;font-weight:700;font-size:15px;color:${ac}">${arrow} ${delta??`<span style="font-size:10px;color:#6B7280">No prior</span>`}${delta!==null?` <span style="font-size:10px;font-weight:400;color:#6B7280">${esc(m.unit||'')}</span>`:''}</td>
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
  // Per-marker 24-month projections, from the SAME helpers the on-screen chart
  // uses (buildMarkerChartData + buildTrajectoryProjection in triageUtils).
  // That shared derivation is the point: the export previously had no access to
  // the chart's math, so it could only omit these numbers or invent its own —
  // and a PDF quoting different projections than the chart it came from is a
  // worse defect than a PDF quoting none.
  const currentDrawDate = healthRecord?.drawDate
    ? new Date(healthRecord.drawDate)
    : new Date(triage.createdAt || Date.now());
  const parseHistoryMarkers = (h) => buildMarkers(parseJson(h.claudeRawResponse));

  const order = { bad:0, warn:1, good:2, info:3 };
  const prioritised = pickTrajectoryMarkers(4);

  // One chart per prioritised marker — the export used to show only a
  // numeric projections table here, never the line chart the on-screen
  // report is named after. Built from the identical cd/pr inputs the table
  // used, on the identical y-scale (buildYScale), so the PDF's chart and the
  // one it's exported from never disagree.
  const charts = prioritised.map(m => {
    const cd = buildMarkerChartData(m.name, markers, history, currentDrawDate, parseHistoryMarkers);
    if (!cd) return '';
    const pr = buildTrajectoryProjection({
      markerName: cd.markerName, last: cd.last, slope: cd.slope,
      threshold: cd.threshold, yMin: cd.yMin, yMax: cd.yMax,
    });
    const d = pr.decimals;
    const gate = buildHeadingInfo({
      markerName: cd.markerName, drawDates: cd.drawDates, last: cd.last, slope: cd.slope,
      threshold: cd.threshold, yMin: cd.yMin, yMax: cd.yMax, interventionDate: patient?.interventionStartDate,
    });
    if (!gate.canProject) {
      return `
<div class="keep" style="background:#fff;border:1px solid #E2D7BF;border-radius:10px;padding:12px 14px 10px;margin-bottom:12px">
  <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:4px">
    <div style="font-family:'Cormorant Garamond',serif;font-weight:500;font-size:16px;color:#1A2841">${esc(cd.markerName)}</div>
    <div><span style="font-family:'Cormorant Garamond',serif;font-size:20px;color:#1A2841">${cd.last.toFixed(d)}</span> <span style="font-size:10px;color:#8A8F9D">${esc(cd.unit)}</span></div>
  </div>
  <div style="margin-top:6px;padding:9px 12px;background:#F5F1E8;border-radius:8px;font-size:10.5px;color:#4A5568">Not enough history to project yet: predictions appear once the first and last draws are at least ${MIN_PROJECTION_GAP_MONTHS} months apart.</div>
</div>`;
    }
    const velocityColor = Math.abs(cd.slope) < 0.001 ? '#8A8F9D' : (pr.sqIsBad ? '#B0432C' : '#3A7A4C');
    const sqColor  = pr.sqIsBad ? '#B0432C' : '#3A7A4C';
    const intColor = pr.intIsGood ? '#3A7A4C' : '#B0432C';
    return `
<div class="keep" style="background:#fff;border:1px solid #E2D7BF;border-radius:10px;padding:12px 14px 10px;margin-bottom:12px">
  <div style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:4px">
    <div style="font-family:'Cormorant Garamond',serif;font-weight:500;font-size:16px;color:#1A2841">${esc(cd.markerName)}</div>
    <div><span style="font-family:'Cormorant Garamond',serif;font-size:20px;color:#1A2841">${cd.last.toFixed(d)}</span> <span style="font-size:10px;color:#8A8F9D">${esc(cd.unit)}</span></div>
  </div>
  ${buildTrajectoryChartSvg(cd, pr, patient?.interventionStartDate)}
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:8px;padding:8px 10px;background:#F5F1E8;border-radius:8px">
    <div>
      <div style="font-size:7.5px;text-transform:uppercase;letter-spacing:.08em;color:#8A8F9D;margin-bottom:2px">Trajectory velocity</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:13px;font-weight:600;color:${velocityColor}">${esc(cd.velocity)}</div>
    </div>
    <div>
      <div style="font-size:7.5px;text-transform:uppercase;letter-spacing:.08em;color:#8A8F9D;margin-bottom:2px">Without action · 24mo</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:13px;font-weight:600;color:${sqColor}">${pr.sq24.toFixed(d)} ${esc(cd.unit)}</div>
    </div>
    <div>
      <div style="font-size:7.5px;text-transform:uppercase;letter-spacing:.08em;color:#8A8F9D;margin-bottom:2px">With intervention · 24mo</div>
      <div style="font-family:'Cormorant Garamond',serif;font-size:13px;font-weight:600;color:${intColor}">${pr.int24.toFixed(d)} ${esc(cd.unit)}</div>
    </div>
  </div>
</div>`;
  }).join('');

  if (!charts) return '<div class="note">No numeric marker values could be parsed for trajectory projection.</div>';

  return `
${charts}
<div class="legend">
  <span><svg width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke="#1A2841" stroke-width="2"/></svg> Historical data</span>
  <span><svg width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke="#1A2841" stroke-width="2" stroke-dasharray="5 3"/></svg> Without intervention</span>
  <span><svg width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke="#3A7A4C" stroke-width="2" stroke-dasharray="5 3"/></svg> With timely intervention</span>
  <span><svg width="22" height="8"><line x1="0" y1="4" x2="22" y2="4" stroke="#B0432C" stroke-width="2" stroke-dasharray="5 3"/></svg> Diagnostic threshold</span>
</div>`;
})()}
` : ''}

${readOnly ? '' : (()=>{
  // ── 06 Convergence ────────────────────────────────────────────────────────
  // The whole tab was absent from the export. What stood here instead was a
  // five-row system summary that exists nowhere in the UI — so the PDF was not
  // an abbreviated version of the screen, it was a different document.
  const cv = buildConvergence(markers);
  const chipCls = (lvl) => lvl === 'danger' ? 'bad' : lvl === 'warn' ? 'warn' : '';

  const sysChips = cv.systems
    .filter(sy => sy.markers.length > 0 || sy.label === 'Sleep & Recovery')
    .map(sy => {
      const ab = sy.markers.filter(m => m.status !== 'good');
      return `<div class="chip ${ab.length ? 'warn' : ''} ${sy.markers.length ? '' : 'off'}">
        <div class="chip-t">${sy.icon} ${esc(sy.label)}</div>
        <div class="chip-v">${esc(sy.sub)}</div>
        <div class="chip-d">${sy.markers.length
          ? (ab.length
              ? ab.map(m => `${esc(m.name)} ${esc(m.value ?? '')}`).join(' · ')
              : `All ${sy.markers.length} optimal`)
          : 'No lab markers in this panel'}</div>
      </div>`;
    }).join('');

  return `
${tabHead(convNum,'Convergence', PAGE_BREAK)}
<div class="keep">
  <div class="kicker">Tier 02 | Convergence Intelligence</div>
  <div class="headline">Biomarkers don't move alone.<em>We read the pattern beneath.</em></div>
  <div class="rule"></div>
  <div class="lede">
    Your biomarkers do not change in isolation. Sleep, inflammation, glucose and
    cardiovascular risk move together long before symptoms appear. Previu
    identifies the <strong>root drivers</strong> underneath the pattern.
  </div>
  <div class="stat-line" style="margin-top:8px">
    <!-- Counts only, not the marker names — every flagged marker is already
         named in its own chip in the Biomarkers column below, and spelling
         them out again here (up to 20+ names on a high-marker-count report)
         was what pushed this section onto a second page. -->
    ${cv.outOfRange.length > 0 || cv.borderline.length > 0
      ? `<div>${cv.outOfRange.length > 0 ? `<strong style="color:#B0432C">${cv.outOfRange.length} critical</strong>` : ''}${cv.outOfRange.length > 0 && cv.borderline.length > 0 ? ' · ' : ''}${cv.borderline.length > 0 ? `<strong style="color:#B0892C">${cv.borderline.length} borderline</strong>` : ''} — named in the Biomarkers column below.</div>`
      : '<div>All markers within range.</div>'}
  </div>
</div>
<div class="chain">
  <div>
    <div class="chain-col-h">Biomarkers</div><div class="chain-col-s">Multiple systems</div>
    ${sysChips}
  </div>
  <div>
    <div class="chain-col-h">Patterns</div><div class="chain-col-s">Hidden connections</div>
    ${cv.patterns.map(pt => `<div class="chip ${chipCls(pt.level)}">
      <div class="chip-t">${esc(pt.label)}</div>
      ${pt.v ? `<div class="chip-v">${esc(pt.v)}</div>` : ''}
    </div>`).join('')}
  </div>
  <div>
    <div class="chain-col-h">Root Drivers</div><div class="chain-col-s">What's really causing</div>
    ${cv.drivers.map(dr => `<div class="chip ${dr.active ? 'bad' : 'off'}">
      <div class="chip-t">${dr.icon} ${esc(dr.label).replace(/\n/g,' ')}${dr.active ? '' : ' · not indicated'}</div>
      <div class="chip-v">${esc(dr.v)}</div>
      ${dr.active ? `<div class="chip-d">${esc(dr.detail)}</div>
      <div class="chip-v" style="margin-top:3px">Feeds downstream into: ${dr.feeds.map(esc).join(', ')}</div>` : ''}
    </div>`).join('')}
  </div>
  <div>
    <div class="chain-col-h">Outcome Risks</div><div class="chain-col-s">Where it can lead</div>
    ${cv.outcomes.map(o => `<div class="chip ${o.active ? 'bad' : 'off'}">
      <div class="chip-t">${o.icon} ${esc(o.label).replace(/\n/g,' ')}</div>
      <div class="chip-v">${o.active ? 'Indicated by an active root driver' : 'Not currently indicated'}</div>
    </div>`).join('')}
  </div>
</div>`;
})()}

${tabHead(checkNum,'Your Action Items', PAGE_BREAK)}
${(()=>{
  // The REAL action plan — the navigator's saved one where it exists, and
  // buildActionPlan's otherwise. This is exactly what Tab 06 renders.
  //
  // What stood here before was four actions synthesised inline: "Immediate
  // clinical review", "Follow clinical recommendation", "Order missing
  // markers", "Schedule 90-day re-panel". They were plausible, which is what
  // made them dangerous — a navigator could edit the plan on screen, export
  // it, and hand the patient a document listing different actions with no sign
  // that anything had been substituted. triageUtils.js's own header already
  // claimed buildPrintHtml used it for this section; now that is true.
  const actions = triage.actionPlanJson
    ? deserializeActionPlan(triage.actionPlanJson)
    : buildActionPlan(triage, missing);
  const checked = deserializeCheckedState(triage.actionPlanCheckedJson);

  const groups = [
    { p:'P1', label:'Immediate',  desc:'Act within 48 hours' },
    { p:'P2', label:'Short-term', desc:'Within 2 weeks' },
    { p:'P3', label:'Ongoing',    desc:'Schedule and monitor' },
  ];

  if (!actions.length) return '<div class="note">No action items on this report.</div>';

  const doneCount = actions.filter(a => checked[a.id]?.checked).length;

  return `
<div class="note keep" style="margin-bottom:10px">
  ${actions.length} action${actions.length !== 1 ? 's' : ''} · ${doneCount} marked complete
</div>
${groups.map(g => {
  const items = actions.filter(a => a.priority === g.p);
  if (!items.length) return '';
  return `<div class="ap-group">
    <div class="ap-gh"><span class="pb ${g.p.toLowerCase()}">${g.p}</span>
      <span class="ap-gl">${g.label}</span><span class="ap-gd">${g.desc}</span></div>
    ${items.map(a => {
      const isDone = !!checked[a.id]?.checked;
      return `<div class="action">
        <span class="pb ${g.p.toLowerCase()}">${isDone ? '✓' : g.p}</span>
        <div>
          <div class="acat">${esc(a.category || '')}</div>
          <div class="atitle" style="${isDone ? 'text-decoration:line-through;color:#8A8F9D' : ''}">${esc(a.title || '')}</div>
          <div class="abody">${esc(a.body || '')}</div>
          ${a.tags?.length ? `<div class="chip-v" style="margin-top:3px">${a.tags.map(esc).join(' · ')}</div>` : ''}
        </div>
        <div class="aw">Window<strong>${esc(a.window || '—')}</strong></div>
      </div>`;
    }).join('')}
  </div>`;
}).join('')}`;
})()}

${readOnly ? '' : (()=>{
  // ── 08 Clinical Detail (Layers 11-16; formerly "Care Plan" — renamed to
  //    stop colliding with the separate patient-facing "Care Plan" page at
  //    /patient/care-plan, PatientCarePlanPage.jsx, a different feature) ──
  // Sep 2026: mirrors CarePlanTab in TriageReportModal.js — see that file's
  // comment for what each field is and where the Java-injected sub-fields
  // (doctor_urgency, red_flags_present) come from.
  const claudeResult = parseJson(triage.claudeRawResponse);
  const l11 = claudeResult?.layers_11_18 || null;

  if (!l11 || (!l11.intervention_plan && !l11.clinical_briefing && !l11.safety_flags && !l11.monitoring_protocol && !l11.memory_integration && !l11.communication_protocol)) {
    return `
${tabHead(clinNum,'Clinical Detail', PAGE_BREAK)}
<div class="note">No clinical detail generated for this report — this triage predates the Layer 11-18 enrichment call, or that call failed.</div>`;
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
  const channelLabel = { NAVIGATOR_WHATSAPP: 'Navigator WhatsApp', IN_APP: 'In-app message', NONE: 'None' }[commProtocol.channel] || commProtocol.channel;
  const urgencyPb = { IMMEDIATE: 'p1', THIS_WEEK: 'p2' }[briefing.doctor_urgency] || null;

  return `
${tabHead(clinNum,'Clinical Detail', PAGE_BREAK)}
<div class="kicker">Navigator Actions | Layer 11${intervention.follow_up_recommended_days != null ? ` — follow up in ${esc(intervention.follow_up_recommended_days)} day(s)` : ''}</div>
${actions.length > 0 ? actions.map(a => `
<div class="action">
  <span class="pb ${String(a.priority||'').toLowerCase()}">${esc(a.priority||'—')}</span>
  <div>
    <div class="atitle">${esc(a.action||'')}</div>
    <div class="abody">${esc(a.rationale||'')}</div>
  </div>
  <div class="aw">Window<strong>${esc(a.timeframe||'—')}</strong></div>
</div>`).join('') : '<div class="note">No navigator actions recommended.</div>'}

${(briefing.headline || briefing.key_concern) ? `
<div class="ls-card" style="margin:14px 0">
  <div class="kicker">Clinical Briefing | Layer 12</div>
  ${briefing.headline ? `<p style="font-weight:600">${esc(briefing.headline)}</p>` : ''}
  ${briefing.key_concern ? `<p>${esc(briefing.key_concern)}</p>` : ''}
  ${urgencyPb ? `<span class="pb pb-wide ${urgencyPb}">${esc(String(briefing.doctor_urgency).replace('_',' '))}</span>` : ''}
  ${briefing.south_asian_risk_context ? `<p style="margin-top:6px;color:#6B7280;font-size:11px">${esc(briefing.south_asian_risk_context)}</p>` : ''}
</div>` : ''}

<div class="kicker" style="margin-top:14px">Safety Screening | Layer 13</div>
${safety.red_flags_present && redFlagDetails.length > 0 ? `
<div class="note keep" style="margin-bottom:8px;border-color:#B0432C;color:#B0432C">
  <strong>Red flags (Layer 13's own check — informational; any acute-alert banner is separate):</strong> ${esc(redFlagDetails.join('; '))}
</div>` : ''}
${contraindications.length > 0
  ? `<div class="chip-v" style="margin-bottom:14px">${contraindications.map(esc).join(' · ')}</div>`
  : `<div class="note" style="margin-bottom:14px">No contraindications noted.</div>`}

${memory.continuity_note ? `
<div class="kicker">Continuity | Layer 14</div>
<div class="ls-card" style="margin-bottom:14px"><p>${esc(memory.continuity_note)}</p></div>` : ''}

${commProtocol.channel ? `
<div class="kicker">Communication Protocol | Layer 15</div>
<div class="note" style="margin-bottom:14px;border-style:dashed">
  Channel: ${esc(channelLabel)} · Timing: ${commProtocol.send_immediately ? 'Immediate' : 'Queued'}${commProtocol.physician_notify ? ' · Physician notification recommended' : ''}
  <br><em>Routing decision only — not yet wired to an automatic send.</em>
</div>` : ''}

<div class="kicker">Monitoring Protocol | Layer 16${monitoring.repeat_frequency_days != null ? ` — repeat in ${esc(monitoring.repeat_frequency_days)} day(s)` : ''}</div>
${hasMonitoring ? `
<div class="note keep" style="margin-bottom:14px">
  ${repeatBiomarkers.length > 0 ? `<p><strong>Repeat biomarkers:</strong> ${esc(repeatBiomarkers.join(', '))}</p>` : ''}
  ${wearableParams.length > 0 ? `<p><strong>Wearable parameters:</strong> ${esc(wearableParams.join(', '))}</p>` : ''}
  ${symptomTriggers.length > 0 ? `<p><strong>Watch for:</strong> ${esc(symptomTriggers.join(', '))}</p>` : ''}
</div>` : '<div class="note" style="margin-bottom:14px">No monitoring protocol specified.</div>'}

${intervention.patient_message_summary ? `
<div class="kicker">Patient Message</div>
<div class="ls-card"><p>${esc(intervention.patient_message_summary)}</p></div>` : ''}`;
})()}

${(()=>{
  // ── 09 Lifestyle ──────────────────────────────────────────────────────────
  // Tab 07 was missing from the export entirely. It is the Layer 3 output the
  // backend generates asynchronously ~90s after a triage save, so an export
  // taken immediately can legitimately have nothing to show — but that is a
  // reason to SAY so in the PDF, not to omit the section and leave a reader
  // unable to tell the difference between "no lifestyle plan" and "the export
  // does not include lifestyle plans".
  // Mirrors the on-screen LifestyleTab: doctor-accepted structured points
  // (triage.lifestyleItems) when there are any, else the legacy single
  // paragraph that only pre-structured reports carry.
  const items = Array.isArray(triage.lifestyleItems) ? triage.lifestyleItems : [];
  const rec = (triage.lifestyleRecommendation || '').trim();
  if (items.length === 0 && !rec) {
    return `
${tabHead(lifestyleNum,'Lifestyle', PAGE_BREAK)}
<div class="note">
  No lifestyle recommendation was available when this report was exported. It
  may still be being prepared, or be waiting for doctor review — re-export the
  report later to include it.
</div>`;
  }
  const generated = triage.lifestyleGeneratedAt ? `Generated ${fmtLong(triage.lifestyleGeneratedAt)}.` : '';
  // Same wording as the screen: patients get the "reviewed by your doctor"
  // note, staff get the navigator note.
  const disclaimer = readOnly
    ? `This plan is generated automatically from your recent blood test results and reviewed by your doctor before appearing here. It's a helpful starting point — always check with your care team before making a major change.`
    : `Navigator note: These recommendations are AI-generated based on blood marker results and the v5.7 Intervention Prioritization protocol, and reviewed by your doctor before appearing here. Share with the patient during the navigator call. Clinical escalation decisions remain with the supervising physician.`;
  const body = items.length > 0
    ? items.map(it => `
  <div class="ls-point">
    <div class="ls-point-label">${esc(it.domain || '')}${it.timeWindow ? ` · ${esc(it.timeWindow)}` : ''}</div>
    <p class="ls-point-main">${esc(it.habitChange)}</p>
    ${it.rationale ? `<p class="ls-point-why">${esc(it.rationale)}</p>` : ''}
  </div>`).join('')
    : rec.split(/\n\n+/).map(x => x.trim()).filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('');
  return `
${tabHead(lifestyleNum,'Lifestyle', PAGE_BREAK)}
<div class="ls-badges">
  <span class="ls-badge">${items.length > 0 ? 'AI Generated · Doctor Reviewed' : 'AI Generated'}</span>
  ${readOnly ? '' : '<span class="ls-badge alt">v5.7 Protocol</span>'}
</div>
<div class="ls-card">
  ${body}
</div>
<div class="ls-disc">
  ${esc(disclaimer)}
  ${generated}
</div>`;
})()}

</td></tr></tbody>
</table>
</body></html>`;
};

// ── Chat-callable entry point ──────────────────────────────────────────────
//
// Mirrors TriageReportModal's handleDownload() exactly, but as a standalone
// function operating on plain data (patient + one TriageResultDTO.Response +
// the full triage-history array for trend context) instead of component
// props/state — callable from toolRouter.js with no React context needed.
//
// healthRecord is NOT a separate fetch — TriageResultDTO.Response already
// carries `drawDate` directly on itself (added in the Sprint 13 fix so the
// trend X-axis uses real draw dates, not triage creation time), so we shim
// a minimal { drawDate } object rather than requiring a second API call.
//
// @param patient        { id, firstName, lastName } — already available in chat context
// @param triageResult    a single TriageResultDTO.Response — normally the most
//                        recent entry from GET /api/patients/{id}/triage-history
// @param triageHistory   the full array from that same endpoint, for trend context
// @returns { success: true } or { success: false, reason: 'popup_blocked' | 'no_data' }
// Reachable only from TriageReportCard (chat's download_triage_report tool
// card), which is only ever rendered inside useChat.js/ChatPage.jsx — routed
// exclusively behind PatientRoute (/chat, /patient/chat). There is no
// staff/doctor equivalent on this pipeline, so this is unconditionally a
// patient download: readOnly=true is passed to buildPrintHtml() below, not
// detected, the same way TriageReportModal.js's own "Download PDF" button
// hides Clinical Detail off its readOnly prop for PatientTriageResultPage.
export function downloadTriageReportPdf(patient, triageResult, triageHistory = []) {
  if (!triageResult) {
    return { success: false, reason: 'no_data' };
  }

  const claudeResult = parseJson(triageResult.claudeRawResponse);
  const markers       = buildMarkers(claudeResult);
  const missingC       = parseList(triageResult.claudeMissingMarkers);
  const missingRf      = parseList(triageResult.rfMissingKeys);
  const _seen = new Set();
  const allMissing = [...missingC, ...missingRf].filter(m => {
    const key = m.toLowerCase().trim();
    if (_seen.has(key)) return false;
    _seen.add(key);
    return true;
  });

  const healthRecord = { drawDate: triageResult.drawDate };
  const reportId = `PRV-${String(patient?.id || '').slice(0, 8).toUpperCase()}-` +
    `${new Date(triageResult.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`;

  const win = window.open('', '_blank', 'width=1000,height=700');
  if (!win) {
    return { success: false, reason: 'popup_blocked' };
  }

  const html = buildPrintHtml(reportId, patient, triageResult, markers, allMissing,
                              healthRecord, triageHistory, undefined, true);
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.onload = () => { setTimeout(() => { win.focus(); win.print(); }, 800); };

  return { success: true };
}
