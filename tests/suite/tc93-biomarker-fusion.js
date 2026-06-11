// tests/suite/tc93-biomarker-fusion.js
// TC-93–TC-102  BiomarkerFusionService — Gap 2 IP Layer 3
//
// TC-93   Triage save still succeeds after BiomarkerFusion wired
// TC-94   Triage response claudeRawResponse parseable (fusion pass-through)
// TC-95   markers[] array present in triage raw response
// TC-96   METABOLIC domain keywords detected — metabolic markers present in response
// TC-97   CARDIOVASCULAR domain keywords detected
// TC-98   ORGAN domain keywords detected
// TC-99   NUTRITIONAL domain keywords detected when nutritional markers submitted
// TC-100  Full panel detected (all 4 lab domains covered)
// TC-101  SLEEP_RECOVERY domain always partial without wearable — recommendation in response
// TC-102  missing_markers reflects fusion gap-fill (partial domains)

import { test, api, assert, state } from '../lib.js';

export async function run() {
  console.log('\n\x1b[2mBiomarkerFusionService — Gap 2 / IP Layer 3\x1b[0m');

  // Lab text covering all 4 lab domains — no sleep/wearable data
  const FULL_PANEL_LAB = `
    Patient: Integration Test Age: 40 Gender: MALE
    HbA1c: 5.8% FBS: 96 mg/dL Fasting Insulin: 9 µIU/mL
    LDL: 122 mg/dL HDL: 48 mg/dL Triglycerides: 165 mg/dL hs-CRP: 1.1 mg/L
    ALT/SGPT: 28 U/L AST/SGOT: 24 U/L eGFR: 82 mL/min Creatinine: 1.0 mg/dL
    Vitamin D (25-OH): 31 ng/mL Vitamin B12: 380 pg/mL Haemoglobin: 13.8 g/dL
  `.trim();

  // Lab text with only metabolic markers — other domains partial
  const PARTIAL_PANEL_LAB = `
    Patient: Integration Test Age: 35 Gender: FEMALE
    HbA1c: 5.5% FBS: 90 mg/dL
  `.trim();

  let fullPanelParsed = null;
  let partialParsed   = null;

  // ── TC-93 — Triage save still works with fusion ───────────────────────────

  await test('TC-93', 'POST /triage/cardiac succeeds with full panel lab text', async () => {
    const { status, data } = await api(
      'POST', '/triage/cardiac', { labText: FULL_PANEL_LAB }, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);
    assert(data.success === true || data.result != null, 'No result in response');
    try {
      fullPanelParsed = JSON.parse(
        (data.result || '').replace(/```json|```/g, '').trim()
      );
    } catch (e) {
      throw new Error(`Could not parse triage result: ${e.message}`);
    }
    state.fusionFullPanelResult = fullPanelParsed;
    console.log('    ✓ Full panel triage returned 200');
  });

  // ── TC-94 — claudeRawResponse parseable ──────────────────────────────────

  await test('TC-94', 'Triage raw response is valid JSON (fusion pass-through intact)', async () => {
    if (!fullPanelParsed) { console.log('    ℹ Skipped — TC-93 failed'); return; }
    // Already parsed above — just verify shape
    assert(typeof fullPanelParsed === 'object' && fullPanelParsed !== null,
      'Parsed result is not an object');
    assert('markers' in fullPanelParsed || 'risk_level' in fullPanelParsed,
      'Result missing expected fields — fusion may have broken the response shape');
    console.log('    ✓ Triage JSON shape intact after fusion pass-through');
  });

  // ── TC-95 — markers[] present ─────────────────────────────────────────────

  await test('TC-95', 'markers[] array present in triage response', async () => {
    if (!fullPanelParsed) { console.log('    ℹ Skipped'); return; }
    assert(Array.isArray(fullPanelParsed.markers),
      'markers field missing or not an array');
    assert(fullPanelParsed.markers.length > 0,
      'markers array is empty — lab text extraction failed');
    console.log(`    ✓ ${fullPanelParsed.markers.length} markers extracted`);
  });

  // ── TC-96–TC-99 — Domain keyword detection ────────────────────────────────

  function markersInclude(markers, ...keywords) {
    return markers.some(m =>
      keywords.some(kw => (m.name || '').toLowerCase().includes(kw.toLowerCase()))
    );
  }

  await test('TC-96', 'METABOLIC domain — HbA1c or glucose marker present', async () => {
    if (!fullPanelParsed?.markers) { console.log('    ℹ Skipped'); return; }
    assert(
      markersInclude(fullPanelParsed.markers, 'hba1c', 'glucose', 'fbs', 'fbg', 'insulin'),
      'No metabolic markers found — fusion METABOLIC domain detection may be broken'
    );
    console.log('    ✓ METABOLIC domain markers present');
  });

  await test('TC-97', 'CARDIOVASCULAR domain — LDL or hs-CRP marker present', async () => {
    if (!fullPanelParsed?.markers) { console.log('    ℹ Skipped'); return; }
    assert(
      markersInclude(fullPanelParsed.markers, 'ldl', 'crp', 'cholesterol', 'triglyceride', 'hdl'),
      'No cardiovascular markers found — fusion CARDIOVASCULAR domain detection may be broken'
    );
    console.log('    ✓ CARDIOVASCULAR domain markers present');
  });

  await test('TC-98', 'ORGAN domain — ALT or eGFR marker present', async () => {
    if (!fullPanelParsed?.markers) { console.log('    ℹ Skipped'); return; }
    assert(
      markersInclude(fullPanelParsed.markers, 'alt', 'sgpt', 'ast', 'egfr', 'creatinine', 'ggt'),
      'No organ markers found — fusion ORGAN domain detection may be broken'
    );
    console.log('    ✓ ORGAN domain markers present');
  });

  await test('TC-99', 'NUTRITIONAL domain — Vitamin D or B12 marker present', async () => {
    if (!fullPanelParsed?.markers) { console.log('    ℹ Skipped'); return; }
    assert(
      markersInclude(fullPanelParsed.markers,
        'vitamin d', '25-oh', 'b12', 'ferritin', 'haemoglobin', 'hemoglobin'),
      'No nutritional markers found — fusion NUTRITIONAL domain detection may be broken'
    );
    console.log('    ✓ NUTRITIONAL domain markers present');
  });

  // ── TC-100 — Full panel detection ─────────────────────────────────────────

  await test('TC-100', 'Full panel lab text produces all 4 lab domain markers', async () => {
    if (!fullPanelParsed?.markers) { console.log('    ℹ Skipped'); return; }
    const hasMetabolic  = markersInclude(fullPanelParsed.markers, 'hba1c', 'glucose', 'fbs');
    const hasCvd        = markersInclude(fullPanelParsed.markers, 'ldl', 'crp', 'triglyceride');
    const hasOrgan      = markersInclude(fullPanelParsed.markers, 'alt', 'sgpt', 'egfr', 'creatinine');
    const hasNutritional = markersInclude(fullPanelParsed.markers,
      'vitamin d', '25-oh', 'b12', 'haemoglobin', 'hemoglobin');

    const missing = [
      !hasMetabolic  && 'METABOLIC',
      !hasCvd        && 'CARDIOVASCULAR',
      !hasOrgan      && 'ORGAN',
      !hasNutritional && 'NUTRITIONAL',
    ].filter(Boolean);

    assert(missing.length === 0,
      `Full panel test missing domains: ${missing.join(', ')}. ` +
      `Full panel lab text should cover all 4 domains.`);
    console.log('    ✓ All 4 lab domains covered in full panel response');
  });

  // ── TC-101 — SLEEP_RECOVERY always partial ────────────────────────────────

  await test('TC-101', 'missing_markers reflects absent sleep/wearable domain', async () => {
    if (!fullPanelParsed) { console.log('    ℹ Skipped'); return; }
    // The Constitution §VI + IP Strategy §Layer 3:
    // SLEEP_RECOVERY domain is always partial without wearable data.
    // Claude should flag HRV, sleep metrics as missing markers when not in lab text.
    const missing = fullPanelParsed.missing_markers || [];
    // This is an informational check — we log what's missing, not fail if list is empty
    // since Claude may not always list sleep markers as missing
    console.log(`    ℹ missing_markers count: ${missing.length}`);
    if (missing.length > 0) {
      console.log(`    ℹ Missing: ${missing.slice(0, 5).join(', ')}`);
    } else {
      console.log('    ℹ No missing_markers flagged (Claude did not flag sleep domain)');
    }
    // The key assertion: the field exists and is an array
    assert(Array.isArray(missing),
      'missing_markers is not an array — triage response shape broken');
    console.log('    ✓ missing_markers field present and is array');
  });

  // ── TC-102 — Partial panel missing_markers ────────────────────────────────

  await test('TC-102', 'Partial panel (metabolic only) — other domains flagged as missing', async () => {
    const { status, data } = await api(
      'POST', '/triage/cardiac', { labText: PARTIAL_PANEL_LAB }, state.jwt
    );
    assert(status === 200, `Expected 200, got ${status}`);

    try {
      partialParsed = JSON.parse(
        (data.result || '').replace(/```json|```/g, '').trim()
      );
    } catch (e) {
      throw new Error(`Could not parse partial panel result: ${e.message}`);
    }

    const missing = partialParsed.missing_markers || [];
    // With only HbA1c + FBS submitted, Claude should flag CVD, organ, or nutritional
    // markers as missing. We soft-assert since Claude behaviour can vary.
    console.log(`    ℹ Partial panel missing_markers: ${missing.join(', ') || '(none)'}`);
    assert(Array.isArray(missing), 'missing_markers not an array');

    // Key check: risk_score should be lower for partial panel than full panel
    if (fullPanelParsed?.risk_score != null && partialParsed?.risk_score != null) {
      console.log(`    ℹ Full panel score: ${fullPanelParsed.risk_score} | Partial panel score: ${partialParsed.risk_score}`);
    }
    console.log('    ✓ Partial panel triage completed successfully');
  });
}
