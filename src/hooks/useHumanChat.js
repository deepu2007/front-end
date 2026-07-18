// src/hooks/useHumanChat.js
//
// Manages a single conversation: loads history, subscribes to live SSE
// updates, exposes sendMessage(). Separate from useChat.js (the AI
// HealthBot hook) — no Claude, no tool calls, no widget messages, just
// two humans and a thread.

import { useState, useEffect, useCallback, useRef } from 'react';
import { chatMessagingAPI } from '../services/chatMessagingAPI';

export function useHumanChat(conversationId) {
  const [messages, setMessages]   = useState([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [sending, setSending]     = useState(false);
  const unsubscribeRef            = useRef(null);

  // Load history + subscribe to live updates whenever conversationId changes.
  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;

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

    unsubscribeRef.current?.();
    unsubscribeRef.current = chatMessagingAPI.subscribeToConversation(
      conversationId,
      (incoming) => {
        if (cancelled) return;
        setMessages(prev => {
          // Guard against a duplicate delivery (e.g. the sender's own optimistic
          // echo arriving again via SSE) — dedupe by id.
          if (prev.some(m => m.id === incoming.id)) return prev;
          return [...prev, incoming];
        });
      },
      (e) => { if (!cancelled) setError(e.message || 'Connection lost — messages may be delayed.'); }
    );

    return () => {
      cancelled = true;
      unsubscribeRef.current?.();
      unsubscribeRef.current = null;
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
