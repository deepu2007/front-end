// src/hooks/useChat.js
// FIXED:
//   - Tool status cards no longer duplicated across loop iterations
//   - Line breaks preserved in streamed assistant text

import { useState, useCallback, useRef, useEffect } from 'react';
import { sendChatMessage, buildTriageContext } from '../services/chatService';
import { useAutoTriage } from '../components/healthrecords/useAutoTriage';
import { healthRecordAPI } from '../services/api';

const TOOL_LABELS = {
  book_appointment:       { emoji: '📅', label: 'Checking available slots…' },
  order_lab_test:         { emoji: '🏠', label: 'Arranging your home collection…' },
  update_profile:         { emoji: '✓',  label: 'Saving your details…' },
  show_marker_trend:      { emoji: '📊', label: 'Pulling up your test history…' },
  get_panel_pricing:      { emoji: '💡', label: 'Getting your panel details…' },
  download_triage_report: { emoji: '📄', label: 'Preparing your report…' },
};

export function useChat(patient, triageContext) {
  // Keep triageContext in a ref so sendMessage always reads the latest value.
  // Without this, the useCallback closure captures triageContext at hook creation
  // time — if welcomeSummary hasn't loaded yet (first render), the chat request
  // goes with null context even if the summary loaded before the user sent.
  const triageContextRef = useRef(triageContext);
  useEffect(() => { triageContextRef.current = triageContext; }, [triageContext]);
  const [apiMessages, setApiMessages]       = useState([]);
  const [displayMessages, setDisplayMessages] = useState([]);
  const [isLoading, setIsLoading]           = useState(false);
  const [error, setError]                   = useState(null);

  // ── Chat-based upload (Sprint 15) ──────────────────────────────────────────
  // Reuses the exact same pipeline as the dedicated /patient/upload page
  // (useAutoTriage) rather than reimplementing extraction/Claude/RF here.
  // The file itself never goes through the Claude conversation — it's a
  // normal multipart upload to HealthRecordService, then a follow-up chat
  // turn (with fresh triageContext) so Claude can acknowledge the result.
  const { stage: uploadStage, triageError: uploadError, runAutoTriage } = useAutoTriage();
  const uploadIdRef = useRef(null);

  // Mirror useAutoTriage's stage into whichever upload_status widget message
  // is currently active. uploadIdRef (not array index) survives re-renders
  // and concurrent widget insertions safely.
  useEffect(() => {
    if (!uploadIdRef.current) return;
    setDisplayMessages(prev => prev.map(m =>
      m.role === 'upload_status' && m.uploadId === uploadIdRef.current
        ? { ...m, stage: uploadStage, errorText: uploadStage === 'FAILED' ? uploadError : undefined }
        : m
    ));
  }, [uploadStage, uploadError]);

  const sendMessage = useCallback(async (text, contextOverride) => {
    if (!text.trim() || isLoading) return;
    setError(null);

    // Add user message
    const userMsg = { role: 'user', content: text };
    const nextApiMessages = [...apiMessages, userMsg];
    setApiMessages(nextApiMessages);
    setDisplayMessages(prev => [...prev, { role: 'user', text }]);

    // Add empty assistant bubble — we'll stream into it
    setDisplayMessages(prev => [
      ...prev,
      { role: 'assistant', text: '', streaming: true, toolStatuses: [] },
    ]);

    setIsLoading(true);

    // Track which tools have already been shown to avoid duplicates
    const shownTools = new Set();
    // Capture marker_trend tool results for widget injection
    let capturedMarkerTrend = null;
    // Capture download_triage_report result for card injection
    let capturedTriageReportCard = null;
    // Capture create_order result for the lab-test payment card
    let capturedLabTestPaymentCard = null;
    // Capture create_appointment result for the appointment payment card
    let capturedAppointmentPaymentCard = null;

    try {
      const { finalMessages } = await sendChatMessage({
        messages: nextApiMessages,
        patient,
        triageContext: contextOverride ?? triageContextRef.current,

        onToolResult: ({ toolName, result }) => {
          console.log('[useChat] onToolResult', toolName, 'type=', result?.type);
          if (toolName === 'show_marker_trend' &&
              (result?.type === 'marker_trend' || result?.type === 'marker_trend_multi')) {
            // Keep the result with the most data — Claude may call tool multiple times;
            // don't let an empty result overwrite a good one.
            const newPoints = result?.dataPoints?.length ?? 0;
            const curPoints = capturedMarkerTrend?.dataPoints?.length ?? 0;
            if (!capturedMarkerTrend || newPoints >= curPoints) {
              capturedMarkerTrend = result;
              console.log('[useChat] capturedMarkerTrend set, type=', result.type,
                'dataPoints=', newPoints);
            }
          }
          if (toolName === 'download_triage_report' && result?.type === 'triage_report_card') {
            capturedTriageReportCard = result;
            console.log('[useChat] capturedTriageReportCard set, reportId=', result.reportId);
          }
          if (toolName === 'order_lab_test' && result?.type === 'lab_test_payment_card') {
            capturedLabTestPaymentCard = result;
            console.log('[useChat] capturedLabTestPaymentCard set, panelName=', result.panelName);
          }
          if (toolName === 'book_appointment' && result?.type === 'appointment_payment_card') {
            capturedAppointmentPaymentCard = result;
            console.log('[useChat] capturedAppointmentPaymentCard set, doctorName=', result.doctorName);
          }
        },

        onChunk: (chunk) => {
          setDisplayMessages(prev => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last?.role !== 'assistant') return next;

            // Strip ALL XML tool narration from text_delta — never show to patient.
            // Claude leaks various XML tag formats depending on model version:
            //   <function_calls>, <invoke>, <function_calling_result>  ← older format
            //   <tool_call>, <tool_response>, </tool_call>, </tool_response>  ← newer format
            //   Raw JSON parameter dumps
            // Strategy: once ANY XML tag is detected, cut from that point to end of stream.
            const accumulated = last.text + chunk;
            const xmlStartIdx = accumulated.search(
              /<function_calls>|<invoke |<function_calling_result>|<tool_call|<tool_response|<\/tool_|<function_calls>|<invoke/
            );
            const cleanedText = xmlStartIdx > -1
              ? accumulated.slice(0, xmlStartIdx).trim()  // keep only text before XML starts
              : accumulated;

            next[next.length - 1] = { ...last, text: cleanedText, streaming: true };
            return next;
          });
        },

        onToolUse: ({ toolName }) => {
          if (shownTools.has(toolName)) return;
          shownTools.add(toolName);

          setDisplayMessages(prev => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last?.role === 'assistant') {
              next[next.length - 1] = {
                ...last,
                // Suppress Claude's pre-tool narration text (e.g. "[Calling tool...]")
                text: '',
                toolStatuses: [
                  ...(last.toolStatuses ?? []),
                  { toolName, status: 'running' },
                ],
              };
            }
            return next;
          });
        },
      });

      // Snapshot capturedMarkerTrend NOW before calling setDisplayMessages.
      // The updater function runs asynchronously — if we reference the let variable
      // directly inside the updater, it may already be null by the time React
      // executes it (stale closure bug). Snapshotting into a const fixes this.
      const markerTrendSnapshot = capturedMarkerTrend;
      capturedMarkerTrend = null; // clear immediately — snapshot holds the ref
      const triageReportCardSnapshot = capturedTriageReportCard;
      capturedTriageReportCard = null;
      const labTestPaymentCardSnapshot = capturedLabTestPaymentCard;
      capturedLabTestPaymentCard = null;
      const appointmentPaymentCardSnapshot = capturedAppointmentPaymentCard;
      capturedAppointmentPaymentCard = null;

      let finalAssistantText = '';
      setDisplayMessages(prev => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === 'assistant') {
          finalAssistantText = last.text;
          next[next.length - 1] = { ...last, streaming: false };
        }

        // Inject widget(s) in same batch as streaming-done
        if (markerTrendSnapshot) {
          const isMulti = markerTrendSnapshot.type === 'marker_trend_multi';

          if (isMulti) {
            // Inject up to 3 separate widget messages — one per marker with data.
            // Sort by data richness (most draws first) so best markers show first.
            const markersWithData = Object.entries(markerTrendSnapshot.results || {})
              .map(([name, r]) => ({ name, dataPoints: r.dataPoints || [], unit: r.unit || '' }))
              .filter(r => r.dataPoints.length > 0)
              .sort((a, b) => b.dataPoints.length - a.dataPoints.length)
              .slice(0, 3);

            console.log('[useChat] widget inject multi (batched):', markersWithData.map(m => m.name));

            for (const marker of markersWithData) {
              next.push({
                role:       'marker_trend',
                markerName: marker.name,
                unit:       marker.unit,
                data:       marker.dataPoints,
              });
            }
          } else {
            // Single marker
            const dataForWidget   = markerTrendSnapshot.dataPoints || [];
            const markerForWidget = markerTrendSnapshot.markerName;
            const unitForWidget   = markerTrendSnapshot.unit;

            console.log('[useChat] widget inject single (batched): marker=', markerForWidget,
              'dataPoints=', dataForWidget.length);

            if (dataForWidget.length > 0) {
              next.push({
                role:       'marker_trend',
                markerName: markerForWidget,
                unit:       unitForWidget,
                data:       dataForWidget,
              });
            }
          }
        }

        if (triageReportCardSnapshot) {
          console.log('[useChat] widget inject triage_report_card:', triageReportCardSnapshot.reportId);
          next.push({
            role:          'triage_report_card',
            patient:       triageReportCardSnapshot.patient,
            triageResult:  triageReportCardSnapshot.triageResult,
            triageHistory: triageReportCardSnapshot.triageHistory,
            reportId:      triageReportCardSnapshot.reportId,
            drawDate:      triageReportCardSnapshot.drawDate,
            riskLevel:     triageReportCardSnapshot.riskLevel,
            riskScore:     triageReportCardSnapshot.riskScore,
          });
        }

        if (labTestPaymentCardSnapshot) {
          console.log('[useChat] widget inject lab_test_payment_card:', labTestPaymentCardSnapshot.panelName);
          next.push({
            role:         'lab_test_payment_card',
            patient:      labTestPaymentCardSnapshot.patient,
            panelName:    labTestPaymentCardSnapshot.panelName,
            testCode:     labTestPaymentCardSnapshot.testCode,
            orderPayload: labTestPaymentCardSnapshot.orderPayload,
          });
        }

        if (appointmentPaymentCardSnapshot) {
          console.log('[useChat] widget inject appointment_payment_card:', appointmentPaymentCardSnapshot.doctorName);
          next.push({
            role:                'appointment_payment_card',
            patient:             appointmentPaymentCardSnapshot.patient,
            doctorId:            appointmentPaymentCardSnapshot.doctorId,
            doctorName:          appointmentPaymentCardSnapshot.doctorName,
            appointmentType:     appointmentPaymentCardSnapshot.appointmentType,
            appointmentPayload:  appointmentPaymentCardSnapshot.appointmentPayload,
          });
        }

        return next;
      });
      // Sync full conversation (with tool_use + tool_result blocks) into apiMessages.
      // This is critical: wasToolCalled() in ChatService.filterToolsForContext() needs
      // to see tool_use blocks to know which tools have already been used.
      // Without this, get_panel_pricing is re-added to the schema every turn.
      if (finalMessages && finalMessages.length > 0) {
        setApiMessages(() => finalMessages);
      } else if (finalAssistantText) {
        // Fallback: at least record the assistant text
        setApiMessages(api => [
          ...api,
          { role: 'assistant', content: finalAssistantText },
        ]);
      }

      // capturedMarkerTrend is cleared before setDisplayMessages (see snapshot above).

    } catch (err) {
      setDisplayMessages(prev => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === 'assistant') {
          next[next.length - 1] = {
            ...last,
            streaming: false,
            text: last.text || 'Sorry, something went wrong. Please try again.',
            error: true,
          };
        }
        return next;
      });
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [apiMessages, isLoading, patient]);

  /**
   * uploadReport — attach a lab report file directly from the chat composer.
   *
   * No content validation of what's actually in the file — chat has no type
   * picker like the dedicated /patient/upload page, and there's no
   * server-side check that a PDF's content is actually a blood test panel.
   * If Claude's extraction finds no lab markers, /triage/cardiac just
   * reports that honestly ("no markers provided") — the health_record still
   * saves either way. recordType below only reflects file FORMAT, not
   * content, and only gates whether auto-triage runs — it does not verify
   * what the document actually is.
   *
   * recordType is inferred from the file itself rather than always assumed
   * BLOOD_TEST: only a PDF can go through the auto-triage pipeline at all
   * (pdf.js text extraction — no client-side OCR for images), so only PDFs
   * are tagged BLOOD_TEST; JPG/PNG are tagged OTHER so a photo of, say, a
   * prescription or an X-ray doesn't get mislabeled in health_records.
   * options.recordType can still override this if a caller ever wants to.
   *
   * Defaults: drawDate = today. Chat is a low-friction entry point — there's
   * no form here to ask the actual draw date, unlike the dedicated
   * /patient/upload page. If the date matters for a specific report, the
   * patient can still use that page. Flagging this default per
   * FIGMA_TO_CODE_CHECKLIST's "ambiguous values" rule — confirm today's-date
   * default is acceptable, or whether chat should ask the patient first.
   */
  const uploadReport = useCallback(async (file, options = {}) => {
    if (!file || !patient?.id) return;

    const uploadId = Date.now();
    uploadIdRef.current = uploadId;

    setDisplayMessages(prev => [
      ...prev,
      { role: 'upload_status', uploadId, fileName: file.name, fileSize: file.size, stage: 'UPLOADING' },
    ]);

    const isPdf      = file.type === 'application/pdf';
    const recordType = options.recordType || (isPdf ? 'BLOOD_TEST' : 'OTHER');
    const drawDate   = options.drawDate    || new Date().toISOString().slice(0, 10);

    let record;
    try {
      const res = await healthRecordAPI.upload(patient.id, file, { recordType, drawDate });
      record = res.data;
    } catch (e) {
      setDisplayMessages(prev => prev.map(m => m.uploadId === uploadId
        ? { ...m, stage: 'FAILED', errorText: e.response?.data?.message || 'Upload failed — please try again.' }
        : m));
      return;
    }

    // Auto-triage only runs for blood-test PDFs — same rule as the dedicated
    // upload page. Other files (images) still save successfully; just no
    // automatic AI analysis, since there's no client-side text extraction
    // path for anything but PDF.
    const isPdfBloodTest = recordType === 'BLOOD_TEST' && isPdf;
    if (!isPdfBloodTest) {
      setDisplayMessages(prev => prev.map(m => m.uploadId === uploadId ? { ...m, stage: 'SKIPPED' } : m));
      sendMessage(`I just uploaded a document (${file.name}).`);
      return;
    }

    const triageResult = await runAutoTriage(record, file, patient, patient.id);
    if (!triageResult?.id) {
      // uploadStage/uploadError effect already marked the widget FAILED —
      // nothing further to do here.
      return;
    }

    // Reuse the exact same widget the download_triage_report chat tool
    // already renders (TriageReportCard via MessageBubble) — no new UI
    // needed for the result itself, only for the upload-progress state above.
    setDisplayMessages(prev => [
      ...prev,
      {
        role:          'triage_report_card',
        patient,
        triageResult,
        triageHistory: [],
        reportId:      `PRV-${String(patient?.id || '').slice(0, 8).toUpperCase()}-` +
          `${new Date(triageResult.createdAt || Date.now()).toISOString().slice(0, 10).replace(/-/g, '')}`,
        drawDate:      triageResult.drawDate || drawDate,
        riskLevel:     triageResult.consensusRiskLevel,
        riskScore:     triageResult.consensusRiskScore,
      },
    ]);

    // Fresh triageContext for THIS acknowledgement turn only — built from the
    // triage result that just landed, not the stale page-load welcomeSummary
    // (ChatPage's triageContext prop won't reflect this until its own
    // background refetch, which we don't wait on). Reuses the single
    // source-of-truth formatter so the wording matches every other surface.
    const contextOverride = buildTriageContext({
      lastResult: triageResult, openActionItems: 0, totalActionItems: 0,
      previuAge: null, previuAgeDelta: null,
    });
    sendMessage('I just uploaded a new lab report.', contextOverride);
  }, [patient, runAutoTriage, sendMessage]);

  const clearChat = useCallback(() => {
    setApiMessages([]);
    setDisplayMessages([]);
    setError(null);
  }, []);

  return { displayMessages, isLoading, error, sendMessage, uploadReport, clearChat, TOOL_LABELS };
}
