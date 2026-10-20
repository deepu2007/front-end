// src/utils/patientReportPrint.js
//
// The PATIENT's downloadable report (Download PDF on the results page, and the
// chat "download my report" tool). It is deliberately its own document, not a
// printout of the on-screen tabs: a screen is for exploring, a PDF is for
// keeping, sharing with a family doctor, and reading on paper. So this one is
// written for a reader who has never seen the app.
//
// Layout follows the Figma "Health Intelligence Report" export: fixed A4 pages,
// each one a self-contained <section class="pg"> with its own header and footer
// (no running table header), so what you see is what prints:
//
//   01 cover
//   02 how to read this report + what the levels mean
//   03 Your Summary
//   04 Results at a glance            (systems, needs attention, worth watching)
//   05+ Your healthy foundation       (optimal markers, 23 rows a page)
//      What these markers mean        (glossary)
//   08+ Trajectory                    (only when there are earlier draws)
//      Your Action Items
//      Lifestyle                      (inside the action-plan page)
//      About Previu
//
// Severity words follow the Clinical Operating Architecture v9.8 (Section 1.2,
// canonical threshold registry): a marker is OPTIMAL, WATCHFUL, AMBER, RED or
// CRITICAL; the overall state is GREEN, AMBER, RED or CRITICAL. This file never
// invents its own levels.
//
// The staff report (triageReportPrint.js) keeps its own layout. This builder is
// called from buildPrintHtml() when readOnly is true; everything it needs that
// lives there (marker parsing, trajectory marker choice) is handed in via
// `helpers` so the two files do not import each other.
//
// Fonts: the reference export is set in DejaVu Sans. It is not on every
// machine, so the stack falls back to Verdana (same proportions) and then the
// system sans-serif; nothing is downloaded, so printing works offline.
//
// Colours are literal hex: this window has no app stylesheet. They are declared
// once, as custom properties on :root inside the document, below.

import {
  buildActionPlan,
  deserializeActionPlan,
  buildMarkerChartData,
  trajectoryCoverage,
  matchesMarkerName,
  isHigherBetter,
  lifestyleReviewers,
  priorDraws,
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
const fmtShort = (d) => {
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? '—'
    : dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }).toUpperCase();
};

/** "LDL CHOLESTEROL - DIRECT" -> "LDL Cholesterol - Direct"; keeps short acronyms. */
export const friendlyName = (raw) => {
  const name = String(raw ?? '').trim();
  if (!name) return '—';
  if (name !== name.toUpperCase()) return name; // already mixed case: leave it
  const SPECIAL = { HBA1C: 'HbA1c', 'HS-CRP': 'hs-CRP', APOB: 'ApoB', APOA1: 'ApoA1', 'TG/HDL': 'TG/HDL',
    VLDL: 'VLDL', MCHC: 'MCHC', EGFR: 'eGFR', 'HOMA-IR': 'HOMA-IR', HBSAG: 'HBsAg' };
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
const cap = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1).toLowerCase();

// Per level: pill background / text, and the text colour used for a count or a
// system name. Values are the ones in the reference design.
const LEVEL = {
  OPTIMAL:  { bg: '#e1f0e6', fg: '#347453', num: '#3c825c' },
  WATCHFUL: { bg: '#f3edd8', fg: '#85702e', num: '#9d853d' },
  AMBER:    { bg: '#f6ecd4', fg: '#9d7129', num: '#c17a38' },
  RED:      { bg: '#f7e7e4', fg: '#bd5c56', num: '#bd5c56' },
  CRITICAL: { bg: '#eedfdf', fg: '#923c3c', num: '#923c3c' },
};
const pill = (sev) => {
  const w = levelWord(sev);
  return `<span class="pill ${LEVEL[w] ? 'lv-' + w.toLowerCase() : ''}">${esc(w)}</span>`;
};

// What each severity means, in the reader's words.
const SEVERITY_KEY = [
  ['OPTIMAL',  'In the best range for you. Keep doing what you are doing.'],
  ['WATCHFUL', 'Slightly outside the best range. Good habits and a re-check are usually enough.'],
  ['AMBER',    'Outside the healthy range. Worth acting on and re-testing.'],
  ['RED',      'Clearly out of range. Please review it with your doctor.'],
  ['CRITICAL', 'Needs prompt medical attention.'],
];

// One-line explanations for markers a patient is likely to meet: [match, title, text].
// Matched by substring on the lower-cased marker name; one card per entry.
const GLOSSARY = [
  ['procalcitonin', 'Procalcitonin', 'A blood marker that rises with serious bacterial infection. It helps your doctor judge how likely an infection is.'],
  ['culture', 'Culture', 'A test that checks whether bacteria grow from a blood or urine sample. “No growth” is the reassuring result.'],
  ['apob', 'ApoB', 'Counts the particles that can clog arteries. It is a more precise heart-risk signal than LDL alone.'],
  ['hba1c', 'HbA1c', 'Your average blood sugar over roughly the last three months.'],
  ['glucose', 'Fasting glucose', 'The sugar in your blood after an overnight fast.'],
  ['tg/hdl', 'TG/HDL Ratio', 'A simple signal of insulin resistance and heart risk.'],
  ['trig/hdl', 'TG/HDL Ratio', 'A simple signal of insulin resistance and heart risk.'],
  ['ldl', 'LDL Cholesterol', 'The “bad” cholesterol that can build up in artery walls.'],
  ['hdl', 'HDL Cholesterol', 'The “good” cholesterol that helps clear fat from your blood.'],
  ['triglycerides', 'Triglycerides', 'Fats in your blood that rise with sugar, refined carbs, and alcohol.'],
  ['homocysteine', 'Homocysteine', 'An amino acid linked to heart and blood-vessel health and to low B12 or folate.'],
  ['uric acid', 'Uric Acid', 'A waste product. When high it can cause gout and strain the kidneys.'],
  ['crp', 'hs-CRP', 'Measures low-grade inflammation in the body.'],
  ['alanine', 'ALT (SGPT)', 'A liver enzyme that rises when the liver is under strain, for example with fatty liver.'],
  ['sgpt', 'ALT (SGPT)', 'A liver enzyme that rises when the liver is under strain, for example with fatty liver.'],
  ['aspartate', 'AST (SGOT)', 'An enzyme found in the liver and muscles.'],
  ['ggt', 'GGT', 'A liver enzyme that is sensitive to alcohol and fatty liver.'],
  ['creatinine', 'Creatinine', 'A waste product used to check how well your kidneys filter.'],
  ['tsh', 'TSH', 'Shows how hard your brain is nudging your thyroid. It is the main thyroid check.'],
  ['vitamin d', 'Vitamin D', 'Supports bones, muscles, and immunity.'],
  ['b12', 'Vitamin B12', 'Supports nerves and red blood cells.'],
  ['ferritin', 'Ferritin', 'Shows your body’s iron stores.'],
  ['lymphocyte', 'Lymphocytes', 'White blood cells that fight infection.'],
  ['monocyte', 'Monocytes', 'White blood cells that clear damaged cells and fight infection.'],
  ['pcv', 'PCV', 'Haematocrit: the share of your blood made up of red cells.'],
  ['hemoglobin', 'Haemoglobin', 'Carries oxygen in your blood.'],
  ['haemoglobin', 'Haemoglobin', 'Carries oxygen in your blood.'],
];
const glossaryFor = (name) => {
  const n = String(name || '').toLowerCase();
  // "TG/HDL" must win over "HDL", "ApoB" over nothing: first hit in list order.
  return GLOSSARY.find(([k]) => n.includes(k)) || null;
};

// Body systems, as the reader meets them.
const SYSTEM_LABEL = { HEMATOLOGIC: 'Haematologic', HEMATOLOGICAL: 'Haematologic' };
const systemLabel = (s) => SYSTEM_LABEL[String(s).toUpperCase()] || cap(s);
const SYSTEM_ORGAN = { RENAL: 'kidney', HEPATIC: 'liver', THYROID: 'thyroid', METABOLIC: 'metabolic',
  CARDIOVASCULAR: 'heart', HEMATOLOGIC: 'blood', HAEMATOLOGIC: 'blood', NUTRITIONAL: 'nutrient' };

const joinList = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')}, ${items[items.length - 1]}`);

// ── trajectory chart ───────────────────────────────────────────────────────

/** Smooth monotone curve through points ([x, y] px): no overshoot between draws. */
const smoothPath = (pts) => {
  if (pts.length < 2) return '';
  const n = pts.length;
  const dx = [], m = [];
  for (let i = 0; i < n - 1; i++) { dx.push(pts[i + 1][0] - pts[i][0]); m.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1)); }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${(pts[i][0] + h).toFixed(1)},${(pts[i][1] + t[i] * h).toFixed(1)} ${(pts[i + 1][0] - h).toFixed(1)},${(pts[i + 1][1] - t[i + 1] * h).toFixed(1)} ${pts[i + 1][0].toFixed(1)},${pts[i + 1][1].toFixed(1)}`;
  }
  return d;
};

/** One filled line chart of a marker's real readings, placed by date. */
const areaChart = (cd, tone, { w = 300, h = 100 } = {}) => {
  // Several reports can carry the same draw date; one reading a day, the latest.
  const byDay = new Map();
  cd.drawDates.forEach((d, i) => byDay.set(new Date(d).toDateString(), [new Date(d).getTime(), cd.points[i]]));
  const pairs = [...byDay.values()].sort((a, b) => a[0] - b[0]);
  const vals = pairs.map(p => p[1]);
  const ts = pairs.map(p => p[0]);
  if (vals.length < 2) return '';
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = hi - lo || Math.abs(hi) * 0.1 || 1;
  const yMin = lo - span * 0.38, yMax = hi + span * 0.04;
  const t0 = ts[0], t1 = ts[ts.length - 1];
  const px = vals.map((v, i) => [
    ((ts[i] - t0) / ((t1 - t0) || 1)) * w,
    h - ((v - yMin) / (yMax - yMin)) * h,
  ]);
  const line = smoothPath(px);
  const col = tone === 'bad' ? '#bd5c56' : '#438b65';
  const fill = tone === 'bad' ? '#f7e7e4' : '#e0f0e5';
  return `<svg class="achart" viewBox="0 0 ${w} ${h + 2}" preserveAspectRatio="none" width="100%" height="${h * 0.72}pt">
    <path d="${line} L${w},${h} L0,${h} Z" fill="${fill}"/>
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
  </svg>`;
};

// ── the document ───────────────────────────────────────────────────────────

const ROWS_PER_OPTIMAL_PAGE = 23;
const GLOSSARY_PER_PAGE = 15;

export const buildPatientPrintHtml = ({
  reportId, patient, triage, markers, missing = [], healthRecord, history: rawHistory = [],
  m3 = { scored: [], unscored: [], systems: {} },
  // Optimal markers (the "healthy foundation") are listed only when asked for.
  showOptimal = false,
  helpers,
}) => {
  const { parseHistoryMarkers, pickTrajectoryMarkers } = helpers;
  const history = priorDraws(rawHistory, triage, healthRecord?.drawDate || triage?.drawDate || triage?.createdAt);

  const fullName = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim() || 'Patient';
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
  // Markers the registry classified but policy keeps out of the score (procalcitonin, blood / urine culture) still have a
  // level, and the patient should see them at it.
  const scored = [...(m3.scored || []),
    ...(m3.unscored || []).filter(m => m && m.reason === 'EXCLUDED_FROM_SCORING' && m.severity)];
  const hasScored = scored.length > 0;

  // ── data prep ──────────────────────────────────────────────────────────
  // Marker rows: the Deterministic Model's scored list carries the v9.8 level
  // per marker. If a report has none, fall back to the AI marker statuses.
  const rows = hasScored
    ? scored.map(m => ({ name: m.name || m.code, value: m.value, unit: m.unit, range: m.range, level: levelWord(m.severity), code: m.code }))
    : markers.map(m => ({ name: m.name, value: m.value, unit: m.unit, range: m.range,
        level: m.status === 'bad' ? 'RED' : m.status === 'warn' ? 'AMBER' : 'OPTIMAL' }));
  const inLevels = (levels) => rows.filter(r => levels.includes(r.level));
  const attention = inLevels(['CRITICAL', 'RED']);
  const watching = inLevels(['WATCHFUL', 'AMBER']);
  const optimal = showOptimal ? inLevels(['OPTIMAL']) : [];
  const count = (levels) => inLevels(levels).length;

  // Overall state, in the v9.8 words (GREEN / AMBER / RED).
  const lvl = String(triage?.consensusRiskLevel || '').toLowerCase();
  const overall = lvl === 'high' ? 'RED' : lvl === 'moderate' || lvl === 'medium' ? 'AMBER' : lvl === 'low' ? 'GREEN' : null;

  const systems = Object.entries(m3.systems || {});
  const calmSystems = systems.filter(([, sev]) => levelWord(sev) === 'OPTIMAL')
    .map(([s]) => SYSTEM_ORGAN[String(s).toUpperCase()] || String(s).toLowerCase());

  // The ring: a health score out of 100. The triage's consensus risk score runs
  // the other way (higher = riskier), so it is inverted. Without a risk score
  // there is no score and no ring (the hero takes the full width).
  const healthScore = (() => {
    const r = Number(triage?.consensusRiskScore);
    return Number.isFinite(r) && r > 0 && r <= 100 ? Math.round(100 - r) : null;
  })();

  const HERO = {
    GREEN: { pill: 'Most results are healthy',
      head: attention.length + watching.length ? 'You have a strong foundation. A few markers need focused attention.' : 'You have a strong foundation. Keep it going.',
      line: 'Keep up your current habits and re-test as advised.' },
    AMBER: { pill: 'Some results need attention',
      head: 'Most of your picture is steady. A few results are worth acting on.',
      line: 'None of this is an emergency, but it is worth acting on. Start with the steps on the right.' },
    RED:   { pill: 'Some results need prompt attention',
      head: 'Some of your results need prompt attention.',
      line: 'Please review this report with your doctor or Previu care team soon.' },
  };
  const hero = overall ? HERO[overall] : null;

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

  // ── page frame ─────────────────────────────────────────────────────────
  const pages = []; // { cls, label, body, foot? }
  const addPage = (cls, label, body, foot) => pages.push({ cls, label, body, foot });

  const titleBlock = (kicker, title, right = '') => `
<div class="kick">${esc(kicker)}</div>
<div class="title-row"><h2 class="title">${title}</h2>${right}</div>`;
  const chip = (text, tone = 'good', dot = true) => `<span class="chip ${tone}">${dot ? '<i></i>' : ''}${esc(text)}</span>`;

  // ── 01 cover ───────────────────────────────────────────────────────────
  const cover = `
<section class="pg cover">
  <div class="cover-ring"></div><div class="cover-blob"></div>
  <div class="hdr">
    <div class="brand"><span class="mark light"><svg viewBox="0 0 20 20" width="10.5pt" height="10.5pt"><path d="M10 3.2 11.7 8.3 16.8 10 11.7 11.7 10 16.8 8.3 11.7 3.2 10 8.3 8.3Z" fill="none" stroke="#173f30" stroke-width="1.5" stroke-linejoin="round"/></svg></span><span class="brand-t">previu</span></div>
    <div class="hdr-r">Private &amp; confidential</div>
  </div>
  <div class="cover-kick">Health Intelligence Report</div>
  <h1 class="cover-title">Your health,<br><span>understood.</span></h1>
  <p class="cover-sub">A personalised reading of your blood test, calibrated for Indian bodies. See what your results mean, where each marker is heading, and what to do next.</p>
  <div class="cover-card">
    <div class="cc"><div class="cl">Prepared for</div><div class="cname">${esc(fullName)}</div>${labName ? `<div class="clab">Lab · ${esc(labName)}</div>` : ''}</div>
    <div class="cc"><div class="cl">${esc(idLabel)}</div><div class="cv">${esc(idValue)}</div></div>
    <div class="cc"><div class="cl">Sample date</div><div class="cv">${esc(drawDate)}</div></div>
    <div class="cc"><div class="cl">Report date</div><div class="cv">${esc(generated)}</div></div>
  </div>
</section>`;

  // Section numbers mirror what is actually present.
  let n = 0; const num = () => String(++n).padStart(2, '0');
  const sSummary = num(), sMarkers = num();
  const sTraj = hasTrajectory ? num() : null;
  const sActions = num(), sLifestyle = num();

  // ── 02 how to read ─────────────────────────────────────────────────────
  const contents = [
    [sSummary, 'Your Summary', 'Your overall result in plain language, and what to look at first.'],
    [sMarkers, 'Markers', showOptimal ? 'Every marker we measured, grouped by how much attention it needs.' : 'The markers that need attention or are worth watching.'],
    ...(hasTrajectory ? [[sTraj, 'Trajectory', 'How your key markers have moved over time, and where they are heading.']] : []),
    [sActions, 'Your Action Items', 'The practical next steps, in order.'],
    [sLifestyle, 'Lifestyle', 'Everyday changes, reviewed by your doctor.'],
    ['+', 'About Previu', 'Tests you can order and what makes Previu different.'],
  ];
  addPage('', `${fullName.toUpperCase()} · ${idValue}`, `
<div class="kick">How to read this report</div>
<h2 class="title">Everything you need,<br>in the right order.</h2>
<div class="toc">${contents.map(([k, t, d]) => `
  <div class="toc-i"><span class="toc-n">${esc(k)}</span><div><div class="toc-t">${esc(t)}</div><div class="toc-d">${esc(d)}</div></div></div>`).join('')}
</div>
<div class="kick lvl-kick">What the levels mean</div>
<div class="lvl-row">${SEVERITY_KEY.map(([w, d]) => `
  <div class="lvl lv-${w.toLowerCase()}"><div class="lvl-t">${w}</div><div class="lvl-d">${esc(d)}</div></div>`).join('')}
</div>
<div class="banner"><div class="banner-t">Private. Secure. Yours for life.</div><div class="banner-d">Your report is designed to help you have a more informed conversation with your doctor or Previu care team.</div></div>`);

  // ── 03 summary ─────────────────────────────────────────────────────────
  const tiles = [
    ...(showOptimal ? [['Optimal', count(['OPTIMAL']), 'OPTIMAL']] : []),
    ['Watchful', count(['WATCHFUL']), 'WATCHFUL'],
    ['Amber', count(['AMBER']), 'AMBER'],
    ['Red', count(['RED']), 'RED'],
    ...(count(['CRITICAL']) ? [['Critical', count(['CRITICAL']), 'CRITICAL']] : []),
  ];
  const topSteps = actions.slice(0, 3);
  const RING_R = 58.35, RING_C = 2 * Math.PI * RING_R;
  const ring = healthScore == null ? '' : `
<svg class="ring" viewBox="0 0 128 128" width="100%" height="100%">
  <circle cx="64" cy="64" r="${RING_R}" fill="none" stroke="#e8eee8" stroke-width="11.3"/>
  <circle cx="64" cy="64" r="${RING_R}" fill="none" stroke="#59ac7c" stroke-width="11.3" stroke-linecap="butt"
    stroke-dasharray="${(RING_C * healthScore / 100).toFixed(1)} ${RING_C.toFixed(1)}" transform="rotate(-90 64 64)"/>
</svg>`;
  // The "What this means" column holds ~700 characters; longer text is cut at a sentence.
  const meansText = (() => {
    const t = (triage?.claudeKeyFindings || '').trim();
    if (t.length <= 700) return t;
    const cut = t.slice(0, 700);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\n'));
    return end > 300 ? cut.slice(0, end + 1) : `${cut.trimEnd()}…`;
  })();

  addPage('', `${fullName.toUpperCase()} · ${idValue}`, `
${titleBlock(`${sSummary} / Your summary`, 'The big picture', overall ? chip(`Overall result: ${overall.toLowerCase()}`, overall === 'GREEN' ? 'good' : overall === 'AMBER' ? 'amber' : 'red') : '')}
<div class="sum-top${healthScore == null ? ' no-score' : ''}">
  <div class="hero">
    ${hero ? `<span class="hero-pill"><i></i>${esc(hero.pill)}</span>
    <div class="hero-h">${esc(hero.head)}</div>
    <p class="hero-p">${esc(hero.line)}${calmSystems.length ? ` Your ${esc(joinList(calmSystems.slice(0, 4)))} markers are all within normal range.` : ''}</p>` : `<div class="hero-h">Your results at a glance</div>`}
  </div>
  ${healthScore == null ? '' : `<div class="score">
    <div class="ring-wrap">${ring}<div class="ring-n">${healthScore}</div><div class="ring-l">Health score</div></div>
    <div class="score-c">${rows.length} markers checked</div>
  </div>`}
</div>
${rows.length ? `<div class="tiles">${tiles.map(([l, v, k]) => `
  <div class="tile"><div class="tile-v" style="color:${LEVEL[k].num}">${v}</div><div class="tile-l">${l}</div></div>`).join('')}
</div>` : ''}
<div class="sum-cols">
  <div>
    <div class="h3">What this means</div>
    <p class="body">${meansText ? esc(meansText) : esc(hero ? hero.line : '')}</p>
  </div>
  <div>
    <div class="h3">Your next steps</div>
    ${topSteps.map((a, i) => `<div class="step"><span class="step-n">${i + 1}</span><b>${esc(a.title || '')}</b>${a.window ? `<em>${esc(a.window)}</em>` : ''}</div>`).join('')}
  </div>
</div>`);

  // ── 04 results at a glance ─────────────────────────────────────────────
  // Column widths per table, as a share of the page width, taken from the reference.
  const COLS = {
    att:   [20.4, 26.2, 38.4, 15.0],
    watch: [39.4, 18.9, 24.4, 17.3],
    opt1:  [39.2, 19.8, 24.9, 16.1],
    opt2:  [39.6, 21.4, 24.7, 14.3],
  };
  const tbl = (items, { big = false, cols = 'watch' } = {}) => `
<table class="mk${big ? ' big' : ''}">
  <colgroup>${COLS[cols].map(w => `<col style="width:${w}%">`).join('')}</colgroup>
  <thead><tr><th>Marker</th><th>Your result</th><th>Healthy range</th><th>Level</th></tr></thead>
  <tbody>${items.map(r => `
    <tr>
      <td class="nm">${esc(friendlyName(r.name))}</td>
      <td class="val">${esc(r.value ?? '—')}${r.unit ? `${r.unit.trim().startsWith('%') ? '' : ' '}${esc(friendlyUnit(r.unit))}` : ''}</td>
      <td class="rng">${esc(friendlyUnit(r.range || '—'))}</td>
      <td class="lv">${pill(r.level)}</td>
    </tr>`).join('')}
  </tbody>
</table>`;
  const groupHead = (title, k) => `<div class="grp-h"><span>${esc(title)}</span>${k == null ? '' : `<em>${k} MARKER${k === 1 ? '' : 'S'}</em>`}</div>`;

  const needChip = attention.length
    ? chip(`${attention.length} need attention`, 'red') : chip('Nothing needs attention', 'good');
  const sysCards = systems.length ? `
<p class="lead">Each body system is classified by its most concerning marker.</p>
<div class="sys">${systems.map(([sys, sev]) => `
  <div class="sys-c"><div class="sys-n">${esc(systemLabel(sys))}</div><div class="sys-v" style="color:${(LEVEL[levelWord(sev)] || LEVEL.OPTIMAL).fg}">${esc(cap(levelWord(sev)))}</div></div>`).join('')}
</div>` : '';

  // Results pages. Page 4 holds the systems, then the attention list, then the
  // watching list while there is room; whatever does not fit continues on the
  // pages after it. Heights are the reference's: a row is ~23pt (27pt in the
  // larger "needs attention" table) and each table's heading + header ~58pt.
  const PAGE_ROOM = 640;                                   // pt below the title block
  const sysCost = systems.length ? 22 + Math.ceil(systems.length / 4) * 52.5 : 0;
  const resultPages = [];
  let cur = { att: [], watch: [], attCont: false, watchCont: false };
  let room = PAGE_ROOM - sysCost;
  const nextPage = () => { resultPages.push(cur); cur = { att: [], watch: [], attCont: false, watchCont: false }; room = PAGE_ROOM; };
  const flow = (rows, key, rowH) => {
    let i = 0;
    while (i < rows.length) {
      const fit = Math.floor((room - 58) / rowH);
      if (fit < 1) { nextPage(); continue; }
      const take = rows.slice(i, i + fit);
      cur[key] = take; cur[key + 'Cont'] = i > 0;
      room -= 58 + take.length * rowH; i += take.length;
      if (i < rows.length) nextPage();
    }
  };
  flow(attention, 'att', 27);
  flow(watching, 'watch', 23.1);
  // The healthy foundation starts straight after the results, on the same page,
  // when at least three rows fit; the rest continue on its own pages.
  const fitOpt = Math.floor((room - 58) / 23.1);
  const optHere = optimal.length && fitOpt >= 3 ? optimal.slice(0, fitOpt) : [];
  const optRest = optimal.slice(optHere.length);
  cur.opt = optHere;
  resultPages.push(cur);

  const resultsFirstPage = pages.length;
  resultPages.forEach((pg, i) => addPage('', 'Health intelligence report', `
${titleBlock(`${sMarkers} / Markers`, 'Results at a glance', i === 0 ? needChip : chip('Continued', 'good', false))}
${i === 0 ? sysCards : ''}
${pg.att.length ? `${groupHead(pg.attCont ? 'Needs attention (continued)' : 'Needs attention', pg.attCont ? null : attention.length)}${tbl(pg.att, { big: true, cols: 'att' })}` : ''}
${pg.watch.length ? `${groupHead(pg.watchCont ? 'Worth watching (continued)' : 'Worth watching', pg.watchCont ? null : watching.length)}${tbl(pg.watch)}` : ''}
${pg.opt && pg.opt.length ? `${groupHead('Your healthy foundation', optimal.length)}${tbl(pg.opt)}` : ''}`));

  // Room (pt) left on the page that ends up last in the markers section, for the glossary to start on it.
  const lastResultsRoom = room - (optHere.length ? 58 + optHere.length * 23.1 : 0);
  let tailPage = resultsFirstPage + resultPages.length - 1;
  let tailRoom = lastResultsRoom;

  // ── 05 the healthy foundation ──────────────────────────────────────────
  for (let i = 0; i < optRest.length; i += ROWS_PER_OPTIMAL_PAGE) {
    addPage('', 'Markers · in a good range', `
${titleBlock(`${sMarkers} / Markers`, 'Your healthy foundation', i === 0 && !optHere.length ? chip(`${optimal.length} optimal`, 'good') : chip('Continued', 'good', false))}
<div class="tbl-top">${tbl(optRest.slice(i, i + ROWS_PER_OPTIMAL_PAGE), { cols: i === 0 && !optHere.length ? 'opt1' : 'opt2' })}</div>`);
  }
  if (optRest.length) {
    // the last foundation page: its table starts 29pt below the content top and each row is 23.1pt
    tailPage = pages.length - 1;
    tailRoom = PAGE_ROOM - (29 + (optRest.length % ROWS_PER_OPTIMAL_PAGE || ROWS_PER_OPTIMAL_PAGE) * 23.1);
  }

  // ── 02 what these markers mean ─────────────────────────────────────────
  const seen = new Set();
  const gloss = [...attention, ...watching].map(r => glossaryFor(r.name)).filter(Boolean)
    .filter(g => (seen.has(g[1]) ? false : (seen.add(g[1]), true)));
  const glossCard = (g) => `
  <div class="gl"><div class="gl-t">${esc(g[1])}</div><div class="gl-d">${esc(g[2])}</div></div>`;
  // The glossary starts straight after the last table when a heading and one row of cards (3, ~84pt) fit; the rest continues
  // on its own pages.
  const fitGlossRows = Math.floor((tailRoom - 44) / 84);
  const glossHere = gloss.length && fitGlossRows >= 1 ? gloss.slice(0, fitGlossRows * 3) : [];
  const glossRest = gloss.slice(glossHere.length);
  if (glossHere.length) {
    pages[tailPage].body += `
${groupHead('What these markers mean')}
<div class="gloss inline">${glossHere.map(glossCard).join('')}</div>`;
  }
  for (let i = 0; i < glossRest.length; i += GLOSSARY_PER_PAGE) {
    addPage('', 'Understand your markers', `
${titleBlock(`${sMarkers} / Markers`, glossHere.length ? 'What these markers mean' : 'What these markers mean', glossHere.length ? chip('Continued', 'good', false) : '')}
<div class="gloss">${glossRest.slice(i, i + GLOSSARY_PER_PAGE).map(glossCard).join('')}</div>`);
  }

  // ── 03 trajectory ──────────────────────────────────────────────────────
  if (hasTrajectory) {
    const currentDrawDate = healthRecord?.drawDate ? new Date(healthRecord.drawDate) : new Date(triage?.createdAt || Date.now());
    const drawCount = history.length + 1;

    const tableMarkers = pickTrajectoryMarkers(8);
    const priorHdr = [...history].reverse().slice(-8);
    const mover = (m) => {
      const prior = history.map(h => {
        try {
          const pm = parseHistoryMarkers(h).find(x => matchesMarkerName(x.name, m.name));
          return pm ? pm.value : null;
        } catch { return null; }
      });
      const prev = prior.find(v => v != null);
      const curr = parseFloat(m.value), pre = parseFloat(prev);
      const delta = !Number.isNaN(curr) && !Number.isNaN(pre) ? +(curr - pre).toFixed(2) : null;
      // Ratios (TG/HDL) fall when things improve, even though the name contains HDL.
      const higher = /ratio/i.test(m.name) ? false : isHigherBetter(m.name);
      const good = delta === null || delta === 0 ? null : (higher ? delta > 0 : delta < 0);
      return { m, prior, delta, good };
    };
    const movers = tableMarkers.map(mover);
    // The headline numbers favour the markers people act on first (lipids, then
    // uric acid and ApoB), then whatever else moved.
    const FIRST = ['hdl', 'triglycerides', 'uric', 'apo', 'ldl', 'hba1c', 'glucose'];
    const prio = (m) => { const i = FIRST.findIndex(k => String(m.name).toLowerCase().includes(k)); return i < 0 ? FIRST.length : i; };
    const glance = movers.filter(x => x.delta && !/ratio/i.test(x.m.name)).sort((a, b) => prio(a.m) - prio(b.m)).slice(0, 3);
    const statLabel = (m) => {
      const base = friendlyName(m.name).replace(/ — Direct$/i, '').replace(/ \(SGPT\)$/, '');
      const acr = base.match(/^(HDL|LDL|VLDL)\b/i);
      return acr ? `${acr[1]} ${friendlyUnit(m.unit)}`.trim() : base;
    };
    const signed = (d) => `${d > 0 ? '+' : '−'}${Math.abs(d)}`;
    const short = (nm) => friendlyName(nm).replace(/ — Direct$/i, '').replace(/ \(SGPT\)$/, '');
    const uniq = (list) => list.filter((v, i) => list.indexOf(v) === i);
    const byPrio = (list) => [...list].sort((a, b) => prio({ name: a }) - prio({ name: b }));
    const goodNames = byPrio(uniq(movers.filter(x => x.good === true && !/ratio/i.test(x.m.name)).map(x => short(x.m.name))));
    const badNames = byPrio(uniq([
      ...movers.filter(x => x.good === false).map(x => short(x.m.name)),
      ...attention.map(r => short(r.name)),
    ]));
    const glanceLine = [
      goodNames.length ? `Your ${joinList(goodNames.slice(0, 2))} ${goodNames.slice(0, 2).length === 1 ? 'is' : 'are'} moving in a healthy direction.` : '',
      badNames.length ? `${joinList(badNames.slice(0, 2))} ${badNames.slice(0, 2).length === 1 ? 'remains a' : 'remain the'} key signal${badNames.slice(0, 2).length === 1 ? '' : 's'} to review with your physician.` : '',
    ].filter(Boolean).join(' ');

    addPage('traj-intro', 'Trajectory intelligence', `
<div class="tdark">
  <div class="kick light">${esc(sTraj)} / Trajectory</div>
  <div class="tdark-h">A snapshot tells you where you are. A trajectory shows where you're heading.</div>
  <p class="tdark-p">We compared ${drawCount} draws to detect directional change. Your history helps find the window to act while change is still possible.</p>
  <div class="tcaps">
    <div><b>Detect early</b><span>Spot changes before they become serious.</span></div>
    <div><b>See direction</b><span>Understand movement, not just a number.</span></div>
    <div><b>Act in time</b><span>Find the best window for intervention.</span></div>
    <div><b>Track impact</b><span>See whether changes are working.</span></div>
  </div>
</div>
<div class="tglance">
  <div class="kick">Your trajectory at a glance</div>
  <div class="tstats">
    ${glance.map(x => `<div class="tstat"><div class="tstat-v ${x.good === true ? 'good' : x.good === false ? 'bad' : ''}">${signed(x.delta)}</div><div class="tstat-l">${esc(statLabel(x.m))}</div></div>`).join('')}
    <div class="tstat"><div class="tstat-v">${drawCount}</div><div class="tstat-l">Draws compared</div></div>
  </div>
  ${glanceLine ? `<p class="tglance-p">${esc(glanceLine)}</p>` : ''}
</div>`);

    // chart cards: improving markers on "Then and now", the ones to watch on
    // the next page. Only markers with at least two readings can be drawn.
    const card = (x) => {
      const cd = buildMarkerChartData(x.m.name, markers, history, currentDrawDate, parseHistoryMarkers);
      // A line needs at least three different draw days to say anything.
      if (!cd || new Set(cd.drawDates.map(dt => new Date(dt).toDateString())).size < 3) return '';
      const d = cd.yMax < 20 ? 1 : 0;
      const tone = x.good === false ? 'bad' : 'good';
      const first = cd.drawDates[0], last = cd.drawDates[cd.drawDates.length - 1];
      const trendTxt = Math.abs(cd.slope) < 0.001 ? 'Stable'
        : `Trend ${cd.slope > 0 ? '+' : '−'}${Math.abs(cd.slope * 6).toFixed(2)} ${friendlyUnit(cd.unit)} / 6mo`;
      return `
<div class="cc-card">
  <div class="cc-top"><div class="cc-t">${esc(friendlyName(cd.markerName))}</div>${x.delta ? `<span class="dpill ${tone}">${x.delta > 0 ? '↑' : '↓'} ${Math.abs(x.delta)}</span>` : ''}</div>
  <div class="cc-v">${esc(x.m.value ?? cd.last.toFixed(d))} <small>${esc(friendlyUnit(cd.unit))}</small></div>
  ${areaChart(cd, tone)}
  <div class="cc-f"><span>${esc(fmtDate(first))}</span><b class="${tone}">${esc(trendTxt)}</b><span>${esc(fmtDate(last))}</span></div>
</div>`;
    };
    const improving = movers.filter(x => x.good === true).map(card).filter(Boolean);
    const worsening = movers.filter(x => x.good === false).map(card).filter(Boolean);
    const unreadable = Math.max(0, MIN_PROJECTION_GAP_MONTHS);

    const priorCols = priorHdr;
    addPage('', 'Trajectory intelligence', `
${titleBlock(`${sTraj} / Trajectory`, 'Then and now', chip(`${drawCount} draws compared`, 'good', false))}
<table class="tt">
  <thead><tr><th class="l">Marker</th>${priorCols.map(h => `<th>${esc(fmtShort(h.drawDate || h.createdAt))}</th>`).join('')}<th>Now</th><th>Change</th></tr></thead>
  <tbody>${movers.map(({ m, prior, delta, good }) => {
    const cells = [...prior].reverse().slice(-priorCols.length);
    return `<tr>
      <td class="l nm">${esc(friendlyName(m.name))}</td>
      ${cells.map(v => `<td>${esc(v ?? '—')}</td>`).join('')}
      <td class="now">${esc(m.value ?? '—')}</td>
      <td class="chg ${good === true ? 'good' : good === false ? 'bad' : ''}">${delta === null ? '—' : delta === 0 ? '→ 0' : `${delta > 0 ? '↑' : '↓'} ${Math.abs(delta)}`}</td>
    </tr>`;
  }).join('')}</tbody>
</table>
<p class="note">Change compares your latest result with the one before it. Green means the change is in the healthy direction for that marker; red means the wrong way.</p>
${improving.length ? `<div class="cc-grid">${improving.slice(0, 2).join('')}</div>` : ''}
<div class="avail"><div class="avail-t">Trajectory availability</div><div class="avail-d">Predictions appear once your first and last draws are at least ${unreadable} months apart. The complete trajectory availability notes continue on the next page.</div></div>`);

    const cov = trajectoryCoverage(markers, history, parseHistoryMarkers);
    const nm = (ms) => ms.map(m => friendlyName(typeof m === 'string' ? m : m.name)).join(', ');
    const notes = [
      cov.single.length ? `<p><b>Only one reading so far, so no trajectory yet:</b> ${esc(nm(cov.single))}.</p>` : '',
      cov.earlierOnly.length ? `<p><b>Measured in an earlier draw but not in this one:</b> ${esc(nm(cov.earlierOnly))}.</p>` : '',
    ].join('');
    const insightGood = goodNames.slice(0, 2), insightBad = badNames.slice(0, 2);
    addPage('', 'Trajectory intelligence', `
${titleBlock(`${sTraj} / Trajectory`, 'Signals to keep watching')}
${worsening.length ? `<div class="cc-grid first">${worsening.slice(0, 4).join('')}</div>` : '<p class="lead">No marker is moving the wrong way between your draws.</p>'}
${notes ? `<div class="avail notes"><div class="avail-t">Trajectory availability — complete notes</div>${notes}</div>` : ''}
${insightGood.length || insightBad.length ? `<div class="insight">
  <div class="kick">Previu insight</div>
  <div class="insight-h">${insightBad.length ? 'Your trajectory suggests an early window to act.' : 'Your trajectory is moving the right way.'}</div>
  <p class="insight-p">${[
    insightGood.length ? `${joinList(insightGood)} ${insightGood.length === 1 ? 'has' : 'have'} improved since the previous draw.` : '',
    insightBad.length ? `${joinList(insightBad)} ${insightBad.length === 1 ? 'has' : 'have'} moved the wrong way and ${insightBad.length === 1 ? 'is' : 'are'} worth reviewing with your doctor.` : '',
  ].filter(Boolean).map(esc).join(' ')}</p>
</div>` : ''}`);
  }

  // ── 04 action items + 05 lifestyle ─────────────────────────────────────
  const GROUP_LABEL = { P1: 'Do first', P2: 'Next', P3: 'Keep going' };
  const lsItems = Array.isArray(triage?.lifestyleItems) ? triage.lifestyleItems : [];
  const lsReviewers = lifestyleReviewers(lsItems);
  const lsDate = lsReviewers.latest ? fmtDate(lsReviewers.latest) : '';
  const legacy = (triage?.lifestyleRecommendation || '').trim();
  const lifestyleBody = lsItems.length
    ? `<div class="ls-badge">Reviewed and approved by ${esc(lsReviewers.label || 'your doctor')}${lsDate ? ` · ${esc(lsDate)}` : ''}</div>
       ${lsItems.map(it => `<div class="ls-pt"><div class="ls-l">${esc(it.domain || '')}${it.timeWindow ? ` · ${esc(it.timeWindow)}` : ''}</div><div class="ls-m">${esc(it.habitChange)}</div>${it.rationale ? `<div class="ls-w">${esc(it.rationale)}</div>` : ''}</div>`).join('')}
       <p class="ls-note">These changes are a helpful starting point. Always check with your care team before making a major change.${triage?.lifestyleGeneratedAt ? ` Prepared ${esc(fmtDate(triage.lifestyleGeneratedAt))}.` : ''}</p>`
    : legacy
      ? `${legacy.split(/\n\n+/).map(x => x.trim()).filter(Boolean).map(x => `<p class="ls-p">${esc(x)}</p>`).join('')}<p class="ls-note">Check with your care team before making a major change.</p>`
      : `<div class="ls-h">Your personalised plan is being reviewed</div><p class="ls-p">Your personalised lifestyle plan is not ready yet. It is prepared and reviewed by a doctor before it reaches you; download this report again later to include it.</p>`;

  // An action is ~40pt of spacing + its title + one 9.9pt line per ~112 characters.
  const actionH = (x) => 52.3 + (x.body ? 5 + Math.ceil(String(x.body).length / 112) * 9.9 : 0);
  const lifestyleH = 70 + (lsItems.length
    ? lsItems.reduce((t, it) => t + 22 + Math.ceil(String(it.rationale || '').length / 110) * 8.5, 30)
    : (legacy ? Math.ceil(legacy.length / 110) * 9.9 : 36));
  const actPages = [[]]; let used = 0;
  actions.forEach((x) => {
    if (used + actionH(x) > PAGE_ROOM && actPages[actPages.length - 1].length) { actPages.push([]); used = 0; }
    actPages[actPages.length - 1].push(x); used += actionH(x);
  });
  const lsBlock = `
<div class="ls">
  <div class="kick">${esc(sLifestyle)} / Lifestyle</div>
  ${lifestyleBody}
</div>`;
  const lsFits = used + lifestyleH + 19 <= PAGE_ROOM;
  let actNo = 0;
  actPages.forEach((list, pi) => addPage('', 'Personal action plan', `
${titleBlock(`${sActions} / Your action items`, 'A simple plan, in the right order', pi === 0 ? '' : chip('Continued', 'good', false))}
<div class="acts">${list.length ? list.map((a) => `
  <div class="act">
    <span class="act-n">${++actNo}</span>
    <div><div class="act-t">${esc(a.title || '')}</div>${a.body ? `<div class="act-d">${esc(a.body)}</div>` : ''}</div>
    ${a.window ? `<div class="act-w"><span>${esc(GROUP_LABEL[a.priority] || 'Next')}</span>${esc(a.window)}</div>` : '<div></div>'}
  </div>`).join('') : '<p class="lead">No action items on this report.</p>'}</div>
${pi === actPages.length - 1 && lsFits ? lsBlock : ''}`));
  if (!lsFits) {
    addPage('', 'Personal action plan', `
${titleBlock(`${sLifestyle} / Lifestyle`, 'Your lifestyle plan')}
<div class="ls first">${lsBlock.replace(/^\s*<div class="ls">|<\/div>\s*$/g, '')}</div>`);
  }

  // ── about Previu (marketing) ───────────────────────────────────────────
  const PANELS = [
    ['T1 · Essential', 'Your metabolic and heart baseline',
     'Fasting glucose, HbA1c, fasting insulin, HOMA-IR, full lipid profile, hs-CRP, CBC, uric acid, and blood pressure.'],
    ['T2 · Standard', 'Doctor-grade preventive check',
     'Everything in T1, plus ApoB, homocysteine, liver enzymes, kidney function, thyroid, Vitamin D, B12, ferritin, and hepatitis B and C screens.'],
    ['T3 · Precision', 'The deepest look',
     'Everything in T2, plus thyroid hormones, sex and stress hormones, Lp(a), ApoA1, and IGF-1.'],
    ['Tumour marker panels', 'Gender-specific screens',
     'Women: AFP, Beta-hCG, CA 125, CA 15-3, CA 19-9, CEA. Men: total and free PSA, AFP, Beta-hCG, CA 19-9, CEA.'],
  ];
  const DIFFS = [
    ['Calibrated for Indian bodies', 'India-specific thresholds account for South Asian risk.'],
    ['Trajectory, not snapshots', 'Follow every marker across draws and see where it is heading.'],
    ['The whole picture', 'Understand how organ systems connect and find the root driver.'],
    ['Confounds checked first', 'Fasting, medicines, and recent exercise are considered.'],
    ['Doctor-reviewed AI', 'Lifestyle guidance is prepared by AI and reviewed by a doctor.'],
    ['A care team that follows up', 'Named navigators and doctors act on your results.'],
  ];
  addPage('about', 'About Previu', `
<div class="kick">About Previu</div>
<h2 class="title">Know your health.<br>Before it needs knowing.</h2>
<p class="lead about-lead">Tests you can order through your Previu portal.</p>
<div class="panels">${PANELS.map(([t, s, d]) => `
  <div class="panel"><div class="panel-k">${esc(t)}</div><div class="panel-t">${esc(s)}</div><div class="panel-d">${esc(d)}</div></div>`).join('')}
</div>
<div class="diffs">${DIFFS.map(([t, d], i) => `
  <div class="diff"><b>${i + 1} · ${esc(t)}</b><span>${esc(d)}</span></div>`).join('')}
</div>
<div class="cta"><div class="cta-t">Ready for your next check?</div><div class="cta-d">Open the Previu portal or app to track your health, or message your care team · previu.health</div></div>`,
  `For information only; not a diagnosis. Please discuss your results with your doctor or Previu care team. © ${year} Previu Health.`);

  // ── assemble ───────────────────────────────────────────────────────────
  const shell = (p, i) => {
    const no = String(i + 2).padStart(2, '0');
    return `
<section class="pg ${p.cls}">
  <div class="hdr">
    <div class="brand"><span class="mark">P</span><span class="brand-t">previu</span></div>
    <div class="hdr-r">${esc(p.label)}</div>
  </div>
  <div class="pg-body">${p.body}</div>
  <div class="ftr"><span>${p.foot ? esc(p.foot) : 'Private &amp; confidential · previu.health'}</span><span>${no}</span></div>
</section>`;
  };

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"/>
<title>Previu Health Intelligence Report — ${esc(fullName)}</title>
<style>
:root{
  --bg:#f4f7f2;--card:#fffefa;--line:#dce5dc;--dark:#173f30;--ink:#17231d;--muted:#6c7b72;--body:#596961;--label:#75837b;
  --mint:#92dfae;--ring:#59ac7c;--soft:#e8eee8;--tint:#e3ede3;--good:#347453;--bad:#bd5c56;--good-bg:#e1f0e6;--bad-bg:#f7e7e4;
  --dk2:#294e40;
}
*{box-sizing:border-box;margin:0;padding:0}
@page{size:210mm 297mm;margin:0}
html,body{background:var(--bg)}
body{font-family:"DejaVu Sans",Verdana,Geneva,sans-serif;color:var(--ink);font-size:6pt;line-height:1.4;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.pg{position:relative;width:210mm;height:297mm;overflow:hidden;background:var(--bg);break-after:page;page-break-after:always}
.pg:last-child{break-after:auto;page-break-after:auto}
.pg-body{position:absolute;left:45.35pt;right:45.35pt;top:99pt}

/* header + footer */
.hdr{position:absolute;left:45.35pt;right:45.35pt;top:47.5pt;height:19.5pt;display:flex;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:5.5pt}
.mark{width:19.5pt;height:19.5pt;border-radius:5.5pt;background:var(--dark);color:#fff;font-weight:700;font-size:9.5pt;display:flex;align-items:center;justify-content:center}
.mark.light{background:#fff}
.brand-t{font-weight:700;font-size:10.9pt;color:var(--ink);position:relative;top:1pt}
.hdr-r{font-weight:700;font-size:5.6pt;letter-spacing:.186em;color:var(--muted);text-transform:uppercase}
.ftr{position:absolute;left:45.35pt;right:45.35pt;top:809.7pt;display:flex;justify-content:space-between;font-size:5.6pt;color:var(--label);text-transform:none}
.ftr span:first-child{text-transform:uppercase}
.about .ftr span:first-child{text-transform:none}

/* type */
.kick{font-weight:700;font-size:6pt;letter-spacing:.175em;text-transform:uppercase;color:var(--label)}
.kick.light{color:#9dbbac}
.title-row{display:flex;justify-content:space-between;align-items:flex-end;margin-top:6.6pt}
.title{font-weight:700;font-size:18pt;line-height:20.4pt;color:var(--ink);margin-top:6.6pt}
.title-row .title{margin-top:0}
.lead{font-size:6.4pt;color:var(--muted);margin:14.5pt 0 0}
.h3{font-weight:700;font-size:9.5pt;color:var(--ink);margin-bottom:9pt}
.body{font-size:6.75pt;line-height:10.75pt;color:var(--body)}
.chip{display:inline-flex;align-items:center;gap:3.5pt;font-weight:700;font-size:6pt;padding:3.3pt 6.8pt;margin-bottom:-.2pt;border-radius:99pt;white-space:nowrap}
.chip i{width:3pt;height:3pt;border-radius:50%;background:currentColor;display:inline-block}
.chip.good{background:#e0f0e5;color:#286a49}
.chip.red{background:var(--bad-bg);color:var(--bad)}
.chip.amber{background:#f6ecd4;color:#9d7129}

/* pills */
.pill{display:inline-block;font-weight:700;font-size:5pt;padding:1.1pt 4.5pt;line-height:1.16;border-radius:99pt;white-space:nowrap;vertical-align:middle}
.pill.lv-optimal{background:#e1f0e6;color:#347453}
.pill.lv-watchful{background:#f3edd8;color:#85702e}
.pill.lv-amber{background:#f6ecd4;color:#9d7129}
.pill.lv-red{background:#f7e7e4;color:#bd5c56}
.pill.lv-critical{background:#eedfdf;color:#923c3c}

/* cover */
.pg.cover{background:var(--dark);color:#fff}
.cover .brand-t{color:#fff}
.cover .hdr-r{color:#9db9aa}
.cover-ring{position:absolute;left:301pt;top:-126pt;width:439pt;height:439pt;border-radius:50%;border:.75pt solid rgba(255,255,255,.2)}
.cover-blob{position:absolute;left:326pt;top:635pt;width:322pt;height:207pt;background:#234f3d;border-radius:161pt 161pt 0 0/100pt 100pt 0 0}
.cover-kick{position:absolute;left:45.35pt;top:171pt;font-weight:700;font-size:6pt;letter-spacing:.25em;text-transform:uppercase;color:#a9c9b9}
.cover-title{position:absolute;left:45.35pt;top:194.7pt;font-weight:400;font-size:40pt;line-height:42pt;letter-spacing:-.03em;color:#fff}
.cover-title span{color:var(--mint)}
.cover-sub{position:absolute;left:45.35pt;top:301.5pt;width:332pt;font-size:9pt;line-height:14.25pt;color:#c4d7cd}
.cover-card{position:absolute;left:45.35pt;right:45.35pt;top:698.4pt;height:80.6pt;border-radius:19pt;background:rgba(255,255,255,.07);
  border:.75pt solid rgba(255,255,255,.2);display:grid;grid-template-columns:146.5pt 110.3pt 110.3pt 1fr;padding:22.3pt 22.7pt 0}
.cl{font-weight:700;font-size:4.8pt;letter-spacing:.2em;text-transform:uppercase;color:#98b6a7}
.cv{font-weight:700;font-size:6.75pt;color:#fff;margin-top:2.6pt}
.cname{font-weight:700;font-size:12pt;color:#fff;margin-top:1.3pt}
.clab{font-size:5.25pt;color:#a5bcb0;margin-top:3.5pt}

/* 02 how to read */
.toc{display:grid;grid-template-columns:1fr 1fr;gap:11.2pt 11.5pt;margin-top:24.3pt}
.toc-i{display:flex;gap:14pt;align-items:flex-start;background:var(--card);border:.75pt solid var(--line);border-radius:19pt;padding:16.75pt 17pt 18.25pt 17.5pt}
.toc-n{flex:none;margin-bottom:-1.5pt;width:28pt;height:28pt;border-radius:50%;background:var(--dark);color:#fff;font-weight:700;font-size:5.6pt;display:flex;align-items:center;justify-content:center}
.toc-t{font-weight:700;font-size:8pt;color:var(--ink);margin-top:-1pt}
.toc-d{font-size:6pt;line-height:8.9pt;color:var(--muted);margin-top:4pt}
.lvl-kick{margin-top:25.5pt}
.lvl-row{display:grid;grid-template-columns:repeat(5,1fr);gap:8.9pt;margin-top:23pt}
.lvl{border-radius:16pt;padding:11pt 11pt 0;height:87.9pt}
.lvl-t{font-weight:700;font-size:6pt}
.lvl-d{font-size:5.25pt;line-height:7.7pt;color:var(--muted);margin-top:5pt}
.lvl.lv-optimal{background:#e1f0e6}.lvl.lv-optimal .lvl-t{color:#347453}
.lvl.lv-watchful{background:#f3edd8}.lvl.lv-watchful .lvl-t{color:#85702e}
.lvl.lv-amber{background:#f6ecd4}.lvl.lv-amber .lvl-t{color:#9d7129}
.lvl.lv-red{background:#f7e7e4}.lvl.lv-red .lvl-t{color:#bd5c56}
.lvl.lv-critical{background:#eedfdf}.lvl.lv-critical .lvl-t{color:#923c3c}
.banner{margin-top:22pt;background:var(--dark);border-radius:19pt;height:54.5pt;padding:17pt 17pt 0}
.banner-t{font-weight:700;font-size:7.5pt;color:#fff}
.banner-d{font-size:6pt;color:#bcd1c6;margin-top:2.5pt}

/* 03 summary */
.sum-top{display:grid;grid-template-columns:322pt 165pt;gap:17.5pt;margin-top:24pt}
.sum-top.no-score{grid-template-columns:1fr}
.hero{height:258pt;background:var(--dark);border-radius:26pt;padding:25pt 25pt 0;color:#fff}
.hero-pill{display:inline-flex;align-items:center;gap:4pt;background:var(--dk2);color:#cce4d7;font-weight:700;font-size:6pt;padding:3.9pt 8pt;border-radius:99pt}
.hero-pill i{width:3pt;height:3pt;border-radius:50%;background:var(--mint)}
.hero-h{font-size:16.6pt;line-height:21.75pt;margin-top:19pt}
.hero-p{font-size:7.1pt;line-height:11.25pt;color:#bfd2c8;margin-top:15pt}
.score{height:258pt;background:var(--card);border:.75pt solid var(--line);border-radius:26pt;position:relative}
.ring-wrap{position:absolute;left:18pt;top:55pt;width:128pt;height:128pt}
.ring{position:absolute;inset:0}
.ring-n{position:absolute;left:0;right:0;top:31.7pt;text-align:center;font-weight:700;font-size:20.6pt;line-height:26pt;color:var(--ink)}
.ring-l{position:absolute;left:0;right:0;top:89.7pt;text-align:center;font-weight:700;font-size:4.8pt;letter-spacing:.185em;text-transform:uppercase;color:var(--muted)}
.score-c{position:absolute;left:0;right:0;top:193.4pt;text-align:center;font-size:5.25pt;color:var(--muted)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:8.9pt;margin-top:13pt}
.tile{height:57.6pt;background:var(--card);border:.75pt solid var(--line);border-radius:17pt;padding:14.3pt 14.2pt 0}
.tile-v{font-weight:700;font-size:16.4pt;line-height:18pt}
.tile-l{font-weight:700;font-size:4.9pt;letter-spacing:.165em;text-transform:uppercase;color:var(--muted);margin-top:3.4pt}
.sum-cols{display:grid;grid-template-columns:243pt 1fr;gap:19pt;margin-top:25.3pt}
.sum-cols .h3{margin-bottom:8.2pt}
.sum-cols .body{margin-top:-.7pt}
.step{display:flex;align-items:center;gap:11.1pt;height:39.6pt;background:var(--soft);border-radius:12pt;padding:0 9.7pt 0 10.2pt;margin-bottom:8.6pt}
.step-n{flex:none;width:20pt;height:20pt;border-radius:50%;background:var(--dark);color:#fff;font-weight:700;font-size:5.6pt;display:flex;align-items:center;justify-content:center}
.step b{font-size:6.4pt;flex:1}
.step em{font-style:normal;font-weight:700;font-size:5.3pt;color:var(--muted)}

/* 04+ markers */
.sys{display:grid;grid-template-columns:repeat(4,1fr);gap:8.9pt;margin-top:13.6pt}
.sys-c{height:43.5pt;background:var(--card);border:.75pt solid var(--line);border-radius:12pt;padding:11pt 12pt 0}
.sys-n{font-size:5.4pt;color:var(--muted)}
.sys-v{font-weight:700;font-size:6.4pt;margin-top:5.5pt}
.grp-h{display:flex;justify-content:space-between;align-items:baseline;margin-top:19.3pt}
.mk + .grp-h{margin-top:12.7pt}
.grp-h span{font-weight:700;font-size:7.2pt}
.grp-h em{font-style:normal;font-weight:700;font-size:5.6pt;letter-spacing:.2em;color:var(--muted)}
.mk{width:100%;table-layout:fixed;border-collapse:collapse;margin-top:13pt}
.mk.big{margin-top:11.2pt}
.mk th{text-align:left;font-weight:700;font-size:4.9pt;letter-spacing:.13em;text-transform:uppercase;color:var(--label);padding:0 6pt 6.9pt 6pt;border-bottom:.75pt solid var(--line)}
.mk td{padding:1.4pt 6pt 0;height:23.1pt;border-bottom:.75pt solid var(--line);font-size:5.5pt;color:var(--ink);vertical-align:middle;overflow-wrap:anywhere}
.mk td.nm{font-weight:700;font-size:5.85pt}
.mk td.rng{color:var(--ink)}
.mk td.val,.mk td.rng{padding-top:0}
.mk td.lv{padding-top:1.8pt;white-space:nowrap}
.mk td.nm{line-height:1.25}
.mk.big td.nm,.mk.big td.lv{padding-top:3pt}
.mk.big td.val,.mk.big td.rng{padding-top:1.4pt}
.mk.big td{height:27pt;font-size:6pt}
.mk.big td.val{font-weight:700}
.mk.big td.nm{font-size:6.4pt}
.mk tr:last-child td{border-bottom:none}
.tbl-top .mk{margin-top:31.1pt}

/* glossary */
.gloss{display:grid;grid-template-columns:repeat(3,1fr);gap:10.5pt 11.5pt;margin-top:23.5pt}
.gloss.inline{margin-top:10pt}
.gl{background:var(--card);border:.75pt solid var(--line);border-radius:17pt;padding:12.6pt 12.2pt 12.5pt}
.gl-t{font-weight:700;font-size:6.5pt}
.gl-d{font-size:5.7pt;line-height:8pt;color:var(--muted);margin-top:5.2pt}

/* 08 trajectory */
.pg.traj-intro .pg-body{top:98pt}
.tdark{background:var(--dark);border-radius:28pt;padding:23.5pt 22.7pt 0;height:265.6pt;color:#fff}
.tdark-h{font-weight:700;font-size:21.7pt;line-height:24.5pt;width:300pt;margin-top:12.7pt}
.tdark-p{font-size:6.6pt;line-height:11pt;color:#bed3c8;width:350pt;margin-top:10.9pt}
.tcaps{display:grid;grid-template-columns:repeat(4,1fr);gap:9pt;margin-top:13.2pt}
.tcaps div{background:var(--dk2);border-radius:14pt;height:53.5pt;padding:11pt 11pt 0}
.tcaps b{display:block;font-size:6pt}
.tcaps span{display:block;font-size:5.3pt;line-height:9pt;color:#a9c2b6;margin-top:4.4pt}
.tglance{background:var(--card);border:.75pt solid var(--line);border-radius:28pt;margin-top:22.5pt;padding:24.1pt 23pt 0;height:165.5pt}
.tglance .kick{letter-spacing:.115em}
.tstats{display:grid;grid-template-columns:repeat(4,1fr);gap:9pt;margin-top:13pt}
.tstat{height:57.6pt;border:.75pt solid var(--line);border-radius:17pt;padding:11.5pt 14pt 0;background:var(--card)}
.tstat-v{font-weight:700;font-size:15.7pt;line-height:18pt}
.tstat-v.good{color:#347453}.tstat-v.bad{color:#bd5c56}
.tstat-l{font-weight:700;font-size:4.9pt;letter-spacing:.15em;text-transform:uppercase;color:var(--muted);margin-top:4pt;white-space:nowrap}
.tglance-p{font-size:6.4pt;line-height:9.5pt;color:var(--muted);margin-top:16pt}

.tt{width:100%;border-collapse:collapse;margin-top:31.5pt}
.tt th{font-weight:700;font-size:4.75pt;letter-spacing:.12em;text-transform:uppercase;color:var(--label);padding:0 9.68pt 7pt;text-align:center;border-bottom:.75pt solid var(--line);white-space:nowrap;width:1%}
.tt th.l,.tt td.l{text-align:left;padding:0 0 0 3pt;width:auto}
.tt th.l{padding-bottom:7pt}
.tt td.l{padding-top:8.35pt;padding-bottom:8.35pt}
.tt td{height:25.5pt;text-align:center;font-size:4.8pt;color:var(--ink);border-bottom:.75pt solid var(--line);padding:8.35pt 9.68pt;white-space:nowrap}
.tt td.nm{font-weight:700;font-size:6.4pt;white-space:normal;line-height:8.4pt}
.tt td.now{font-weight:400}
.tt td.chg{font-size:4.8pt}
.tt td.good{color:#438b65}.tt td.bad{color:#c16964}
.tt tr:last-child td{border-bottom:none}
.note{font-size:5.26pt;color:var(--muted);margin-top:11pt}
.cc-grid{display:grid;grid-template-columns:1fr 1fr;gap:14.4pt;margin-top:15.3pt}
.cc-card{height:159.7pt;background:var(--card);border:.75pt solid var(--line);border-radius:22pt;padding:11pt 14.1pt 0;position:relative}
.cc-top{display:flex;justify-content:space-between;align-items:flex-start}
.cc-t{font-weight:700;font-size:9.45pt;line-height:12pt}
.dpill{font-weight:700;font-size:5.6pt;padding:3.6pt 8.5pt;border-radius:99pt}
.dpill.good{background:#e2f1e7;color:#438b65}.dpill.bad{background:#f7e7e4;color:#bd5c56}
.cc-v{font-weight:700;font-size:13.5pt;line-height:17pt;margin-top:2.3pt}
.cc-grid.first{margin-top:23.4pt}
.cc-v small{font-weight:400;font-size:5.25pt;color:var(--muted);margin-left:-1.4pt}
.achart{display:block;margin-top:12.5pt}
.cc-f{position:absolute;left:14.1pt;right:14.1pt;top:134.8pt;display:flex;justify-content:space-between;font-size:4.9pt;color:var(--muted)}
.cc-f b{font-weight:700}.cc-f b.good{color:#347453}.cc-f b.bad{color:#bd5c56}
.avail{background:var(--soft);border-radius:19pt;padding:14pt 14.2pt 15pt;margin-top:17.1pt}
.avail-t{font-weight:700;font-size:6.4pt}
.avail-d{font-size:5.4pt;color:var(--muted);margin-top:4.1pt}
.avail.notes{padding:16.3pt 17.4pt 15pt;margin-top:20.1pt;min-height:104.5pt}
.avail.notes .avail-t{font-size:6.8pt}
.avail.notes p{font-size:5pt;line-height:7.2pt;color:var(--muted);margin-top:4.5pt}
.avail.notes p b{font-weight:700}
.insight{background:#e0ebe1;border-radius:19pt;padding:17.5pt 17.4pt 0;margin-top:14.8pt;height:85pt}
.insight .kick{letter-spacing:.13em}
.insight-h{font-weight:700;font-size:11.7pt;line-height:14pt;margin-top:3.1pt}
.insight-p{font-size:6.4pt;line-height:9pt;color:var(--muted);margin-top:6pt;width:360pt}

/* action items */
.acts{margin-top:24.4pt}
.act{display:grid;grid-template-columns:32pt 1fr auto;column-gap:19pt;padding:19.1pt 0 20.2pt;border-bottom:.75pt solid var(--line);align-items:start}
.act-n{width:32pt;height:32pt;border-radius:50%;background:var(--dark);color:#fff;font-weight:700;font-size:6.8pt;display:flex;align-items:center;justify-content:center;margin-top:0}
.act-t{font-weight:700;font-size:9.45pt;line-height:12pt}
.act-d{font-size:6.4pt;line-height:9.9pt;color:var(--muted);margin-top:5pt;width:360pt}
.act-w{text-align:right;font-weight:700;font-size:6.6pt;text-transform:uppercase;color:var(--ink);padding-top:0}
.act-w span{display:block;font-size:5pt;letter-spacing:.15em;color:var(--muted);margin-bottom:4pt}
.ls{background:var(--tint);border-radius:22pt;padding:20pt 19.65pt 20pt;margin-top:19.2pt}
.ls-h{font-weight:700;font-size:9.45pt;margin-top:4.4pt}
.ls-p{font-size:6.4pt;line-height:9.9pt;color:var(--muted);margin-top:3.8pt}
.ls-badge{display:inline-block;font-weight:700;font-size:5pt;letter-spacing:.1em;text-transform:uppercase;background:#e1f0e6;color:#347453;border-radius:99pt;padding:3pt 8pt;margin-top:7pt}
.ls-pt{margin-top:8pt;break-inside:avoid}
.ls-l{font-weight:700;font-size:5pt;letter-spacing:.1em;text-transform:uppercase;color:var(--label)}
.ls-m{font-weight:700;font-size:6.6pt;margin-top:1.5pt}
.ls-w{font-size:6pt;color:var(--muted);margin-top:1.5pt}
.ls.first{margin-top:25pt}
.ls-note{font-size:5.6pt;color:var(--muted);margin-top:9pt}

/* about */
.about-lead{margin-top:23.5pt}
.panels{display:grid;grid-template-columns:1fr 1fr;gap:15pt 14.4pt;margin-top:16pt}
.panel{height:138pt;background:var(--card);border:.75pt solid var(--line);border-radius:24pt;padding:19pt 17pt 0}
.panel-k{font-weight:700;font-size:5.25pt;letter-spacing:.15em;text-transform:uppercase;color:#69927a}
.panel-t{font-weight:700;font-size:9.45pt;margin-top:6.7pt}
.panel-d{font-size:6pt;line-height:9pt;color:var(--muted);margin-top:6.8pt}
.diffs{display:grid;grid-template-columns:1fr 1fr;gap:11.4pt 11.5pt;margin-top:19.5pt}
.diff{background:var(--tint);border-radius:19pt;height:50.7pt;padding:15pt 14pt 0}
.diff b{display:block;font-size:6.8pt}
.diff span{display:block;font-size:5.7pt;color:var(--muted);margin-top:5.7pt}
.cta{margin-top:19.5pt;background:var(--dark);border-radius:22pt;height:80pt;padding:19pt 23pt 0;color:#fff}
.cta-t{font-weight:700;font-size:16.4pt;line-height:21pt}
.cta-d{font-size:6.4pt;color:#bcd1c6;margin-top:9.2pt}
</style></head>
<body>
${cover}
${pages.map(shell).join('')}
</body></html>`;
};
