// src/utils/patientReportPrint.js
//
// The PATIENT's downloadable report (Download PDF on the results page, and the
// chat "download my report" tool). It is deliberately its own document, not a
// printout of the on-screen tabs: a screen is for exploring, a PDF is for
// keeping, sharing with a family doctor, and reading on paper. So this one is
// written for a reader who has never seen the app:
//
//   cover (brand, name, booking id, how to read this report)
//   01 Your Summary     plain-language result, what to look at first, severity key
//   02 Markers          every marker, grouped, with a short "what is this" glossary
//   03 Trajectory       only when there are earlier draws to compare with
//   04 Your Action Items
//   05 Lifestyle        only the doctor-reviewed points
//   About Previu        the tests Previu offers + what makes it different
//
// Severity words follow the Clinical Operating Architecture v9.8 (Section 1.2,
// canonical threshold registry): a marker is OPTIMAL, WATCHFUL, AMBER, RED or
// CRITICAL; the overall state is GREEN, AMBER, RED or CRITICAL. This file never
// invents its own levels.
//
// The staff report (triageReportPrint.js) keeps its own layout. This builder is
// called from buildPrintHtml() when readOnly is true; everything it needs that
// lives there (the chart SVG, marker parsing) is handed in via `helpers` so the
// two files do not import each other.

import {
  buildActionPlan,
  deserializeActionPlan,
  buildMarkerChartData,
  matchesMarkerName,
  isHigherBetter,
  priorDraws,
  buildHeadingInfo,
  MIN_PROJECTION_GAP_MONTHS,
} from './triageUtils';

// ── small helpers ──────────────────────────────────────────────────────────

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const fmtDate = (d) => {
  if (!d) return '—';
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '—'
    : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** "LDL CHOLESTEROL - DIRECT" -> "LDL Cholesterol - Direct"; keeps short acronyms. */
export const friendlyName = (raw) => {
  const name = String(raw ?? '').trim();
  if (!name) return '—';
  if (name !== name.toUpperCase()) return name; // already mixed case: leave it
  const SPECIAL = { HBA1C: 'HbA1c', 'HS-CRP': 'hs-CRP', APOB: 'ApoB', APOA1: 'ApoA1', 'TG/HDL': 'TG/HDL' };
  const LOWER = new Set(['OF', 'AND', 'TO', 'IN', 'FOR']);
  return name.split(/(\s+)/).map((tok) => {
    if (/^\s+$/.test(tok)) return tok;
    const open = tok.startsWith('(') ? '(' : '';
    const close = tok.endsWith(')') ? ')' : '';
    const core = tok.slice(open.length, tok.length - close.length);
    if (SPECIAL[core]) return open + SPECIAL[core] + close;
    if (/\d/.test(core) || /[/%]/.test(core)) return tok;         // CA 19-9, TG/HDL, %
    if (open) return tok;                                           // (SGPT)
    if (LOWER.has(core)) return core.toLowerCase();
    if (core.length <= 3) return tok;                               // LDL, HDL, TSH, PCV, WBC
    return open + core.charAt(0) + core.slice(1).toLowerCase() + close;
  }).join('');
};

/** Plain-ASCII lab units -> proper typography (x10^3/uL -> ×10³/µL). */
export const friendlyUnit = (raw) => String(raw ?? '')
  .replace(/x\s*10\^3/gi, '×10³').replace(/x\s*10\^6/gi, '×10⁶')
  .replace(/10\^3/g, '10³').replace(/10\^6/g, '10⁶')
  .replace(/\bu(mol|g|L|IU|iu)\b/g, 'µ$1').replace(/\buL\b/g, 'µL').replace(/\bug\b/g, 'µg');

/** Marker level word, per the v9.8 registry. GREEN/NORMAL are shown as OPTIMAL. */
const levelWord = (sev) => {
  const v = String(sev || '').toUpperCase();
  if (['GREEN', 'NORMAL', 'LOW', 'OPTIMAL', 'GOOD'].includes(v)) return 'OPTIMAL';
  if (['CRITICAL', 'CRISIS'].includes(v)) return 'CRITICAL';
  if (['RED', 'POSITIVE'].includes(v)) return 'RED';
  if (['AMBER', 'FLAG'].includes(v)) return 'AMBER';
  if (['WATCHFUL', 'ELEV', 'ELEVATED'].includes(v)) return 'WATCHFUL';
  return v || '—';
};

const PILL = {
  OPTIMAL:  { bg: '#DAE7D8', fg: '#245A33' },
  WATCHFUL: { bg: '#DDE6F3', fg: '#152844' },
  AMBER:    { bg: '#F2E4BE', fg: '#6B4A08' },
  RED:      { bg: '#F0D2CB', fg: '#8C2A2F' },
  CRITICAL: { bg: '#8C2A2F', fg: '#FFFFFF' },
};
const pill = (sev) => {
  const w = levelWord(sev);
  const c = PILL[w] || { bg: '#EEE9DD', fg: '#4A5568' };
  return `<span class="pill" style="background:${c.bg};color:${c.fg}">${esc(w)}</span>`;
};

const GROUPS = [
  { key: 'out',    title: 'Needs attention',  sub: 'RED or CRITICAL',      color: '#8C2A2F', levels: ['RED', 'CRITICAL'] },
  { key: 'border', title: 'Worth watching',   sub: 'WATCHFUL or AMBER',    color: '#7A5A10', levels: ['WATCHFUL', 'AMBER'] },
  { key: 'opt',    title: 'In a good range',  sub: 'OPTIMAL',              color: '#245A33', levels: ['OPTIMAL'] },
];

// What each severity means, in the reader's words. Marker levels and the
// overall state are the v9.8 vocabulary.
const SEVERITY_KEY = [
  ['OPTIMAL',  'In the best range for you. Keep doing what you are doing.'],
  ['WATCHFUL', 'Slightly outside the best range. Good habits and a re-check are usually enough.'],
  ['AMBER',    'Outside the healthy range. Worth acting on and re-testing.'],
  ['RED',      'Clearly out of range. Please review it with your doctor.'],
  ['CRITICAL', 'Needs prompt medical attention.'],
];

// One-line explanations for markers a patient is likely to meet. Matched by
// substring on the lower-cased marker name.
const GLOSSARY = [
  ['apob', 'ApoB counts the particles that can clog arteries. It is a more precise heart-risk signal than LDL alone.'],
  ['hba1c', 'HbA1c is your average blood sugar over roughly the last three months.'],
  ['glucose', 'Fasting glucose is the sugar in your blood after an overnight fast.'],
  ['tg/hdl', 'The TG/HDL ratio is a simple signal of insulin resistance and heart risk.'],
  ['ldl', 'LDL is the "bad" cholesterol that can build up in artery walls.'],
  ['hdl', 'HDL is the "good" cholesterol that helps clear fat from your blood.'],
  ['triglycerides', 'Triglycerides are fats in your blood. They rise with sugar, refined carbs and alcohol.'],
  ['homocysteine', 'Homocysteine is an amino acid. High levels are linked to heart and blood-vessel health and to low B12 or folate.'],
  ['uric acid', 'Uric acid is a waste product. When high it can cause gout and strain the kidneys.'],
  ['crp', 'hs-CRP measures low-grade inflammation in the body.'],
  ['alanine', 'ALT (SGPT) is a liver enzyme that rises when the liver is under strain, for example with fatty liver.'],
  ['sgpt', 'ALT (SGPT) is a liver enzyme that rises when the liver is under strain, for example with fatty liver.'],
  ['aspartate', 'AST (SGOT) is an enzyme found in the liver and muscles.'],
  ['ggt', 'GGT is a liver enzyme that is sensitive to alcohol and fatty liver.'],
  ['creatinine', 'Creatinine is a waste product used to check how well your kidneys filter.'],
  ['tsh', 'TSH shows how hard your brain is nudging your thyroid. It is the main thyroid check.'],
  ['vitamin d', 'Vitamin D supports bones, muscles and immunity.'],
  ['b12', 'Vitamin B12 supports nerves and red blood cells.'],
  ['ferritin', 'Ferritin shows your body\'s iron stores.'],
  ['lymphocyte', 'Lymphocytes are white blood cells that fight infection.'],
  ['monocyte', 'Monocytes are white blood cells that clear damaged cells and fight infection.'],
  ['pcv', 'PCV (haematocrit) is the share of your blood made up of red cells.'],
  ['hemoglobin', 'Haemoglobin carries oxygen in your blood.'],
  ['haemoglobin', 'Haemoglobin carries oxygen in your blood.'],
];
const glossaryFor = (name) => {
  const n = String(name || '').toLowerCase();
  const hit = GLOSSARY.find(([k]) => n.includes(k));
  return hit ? hit[1] : null;
};

// ── the document ───────────────────────────────────────────────────────────

// Sparkline of the real draws only (no projections): dots at their dates, the
// value above the first/last (or every dot when few), the first and last dates
// anchored to the chart edges so labels can never run into each other, and a
// dashed reference-threshold line.
// "Where it's heading": plan start date plus the 24-month prediction with and
// without action, from the same buildHeadingInfo the on-screen card uses.
// No prediction when the last two draws are under MIN_PROJECTION_GAP_MONTHS apart.
const headingHtml = (cd, interventionDate) => {
  const info = buildHeadingInfo({
    markerName: cd.markerName, drawDates: cd.drawDates, last: cd.last, slope: cd.slope,
    threshold: cd.threshold, yMin: cd.yMin, yMax: cd.yMax, interventionDate,
  });
  const mon = (d) => d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const day = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const unit = esc(friendlyUnit(cd.unit));
  const dec = info.decimals ?? (cd.yMax < 20 ? 1 : 0);
  const f = (v) => Number(v).toFixed(dec);
  const plan = info.planStart
    ? `<div class="fc-plan"><div class="fc-l">Your plan</div><div class="fc-big">Started ${esc(day(info.planStart))}</div><div class="fc-sub">12-month window · review by ${esc(mon(info.planEnd))}</div></div>` : '';
  if (!info.canProject) {
    return `<div class="fc-row">${plan}<div class="fc-none">Not enough history to project yet. Predictions appear once your last two draws are at least ${MIN_PROJECTION_GAP_MONTHS} months apart.</div></div>`;
  }
  const delta = (v) => { const x = v - cd.last; return `${x > 0 ? '▲' : '▼'} ${Math.abs(x).toFixed(dec)} ${x > 0 ? 'higher' : 'lower'}`; };
  if (info.same) {
    return `<div class="fc-row">${plan}<div class="fc-same"><b>${f(info.sq24)}</b> ${unit} by ${esc(mon(info.endDate))} — ${info.sq24 !== cd.last ? 'already moving the right way; expected to keep going with or without action.' : 'expected to hold steady with or without action.'}</div></div>`;
  }
  return `<div class="fc-row">${plan}
    <div class="fc-tile bad"><div class="fc-l">${esc(mon(info.endDate))} · no action</div><div class="fc-v">${f(info.sq24)} <small>${unit}</small></div><div class="fc-d">${delta(info.sq24)}</div></div>
    <div class="fc-tile good"><div class="fc-l">${esc(mon(info.endDate))} · with action</div><div class="fc-v">${f(info.int24)} <small>${unit}</small></div><div class="fc-d">${delta(info.int24)}</div></div>
  </div>`;
};


const sparkSvg = (cd, band) => {
  const W = 620, H = 150, L = 14, R = 14, T = 30, B = 44;
  const col = band === 'bad' ? '#8C2A2F' : band === 'warn' ? '#8A6A1F' : '#1F6F6A';
  const pts = cd.points.map((v, i) => ({ v, t: new Date(cd.drawDates[i]).getTime() }));
  const n = pts.length;
  const t0 = pts[0].t, t1 = pts[n - 1].t;
  const vals = pts.map(p => p.v).concat(cd.threshold != null ? [cd.threshold] : []);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const x = (p, i) => L + (t1 === t0 ? (W - L - R) * (i / Math.max(1, n - 1)) : ((p.t - t0) / (t1 - t0)) * (W - L - R));
  const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const dec = cd.yMax < 20 ? 1 : 0;
  const fmtD = t => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p, i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(pts[n - 1], n - 1).toFixed(1)},${H - B} L${x(pts[0], 0).toFixed(1)},${H - B} Z`;
  const th = cd.threshold != null
    ? `<line x1="${L}" x2="${W - R}" y1="${y(cd.threshold).toFixed(1)}" y2="${y(cd.threshold).toFixed(1)}" stroke="#8C2A2F" stroke-width="1" stroke-dasharray="4 3"/>
       <text x="${W - R}" y="${(y(cd.threshold) - 4).toFixed(1)}" text-anchor="end" font-size="9" fill="#8C2A2F">Reference ${esc(String(cd.threshold))}</text>` : '';
  const dots = pts.map((p, i) => `<circle cx="${x(p, i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === n - 1 ? 5 : 3.5}" fill="${col}"/>`).join('');
  const vtxt = pts.map((p, i) => {
    if (n > 6 && i !== 0 && i !== n - 1) return '';
    const anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
    return `<text x="${x(p, i).toFixed(1)}" y="${(y(p.v) - 9).toFixed(1)}" text-anchor="${anchor}" font-size="11" font-weight="700" fill="#1B2A41">${p.v.toFixed(dec)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;margin:4px 0 2px" xmlns="http://www.w3.org/2000/svg">
    <path d="${area}" fill="${col}" fill-opacity=".10"/>${th}
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>${dots}${vtxt}
    <line x1="${L}" x2="${W - R}" y1="${H - B + 6}" y2="${H - B + 6}" stroke="#D8D2C2"/>
    <text x="${L}" y="${H - 12}" text-anchor="start" font-size="10" fill="#4A5568">${fmtD(t0)}</text>
    <text x="${W - R}" y="${H - 12}" text-anchor="end" font-size="10" fill="#4A5568">${fmtD(t1)}</text>
  </svg>`;
};

export const buildPatientPrintHtml = ({
  reportId, patient, triage, markers, missing = [], healthRecord, history: rawHistory = [],
  m3 = { scored: [], unscored: [], systems: {} },
  helpers,
}) => {
  const { parseHistoryMarkers, pickTrajectoryMarkers } = helpers;
  const history = priorDraws(rawHistory, triage, healthRecord?.drawDate || triage?.drawDate || triage?.createdAt);

  const fullName = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim() || 'Patient';
  const initials = (fullName.split(/\s+/).map(w => w[0]).join('').slice(0, 2) || 'P').toUpperCase();
  const year = new Date().getFullYear();

  // Booking id when the report carries one (a lab order), otherwise a short
  // report reference so the cover always has an identifier to quote to support.
  const bookingId = healthRecord?.bookingRef || healthRecord?.bookingId || healthRecord?.partnerOrderId || null;
  const shortRef = 'PRV-' + String(triage?.id || reportId || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase();
  const idLabel = bookingId ? 'Booking ID' : 'Report ID';
  const idValue = bookingId || shortRef;

  const drawDate = fmtDate(healthRecord?.drawDate || triage?.drawDate);
  const generated = fmtDate(triage?.createdAt);
  const labName = /thyrocare/i.test(healthRecord?.labName || '') ? 'Thyrocare' : (healthRecord?.labName || '');

  const hasTrajectory = Array.isArray(history) && history.length > 0;
  const scored = m3.scored || [];
  const hasScored = scored.length > 0;

  // ── data prep ──────────────────────────────────────────────────────────
  // Marker rows: the Deterministic Model's scored list carries the v9.8 level
  // per marker. If a report has none, fall back to the AI marker statuses.
  const rows = hasScored
    ? scored.map(m => ({ name: m.name || m.code, value: m.value, unit: m.unit, range: m.range, level: levelWord(m.severity), code: m.code }))
    : markers.map(m => ({ name: m.name, value: m.value, unit: m.unit, range: m.range,
        level: m.status === 'bad' ? 'RED' : m.status === 'warn' ? 'AMBER' : 'OPTIMAL' }));
  const byGroup = Object.fromEntries(GROUPS.map(g => [g.key, rows.filter(r => g.levels.includes(r.level))]));
  const count = (levels) => rows.filter(r => levels.includes(r.level)).length;

  // Overall state, in the v9.8 words (GREEN / AMBER / RED).
  const lvl = String(triage?.consensusRiskLevel || '').toLowerCase();
  const overall = lvl === 'high' ? 'RED' : lvl === 'moderate' || lvl === 'medium' ? 'AMBER' : lvl === 'low' ? 'GREEN' : null;
  const OVERALL = {
    GREEN: { color: '#245A33', bg: '#DAE7D8', head: 'Most of your results are in a healthy range',
             line: 'Keep up your current habits and re-test as advised.' },
    AMBER: { color: '#6B4A08', bg: '#F2E4BE', head: 'Some of your results need attention',
             line: 'None of this is an emergency, but it is worth acting on. Start with the steps below.' },
    RED:   { color: '#8C2A2F', bg: '#F0D2CB', head: 'Some of your results need prompt attention',
             line: 'Please review this report with your doctor or Previu care team soon.' },
  };
  const ov = overall ? OVERALL[overall] : null;

  const flagged = (triage?.highlightedMarkers || []).map(h => {
    const row = rows.find(r => (h.canonicalCode && r.code === h.canonicalCode) || matchesMarkerName(r.name, h.markerName)) || null;
    return { h, row };
  });

  const actions = (() => {
    const base = triage?.actionPlanJson ? deserializeActionPlan(triage.actionPlanJson) : buildActionPlan(triage, missing);
    const list = [...base];
    flagged.forEach(({ h }) => {
      const nm = friendlyName(h.markerName);
      if (list.some(a => String(a.title || '').toLowerCase().includes(nm.toLowerCase()))) return;
      list.push({
        id: `flag-${h.canonicalCode || nm}`, priority: 'P2', category: 'Retest',
        title: `Re-test ${nm}`,
        body: 'Your doctor flagged this marker for follow-up testing. Your Previu care team can help you book it.',
        window: 'As your doctor advises',
      });
    });
    return list;
  })();

  // ── pieces ─────────────────────────────────────────────────────────────
  const secHead = (num, name, extra = '') =>
    `<div class="sec-head" style="${extra}"><span class="sec-num">${num}</span><span class="sec-name">${esc(name)}</span></div>`;

  const markerTable = (items, { flaggedSet } = {}) => `
<table class="mk">
  <thead><tr><th>Marker</th><th>Your result</th><th>Healthy range</th><th class="r">Level</th></tr></thead>
  <tbody>${items.map(r => `
    <tr>
      <td class="nm">${esc(friendlyName(r.name))}${flaggedSet && flaggedSet.has(r.name) ? ' <span class="flag-tag">Flagged</span>' : ''}</td>
      <td class="val">${esc(r.value ?? '—')}${r.unit ? ` <span class="unit">${esc(friendlyUnit(r.unit))}</span>` : ''}</td>
      <td class="rng">${esc(friendlyUnit(r.range || '—'))}</td>
      <td class="r">${pill(r.level)}</td>
    </tr>`).join('')}
  </tbody>
</table>`;

  const flaggedNames = new Set(flagged.map(f => f.row?.name).filter(Boolean));

  // Section numbering mirrors what is actually present.
  let n = 0; const num = () => String(++n).padStart(2, '0');
  const sSummary = num(), sMarkers = num();
  const sTraj = hasTrajectory ? num() : null;
  const sActions = num(), sLifestyle = num();

  // ── cover ──────────────────────────────────────────────────────────────
  const contents = [
    [sSummary, 'Your Summary', 'Your overall result in plain language, and what to look at first.'],
    [sMarkers, 'Markers', 'Every marker we measured, grouped by how much attention it needs.'],
    ...(hasTrajectory ? [[sTraj, 'Trajectory', 'How your key markers have moved over time, and where they are heading.']] : []),
    [sActions, 'Your Action Items', 'The practical next steps, in order.'],
    [sLifestyle, 'Lifestyle', 'Everyday changes, reviewed by your doctor.'],
    ['', 'About Previu', 'Tests you can order and what makes Previu different.'],
  ];

  const cover = `
<section class="cover">
  <div class="cover-ring"></div>
  <div class="cover-top">
    <div class="cover-mark">P</div>
    <div>
      <div class="cover-brand">Previu</div>
      <div class="cover-tag">See tomorrow. Today.</div>
    </div>
  </div>
  <div class="cover-mid">
    <div class="cover-kicker">Health Intelligence Report</div>
    <h1 class="cover-title">Your health,<br><em>understood.</em></h1>
    <p class="cover-sub">A personalised reading of your blood test, calibrated for Indian bodies. What your results mean, where each marker is heading and what to do next.</p>
    <div class="cover-card">
      <div class="cover-name">${esc(fullName)}</div>
      <div class="cover-grid">
        <div><div class="cl">${esc(idLabel)}</div><div class="cv">${esc(idValue)}</div></div>
        <div><div class="cl">Sample date</div><div class="cv">${esc(drawDate)}</div></div>
        <div><div class="cl">Report date</div><div class="cv">${esc(generated)}</div></div>
        ${labName ? `<div><div class="cl">Lab</div><div class="cv">${esc(labName)}</div></div>` : ''}
        ${patient?.age ? `<div><div class="cl">Age / sex</div><div class="cv">${esc(patient.age)}${patient?.gender ? ' · ' + esc(String(patient.gender).charAt(0) + String(patient.gender).slice(1).toLowerCase()) : ''}</div></div>` : ''}
      </div>
    </div>
  </div>
  <div class="cover-how">
    <div class="cover-how-h">How to read this report</div>
    <ol class="cover-list">${contents.map(([k, t, d]) => `
      <li><span class="ck">${esc(k || '•')}</span><span><b>${esc(t)}</b><em>${esc(d)}</em></span></li>`).join('')}
    </ol>
  </div>
  <div class="cover-foot"><span>previu.health</span><span>Private. Secure. Yours for life.</span></div>
</section>`;

  // ── 01 summary ─────────────────────────────────────────────────────────
  const tiles = [
    ['Optimal',  count(['OPTIMAL']),  '#245A33'],
    ['Watchful', count(['WATCHFUL']), '#152844'],
    ['Amber',    count(['AMBER']),    '#6B4A08'],
    ['Red',      count(['RED']),      '#8C2A2F'],
    ...(count(['CRITICAL']) ? [['Critical', count(['CRITICAL']), '#8C2A2F']] : []),
  ];
  const topSteps = actions.slice(0, 3);

  const summary = `
${triage?.hasAcuteAlert ? `<div class="alert"><b>Please get this checked promptly.</b> ${esc(triage.acuteAlertDetail || 'One or more results need urgent review by a doctor.')}</div>` : ''}
${secHead(sSummary, 'Your Summary')}
${ov ? `<div class="overall" style="background:${ov.bg};color:${ov.color}">
  <div class="overall-state">${overall}</div>
  <div><div class="overall-head">${esc(ov.head)}</div><div class="overall-line">${esc(ov.line)}</div></div>
</div>` : ''}
${rows.length ? `<div class="tiles">${tiles.map(([l, v, c]) => `
  <div class="tile"><div class="tile-v" style="color:${c}">${v}</div><div class="tile-l">${l}</div></div>`).join('')}
  <div class="tile tile-total"><div class="tile-v">${rows.length}</div><div class="tile-l">Markers checked</div></div>
</div>` : ''}
${triage?.claudeKeyFindings ? `<div class="keep"><div class="h3">What this means</div><p class="body">${esc(triage.claudeKeyFindings)}</p></div>` : ''}
${flagged.length ? `<div class="keep">
  <div class="h3">Flagged by your doctor <span class="muted">· ${flagged.length} marker${flagged.length === 1 ? '' : 's'}</span></div>
  <p class="body small">Your doctor picked these to follow up on. A re-test has been suggested for each.</p>
  ${markerTable(flagged.map(f => f.row || { name: f.h.markerName, value: '—', unit: '', range: '—', level: '—' }))}
</div>` : ''}
${topSteps.length ? `<div class="keep">
  <div class="h3">Your next steps</div>
  <ol class="steps">${topSteps.map(a => `<li><b>${esc(a.title || '')}</b>${a.window ? ` <span class="muted">· ${esc(a.window)}</span>` : ''}</li>`).join('')}</ol>
  <p class="body small">The full list is in section ${sActions}.</p>
</div>` : ''}
<div class="keep">
  <div class="h3">What the levels mean</div>
  <table class="key">${SEVERITY_KEY.map(([w, d]) => `<tr><td>${pill(w)}</td><td>${esc(d)}</td></tr>`).join('')}</table>
</div>`;

  // ── 02 markers ─────────────────────────────────────────────────────────
  const systems = Object.entries(m3.systems || {});
  const glossRows = [...byGroup.out, ...byGroup.border]
    .map(r => ({ name: friendlyName(r.name), text: glossaryFor(r.name) }))
    .filter(g => g.text);
  const seen = new Set();
  const gloss = glossRows.filter(g => (seen.has(g.text) ? false : (seen.add(g.text), true))).slice(0, 12);

  const markersSec = `
${secHead(sMarkers, 'Markers', 'break-before:page;page-break-before:always')}
${systems.length ? `<div class="keep">
  <div class="h3">By body system</div>
  <p class="body small">Each row shows the most concerning marker in that system.</p>
  <table class="sys">${systems.map(([sys, sev]) => `<tr><td>${esc(sys.charAt(0) + sys.slice(1).toLowerCase())}</td><td class="r">${pill(sev)}</td></tr>`).join('')}</table>
</div>` : ''}
${GROUPS.map(g => byGroup[g.key].length ? `<div class="grp">
  <div class="h3" style="color:${g.color}">${g.title} <span class="muted">· ${byGroup[g.key].length} marker${byGroup[g.key].length === 1 ? '' : 's'}</span></div>
  ${markerTable(byGroup[g.key], { flaggedSet: flaggedNames })}
</div>` : '').join('')}
${gloss.length ? `<div class="keep">
  <div class="h3">What these markers are</div>
  <dl class="gloss">${gloss.map(g => `<dt>${esc(g.name)}</dt><dd>${esc(g.text)}</dd>`).join('')}</dl>
</div>` : ''}`;

  // ── 03 trajectory ──────────────────────────────────────────────────────
  const trajectory = (() => {
    if (!hasTrajectory) return '';
    const currentDrawDate = healthRecord?.drawDate ? new Date(healthRecord.drawDate) : new Date(triage?.createdAt || Date.now());
    const picked = pickTrajectoryMarkers(4);
    const flaggedSetT = new Set(flagged.map(f => f.h.markerName && String(f.h.markerName).toLowerCase()));
    const tableMarkers = pickTrajectoryMarkers(8);

    const compRows = tableMarkers.map(m => {
      const prior = history.map(h => {
        try {
          const pm = parseHistoryMarkers(h).find(x => matchesMarkerName(x.name, m.name));
          return pm ? pm.value : null;
        } catch { return null; }
      });
      const prev = prior.find(v => v != null);
      const curr = parseFloat(m.value), pre = parseFloat(prev);
      const delta = !Number.isNaN(curr) && !Number.isNaN(pre) ? +(curr - pre).toFixed(2) : null;
      const arrow = delta === null ? '—' : delta > 0 ? '↑' : delta < 0 ? '↓' : '→';
      const good = delta === null || delta === 0 ? null : (isHigherBetter(m.name) ? delta > 0 : delta < 0);
      const color = good === null ? '#4A5568' : good ? '#245A33' : '#8C2A2F';
      return `<tr>
        <td class="nm">${esc(friendlyName(m.name))}</td>
        ${[...prior].reverse().map(v => `<td class="rng">${esc(v ?? '—')}</td>`).join('')}
        <td class="val">${esc(m.value ?? '—')} <span class="unit">${esc(friendlyUnit(m.unit))}</span></td>
        <td class="r" style="color:${color};font-weight:700">${arrow}${delta !== null ? ` ${Math.abs(delta)}` : ''}</td>
      </tr>`;
    }).join('');

    const cards = picked.map(m => {
      const cd = buildMarkerChartData(m.name, markers, history, currentDrawDate, parseHistoryMarkers);
      if (!cd) return '';
      const d = cd.yMax < 20 ? 1 : 0;
      const worsening = isHigherBetter(cd.markerName) ? cd.slope < 0 : cd.slope > 0;
      const velColor = Math.abs(cd.slope) < 0.001 ? '#4A5568' : (worsening ? '#8C2A2F' : '#245A33');
      const isFlagged = flaggedSetT.has(String(m.name).toLowerCase()) || flagged.some(f => matchesMarkerName(m.name, f.h.markerName));
      return `
<div class="tcard keep">
  <div class="tcard-h">
    <div><div class="tname">${esc(friendlyName(cd.markerName))}</div>${isFlagged ? '<span class="flag-tag">Flagged by your doctor</span>' : ''}</div>
    <div class="tnow">${cd.last.toFixed(d)} <span class="unit">${esc(friendlyUnit(cd.unit))}</span></div>
  </div>
  ${sparkSvg(cd, cd.band)}
  <div class="tstats">
    <div><div class="tl">Trend</div><div class="tv" style="color:${velColor}">${esc(friendlyUnit(cd.velocity))}</div></div>
  </div>
  ${headingHtml(cd, patient?.interventionStartDate)}
</div>`;
    }).join('');

    return `
${secHead(sTraj, 'Trajectory')}
<div class="keep">
  <div class="kicker">Trajectory intelligence</div>
  <div class="headline">A single result is a snapshot.<em>A trajectory shows where you're heading.</em></div>
  <div class="rule"></div>
  <p class="body">We compared ${history.length + 1} draws to detect directional change. Each chart below shows how your real values have moved between draws.</p>
  <div class="caps">
    <div><b>Detects early changes</b><span>before they become serious</span></div>
    <div><b>Shows your direction</b><span>not just your current number</span></div>
    <div><b>Finds your window to act</b><span>while change is still possible</span></div>
    <div><b>Tracks impact of action</b><span>and confirms improvement</span></div>
  </div>
</div>
<div class="legend">
  <span><i class="lg solid"></i>Your history</span>
  <span><i class="lg dash red"></i>Healthy-range limit</span>
</div>
<div class="keep">
  <div class="h3">Then and now</div>
  <table class="mk">
    <thead><tr><th>Marker</th>${[...history].reverse().map(h => `<th>${esc(fmtDate(h.drawDate || h.createdAt))}</th>`).join('')}<th>Now</th><th class="r">Change</th></tr></thead>
    <tbody>${compRows}</tbody>
  </table>
  <p class="body small">Change compares your latest result with the one before it. Green means the change is in the healthy direction for that marker; red means the wrong way.</p>
</div>
${cards}`;
  })();

  // ── 04 action items ────────────────────────────────────────────────────
  const GROUP_LABEL = { P1: 'Do first', P2: 'Next', P3: 'Keep going' };
  const actionsSec = `
${secHead(sActions, 'Your Action Items')}
${actions.length ? ['P1', 'P2', 'P3'].map(p => {
    const items = actions.filter(a => a.priority === p);
    if (!items.length) return '';
    return `<div class="ag">
      <div class="h3">${GROUP_LABEL[p]}</div>
      ${items.map(a => `<div class="action keep">
        <span class="box"></span>
        <div class="ab">
          <div class="at">${esc(a.title || '')}</div>
          ${a.body ? `<div class="abody">${esc(a.body)}</div>` : ''}
        </div>
        ${a.window ? `<div class="aw"><span>When</span>${esc(a.window)}</div>` : ''}
      </div>`).join('')}
    </div>`;
  }).join('') : '<p class="body">No action items on this report.</p>'}`;

  // ── 05 lifestyle ───────────────────────────────────────────────────────
  const lsItems = Array.isArray(triage?.lifestyleItems) ? triage.lifestyleItems : [];
  const legacy = (triage?.lifestyleRecommendation || '').trim();
  const lifestyle = `
${secHead(sLifestyle, 'Lifestyle')}
${lsItems.length ? `<div class="ls-badge">Reviewed by your doctor</div>
<div class="ls keep">${lsItems.map(it => `
  <div class="ls-pt">
    <div class="ls-l">${esc(it.domain || '')}${it.timeWindow ? ` · ${esc(it.timeWindow)}` : ''}</div>
    <div class="ls-m">${esc(it.habitChange)}</div>
    ${it.rationale ? `<div class="ls-w">${esc(it.rationale)}</div>` : ''}
  </div>`).join('')}
</div>
<p class="body small">These changes are a helpful starting point. Always check with your care team before making a major change.${triage?.lifestyleGeneratedAt ? ` Prepared ${esc(fmtDate(triage.lifestyleGeneratedAt))}.` : ''}</p>`
  : legacy ? `<div class="ls keep">${legacy.split(/\n\n+/).map(x => x.trim()).filter(Boolean).map(x => `<p class="body">${esc(x)}</p>`).join('')}</div>
<p class="body small">Check with your care team before making a major change.</p>`
  : `<p class="body">Your personalised lifestyle plan is not ready yet. It is prepared and reviewed by a doctor before it reaches you; download this report again later to include it.</p>`}`;

  // ── about Previu (marketing) ───────────────────────────────────────────
  const PANELS = [
    ['T1 · Essential Panel', 'Your metabolic and heart baseline.',
     'Fasting glucose, HbA1c, fasting insulin, HOMA-IR, full lipid profile, hs-CRP, CBC, uric acid and blood pressure.'],
    ['T2 · Standard Panel', 'Doctor-grade preventive check, and where your Previu Age is calculated.',
     'Everything in T1, plus ApoB, homocysteine, liver enzymes, kidney function, thyroid (TSH), vitamin D, vitamin B12, ferritin and hepatitis B and C screens.'],
    ['T3 · Precision Panel', 'The deepest look, recommended by your care team when your results call for it.',
     'Everything in T2, plus thyroid hormones, sex and stress hormones, Lp(a), ApoA1 and IGF-1.'],
    ['Tumour Marker Panels', 'Gender-specific screens you can order any time.',
     'Women: AFP, Beta-hCG, CA 125, CA 15-3, CA 19-9, CEA. Men: total and free PSA, AFP, Beta-hCG, CA 19-9, CEA.'],
  ];
  const DIFFS = [
    ['Calibrated for Indian bodies', 'Western lab "normals" understate risk in South Asians. Previu uses India-specific thresholds throughout.'],
    ['Trajectory, not snapshots', 'One result is a moment. Previu follows each marker across your draws and shows where it is heading.'],
    ['The whole picture', 'We look at how your organ systems connect and find the root driver, instead of just counting out-of-range numbers.'],
    ['Confounds checked first', 'Fasting, medicines and recent exercise can skew a result. We account for them before judging a number.'],
    ['AI with a doctor in the loop', 'Lifestyle guidance is prepared by AI and reviewed by a doctor before it reaches you.'],
    ['A care team that follows up', 'A named Previu navigator and doctors who act on your results, not just a PDF.'],
  ];
  const about = `
<section class="about">
  <div class="about-head">
    <div class="about-kicker">About Previu</div>
    <div class="about-title">Know your health. <em>Before it needs knowing.</em></div>
  </div>
  <div class="about-h">Tests you can order with Previu</div>
  <div class="panels">${PANELS.map(([t, s, d]) => `
    <div class="panel"><div class="panel-t">${esc(t)}</div><div class="panel-s">${esc(s)}</div><div class="panel-d">${esc(d)}</div></div>`).join('')}
  </div>
  <p class="body small">Order from your Previu portal: <b>Order a lab test</b>, then choose a panel, your address and a collection slot. Prices and availability are shown in the portal.</p>
  <div class="about-h">What makes Previu different</div>
  <div class="diffs">${DIFFS.map(([t, d], i) => `
    <div class="diff"><div class="diff-n">${i + 1}</div><div><b>${esc(t)}</b><span>${esc(d)}</span></div></div>`).join('')}
  </div>
  <div class="cta"><div><b>Ready for your next check?</b><span>Open your Previu portal and order a lab test, or message your care team.</span></div><div class="cta-url">previu.health</div></div>
</section>`;

  // ── page shell + styles ────────────────────────────────────────────────
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Previu Health Intelligence Report — ${esc(fullName)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,500;1,600&display=swap" rel="stylesheet"/>
<style>
*{box-sizing:border-box;margin:0;padding:0}
/* Page numbers live in the @page bottom margin box. Chrome prints its own
   header/footer (URL, date) only on pages that have no margin boxes of their
   own, so the numbered pages carry one; the cover is a separate zero-margin
   named page (full bleed, no number). */
@page{size:A4;margin:0 0 14mm 0;
  @bottom-center{content:"Page " counter(page) " of " counter(pages);font-family:"Inter Tight",sans-serif;font-size:9px;color:#4A5568}}
@page cover{margin:0;@bottom-center{content:none}}
body{font-family:"Inter Tight",sans-serif;background:#fff;color:#1A2841;font-size:12px;line-height:1.5;padding:0 18mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
em{font-style:italic}
.muted{color:#4A5568;font-weight:400}

/* cover (full bleed, outside the running-header table) */
.cover{page:cover;margin:0 -18mm;height:296mm;position:relative;overflow:hidden;color:#fff;display:flex;flex-direction:column;
  background:linear-gradient(165deg,#0F1C30 0%,#1A2841 55%,#244068 100%);page-break-after:always;break-after:page}
.cover-ring{position:absolute;right:-60mm;top:-40mm;width:150mm;height:150mm;border-radius:50%;border:1.5px solid rgba(176,137,44,.45)}
.cover-ring::after{content:"";position:absolute;inset:14mm;border-radius:50%;border:1px solid rgba(176,137,44,.25)}
.cover-top{display:flex;align-items:center;gap:12px;padding:20mm 20mm 0;position:relative}
.cover-mark{width:34px;height:34px;border:1.5px solid #B0892C;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#E3C27A;font-family:"Cormorant Garamond",serif;font-style:italic;font-weight:600;font-size:17px}
.cover-brand{font-family:"Cormorant Garamond",serif;font-size:26px;font-weight:600;line-height:1}
.cover-tag{font-size:9px;letter-spacing:.2em;text-transform:uppercase;color:#E3C27A;margin-top:3px}
.cover-mid{padding:22mm 20mm 0;flex:0 0 auto;position:relative}
.cover-kicker{font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#E3C27A;font-weight:600;margin-bottom:10px}
.cover-title{font-family:"Cormorant Garamond",serif;font-size:54px;font-weight:500;line-height:1.02;letter-spacing:-.01em}
.cover-title em{color:#E3C27A}
.cover-sub{font-size:12.5px;color:rgba(255,255,255,.78);line-height:1.6;max-width:120mm;margin-top:12px}
.cover-card{margin-top:14mm;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:14px;padding:6mm 7mm}
.cover-name{font-family:"Cormorant Garamond",serif;font-size:30px;font-weight:500;margin-bottom:5mm}
.cover-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm 6mm}
.cl{font-size:8.5px;letter-spacing:.16em;text-transform:uppercase;color:#E3C27A;margin-bottom:2px}
.cv{font-size:13px;font-weight:600}
.cover-how{margin:auto 20mm 0;padding:7mm 0 0;border-top:1px solid rgba(255,255,255,.2)}
.cover-how-h{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:#E3C27A;font-weight:600;margin-bottom:3mm}
.cover-list{list-style:none;display:grid;grid-template-columns:1fr 1fr;gap:2.5mm 8mm}
.cover-list li{display:flex;gap:9px;align-items:flex-start}
.cover-list .ck{width:20px;height:20px;border-radius:50%;border:1px solid #B0892C;color:#E3C27A;font-size:9px;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-weight:600}
.cover-list b{display:block;font-size:11.5px}
.cover-list em{display:block;font-style:normal;font-size:9.5px;color:rgba(255,255,255,.7);line-height:1.4}
.cover-foot{display:flex;justify-content:space-between;padding:9mm 20mm 11mm;font-size:9.5px;letter-spacing:.08em;color:rgba(255,255,255,.75)}

/* running header / footer (repeating table rows: the one reliable way in print) */
.print-table{width:100%;table-layout:fixed;border-collapse:collapse}
.print-table>thead>tr>td,.print-table>tfoot>tr>td,.print-table>tbody>tr>td{padding:0}
.rep-hdr{display:flex;justify-content:space-between;align-items:center;padding:12px 0 8px;margin-bottom:14px;border-bottom:1px solid #D9CFB8;font-size:9.5px;color:#4A5568}
.rep-hdr b{color:#1A2841}
.rep-ftr{padding:9px 0 12px;margin-top:14px;border-top:1px solid #D9CFB8;text-align:center;color:#4A5568}
.rep-ftr-top{display:flex;justify-content:center;gap:10px;font-size:8.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#1A2841}
.rep-ftr-top i{font-style:normal;color:#B0892C}
.rep-ftr-note{max-width:150mm;margin:4px auto 0;font-size:8px;line-height:1.45}

/* type */
.sec-head{display:flex;align-items:baseline;gap:10px;margin:26px 0 12px;padding-bottom:8px;border-bottom:2px solid #1A2841;break-after:avoid;page-break-after:avoid}
.sec-num{font-family:"Inter Tight",sans-serif;font-size:11px;font-weight:600;color:#7A5A10;letter-spacing:.1em}
.sec-name{font-family:"Cormorant Garamond",serif;font-size:27px;font-weight:600;color:#1A2841}
.h3{font-size:10.5px;text-transform:uppercase;letter-spacing:.14em;font-weight:700;color:#1A2841;margin:18px 0 7px;break-after:avoid;page-break-after:avoid}
.body{font-size:12px;color:#2D3A52;line-height:1.6}
.body.small{font-size:10.5px;color:#4A5568;margin:4px 0 8px}
.keep{break-inside:avoid;page-break-inside:avoid}
.unit{font-size:10px;color:#4A5568}
.pill{display:inline-block;font-size:9.5px;font-weight:700;letter-spacing:.06em;padding:2px 9px;border-radius:99px;white-space:nowrap}
.flag-tag{display:inline-block;font-size:8.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6B4A08;background:#F2E4BE;border-radius:99px;padding:1px 7px;margin-left:6px;vertical-align:1px}
.r{text-align:right}

/* summary */
.alert{background:#8C2A2F;color:#fff;border-radius:10px;padding:10px 14px;margin-bottom:12px;font-size:12px}
.overall{display:flex;gap:14px;align-items:center;border-radius:12px;padding:14px 18px;margin-bottom:12px;break-inside:avoid}
.overall-state{font-size:11px;font-weight:800;letter-spacing:.14em;border:2px solid currentColor;border-radius:8px;padding:6px 10px}
.overall-head{font-family:"Cormorant Garamond",serif;font-size:21px;font-weight:600;line-height:1.15}
.overall-line{font-size:11.5px;margin-top:3px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(70px,1fr));gap:8px;margin-bottom:6px;break-inside:avoid}
.tile{border:1px solid #D9CFB8;border-radius:10px;padding:9px 10px;text-align:center}
.tile-v{font-family:"Cormorant Garamond",serif;font-size:28px;font-weight:600;line-height:1}
.tile-l{font-size:9.5px;letter-spacing:.08em;text-transform:uppercase;color:#4A5568;margin-top:3px}
.tile-total{background:#FBF7EE}
.steps{margin:0 0 4px 18px;font-size:12px}
.steps li{margin-bottom:4px}
.key{width:100%;border-collapse:collapse}
.key td{padding:5px 8px 5px 0;vertical-align:middle;font-size:11px;color:#2D3A52;border-bottom:1px solid #EFE7D6}
.key td:first-child{width:86px}

/* tables */
.mk{width:100%;border-collapse:collapse;margin-bottom:4px}
.mk th{text-align:left;padding:5px 8px 5px 0;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#4A5568;border-bottom:1.5px solid #1A2841}
.mk th.r{text-align:right}
.mk td{padding:7px 8px 7px 0;border-bottom:1px solid #E8DFC9;vertical-align:middle;font-size:11.5px;break-inside:avoid}
.mk td.nm{font-weight:600;color:#1A2841}
.mk td.val{font-family:"Cormorant Garamond",serif;font-size:15px;font-weight:600;white-space:nowrap}
.mk td.rng{color:#4A5568;font-size:10.5px}
.sys{width:100%;border-collapse:collapse}
.sys td{padding:6px 0;border-bottom:1px solid #E8DFC9;font-size:12px}
.grp{margin-bottom:8px}
.gloss{display:grid;grid-template-columns:auto 1fr;gap:5px 12px;font-size:11px}
.gloss dt{font-weight:700;color:#1A2841}
.gloss dd{color:#2D3A52}

/* trajectory */
.kicker{font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.16em;color:#7A5A10;margin-bottom:6px}
.headline{font-family:"Cormorant Garamond",serif;font-size:23px;font-weight:500;line-height:1.12}
.headline em{display:block;color:#7A5A10}
.rule{width:44px;height:2px;background:#B0892C;margin:9px 0 10px}
.caps{display:grid;grid-template-columns:1fr 1fr;gap:6px 16px;margin:10px 0 4px}
.caps div{border-left:2px solid #B0892C;padding-left:9px}
.caps b{display:block;font-size:11.5px}
.caps span{font-size:10px;color:#4A5568}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:10.5px;color:#2D3A52;margin:12px 0 4px;padding:8px 12px;background:#FBF7EE;border-radius:8px;break-inside:avoid}
.legend span{display:flex;align-items:center;gap:6px}
.lg{display:inline-block;width:22px;height:0;border-top:2px solid #1A2841}
.lg.dash{border-top-style:dashed}.lg.green{border-top-color:#3A7A4C}.lg.red{border-top-color:#B0432C}
.tcard{border:1px solid #D9CFB8;border-radius:12px;padding:12px 14px 10px;margin:12px 0}
.tcard-h{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:2px}
.tname{font-family:"Cormorant Garamond",serif;font-size:19px;font-weight:600;display:inline}
.tnow{font-family:"Cormorant Garamond",serif;font-size:24px;font-weight:600}
.tstats{display:grid;grid-template-columns:1fr;gap:10px;margin-top:6px;padding:9px 12px;background:#F6F1E4;border-radius:9px}
.fc-row{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8px;margin-top:8px;break-inside:avoid}
.fc-plan{background:#FDF3E3;border:1px solid #F0DCB6;border-radius:10px;padding:8px 10px;grid-column:span 1}
.fc-tile{border-radius:10px;padding:8px 10px;border:1px solid transparent}
.fc-tile.bad{background:#FDF0F0;border-color:#F2D4D4}.fc-tile.good{background:#E8F5EE;border-color:#C9E6D6}
.fc-l{font-size:8.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#7A5A10}
.fc-tile.bad .fc-l,.fc-tile.bad .fc-d{color:#8C2A2F}.fc-tile.good .fc-l,.fc-tile.good .fc-d{color:#245A33}
.fc-big{font-family:"Cormorant Garamond",serif;font-size:16px;font-weight:600;line-height:1.15;color:#0F1C30;margin-top:3px}
.fc-sub{font-size:9px;color:#4A5568;margin-top:1px}
.fc-v{font-family:"Cormorant Garamond",serif;font-size:21px;font-weight:600;line-height:1.1;color:#1A2841;margin-top:3px}
.fc-v small{font-family:"Inter Tight",sans-serif;font-size:9.5px;font-weight:400;color:#4A5568}
.fc-d{font-size:9.5px;font-weight:700;margin-top:1px}
.fc-same,.fc-none{grid-column:span 2;background:#F6F1E4;border-radius:10px;padding:9px 11px;font-size:10.5px;color:#4A5568;align-self:stretch;display:flex;align-items:center;gap:4px}
.fc-same b{font-family:"Cormorant Garamond",serif;font-size:18px;color:#245A33}
.tl{font-size:9px;letter-spacing:.06em;text-transform:uppercase;color:#4A5568;line-height:1.3;margin-bottom:2px}
.tv{font-family:"Cormorant Garamond",serif;font-size:16px;font-weight:600}

/* action items */
.ag{margin-bottom:4px}
.action{display:grid;grid-template-columns:18px 1fr auto;gap:12px;align-items:start;border:1px solid #D9CFB8;border-radius:10px;padding:11px 14px;margin-bottom:7px}
.box{width:15px;height:15px;border:1.5px solid #1A2841;border-radius:3px;margin-top:2px}
.at{font-family:"Cormorant Garamond",serif;font-size:16px;font-weight:600;line-height:1.2}
.abody{font-size:11px;color:#4A5568;margin-top:3px}
.aw{text-align:right;font-size:11.5px;font-weight:600;color:#1A2841;max-width:34mm}
.aw span{display:block;font-size:8.5px;letter-spacing:.12em;text-transform:uppercase;color:#4A5568;font-weight:600}

/* lifestyle */
.ls-badge{display:inline-block;font-size:9px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;background:#DAE7D8;color:#245A33;border-radius:99px;padding:3px 10px;margin-bottom:9px}
.ls{border:1px solid #D9CFB8;border-radius:12px;padding:12px 16px;background:#FBF7EE}
.ls-pt{margin-bottom:11px;break-inside:avoid}.ls-pt:last-child{margin-bottom:0}
.ls-l{font-size:9px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#4A5568;margin-bottom:2px}
.ls-m{font-size:12px;font-weight:600}
.ls-w{font-size:11px;color:#4A5568;margin-top:2px}

/* about Previu (own page) */
.about{break-before:page;page-break-before:always;padding-top:4px;min-height:236mm;display:flex;flex-direction:column}
.about .cta{margin-top:auto}
.about-head{background:linear-gradient(165deg,#0F1C30,#1A2841 60%,#244068);color:#fff;border-radius:14px;padding:12mm 10mm 11mm;margin-bottom:8mm}
.about-kicker{font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:#E3C27A;font-weight:600}
.about-title{font-family:"Cormorant Garamond",serif;font-size:36px;font-weight:500;line-height:1.1;margin-top:5px}
.about-title em{color:#E3C27A}
.about-h{font-size:11.5px;letter-spacing:.16em;text-transform:uppercase;font-weight:700;color:#1A2841;margin:8mm 0 4mm}
.panels{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.panel{border:1px solid #D9CFB8;border-top:3px solid #B0892C;border-radius:10px;padding:12px 14px;break-inside:avoid}
.panel-t{font-family:"Cormorant Garamond",serif;font-size:18px;font-weight:600}
.panel-s{font-size:11px;color:#7A5A10;font-weight:600;margin:1px 0 4px;line-height:1.3}
.panel-d{font-size:11px;color:#2D3A52;line-height:1.5}
.diffs{display:grid;grid-template-columns:1fr 1fr;gap:14px 18px}
.diff{display:flex;gap:9px;align-items:flex-start;break-inside:avoid}
.diff-n{width:22px;height:22px;border-radius:50%;background:#1A2841;color:#E3C27A;font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.diff b{display:block;font-size:12.5px}
.diff span{display:block;font-size:11px;color:#4A5568;line-height:1.45}
.cta{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8mm;background:#FBF7EE;border:1px solid #D9CFB8;border-radius:12px;padding:10px 16px}
.cta b{display:block;font-family:"Cormorant Garamond",serif;font-size:18px}
.cta span{font-size:10.5px;color:#4A5568}
.cta-url{font-weight:700;color:#7A5A10;font-size:13px;letter-spacing:.04em}
</style></head>
<body>
${cover}
<table class="print-table"><thead><tr><td>
  <div class="rep-hdr"><span><b>Previu</b> · Health Intelligence Report</span><span><b>${esc(fullName)}</b> · ${esc(idLabel)} ${esc(idValue)}</span></div>
</td></tr></thead>
<tfoot><tr><td>
  <div class="rep-ftr">
    <div class="rep-ftr-top"><span>Private &amp; confidential</span><i>·</i><span>previu.health</span></div>
    <div class="rep-ftr-note">For information only; not a diagnosis. Please discuss your results with your doctor or Previu care team. © ${year} Previu Health.</div>
  </div>
</td></tr></tfoot>
<tbody><tr><td>
${summary}
${markersSec}
${trajectory}
${actionsSec}
${lifestyle}
${about}
</td></tr></tbody></table>
</body></html>`;
};
