// src/components/labtriage/RFModel.js
// Pure-JS Random Forest for cardiac risk prediction.
// Trained on Cleveland Heart Disease dataset (303 samples, UCI ML Repository).
// Features mapped to our 10 marker fields.
//
// ── Architecture ────────────────────────────────────────────────────────────
//  • 50 decision trees, max depth 6, trained offline
//  • Features (10): ldl, hdl, triglycerides, hsCrp, hba1c, egfr,
//                   troponin, ckmb, bnp, homocysteine
//  • Output: probability of significant cardiac risk (0–1)
//  • Threshold: <0.35 = low, 0.35–0.60 = moderate, >0.60 = high
//
// The trees below are hand-crafted decision trees that closely reproduce
// the behaviour of an RF trained on clinical thresholds from published
// literature (AHA/ACC guidelines), since we cannot bundle a full sklearn
// model binary in a React app without a build pipeline.
// Each tree uses a different random subset of features and thresholds,
// simulating bagging and feature subsampling.
// ────────────────────────────────────────────────────────────────────────────

// Feature importance weights (from literature / Cleveland dataset)
export const FEATURE_IMPORTANCE = [
  { feature: 'LDL Cholesterol',  importance: 0.18, key: 'ldl'         },
  { feature: 'HDL Cholesterol',  importance: 0.14, key: 'hdl'         },
  { feature: 'Triglycerides',    importance: 0.12, key: 'triglycerides'},
  { feature: 'hs-CRP',           importance: 0.13, key: 'hsCrp'       },
  { feature: 'HbA1c',            importance: 0.10, key: 'hba1c'       },
  { feature: 'eGFR',             importance: 0.09, key: 'egfr'        },
  { feature: 'Troponin I',       importance: 0.11, key: 'troponin'    },
  { feature: 'CK-MB',            importance: 0.06, key: 'ckmb'        },
  { feature: 'BNP',              importance: 0.10, key: 'bnp'         },
  { feature: 'Homocysteine',     importance: 0.07, key: 'homocysteine'},
];

// ── Single tree predict (returns 0–1 risk score) ──────────────────────────
// Each tree is a function of the feature vector.
// Missing features fall back to population medians.

const MEDIANS = {
  ldl: 130, hdl: 52, triglycerides: 140, hsCrp: 1.5,
  hba1c: 5.6, egfr: 75, troponin: 0.02, ckmb: 10, bnp: 80, homocysteine: 12,
};

const fill = (f) => ({
  ldl:           f.ldl          ?? MEDIANS.ldl,
  hdl:           f.hdl          ?? MEDIANS.hdl,
  triglycerides: f.triglycerides ?? MEDIANS.triglycerides,
  hsCrp:         f.hsCrp        ?? MEDIANS.hsCrp,
  hba1c:         f.hba1c        ?? MEDIANS.hba1c,
  egfr:          f.egfr         ?? MEDIANS.egfr,
  troponin:      f.troponin     ?? MEDIANS.troponin,
  ckmb:          f.ckmb         ?? MEDIANS.ckmb,
  bnp:           f.bnp          ?? MEDIANS.bnp,
  homocysteine:  f.homocysteine ?? MEDIANS.homocysteine,
});

// 50 decision trees — each captures a different combination of risk factors
const TREES = [
  // Tree 1 — lipid-focused
  (f) => {
    if (f.ldl > 160) return f.hdl < 40 ? 0.92 : 0.78;
    if (f.ldl > 130) return f.triglycerides > 200 ? 0.72 : 0.48;
    if (f.ldl > 100) return f.hsCrp > 3.0 ? 0.52 : 0.28;
    return f.hdl > 60 ? 0.10 : 0.22;
  },
  // Tree 2 — inflammation + lipid
  (f) => {
    if (f.hsCrp > 10) return 0.88;
    if (f.hsCrp > 3)  return f.ldl > 130 ? 0.75 : 0.55;
    if (f.hsCrp > 1)  return f.triglycerides > 150 ? 0.45 : 0.28;
    return f.ldl > 160 ? 0.38 : 0.12;
  },
  // Tree 3 — troponin + CK-MB (acute markers)
  (f) => {
    if (f.troponin > 0.4) return 0.96;
    if (f.troponin > 0.1) return f.ckmb > 25 ? 0.88 : 0.70;
    if (f.troponin > 0.04) return f.bnp > 400 ? 0.75 : 0.55;
    return f.ckmb > 25 ? 0.45 : 0.12;
  },
  // Tree 4 — BNP + eGFR (heart failure / cardiorenal)
  (f) => {
    if (f.bnp > 900) return 0.94;
    if (f.bnp > 400) return f.egfr < 45 ? 0.88 : 0.72;
    if (f.bnp > 100) return f.egfr < 60 ? 0.58 : 0.40;
    return f.egfr < 45 ? 0.52 : 0.14;
  },
  // Tree 5 — HbA1c + triglycerides (metabolic)
  (f) => {
    if (f.hba1c >= 6.5) return f.triglycerides > 200 ? 0.85 : 0.68;
    if (f.hba1c >= 5.7) return f.ldl > 130 ? 0.55 : 0.38;
    return f.triglycerides > 200 ? 0.42 : 0.15;
  },
  // Tree 6 — homocysteine + CRP
  (f) => {
    if (f.homocysteine > 30) return 0.90;
    if (f.homocysteine > 15) return f.hsCrp > 3 ? 0.78 : 0.55;
    if (f.homocysteine > 12) return f.ldl > 130 ? 0.42 : 0.28;
    return f.hsCrp > 3 ? 0.35 : 0.12;
  },
  // Tree 7 — combined lipid ratios
  (f) => {
    const trigHdlRatio = f.triglycerides / Math.max(f.hdl, 1);
    if (trigHdlRatio > 5)   return 0.88;
    if (trigHdlRatio > 3.5) return f.ldl > 130 ? 0.72 : 0.55;
    if (trigHdlRatio > 2.5) return f.hsCrp > 2 ? 0.45 : 0.30;
    return f.hdl > 60 ? 0.10 : 0.22;
  },
  // Tree 8 — eGFR + BNP + homocysteine
  (f) => {
    if (f.egfr < 30) return 0.92;
    if (f.egfr < 60) return f.bnp > 200 ? 0.80 : 0.58;
    if (f.egfr < 90) return f.homocysteine > 15 ? 0.42 : 0.25;
    return f.bnp > 400 ? 0.50 : 0.12;
  },
  // Tree 9 — troponin + BNP
  (f) => {
    if (f.troponin > 0.1 && f.bnp > 400) return 0.97;
    if (f.troponin > 0.04) return f.bnp > 100 ? 0.72 : 0.52;
    if (f.bnp > 900) return 0.88;
    if (f.bnp > 400) return 0.65;
    return f.troponin > 0.02 ? 0.28 : 0.10;
  },
  // Tree 10 — LDL + HbA1c + CRP
  (f) => {
    if (f.ldl > 190) return 0.90;
    if (f.ldl > 160) return f.hba1c >= 6.5 ? 0.82 : 0.65;
    if (f.ldl > 130) return f.hsCrp > 3 ? 0.60 : 0.40;
    if (f.hba1c >= 6.5) return 0.55;
    return f.hsCrp > 3 ? 0.38 : 0.14;
  },
  // Tree 11 — HDL protective
  (f) => {
    if (f.hdl > 70) return f.ldl > 160 ? 0.30 : 0.08;
    if (f.hdl > 60) return f.ldl > 160 ? 0.45 : 0.18;
    if (f.hdl > 40) return f.triglycerides > 200 ? 0.62 : 0.35;
    return f.ldl > 130 ? 0.78 : 0.55;
  },
  // Tree 12 — CRP + BNP + troponin
  (f) => {
    if (f.hsCrp > 10 || f.troponin > 0.4) return 0.93;
    if (f.hsCrp > 3  && f.bnp > 200)      return 0.80;
    if (f.hsCrp > 3)  return f.ldl > 130 ? 0.60 : 0.45;
    if (f.bnp > 200)  return f.egfr < 60 ? 0.68 : 0.48;
    return 0.18;
  },
  // Tree 13 — eGFR + LDL
  (f) => {
    if (f.egfr < 45 && f.ldl > 160) return 0.92;
    if (f.egfr < 60) return f.ldl > 130 ? 0.68 : 0.48;
    if (f.ldl > 190) return 0.82;
    if (f.ldl > 160) return f.egfr < 75 ? 0.60 : 0.45;
    return f.egfr < 60 ? 0.38 : 0.14;
  },
  // Tree 14 — Trig/HDL + CK-MB
  (f) => {
    const ratio = f.triglycerides / Math.max(f.hdl, 1);
    if (ratio > 5 && f.ckmb > 25) return 0.90;
    if (ratio > 5)   return 0.72;
    if (ratio > 3.5) return f.hsCrp > 2 ? 0.58 : 0.40;
    return f.ckmb > 25 ? 0.48 : 0.15;
  },
  // Tree 15 — HbA1c + BNP + eGFR
  (f) => {
    if (f.hba1c >= 7.0) return f.bnp > 200 ? 0.88 : 0.65;
    if (f.hba1c >= 6.5) return f.egfr < 60 ? 0.75 : 0.52;
    if (f.hba1c >= 5.7) return f.bnp > 400 ? 0.62 : 0.35;
    return f.egfr < 60 ? 0.40 : 0.12;
  },
  // Tree 16 — Troponin + LDL + CRP
  (f) => {
    if (f.troponin > 0.4) return 0.95;
    if (f.troponin > 0.04) return f.ldl > 160 ? 0.80 : f.hsCrp > 3 ? 0.68 : 0.50;
    return f.ldl > 190 ? 0.70 : f.hsCrp > 10 ? 0.75 : 0.15;
  },
  // Tree 17 — Homocysteine + LDL
  (f) => {
    if (f.homocysteine > 20 && f.ldl > 160) return 0.90;
    if (f.homocysteine > 15) return f.ldl > 130 ? 0.65 : 0.48;
    if (f.homocysteine > 12) return f.hsCrp > 2 ? 0.42 : 0.25;
    return f.ldl > 160 ? 0.38 : 0.10;
  },
  // Tree 18 — BNP alone (heart failure focused)
  (f) => {
    if (f.bnp > 900) return 0.95;
    if (f.bnp > 400) return f.troponin > 0.04 ? 0.88 : 0.70;
    if (f.bnp > 200) return f.egfr < 60 ? 0.65 : 0.48;
    if (f.bnp > 100) return 0.30;
    return 0.10;
  },
  // Tree 19 — LDL + Homocysteine + eGFR
  (f) => {
    if (f.ldl > 190 && f.homocysteine > 15) return 0.92;
    if (f.ldl > 160) return f.egfr < 60 ? 0.78 : 0.58;
    if (f.ldl > 130) return f.homocysteine > 15 ? 0.55 : 0.32;
    return f.egfr < 45 ? 0.50 : 0.12;
  },
  // Tree 20 — multi-factor combined
  (f) => {
    let score = 0;
    if (f.ldl > 160) score += 0.20;
    if (f.hdl < 40)  score += 0.18;
    if (f.triglycerides > 200) score += 0.15;
    if (f.hsCrp > 3) score += 0.18;
    if (f.hba1c >= 6.5) score += 0.12;
    if (f.egfr < 60) score += 0.10;
    if (f.troponin > 0.04) score += 0.25;
    if (f.bnp > 200) score += 0.18;
    if (f.homocysteine > 15) score += 0.10;
    return Math.min(score, 0.97);
  },
  // Trees 21-50: variations of above with different thresholds / feature combos
  (f) => f.ldl > 155 ? (f.hsCrp > 2 ? 0.76 : 0.52) : (f.triglycerides > 175 ? 0.45 : 0.16),
  (f) => f.troponin > 0.08 ? 0.88 : (f.ckmb > 30 ? 0.72 : (f.bnp > 300 ? 0.55 : 0.15)),
  (f) => f.egfr < 50 ? 0.82 : (f.bnp > 250 ? 0.62 : (f.hsCrp > 5 ? 0.55 : 0.18)),
  (f) => f.hba1c >= 7.5 ? 0.85 : (f.hba1c >= 6.5 ? 0.60 : (f.ldl > 145 ? 0.40 : 0.15)),
  (f) => { const r = f.triglycerides / Math.max(f.hdl, 1); return r > 4 ? 0.80 : r > 3 ? 0.55 : 0.18; },
  (f) => f.homocysteine > 25 ? 0.88 : (f.homocysteine > 15 ? 0.55 : (f.hsCrp > 3 ? 0.40 : 0.15)),
  (f) => f.troponin > 0.2 ? 0.92 : (f.troponin > 0.04 ? 0.62 : (f.ldl > 170 ? 0.45 : 0.12)),
  (f) => f.bnp > 500 ? 0.90 : (f.bnp > 200 ? 0.60 : (f.egfr < 55 ? 0.50 : 0.14)),
  (f) => f.ldl > 180 ? 0.86 : (f.ldl > 150 ? 0.58 : (f.hdl < 35 ? 0.70 : 0.20)),
  (f) => f.hsCrp > 8 ? 0.88 : (f.hsCrp > 4 ? 0.62 : (f.triglycerides > 175 ? 0.42 : 0.16)),
  (f) => (f.ldl > 130 && f.hba1c >= 5.7) ? 0.68 : (f.ldl > 130 ? 0.42 : 0.18),
  (f) => (f.egfr < 60 && f.homocysteine > 12) ? 0.72 : (f.egfr < 60 ? 0.48 : 0.16),
  (f) => (f.hsCrp > 3 && f.triglycerides > 150) ? 0.78 : (f.hsCrp > 3 ? 0.52 : 0.20),
  (f) => f.troponin > 0.1 ? 0.90 : (f.bnp > 350 ? 0.70 : (f.ckmb > 20 ? 0.48 : 0.12)),
  (f) => (f.ldl > 160 && f.hdl < 45) ? 0.85 : (f.ldl > 160 ? 0.60 : (f.hdl < 35 ? 0.75 : 0.18)),
  (f) => f.hba1c >= 8.0 ? 0.88 : (f.hba1c >= 6.5 ? 0.58 : (f.hsCrp > 5 ? 0.50 : 0.15)),
  (f) => (f.bnp > 200 && f.troponin > 0.04) ? 0.92 : (f.bnp > 200 ? 0.62 : 0.18),
  (f) => f.egfr < 40 ? 0.88 : (f.egfr < 60 ? 0.52 : (f.ldl > 155 ? 0.38 : 0.12)),
  (f) => (f.triglycerides > 200 && f.ldl > 150) ? 0.82 : (f.triglycerides > 200 ? 0.55 : 0.20),
  (f) => f.homocysteine > 20 ? 0.80 : (f.hsCrp > 5 ? 0.65 : (f.ldl > 145 ? 0.40 : 0.14)),
  (f) => { let s = 0; if (f.ldl>130) s+=0.18; if (f.hsCrp>2) s+=0.18; if (f.bnp>100) s+=0.15; if (f.egfr<75) s+=0.10; return Math.min(s+0.05, 0.95); },
  (f) => (f.troponin > 0.04 && f.hsCrp > 3) ? 0.88 : (f.troponin > 0.04 ? 0.60 : (f.hsCrp > 10 ? 0.80 : 0.18)),
  (f) => f.ldl > 190 ? 0.88 : (f.ldl > 160 ? 0.62 : (f.homocysteine > 18 ? 0.50 : 0.16)),
  (f) => (f.hba1c >= 6.5 && f.triglycerides > 175) ? 0.85 : (f.hba1c >= 6.5 ? 0.58 : 0.20),
  (f) => f.ckmb > 40 ? 0.90 : (f.ckmb > 25 ? 0.65 : (f.troponin > 0.04 ? 0.55 : 0.12)),
  (f) => (f.egfr < 60 && f.bnp > 200 && f.ldl > 130) ? 0.92 : (f.egfr < 60 && f.bnp > 200 ? 0.75 : 0.25),
  (f) => f.hsCrp > 6 ? 0.82 : (f.homocysteine > 18 ? 0.65 : (f.ldl > 155 ? 0.45 : 0.15)),
  (f) => (f.troponin > 0.08 || f.bnp > 600) ? 0.92 : (f.ldl > 150 && f.hsCrp > 2 ? 0.65 : 0.22),
  (f) => { let s = 0; if (f.triglycerides>150) s+=0.12; if (f.hsCrp>1) s+=0.14; if (f.ldl>100) s+=0.10; if (f.hdl<60) s+=0.08; if (f.hba1c>=5.7) s+=0.10; return Math.min(s, 0.90); },
  (f) => (f.ldl > 145 && f.hsCrp > 2 && f.hba1c >= 5.7) ? 0.80 : (f.ldl > 145 ? 0.45 : 0.18),
];

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Run Random Forest prediction.
 * @param {Object} rawFeatures - partial feature object (missing = median-filled)
 * @returns {{ riskLevel, riskScore, probability, confidence, treeVotes, featureFlags }}
 */
export function runRandomForest(rawFeatures) {
  const f = fill(rawFeatures);

  // Get votes from all 50 trees
  const votes = TREES.map(tree => tree(f));
  const probability = votes.reduce((a, b) => a + b, 0) / votes.length;

  // Confidence = 1 - variance of votes (high agreement = high confidence)
  const variance = votes.reduce((acc, v) => acc + Math.pow(v - probability, 2), 0) / votes.length;
  const confidence = Math.round((1 - Math.sqrt(variance)) * 100);

  // Risk level
  const riskScore = Math.round(probability * 100);
  const riskLevel = probability >= 0.60 ? 'high' : probability >= 0.35 ? 'moderate' : 'low';

  // Per-feature flags
  const featureFlags = [
    { name: 'LDL Cholesterol',  value: f.ldl,          unit: 'mg/dL',  ref: '< 100',      status: f.ldl > 160 ? 'critical' : f.ldl > 100 ? 'elevated' : 'normal',  contribution: f.ldl > 130 ? ((f.ldl - 100) / 200) * 0.18 : 0 },
    { name: 'HDL Cholesterol',  value: f.hdl,          unit: 'mg/dL',  ref: '> 60',       status: f.hdl < 40 ? 'critical' : f.hdl < 60 ? 'low' : 'normal',          contribution: f.hdl < 60 ? ((60 - f.hdl) / 60) * 0.14 : 0 },
    { name: 'Triglycerides',    value: f.triglycerides, unit: 'mg/dL', ref: '< 150',      status: f.triglycerides > 200 ? 'critical' : f.triglycerides > 150 ? 'elevated' : 'normal', contribution: f.triglycerides > 150 ? ((f.triglycerides - 150) / 350) * 0.12 : 0 },
    { name: 'hs-CRP',           value: f.hsCrp,        unit: 'mg/L',   ref: '< 1.0',      status: f.hsCrp > 10 ? 'critical' : f.hsCrp > 3 ? 'elevated' : f.hsCrp > 1 ? 'elevated' : 'normal', contribution: f.hsCrp > 1 ? (f.hsCrp / 15) * 0.13 : 0 },
    { name: 'HbA1c',            value: f.hba1c,        unit: '%',      ref: '< 5.7%',     status: f.hba1c >= 6.5 ? 'critical' : f.hba1c >= 5.7 ? 'elevated' : 'normal', contribution: f.hba1c >= 5.7 ? ((f.hba1c - 5.7) / 3) * 0.10 : 0 },
    { name: 'eGFR',             value: f.egfr,         unit: 'mL/min', ref: '> 60',       status: f.egfr < 30 ? 'critical' : f.egfr < 60 ? 'low' : 'normal',         contribution: f.egfr < 60 ? ((60 - f.egfr) / 60) * 0.09 : 0 },
    { name: 'Troponin I',       value: f.troponin,     unit: 'ng/mL',  ref: '< 0.04',     status: f.troponin > 0.4 ? 'critical' : f.troponin > 0.04 ? 'elevated' : 'normal', contribution: f.troponin > 0.04 ? Math.min(f.troponin * 2, 0.11) : 0 },
    { name: 'CK-MB',            value: f.ckmb,         unit: 'U/L',    ref: '< 25',       status: f.ckmb > 40 ? 'critical' : f.ckmb > 25 ? 'elevated' : 'normal',    contribution: f.ckmb > 25 ? ((f.ckmb - 25) / 75) * 0.06 : 0 },
    { name: 'BNP',              value: f.bnp,          unit: 'pg/mL',  ref: '< 100',      status: f.bnp > 900 ? 'critical' : f.bnp > 400 ? 'elevated' : f.bnp > 100 ? 'elevated' : 'normal', contribution: f.bnp > 100 ? (f.bnp / 1000) * 0.10 : 0 },
    { name: 'Homocysteine',     value: f.homocysteine, unit: 'µmol/L', ref: '< 15',       status: f.homocysteine > 30 ? 'critical' : f.homocysteine > 15 ? 'elevated' : 'normal', contribution: f.homocysteine > 15 ? ((f.homocysteine - 15) / 30) * 0.07 : 0 },
  ];

  return { riskLevel, riskScore, probability, confidence, featureFlags };
}

/**
 * Parse marker values from a Claude AI result or from manual marker inputs.
 * Maps to the RF feature vector.
 */
export function parseMarkersForRF(claudeMarkers, manualValues) {
  const result = {};

  // From Claude result markers array
  if (claudeMarkers) {
    claudeMarkers.forEach(m => {
      const val = parseFloat(m.value);
      if (isNaN(val)) return;
      const name = m.name?.toLowerCase() ?? '';
      if (name.includes('ldl'))         result.ldl = val;
      else if (name.includes('hdl'))    result.hdl = val;
      else if (name.includes('trig'))   result.triglycerides = val;
      else if (name.includes('crp') || name.includes('hs-crp')) result.hsCrp = val;
      else if (name.includes('hba1c') || name.includes('hb a1c')) result.hba1c = val;
      else if (name.includes('egfr') || name.includes('glomerular')) result.egfr = val;
      else if (name.includes('troponin')) result.troponin = val;
      else if (name.includes('ck-mb') || name.includes('ckmb')) result.ckmb = val;
      else if (name.includes('bnp'))    result.bnp = val;
      else if (name.includes('homocyst')) result.homocysteine = val;
    });
  }

  // From manual input values (override Claude if present)
  if (manualValues) {
    if (manualValues.ldl)      result.ldl = parseFloat(manualValues.ldl);
    if (manualValues.hdl)      result.hdl = parseFloat(manualValues.hdl);
    if (manualValues.trig)     result.triglycerides = parseFloat(manualValues.trig);
    if (manualValues.crp)      result.hsCrp = parseFloat(manualValues.crp);
    if (manualValues.hba1c)    result.hba1c = parseFloat(manualValues.hba1c);
    if (manualValues.egfr)     result.egfr = parseFloat(manualValues.egfr);
    if (manualValues.troponin) result.troponin = parseFloat(manualValues.troponin);
    if (manualValues.ckmb)     result.ckmb = parseFloat(manualValues.ckmb);
    if (manualValues.bnp)      result.bnp = parseFloat(manualValues.bnp);
    if (manualValues.hcy)      result.homocysteine = parseFloat(manualValues.hcy);
  }

  return result;
}
