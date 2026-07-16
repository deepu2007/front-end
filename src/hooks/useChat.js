// src/hooks/useChat.js
// FIXED:
//   - Tool status cards no longer duplicated across loop iterations
//   - Line breaks preserved in streamed assistant text

import { useState, useCallback, useRef, useEffect } from 'react';
import { sendChatMessage } from '../services/chatService';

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

  const sendMessage = useCallback(async (text) => {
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
        triageContext: triageContextRef.current,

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

  const clearChat = useCallback(() => {
    setApiMessages([]);
    setDisplayMessages([]);
    setError(null);
  }, []);

  return { displayMessages, isLoading, error, sendMessage, clearChat, TOOL_LABELS };
}
