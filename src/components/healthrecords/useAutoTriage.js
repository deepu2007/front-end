// src/components/healthrecords/useAutoTriage.js
//
// Auto-triage pipeline hook.
// Called after a BLOOD_TEST PDF is uploaded and text extraction is complete.
//
// Pipeline:
//   1. Extract PDF text client-side (pdf.js)
//   2. PATCH extracted text to backend → status: EXTRACTING → EXTRACTED
//   3. POST to /api/triage/cardiac (Claude AI)
//   4. Run Random Forest (server-side via POST /api/rf-score)
//   5. POST triage result to /api/health-records/{id}/triage → status: TRIAGED
//   6. Return updated record with triage summary
//
// RF model moved server-side (Sprint 10) for IP protection + version control.

import { useState, useCallback, useRef, useEffect } from 'react';
// RFModel.js removed — RF scoring is fully server-side via POST /api/rf-score
import { healthRecordAPI } from '../../services/api';
// `api` is the default axios instance export — same file, used for /triage/cardiac
// which is not part of healthRecordAPI (different controller on backend)
import api from '../../services/api';
import { buildActionPlan, serializeActionPlan } from '../../utils/triageUtils';

// ── pdf.js loader (same as LabTriageEngine.js) ─────────────────────────────────

const loadPdfJs = () => new Promise((resolve, reject) => {
  if (window.pdfjsLib) { resolve(window.pdfjsLib); return; }
  const script = document.createElement('script');
  script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  script.onload = () => {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    resolve(window.pdfjsLib);
  };
  script.onerror = () => reject(new Error('Failed to load pdf.js'));
  document.head.appendChild(script);
});

const extractPdfText = async (file) => {
  const lib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await lib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
  let text = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map(item => item.str).join(' ') + '\n';
  }
  return text.trim();
};

// ── Build lab text for Claude (mirrors LabTriageEngine.js buildLabText) ─────────

const buildLabText = (patient, extractedText) => {
  let text = '';
  if (patient) {
    text += `Patient: ${patient.firstName} ${patient.lastName}`;
    if (patient.age)       text += `, Age: ${patient.age}`;
    if (patient.gender)    text += `, Gender: ${patient.gender}`;
    if (patient.bloodType) text += `, Blood Type: ${patient.bloodType}`;
    text += '\n\n';
  }
  text += extractedText;
  return text;
};

// ── Pipeline stages (for progress display) ─────────────────────────────────────

export const TRIAGE_STAGES = {
  IDLE:        { label: '',                          step: 0 },
  EXTRACTING:  { label: 'Extracting PDF text…',      step: 1 },
  SAVING_TEXT: { label: 'Saving extracted text…',    step: 2 },
  CLAUDE:      { label: 'Running Claude AI…',        step: 3 },
  RF:          { label: 'Running Random Forest…',    step: 4 },
  SAVING:      { label: 'Saving triage results…',    step: 5 },
  DONE:        { label: 'Triage complete',           step: 6 },
  FAILED:      { label: 'Triage failed',             step: -1 },
  SKIPPED:     { label: 'Not a blood test PDF',      step: -2 },
};

// ── Hook ────────────────────────────────────────────────────────────────────────

/**
 * Extracts RF feature values from Claude's marker array.
 * Replaces parseMarkersForRF from RFModel.js — that file is no longer imported.
 * Only core RF features extracted here; extended panel (TSH, VitD etc.) sent as-is.
 */
function extractRfFeatures(claudeMarkers) {
  const result = {};
  if (!claudeMarkers) return result;
  claudeMarkers.forEach(m => {
    const val  = parseFloat(m.value);
    if (isNaN(val)) return;
    const name = (m.name ?? '').toLowerCase();
    if (name.includes('ldl'))                                      result.ldl           = val;
    else if (name.includes('hdl'))                                 result.hdl           = val;
    else if (name.includes('trig'))                                result.triglycerides = val;
    else if (name.includes('hs-crp') || name.includes('hscrp') || (name.includes('crp') && name.includes('sens'))) result.hsCrp = val;
    else if (name.includes('crp') && !name.includes('micro'))      result.hsCrp         = val;
    else if (name.includes('hba1c') || name.includes('glycated')) result.hba1c          = val;
    else if (name.includes('egfr'))                                result.egfr           = val;
    else if (name.includes('troponin'))                            result.troponin       = val;
    else if (name.includes('ck-mb') || name.includes('ckmb'))     result.ckmb           = val;
    else if (name.includes('bnp'))                                 result.bnp            = val;
    else if (name.includes('homocyst'))                            result.homocysteine   = val;
    else if (name.includes('fasting glucose') || name.includes('fbs') || name.includes('fbg')) result.fastingGlucose = val;
    else if (name.includes('tsh'))                                 result.tsh            = val;
    else if (name.includes('vitamin d') || name.includes('25-oh')) result.vitD           = val;
    else if (name.includes('b12') || name.includes('cobalamin'))  result.b12             = val;
    else if ((name.includes('haemoglobin') || name.includes('hemoglobin')) && !name.includes('hba1c')) result.haemoglobin = val;
  });
  return result;
}

export function useAutoTriage() {
  const [stage, setStage]     = useState('IDLE');
  const [triageError, setTriageError] = useState(null);
  // isMounted guard — prevents setState after component unmounts
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  const safeSetStage = useCallback((s) => {
    if (isMountedRef.current) setStage(s);
  }, []);
  const safeSetError = useCallback((e) => {
    if (isMountedRef.current) setTriageError(e);
  }, []);

  /**
   * runAutoTriage — call this after upload OR to re-run triage on an existing record.
   *
   * @param {object} record           — the HealthRecordDTO.Response
   * @param {File|null} file          — original File object (upload path). Pass null for re-run.
   * @param {object} patient          — the patient object (for lab text context)
   * @param {UUID}   patientId        — patient UUID
   * @param {string} [preExtractedText] — already-extracted text (re-run path).
   *                                     When provided, Step 1 (PDF extraction) is skipped.
   * @param {object} [apiOverrides]   — 30 Jul 2026, Feature #3. Optional
   *                                    { saveExtractedText, saveTriage } functions,
   *                                    each with the same (patientId, recordId, ...)
   *                                    signature as healthRecordAPI's own. Defaults to
   *                                    healthRecordAPI — every existing caller (patient
   *                                    self-upload) is unaffected. The subscriber
   *                                    upload page passes subscriberAPI's equivalents
   *                                    instead, since PatientAccessGuard has no concept
   *                                    of a subscriber and healthRecordAPI's endpoints
   *                                    are gated by it.
   * @returns {object|null}           — triage result, or null if skipped/failed
   */
  const runAutoTriage = useCallback(async (record, file, patient, patientId, preExtractedText = null, apiOverrides = {}) => {
    const saveExtractedTextFn = apiOverrides.saveExtractedText || healthRecordAPI.saveExtractedText;
    const saveTriageFn        = apiOverrides.saveTriage        || healthRecordAPI.saveTriage;

    safeSetStage('IDLE');
    safeSetError(null);

    // Only auto-triage blood test PDFs — other types need different handling.
    // For re-runs (preExtractedText provided), we skip the mimeType check
    // since the file object is not available but the record is already a PDF.
    const isBloodTestPdf = record.recordType === 'BLOOD_TEST'
      && (preExtractedText || record.mimeType === 'application/pdf' || file?.type === 'application/pdf');

    if (!isBloodTestPdf) {
      safeSetStage('SKIPPED');
      return null;
    }

    try {
      // ── Step 1: Extract PDF text client-side ─────────────────────────────────
      // Skipped on re-run path — preExtractedText is already available from the DB.

      let extractedText = preExtractedText || '';

      if (!preExtractedText) {
        safeSetStage('EXTRACTING');
        try {
          extractedText = await extractPdfText(file);
        } catch (err) {
          // pdf.js failed — scanned PDF or corrupted.
          safeSetStage('FAILED');
          safeSetError('PDF text extraction failed — document may be scanned. Please use the Lab Triage tab to run manually.');
          return null;
        }

        if (!extractedText || extractedText.length < 50) {
          safeSetStage('FAILED');
          safeSetError('PDF appears to be scanned (no readable text). Please run triage manually from the Lab Triage tab.');
          return null;
        }

        // ── Step 2: PATCH extracted text to backend ─────────────────────────────
        // Only on initial upload — re-run already has the text saved.
        safeSetStage('SAVING_TEXT');
        await saveExtractedTextFn(patientId, record.id, extractedText);
      } else {
        // Re-run path: text already in DB — skip Steps 1 and 2, go straight to Claude
        safeSetStage('CLAUDE');
      }

      // ── Step 3: Claude AI ──────────────────────────────────────────────────────
      safeSetStage('CLAUDE');
      const labText = buildLabText(patient, extractedText);
      const claudeResponse = await api.post('/triage/cardiac', { labText, patientId });

      if (!claudeResponse.data.success) {
        throw new Error(claudeResponse.data.error || 'Claude AI triage failed');
      }

      const claudeResult = JSON.parse(
        claudeResponse.data.result.replace(/```json|```/g, '').trim()
      );

      // ── Step 4: Random Forest (server-side) ─────────────────────────────────
      // RF model moved to POST /api/rf-score for IP protection (Sprint 10).
      // Fallback to null result if backend call fails — triage still saves with Claude result.
      safeSetStage('RF');
      const rfFeatures = extractRfFeatures(claudeResult.markers);
      const rfResponse = await api.post('/rf-score', rfFeatures);
      const rfResult   = rfResponse.data;

      // ── Step 5: Save triage result ────────────────────────────────────────────
      safeSetStage('SAVING');

      // Build the action plan from this triage result so it is stored atomically.
      // Uses the same logic as ActionPlanTab in TriageReportModal — buildActionPlan()
      // is the single source of truth for both.
      const missingC   = claudeResult.missing_markers ?? [];
      const missingRf  = rfResult.missingKeys ?? [];
      const allMissing = [...new Set([
        ...missingC.map(m => m.toLowerCase()),
        ...missingRf.map(m => m.toLowerCase()),
      ])].map(m => missingC.find(x => x.toLowerCase() === m) || missingRf.find(x => x.toLowerCase() === m) || m);

      // consensusScore mirrors the backend: max(claude, rf)
      const consensusScore = Math.max(claudeResult.risk_score ?? 0, rfResult.riskScore ?? 0);
      const hasAcuteAlert  = !!(claudeResult.acute_alert_detail || consensusScore >= 85);

      // Build action plan — same shape ActionPlanTab renders
      const partialTriage = {
        hasAcuteAlert,
        acuteAlertDetail: claudeResult.acute_alert_detail || null,
        claudeRecommendation: claudeResult.recommendation || claudeResult.clinical_recommendation || null,
      };
      const actionPlan = buildActionPlan(partialTriage, allMissing);

      const triagePayload = {
        triggeredBy: 'AUTO_UPLOAD',

        // Claude AI output
        claudeRiskLevel:      claudeResult.risk_level,
        claudeRiskScore:      claudeResult.risk_score,
        claudeKeyFindings:    claudeResult.key_findings,
        claudeRecommendation: claudeResult.recommendation,
        claudeMissingMarkers: missingC,
        claudeRawResponse:    JSON.stringify(claudeResult),

        // Random Forest output
        rfRiskLevel:    rfResult.riskLevel,
        rfRiskScore:    rfResult.riskScore,
        rfConfidence:   rfResult.confidence,
        rfTreesUsed:    rfResult.treesUsed,
        rfTotalTrees:   rfResult.totalTrees,
        rfMissingKeys:  missingRf,
        rfFeatureFlagsJson: JSON.stringify(rfResult.featureFlags ?? []),

        // Action plan — stored atomically with the triage result (V6)
        actionPlanJson: serializeActionPlan(actionPlan),
      };

      const triageResponse = await saveTriageFn(patientId, record.id, triagePayload);

      safeSetStage('DONE');

      // Return the triage result so the caller can update the record in state
      return triageResponse.data;

    } catch (err) {
      console.error('Auto-triage failed:', err);
      safeSetStage('FAILED');
      safeSetError(err.response?.data?.message || err.message || 'Auto-triage failed');
      return null;
    }
  }, []);

  const reset = useCallback(() => {
    safeSetStage('IDLE');
    safeSetError(null);
  }, []);

  return {
    stage,
    triageError,
    isTriaging: !['IDLE', 'DONE', 'FAILED', 'SKIPPED'].includes(stage),
    runAutoTriage,
    reset,
  };
}

