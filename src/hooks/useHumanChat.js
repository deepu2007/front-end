// src/hooks/useHumanChat.js
//
// Manages a single conversation: loads history, subscribes to live SSE
// updates, exposes sendMessage(). Separate from useChat.js (the AI
// HealthBot hook) — no Claude, no tool calls, no widget messages, just
// two humans and a thread.

import { useState, useEffect, useCallback, useRef } from 'react';
import { chatMessagingAPI } from '../services/chatMessagingAPI';

const RECONNECT_BASE_DELAY_MS = 2000;
const RECONNECT_MAX_DELAY_MS  = 15000;
// After this many failed reconnect attempts in a row, tell the user live
// updates are paused — before that, retry silently. A single dropped SSE
// connection is normal (network blip, an idle proxy timeout) and sending/
// receiving still works via the plain REST calls underneath; there's no
// reason to alarm the user with "Failed to fetch" over something this
// routine and quick to recover from on its own.
const ATTEMPTS_BEFORE_SHOWING_ERROR = 3;

export function useHumanChat(conversationId) {
  const [messages, setMessages]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [sending, setSending]     = useState(false);
  const unsubscribeRef            = useRef(null);
  const reconnectTimeoutRef       = useRef(null);
  const reconnectAttemptsRef      = useRef(0);

  // Load history + subscribe to live updates whenever conversationId changes.
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    reconnectAttemptsRef.current = 0;

    setLoading(true);
    setError(null);

    chatMessagingAPI.getMessages(conversationId)
      .then((page) => {
        if (cancelled) return;
        // Page content is newest-first (findByConversationIdOrderByCreatedAtDesc)
        // — reverse for oldest-first chat display.
        const history = [...(page?.content || [])].reverse();
        setMessages(history);
      })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not load messages.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    chatMessagingAPI.markRead(conversationId).catch(() => {
      // Non-critical — failing to mark read shouldn't block viewing the thread.
    });

    function connect() {
      unsubscribeRef.current?.();
      unsubscribeRef.current = chatMessagingAPI.subscribeToConversation(
        conversationId,
        (incoming) => {
          if (cancelled) return;
          // A message just arrived, so the connection is clearly healthy —
          // reset the backoff and clear any "live updates paused" notice.
          reconnectAttemptsRef.current = 0;
          setError(null);
          setMessages(prev => {
            // Guard against a duplicate delivery (e.g. the sender's own optimistic
            // echo arriving again via SSE) — dedupe by id.
            if (prev.some(m => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        },
        () => {
          if (cancelled) return;
          reconnectAttemptsRef.current += 1;

          if (reconnectAttemptsRef.current >= ATTEMPTS_BEFORE_SHOWING_ERROR) {
            // Softer than "Failed to fetch" — sending/receiving still work
            // via refresh, only the live push is down, so don't make it
            // sound like the chat itself is broken.
            setError('Live updates paused — refresh to see new messages.');
          }

          const delay = Math.min(
            RECONNECT_BASE_DELAY_MS * reconnectAttemptsRef.current,
            RECONNECT_MAX_DELAY_MS
          );
          reconnectTimeoutRef.current = setTimeout(() => {
            if (!cancelled) connect();
          }, delay);
        }
      );
    }
    connect();

    return () => {
      cancelled = true;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
      clearTimeout(reconnectTimeoutRef.current);
    };
  }, [conversationId]);

  const sendMessage = useCallback(async (body, attachmentHealthRecordId) => {
    if (!body?.trim() || !conversationId) return;
    setSending(true);
    try {
      const sent = await chatMessagingAPI.sendMessage(conversationId, body.trim(), attachmentHealthRecordId);
      // Optimistic append — the SSE echo will be deduped by id above when it arrives.
      setMessages(prev => prev.some(m => m.id === sent.id) ? prev : [...prev, sent]);
    } catch (e) {
      setError(e.message || 'Could not send message. Please try again.');
    } finally {
      setSending(false);
    }
  }, [conversationId]);

  return { messages, loading, error, sending, sendMessage };
}
