// src/hooks/useChat.js
// FIXED:
//   - Tool status cards no longer duplicated across loop iterations
//   - Line breaks preserved in streamed assistant text

import { useState, useCallback, useRef, useEffect } from 'react';
import { sendChatMessage } from '../services/chatService';

const TOOL_LABELS = {
  book_appointment:  { emoji: '📅', label: 'Checking available slots…' },
  order_lab_test:    { emoji: '🏠', label: 'Arranging your home collection…' },
  update_profile:    { emoji: '✓',  label: 'Saving your details…' },
  show_marker_trend: { emoji: '📊', label: 'Pulling up your test history…' },
  get_panel_pricing: { emoji: '💡', label: 'Getting your panel details…' },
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

    try {
      await sendChatMessage({
        messages: nextApiMessages,
        patient,
        triageContext: triageContextRef.current,

        onToolResult: ({ toolName, result }) => {
          if (toolName === 'show_marker_trend' && result?.type === 'marker_trend') {
            capturedMarkerTrend = result;
          }
        },

        onChunk: (chunk) => {
          setDisplayMessages(prev => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last?.role !== 'assistant') return next;

            // Strip XML tool narration leaking as text_delta before tool fires.
            // <function_calls>, <function_calling_result>, <invoke> must never reach patient.
            const accumulated = last.text + chunk;
            const hasXml = accumulated.includes('<function_calls>') ||
                           accumulated.includes('<function_calling_result>') ||
                           accumulated.includes('<invoke ') ||
                           accumulated.includes('<tool_call');
            const cleanedText = hasXml
              ? accumulated
                  .replace(/<function_calls>[\s\S]*?<\/function_calls>/g, '')
                  .replace(/<function_calling_result>[\s\S]*?<\/function_calling_result>/g, '')
                  .replace(/<function_calls>[\s\S]*/g, '')       // in-progress opening tag
                  .replace(/<function_calling_result>[\s\S]*/g, '')
                  .replace(/<tool_call[\s\S]*/g, '')
                  .trim()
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

      // Mark streaming done — get final text before updating state
      // IMPORTANT: never call setApiMessages inside setDisplayMessages updater —
      // calling one setState inside another updater causes infinite loops in React 18.
      let finalAssistantText = '';
      setDisplayMessages(prev => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last?.role === 'assistant') {
          finalAssistantText = last.text;
          next[next.length - 1] = { ...last, streaming: false };
        }
        return next;
      });
      // Sync final assistant text to apiMessages in a separate setState call
      if (finalAssistantText) {
        setApiMessages(api => [
          ...api,
          { role: 'assistant', content: finalAssistantText },
        ]);
      }

      // Inject MarkerTrendWidget display message if show_marker_trend was called
      if (capturedMarkerTrend) {
        setDisplayMessages(prev => [
          ...prev,
          {
            role:       'marker_trend',
            markerName: capturedMarkerTrend.markerName,
            unit:       capturedMarkerTrend.unit,
            data:       capturedMarkerTrend.dataPoints,
          },
        ]);
        capturedMarkerTrend = null;
      }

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
