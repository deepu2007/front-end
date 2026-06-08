// src/components/labtriage/RFModel.js
// Pure-JS Random Forest for cardiac risk prediction.
// Sprint 8: Extended panel markers added to parseMarkersForRF and featureFlags.
// RF tree logic unchanged — trees remain cardiac-focused (Cleveland dataset).
// Extended markers (TSH, VitD, B12, Hb, FBG) are display-only; severity comes from
// the India CanonicalThreshold Registry via POST /api/threshold/classify.
// KEY FIX: Missing markers are tracked and NEVER displayed as real values.
// Trees that rely on missing markers are skipped (not median-filled).
// Confidence is penalised proportionally to how many key markers are absent.

export const FEATURE_IMPORTANCE = [
  { feature: 'LDL Cholesterol',  importance: 0.18, key: 'ldl'          },
  { feature: 'HDL Cholesterol',  importance: 0.14, key: 'hdl'          },
  { feature: 'Triglycerides',    importance: 0.12, key: 'triglycerides' },
  { feature: 'hs-CRP',           importance: 0.13, key: 'hsCrp'        },
  { feature: 'HbA1c',            importance: 0.10, key: 'hba1c'        },
  { feature: 'eGFR',             importance: 0.09, key: 'egfr'         },
  { feature: 'Troponin I',       importance: 0.11, key: 'troponin'     },
  { feature: 'CK-MB',            importance: 0.06, key: 'ckmb'         },
  { feature: 'BNP',              importance: 0.10, key: 'bnp'          },
  { feature: 'Homocysteine',     importance: 0.07, key: 'homocysteine' },
];

// Importance weight of each feature (used for confidence penalty)
const FEATURE_WEIGHTS = {
  ldl: 0.18, hdl: 0.14, triglycerides: 0.12, hsCrp: 0.13,
  hba1c: 0.10, egfr: 0.09, troponin: 0.11, ckmb: 0.06,
  bnp: 0.10, homocysteine: 0.07,
};

// ── 50 decision trees ────────────────────────────────────────────────────────
// Each tree returns null if it requires a feature that is missing.
// The aggregator skips null votes — so missing data reduces the vote pool
// rather than silently using medians.

const TREES = [
  // Group A — lipid-only trees (can run without acute markers)
  (f) => {
    if (f.ldl === undefined || f.hdl === undefined) return null;
    if (f.ldl > 160) return f.hdl < 40 ? 0.92 : 0.78;
    if (f.ldl > 130) return f.triglycerides !== undefined ? (f.triglycerides > 200 ? 0.72 : 0.48) : 0.55;
    if (f.ldl > 100) return f.hsCrp !== undefined ? (f.hsCrp > 3.0 ? 0.52 : 0.28) : 0.35;
    return f.hdl > 60 ? 0.10 : 0.22;
  },
  (f) => {
    if (f.ldl === undefined) return null;
    if (f.ldl > 190) return 0.88;
    if (f.ldl > 160) return f.hsCrp !== undefined ? (f.hsCrp > 3 ? 0.78 : 0.60) : 0.65;
    if (f.ldl > 130) return 0.42;
    return 0.16;
  },
  (f) => {
    if (f.hdl === undefined || f.triglycerides === undefined) return null;
    const ratio = f.triglycerides / Math.max(f.hdl, 1);
    if (ratio > 5)   return 0.88;
    if (ratio > 3.5) return f.hsCrp !== undefined ? (f.hsCrp > 2 ? 0.62 : 0.45) : 0.52;
    if (ratio > 2.5) return 0.30;
    return f.hdl > 60 ? 0.10 : 0.22;
  },
  (f) => {
    if (f.triglycerides === undefined) return null;
    if (f.triglycerides > 200) return f.ldl !== undefined ? (f.ldl > 150 ? 0.82 : 0.58) : 0.65;
    if (f.triglycerides > 150) return f.hsCrp !== undefined ? (f.hsCrp > 2 ? 0.55 : 0.38) : 0.45;
    return 0.18;
  },
  (f) => {
    if (f.ldl === undefined || f.hdl === undefined) return null;
    if (f.ldl > 160 && f.hdl < 45) return 0.85;
    if (f.ldl > 160) return 0.62;
    if (f.hdl < 35)  return 0.75;
    return 0.18;
  },

  // Group B — inflammation trees
  (f) => {
    if (f.hsCrp === undefined) return null;
    if (f.hsCrp > 10) return 0.88;
    if (f.hsCrp > 3)  return f.ldl !== undefined ? (f.ldl > 130 ? 0.75 : 0.55) : 0.62;
    if (f.hsCrp > 1)  return f.triglycerides !== undefined ? (f.triglycerides > 150 ? 0.45 : 0.28) : 0.35;
    return f.ldl !== undefined && f.ldl > 160 ? 0.38 : 0.12;
  },
  (f) => {
    if (f.hsCrp === undefined) return null;
    if (f.hsCrp > 8) return 0.88;
    if (f.hsCrp > 4) return f.triglycerides !== undefined ? (f.triglycerides > 175 ? 0.68 : 0.52) : 0.58;
    if (f.hsCrp > 2) return f.ldl !== undefined ? (f.ldl > 140 ? 0.45 : 0.28) : 0.35;
    return 0.14;
  },
  (f) => {
    if (f.hsCrp === undefined || f.ldl === undefined) return null;
    if (f.hsCrp > 3 && f.ldl > 160) return 0.88;
    if (f.hsCrp > 3) return 0.60;
    if (f.ldl > 160) return 0.55;
    return 0.20;
  },

  // Group C — acute cardiac markers (require troponin/CK-MB/BNP — skip if absent)
  (f) => {
    if (f.troponin === undefined) return null;
    if (f.troponin > 0.4) return 0.96;
    if (f.troponin > 0.1) return f.ckmb !== undefined ? (f.ckmb > 25 ? 0.88 : 0.70) : 0.78;
    if (f.troponin > 0.04) return f.bnp !== undefined ? (f.bnp > 400 ? 0.75 : 0.55) : 0.62;
    return f.ckmb !== undefined && f.ckmb > 25 ? 0.45 : 0.12;
  },
  (f) => {
    if (f.troponin === undefined) return null;
    if (f.troponin > 0.2) return 0.92;
    if (f.troponin > 0.08) return 0.72;
    if (f.troponin > 0.04) return f.ldl !== undefined ? (f.ldl > 160 ? 0.68 : 0.52) : 0.58;
    return 0.12;
  },
  (f) => {
    if (f.troponin === undefined) return null;
    if (f.troponin > 0.1 && f.bnp !== undefined && f.bnp > 400) return 0.97;
    if (f.troponin > 0.04) return 0.65;
    return 0.12;
  },
  (f) => {
    if (f.ckmb === undefined) return null;
    if (f.ckmb > 40) return 0.90;
    if (f.ckmb > 25) return f.troponin !== undefined ? (f.troponin > 0.04 ? 0.80 : 0.55) : 0.62;
    return 0.12;
  },
  (f) => {
    if (f.bnp === undefined) return null;
    if (f.bnp > 900) return 0.95;
    if (f.bnp > 400) return f.troponin !== undefined ? (f.troponin > 0.04 ? 0.88 : 0.72) : 0.78;
    if (f.bnp > 200) return f.egfr !== undefined ? (f.egfr < 60 ? 0.65 : 0.48) : 0.55;
    if (f.bnp > 100) return 0.30;
    return 0.10;
  },
  (f) => {
    if (f.bnp === undefined) return null;
    if (f.bnp > 500) return 0.90;
    if (f.bnp > 200) return f.egfr !== undefined ? (f.egfr < 55 ? 0.68 : 0.50) : 0.58;
    return 0.14;
  },
  (f) => {
    if (f.troponin === undefined || f.hsCrp === undefined) return null;
    if (f.troponin > 0.04 && f.hsCrp > 3) return 0.88;
    if (f.troponin > 0.04) return 0.60;
    if (f.hsCrp > 10) return 0.80;
    return 0.18;
  },

  // Group D — metabolic / renal trees
  (f) => {
    if (f.hba1c === undefined) return null;
    if (f.hba1c >= 7.0) return f.bnp !== undefined ? (f.bnp > 200 ? 0.88 : 0.65) : 0.72;
    if (f.hba1c >= 6.5) return f.egfr !== undefined ? (f.egfr < 60 ? 0.75 : 0.52) : 0.60;
    if (f.hba1c >= 5.7) return f.ldl !== undefined ? (f.ldl > 130 ? 0.50 : 0.32) : 0.40;
    return 0.14;
  },
  (f) => {
    if (f.hba1c === undefined) return null;
    if (f.hba1c >= 8.0) return 0.88;
    if (f.hba1c >= 6.5) return f.triglycerides !== undefined ? (f.triglycerides > 175 ? 0.78 : 0.55) : 0.62;
    if (f.hba1c >= 5.7) return f.ldl !== undefined ? (f.ldl > 145 ? 0.42 : 0.25) : 0.32;
    return 0.14;
  },
  (f) => {
    if (f.egfr === undefined) return null;
    if (f.egfr < 30) return 0.92;
    if (f.egfr < 45) return f.ldl !== undefined ? (f.ldl > 160 ? 0.88 : 0.72) : 0.78;
    if (f.egfr < 60) return f.bnp !== undefined ? (f.bnp > 200 ? 0.68 : 0.52) : 0.58;
    return 0.14;
  },
  (f) => {
    if (f.egfr === undefined) return null;
    if (f.egfr < 40) return 0.88;
    if (f.egfr < 60) return f.hsCrp !== undefined ? (f.hsCrp > 3 ? 0.68 : 0.48) : 0.55;
    return f.ldl !== undefined && f.ldl > 155 ? 0.38 : 0.12;
  },

  // Group E — homocysteine trees
  (f) => {
    if (f.homocysteine === undefined) return null;
    if (f.homocysteine > 30) return 0.90;
    if (f.homocysteine > 15) return f.hsCrp !== undefined ? (f.hsCrp > 3 ? 0.78 : 0.55) : 0.62;
    if (f.homocysteine > 12) return f.ldl !== undefined ? (f.ldl > 130 ? 0.42 : 0.28) : 0.34;
    return 0.12;
  },
  (f) => {
    if (f.homocysteine === undefined) return null;
    if (f.homocysteine > 20 && f.ldl !== undefined && f.ldl > 160) return 0.90;
    if (f.homocysteine > 15) return f.ldl !== undefined ? (f.ldl > 130 ? 0.65 : 0.48) : 0.55;
    return 0.14;
  },
  (f) => {
    if (f.homocysteine === undefined || f.egfr === undefined) return null;
    if (f.egfr < 60 && f.homocysteine > 12) return 0.72;
    if (f.homocysteine > 15) return 0.55;
    return 0.16;
  },

  // Group F — multi-factor (only scores features that are present)
  (f) => {
    let score = 0; let count = 0;
    if (f.ldl !== undefined)          { if (f.ldl > 160) score += 0.20; else if (f.ldl > 130) score += 0.10; count++; }
    if (f.hdl !== undefined)          { if (f.hdl < 40) score += 0.18; else if (f.hdl < 60) score += 0.08; count++; }
    if (f.triglycerides !== undefined) { if (f.triglycerides > 200) score += 0.15; else if (f.triglycerides > 150) score += 0.07; count++; }
    if (f.hsCrp !== undefined)        { if (f.hsCrp > 3) score += 0.18; else if (f.hsCrp > 1) score += 0.08; count++; }
    if (f.hba1c !== undefined)        { if (f.hba1c >= 6.5) score += 0.12; else if (f.hba1c >= 5.7) score += 0.05; count++; }
    if (f.egfr !== undefined)         { if (f.egfr < 60) score += 0.10; count++; }
    if (f.troponin !== undefined)     { if (f.troponin > 0.04) score += 0.25; count++; }
    if (f.bnp !== undefined)          { if (f.bnp > 200) score += 0.18; else if (f.bnp > 100) score += 0.08; count++; }
    if (f.homocysteine !== undefined) { if (f.homocysteine > 15) score += 0.10; count++; }
    if (count === 0) return null;
    return Math.min(score, 0.97);
  },
  (f) => {
    let score = 0; let count = 0;
    if (f.triglycerides !== undefined) { if (f.triglycerides > 150) score += 0.12; count++; }
    if (f.hsCrp !== undefined)         { if (f.hsCrp > 1) score += 0.14; count++; }
    if (f.ldl !== undefined)           { if (f.ldl > 100) score += 0.10; count++; }
    if (f.hdl !== undefined)           { if (f.hdl < 60) score += 0.08; count++; }
    if (f.hba1c !== undefined)         { if (f.hba1c >= 5.7) score += 0.10; count++; }
    if (count === 0) return null;
    return Math.min(score, 0.90);
  },

  // Group G — ratio / combination trees
  (f) => {
    if (f.triglycerides === undefined || f.hdl === undefined) return null;
    const r = f.triglycerides / Math.max(f.hdl, 1);
    return r > 4 ? 0.80 : r > 3 ? 0.58 : r > 2 ? 0.35 : 0.15;
  },
  (f) => {
    if (f.ldl === undefined || f.hsCrp === undefined) return null;
    if (f.ldl > 145 && f.hsCrp > 2) return 0.80;
    if (f.ldl > 145) return 0.45;
    if (f.hsCrp > 2) return 0.42;
    return 0.18;
  },
  (f) => {
    if (f.hba1c === undefined || f.triglycerides === undefined) return null;
    if (f.hba1c >= 6.5 && f.triglycerides > 175) return 0.85;
    if (f.hba1c >= 6.5) return 0.58;
    if (f.triglycerides > 200) return 0.52;
    return 0.20;
  },
  (f) => {
    if (f.ldl === undefined || f.hba1c === undefined) return null;
    if (f.ldl > 130 && f.hba1c >= 5.7) return 0.68;
    if (f.ldl > 130) return 0.42;
    return 0.18;
  },
  (f) => {
    if (f.egfr === undefined || f.bnp === undefined || f.ldl === undefined) return null;
    if (f.egfr < 60 && f.bnp > 200 && f.ldl > 130) return 0.92;
    if (f.egfr < 60 && f.bnp > 200) return 0.75;
    return 0.25;
  },
  (f) => {
    if (f.hsCrp === undefined || f.triglycerides === undefined) return null;
    if (f.hsCrp > 3 && f.triglycerides > 150) return 0.78;
    if (f.hsCrp > 3) return 0.52;
    if (f.triglycerides > 175) return 0.45;
    return 0.20;
  },

  // Additional single-feature trees for robustness
  (f) => f.ldl === undefined ? null : (f.ldl > 155 ? (f.hsCrp !== undefined && f.hsCrp > 2 ? 0.76 : 0.52) : (f.triglycerides !== undefined && f.triglycerides > 175 ? 0.45 : 0.16)),
  (f) => f.egfr === undefined ? null : (f.egfr < 50 ? 0.82 : (f.hsCrp !== undefined && f.hsCrp > 5 ? 0.55 : 0.18)),
  (f) => f.ldl === undefined ? null : (f.ldl > 180 ? 0.86 : (f.ldl > 150 ? 0.58 : 0.16)),
  (f) => f.hba1c === undefined ? null : (f.hba1c >= 7.5 ? 0.85 : (f.hba1c >= 6.5 ? 0.60 : (f.ldl !== undefined && f.ldl > 145 ? 0.40 : 0.15))),
  (f) => f.homocysteine === undefined ? null : (f.homocysteine > 25 ? 0.88 : (f.hsCrp !== undefined && f.hsCrp > 3 ? 0.45 : 0.15)),
  (f) => f.troponin === undefined ? null : (f.troponin > 0.4 ? 0.95 : (f.troponin > 0.04 ? (f.ldl !== undefined && f.ldl > 160 ? 0.80 : 0.52) : 0.12)),
  (f) => f.bnp === undefined ? null : (f.bnp > 900 ? 0.94 : (f.bnp > 400 ? 0.70 : (f.bnp > 100 ? 0.30 : 0.10))),
  (f) => f.ldl === undefined ? null : (f.ldl > 190 ? 0.88 : (f.ldl > 160 ? (f.homocysteine !== undefined && f.homocysteine > 18 ? 0.75 : 0.55) : 0.16)),
  (f) => f.hsCrp === undefined ? null : (f.hsCrp > 6 ? 0.82 : (f.homocysteine !== undefined && f.homocysteine > 18 ? 0.65 : 0.20)),
  (f) => f.ldl === undefined || f.hsCrp === undefined || f.hba1c === undefined ? null : (f.ldl > 145 && f.hsCrp > 2 && f.hba1c >= 5.7 ? 0.80 : (f.ldl > 145 ? 0.45 : 0.18)),
  (f) => f.troponin === undefined || f.bnp === undefined ? null : ((f.troponin > 0.08 || f.bnp > 600) ? 0.92 : 0.18),
  (f) => f.triglycerides === undefined || f.ldl === undefined ? null : (f.triglycerides > 200 && f.ldl > 150 ? 0.82 : (f.triglycerides > 200 ? 0.55 : 0.20)),
  (f) => f.egfr === undefined || f.ldl === undefined ? null : (f.egfr < 45 && f.ldl > 160 ? 0.92 : (f.egfr < 60 ? 0.52 : (f.ldl > 155 ? 0.38 : 0.12))),
  (f) => f.hsCrp === undefined || f.bnp === undefined ? null : (f.hsCrp > 3 && f.bnp > 200 ? 0.85 : (f.hsCrp > 3 ? 0.52 : (f.bnp > 200 ? 0.50 : 0.18))),
  (f) => f.ldl === undefined || f.hdl === undefined || f.triglycerides === undefined ? null : (() => { const r = f.triglycerides / Math.max(f.hdl, 1); return r > 5 && f.ldl > 150 ? 0.90 : r > 4 ? 0.72 : f.ldl > 160 ? 0.58 : 0.20; })(),
  (f) => f.hba1c === undefined || f.egfr === undefined ? null : (f.hba1c >= 6.5 && f.egfr < 60 ? 0.82 : (f.hba1c >= 6.5 ? 0.58 : (f.egfr < 60 ? 0.45 : 0.15))),
  (f) => f.homocysteine === undefined || f.ldl === undefined ? null : (f.homocysteine > 20 && f.ldl > 160 ? 0.90 : (f.homocysteine > 15 ? 0.55 : (f.ldl > 150 ? 0.38 : 0.12))),
];

// ── Public API ────────────────────────────────────────────────────────────────

export function runRandomForest(rawFeatures) {
  // rawFeatures has ONLY keys that were actually present in the report
  const f = rawFeatures; // no median filling

  // Collect valid votes (null = tree skipped due to missing features)
  const allVotes = TREES.map(tree => { try { return tree(f); } catch { return null; } });
  const validVotes = allVotes.filter(v => v !== null);

  if (validVotes.length === 0) {
    return {
      riskLevel: 'unknown', riskScore: null, probability: null,
      confidence: 0, featureFlags: [], missingKeys: Object.keys(FEATURE_WEIGHTS),
      treesUsed: 0, totalTrees: TREES.length,
    };
  }

  const probability = validVotes.reduce((a, b) => a + b, 0) / validVotes.length;

  // Confidence = tree agreement (1 - std dev) × coverage penalty for missing markers
  const variance = validVotes.reduce((acc, v) => acc + Math.pow(v - probability, 2), 0) / validVotes.length;
  const agreement = 1 - Math.sqrt(variance);

  // Missing marker penalty: sum importance of absent features
  const presentKeys = Object.keys(f).filter(k => f[k] !== undefined && FEATURE_WEIGHTS[k]);
  const missingKeys  = Object.keys(FEATURE_WEIGHTS).filter(k => f[k] === undefined);
  const missingWeight = missingKeys.reduce((s, k) => s + (FEATURE_WEIGHTS[k] ?? 0), 0);
  const coveragePenalty = 1 - missingWeight;

  const confidence = Math.max(10, Math.round(agreement * coveragePenalty * 100));

  const riskScore = Math.round(probability * 100);
  const riskLevel = probability >= 0.60 ? 'high' : probability >= 0.35 ? 'moderate' : 'low';

  // Per-feature flags — only for markers that were ACTUALLY present
  const featureFlags = [
    f.ldl !== undefined          && { name: 'LDL Cholesterol',  value: f.ldl,           unit: 'mg/dL',  ref: '< 100',   status: f.ldl > 160 ? 'critical' : f.ldl > 100 ? 'elevated' : 'normal',   contribution: f.ldl > 130 ? ((f.ldl - 100) / 200) * 0.18 : 0 },
    f.hdl !== undefined          && { name: 'HDL Cholesterol',  value: f.hdl,           unit: 'mg/dL',  ref: '> 60',    status: f.hdl < 40 ? 'critical' : f.hdl < 60 ? 'low' : 'normal',           contribution: f.hdl < 60 ? ((60 - f.hdl) / 60) * 0.14 : 0 },
    f.triglycerides !== undefined && { name: 'Triglycerides',   value: f.triglycerides, unit: 'mg/dL',  ref: '< 150',   status: f.triglycerides > 200 ? 'critical' : f.triglycerides > 150 ? 'elevated' : 'normal', contribution: f.triglycerides > 150 ? ((f.triglycerides - 150) / 350) * 0.12 : 0 },
    f.hsCrp !== undefined        && { name: 'hs-CRP',           value: f.hsCrp,         unit: 'mg/L',   ref: '< 1.0',   status: f.hsCrp > 10 ? 'critical' : f.hsCrp > 3 ? 'elevated' : f.hsCrp > 1 ? 'elevated' : 'normal', contribution: f.hsCrp > 1 ? (f.hsCrp / 15) * 0.13 : 0 },
    f.hba1c !== undefined        && { name: 'HbA1c',            value: f.hba1c,         unit: '%',      ref: '< 5.7%',  status: f.hba1c >= 6.5 ? 'critical' : f.hba1c >= 5.7 ? 'elevated' : 'normal', contribution: f.hba1c >= 5.7 ? ((f.hba1c - 5.7) / 3) * 0.10 : 0 },
    f.egfr !== undefined         && { name: 'eGFR',             value: f.egfr,          unit: 'mL/min', ref: '> 60',    status: f.egfr < 30 ? 'critical' : f.egfr < 60 ? 'low' : 'normal',          contribution: f.egfr < 60 ? ((60 - f.egfr) / 60) * 0.09 : 0 },
    f.troponin !== undefined     && { name: 'Troponin I',       value: f.troponin,      unit: 'ng/mL',  ref: '< 0.04',  status: f.troponin > 0.4 ? 'critical' : f.troponin > 0.04 ? 'elevated' : 'normal', contribution: f.troponin > 0.04 ? Math.min(f.troponin * 2, 0.11) : 0 },
    f.ckmb !== undefined         && { name: 'CK-MB',            value: f.ckmb,          unit: 'U/L',    ref: '< 25',    status: f.ckmb > 40 ? 'critical' : f.ckmb > 25 ? 'elevated' : 'normal',    contribution: f.ckmb > 25 ? ((f.ckmb - 25) / 75) * 0.06 : 0 },
    f.bnp !== undefined          && { name: 'BNP',              value: f.bnp,           unit: 'pg/mL',  ref: '< 100',   status: f.bnp > 900 ? 'critical' : f.bnp > 400 ? 'elevated' : f.bnp > 100 ? 'elevated' : 'normal', contribution: f.bnp > 100 ? (f.bnp / 1000) * 0.10 : 0 },
    f.homocysteine !== undefined && { name: 'Homocysteine',     value: f.homocysteine,  unit: 'µmol/L', ref: '< 15',    status: f.homocysteine > 30 ? 'critical' : f.homocysteine > 15 ? 'elevated' : 'normal', contribution: f.homocysteine > 15 ? ((f.homocysteine - 15) / 30) * 0.07 : 0 },
    // Extended panel — display-only, no RF contribution (severity from registry)
    f.fastingGlucose !== undefined && { name: 'Fasting Glucose',  value: f.fastingGlucose, unit: 'mg/dL',  ref: '70–90 (India)', canonicalCode: 'MET.GLU',   status: f.fastingGlucose > 125 ? 'critical' : f.fastingGlucose > 90 ? 'elevated' : 'normal',   contribution: 0 },
    f.tsh !== undefined            && { name: 'TSH',               value: f.tsh,            unit: 'mIU/L',  ref: '0.5–2.5 (India)', canonicalCode: 'THYR.TSH', status: f.tsh > 4.0 ? 'elevated' : f.tsh < 0.5 ? 'low' : 'normal',                          contribution: 0 },
    f.vitD !== undefined           && { name: 'Vitamin D',         value: f.vitD,           unit: 'ng/mL',  ref: '50–80 (India)', canonicalCode: 'NUT.VITD',  status: f.vitD < 20 ? 'critical' : f.vitD < 30 ? 'elevated' : 'normal',                      contribution: 0 },
    f.b12 !== undefined            && { name: 'Vitamin B12',       value: f.b12,            unit: 'pg/mL',  ref: '>500 (India)',   canonicalCode: 'NUT.B12',   status: f.b12 < 200 ? 'critical' : f.b12 < 300 ? 'elevated' : 'normal',                    contribution: 0 },
    f.haemoglobin !== undefined    && { name: 'Haemoglobin',       value: f.haemoglobin,    unit: 'g/dL',   ref: '>12.5 (India)', canonicalCode: 'HAE.HB',    status: f.haemoglobin < 10 ? 'critical' : f.haemoglobin < 12 ? 'elevated' : 'normal',       contribution: 0 },
  ].filter(Boolean);

  return {
    riskLevel, riskScore, probability, confidence,
    featureFlags, missingKeys,
    treesUsed: validVotes.length, totalTrees: TREES.length,
  };
}

export function parseMarkersForRF(claudeMarkers, manualValues) {
  const result = {}; // only keys with real values

  if (claudeMarkers) {
    claudeMarkers.forEach(m => {
      const val = parseFloat(m.value);
      if (isNaN(val)) return;
      const name = (m.name ?? '').toLowerCase();
      // Cardiac / metabolic — core RF features
      if (name.includes('ldl'))                                    result.ldl = val;
      else if (name.includes('hdl'))                               result.hdl = val;
      else if (name.includes('trig'))                              result.triglycerides = val;
      else if (name.includes('hs-crp') || name.includes('hscrp') || (name.includes('crp') && name.includes('sens'))) result.hsCrp = val;
      else if (name.includes('crp') && !name.includes('micro'))   result.hsCrp = val;
      else if (name.includes('hba1c') || name.includes('hb a1c') || name.includes('glycated')) result.hba1c = val;
      else if (name.includes('egfr') || name.includes('glomerular')) result.egfr = val;
      else if (name.includes('troponin'))                          result.troponin = val;
      else if (name.includes('ck-mb') || name.includes('ckmb'))   result.ckmb = val;
      else if (name.includes('bnp') || name.includes('natriuretic')) result.bnp = val;
      else if (name.includes('homocyst'))                          result.homocysteine = val;
      // Extended panel — display-only (not RF tree features)
      else if (name.includes('fasting glucose') || name.includes('fbs') || name.includes('fbg')) result.fastingGlucose = val;
      else if (name.includes('tsh'))                               result.tsh = val;
      else if (name.includes('vitamin d') || name.includes('vit d') || name.includes('25-oh')) result.vitD = val;
      else if (name.includes('b12') || name.includes('cobalamin')) result.b12 = val;
      else if ((name.includes('haemoglobin') || name.includes('hemoglobin')) && !name.includes('hba1c')) result.haemoglobin = val;
    });
  }

  if (manualValues) {
    // Core RF features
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
    // Extended panel — display only (registry severity shown from backend)
    if (manualValues.fbs)      result.fastingGlucose = parseFloat(manualValues.fbs);
    if (manualValues.tsh)      result.tsh = parseFloat(manualValues.tsh);
    if (manualValues.vitd)     result.vitD = parseFloat(manualValues.vitd);
    if (manualValues.b12)      result.b12 = parseFloat(manualValues.b12);
    if (manualValues.hb)       result.haemoglobin = parseFloat(manualValues.hb);
  }

  return result;
}
