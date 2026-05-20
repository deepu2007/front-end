// src/hooks/useChat.js
// Manages conversation state, streaming text, and tool status indicators.
// Components should only interact with the chat through this hook.

import { useState, useCallback, useRef } from 'react';
import { sendChatMessage } from '../services/chatService';

/**
 * @typedef {object} Message
 * @property {'user'|'assistant'} role
 * @property {string}             text
 * @property {boolean}            [streaming]
 * @property {ToolStatus[]}       [toolStatuses]
 */

/**
 * @typedef {object} ToolStatus
 * @property {string}                         toolName
 * @property {'running'|'done'|'error'}       status
 * @property {object}                         input
 */

const TOOL_LABELS = {
  book_appointment: '📅 Checking appointments',
  order_lab_test:   '🧪 Looking up lab tests',
  update_profile:   '👤 Updating your profile',
};

export function useChat(patient) {
  // Anthropic-format messages for API calls
  const [apiMessages, setApiMessages] = useState([]);

  // Display messages (richer — includes streaming flag, tool statuses)
  const [displayMessages, setDisplayMessages] = useState([]);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Ref to the latest assistant message index so we can stream into it
  const assistantIndexRef = useRef(null);

  const appendDisplayMessage = useCallback((msg) => {
    setDisplayMessages((prev) => [...prev, msg]);
    return; // index is prev.length — but we track via ref
  }, []);

  const updateLastAssistant = useCallback((updater) => {
    setDisplayMessages((prev) => {
      const next = [...prev];
      const idx = next.length - 1;
      if (idx >= 0 && next[idx].role === 'assistant') {
        next[idx] = updater(next[idx]);
      }
      return next;
    });
  }, []);

  const sendMessage = useCallback(async (text) => {
    if (!text.trim() || isLoading) return;
    setError(null);

    // Add user message to both lists
    const userMsg = { role: 'user', content: text };
    setApiMessages((prev) => [...prev, userMsg]);

    appendDisplayMessage({ role: 'user', text });

    // Add empty assistant message that we'll stream into
    setDisplayMessages((prev) => [
      ...prev,
      { role: 'assistant', text: '', streaming: true, toolStatuses: [] },
    ]);

    setIsLoading(true);

    try {
      // Build the messages list for this API call (includes the new user msg)
      const messagesForApi = [...apiMessages, userMsg];

      await sendChatMessage({
        messages: messagesForApi,
        patient,
        onChunk: (chunk) => {
          updateLastAssistant((msg) => ({
            ...msg,
            text: msg.text + chunk,
          }));
        },
        onToolUse: ({ toolName, input }) => {
          updateLastAssistant((msg) => ({
            ...msg,
            toolStatuses: [
              ...(msg.toolStatuses ?? []),
              { toolName, input, status: 'running' },
            ],
          }));
        },
      });

      // Mark streaming done
      updateLastAssistant((msg) => ({ ...msg, streaming: false }));

      // Sync final assistant text back into apiMessages
      setDisplayMessages((current) => {
        const last = current[current.length - 1];
        if (last?.role === 'assistant') {
          setApiMessages((prev) => [
            ...prev,
            { role: 'assistant', content: last.text },
          ]);
        }
        return current;
      });
    } catch (err) {
      updateLastAssistant((msg) => ({
        ...msg,
        streaming: false,
        text: msg.text || 'Sorry, something went wrong. Please try again.',
        error: true,
      }));
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [apiMessages, isLoading, patient, appendDisplayMessage, updateLastAssistant]);

  const clearChat = useCallback(() => {
    setApiMessages([]);
    setDisplayMessages([]);
    setError(null);
  }, []);

  return {
    displayMessages,
    isLoading,
    error,
    sendMessage,
    clearChat,
    TOOL_LABELS,
  };
}
