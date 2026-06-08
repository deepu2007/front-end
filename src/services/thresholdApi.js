// src/services/thresholdApi.js
// API calls for the CanonicalThreshold Registry (backend IP Layer 2)
// POST /api/threshold/classify — per-marker severity from India registry

import api from './api';

/**
 * Classify a lab panel against the CanonicalThreshold Registry.
 *
 * @param {string} patientId  - Patient UUID
 * @param {Array}  markers    - [{ biomarkerCode, value, gender, age }]
 * @param {string} country    - ISO country code, default 'IN'
 * @returns MarkerClassificationResponse
 *   { results[], hasAcuteAlert, oncologyHoldCount, conditionalPendingCount }
 *   results[]: { biomarkerCode, submittedValue, severityLevel, canonicalId,
 *                autoAction, escalationTimeframe, oncologyHold, conditionalPending }
 */
export const classifyMarkers = (patientId, markers, country = 'IN') =>
  api.post('/threshold/classify', { patientId, country, markers });

/**
 * Build the markers array for the classify call from manual marker inputs.
 * Maps LabTriageEngine's internal marker IDs to canonical biomarker codes.
 *
 * Canonical code mapping (DOMAIN.MARKER format from The Constitution §1.2):
 *   hba1c      → MET.HBA1C
 *   crp        → CARD.HSCR
 *   egfr       → REN.EGFR
 *   ldl        → CARD.APOB  (ApoB is preferred per The Constitution, LDL maps here)
 *   hdl        → CARD.TGHDL (used with trig for TG/HDL ratio)
 *   trig       → CARD.TGHDL (used with hdl for ratio)
 *   troponin   → no canonical ID in registry (acute cardiac — not in preventive panel)
 *   ckmb       → no canonical ID in registry (acute cardiac)
 *   bnp        → no canonical ID in registry (acute cardiac)
 *   hcy        → CARD.HCY
 *
 * Note: troponin, ckmb, bnp are acute cardiac markers not in The Constitution's
 * preventive panel — they are excluded from the registry call and classified
 * only by the RF model using its built-in thresholds.
 */
export const buildClassifyPayload = (markerValues, gender, age) => {
  const markers = [];

  const add = (biomarkerCode, rawValue, overrideGender) => {
    const val = parseFloat(rawValue);
    if (!rawValue || isNaN(val)) return;
    markers.push({
      biomarkerCode,
      value: val,
      gender: overrideGender || gender || 'ALL',
      age: age || null,
    });
  };

  add('MET.HBA1C',   markerValues.hba1c,  'ALL');
  add('CARD.HSCR',   markerValues.crp,    'ALL');
  add('REN.EGFR',    markerValues.egfr,   'ALL');
  add('CARD.APOB',   markerValues.ldl,    'ALL');   // LDL proxied to ApoB pathway
  add('CARD.HCY',    markerValues.hcy,    'ALL');

  // TG/HDL ratio — both needed; ratio computed server-side is not supported yet,
  // so we submit each individually. Registry will classify TG (via CARD.TGHDL indirectly)
  // HDL has no standalone canonical ID — skip individual registry call
  // Triglycerides individually map to CARD.TGHDL range detection
  add('CARD.TGHDL',  markerValues.trig,   'ALL');   // TG portion of TG/HDL

  // Acute cardiac markers (troponin, ckmb, bnp) — NOT in the preventive registry
  // These are RF-only and displayed without a registry severity badge

  return markers;
};

/**
 * Build classify payload from Claude's parsed markers array (text/upload modes).
 * Maps Claude's natural-language marker names to canonical codes.
 */
export const buildClassifyPayloadFromClaude = (claudeMarkers, gender, age) => {
  const markers = [];
  if (!claudeMarkers?.length) return markers;

  claudeMarkers.forEach(m => {
    const val = parseFloat(m.value);
    if (isNaN(val)) return;
    const name = (m.name ?? '').toLowerCase();
    const g = gender || 'ALL';
    const push = (code) => markers.push({ biomarkerCode: code, value: val, gender: g, age: age || null });

    if (name.includes('hba1c') || name.includes('glycated'))               push('MET.HBA1C');
    else if (name.includes('fasting glucose') || name.includes('fbs'))     push('MET.GLU');
    else if (name.includes('hs-crp') || (name.includes('crp') && !name.includes('micro'))) push('CARD.HSCR');
    else if (name.includes('egfr') || name.includes('glomerular'))         push('REN.EGFR');
    else if (name.includes('apob') || name.includes('apo b'))              push('CARD.APOB');
    else if (name.includes('lp(a)') || name.includes('lipoprotein a'))     push('CARD.LPA');
    else if (name.includes('homocyst'))                                     push('CARD.HCY');
    else if (name.includes('tsh'))                                          push('THYR.TSH');
    else if (name.includes('vitamin d') || name.includes('vit d') || name.includes('25-oh')) push('NUT.VITD');
    else if (name.includes('b12') || name.includes('cobalamin'))           push('NUT.B12');
    else if (name.includes('haemoglobin') || name.includes('hemoglobin') || (name.includes('hb') && !name.includes('hba1c'))) push('HAE.HB');
    else if (name.includes('alt') || name.includes('alanine'))             push(gender === 'F' ? 'LIV.ALT.F' : 'LIV.ALT.M');
    else if (name.includes('ggt') || name.includes('gamma'))               push('LIV.GGT.M');
    else if (name.includes('triglyceride') || name.includes('trig'))       push('CARD.TGHDL');
    else if (name.includes('uacr') || name.includes('albumin creatinine')) push('REN.UACR');
    // troponin, ckmb, bnp — skip registry, RF-only
  });

  return markers;
};

/**
 * Convert registry severityLevel to the display status used by MarkersTable.
 * Maps The Constitution severity vocabulary to the existing UI status tokens.
 */
export const severityToStatus = (severityLevel) => {
  switch (severityLevel) {
    case 'OPTIMAL':            return 'normal';
    case 'AMBER':
    case 'WATCHFUL':           return 'elevated';
    case 'RED':                return 'elevated';
    case 'CRITICAL':
    case 'CRISIS':
    case 'POSITIVE':           return 'critical';
    case 'FLAG':               return 'elevated';
    case 'CONDITIONAL_PENDING':
    case 'UNCLASSIFIED':
    default:                   return 'normal';
  }
};

/**
 * Build a lookup map from the registry response for quick access in the UI.
 * Key: biomarkerCode (e.g. 'MET.HBA1C')
 * Value: full result object
 */
export const buildRegistryResultMap = (classifyResponse) => {
  if (!classifyResponse?.results) return {};
  return classifyResponse.results.reduce((map, r) => {
    map[r.biomarkerCode] = r;
    return map;
  }, {});
};
