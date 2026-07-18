// src/services/chatMessagingAPI.js
//
// Human-to-human chat (Patient↔Doctor, Patient↔Navigator, Navigator↔Doctor).
// Separate from chatService.js (the AI HealthBot) — different backend
// controller, different data shape, no Claude involved at all.
//
// SSE + JWT note: native browser EventSource cannot send custom headers, so
// it can't carry an Authorization: Bearer token — and every endpoint here
// requires one. Rather than invent a new workaround, subscribeToConversation()
// below reuses the EXACT fetch()-with-Authorization-header +
// response.body.getReader() pattern chatService.js already uses for the AI
// chat stream (see parseStream() there) — same proven approach, just parsing
// Spring's SseEmitter frame shape (event: message / data: {...}) instead of
// Anthropic's.

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

function authHeaders() {
  const jwt = localStorage.getItem('previu_token');
  return {
    'Content-Type': 'application/json',
    ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}),
  };
}

async function handle(response) {
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      // Session expired — same convention as chatService.js's sendChatMessage
      localStorage.removeItem('previu_token');
      window.location.href = '/login?reason=session_expired';
      throw new Error('Session expired');
    }
    const err = await response.json().catch(() => ({}));
    throw new Error(err?.message || `Request failed (${response.status})`);
  }
  if (response.status === 204) return null;
  return response.json();
}

export const chatMessagingAPI = {
  /** conversationType: 'PATIENT_DOCTOR' | 'PATIENT_NAVIGATOR' | 'NAVIGATOR_DOCTOR'. counterpartId is always the OTHER party — your own id is resolved server-side from the JWT, never sent. */
  createOrGet: (conversationType, counterpartId) =>
    fetch(`${API_BASE}/conversations`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ conversationType, counterpartId }),
    }).then(handle),

  list: () =>
    fetch(`${API_BASE}/conversations`, { headers: authHeaders() }).then(handle),

  getMessages: (conversationId, page = 0, size = 30) =>
    fetch(`${API_BASE}/conversations/${conversationId}/messages?page=${page}&size=${size}`, {
      headers: authHeaders(),
    }).then(handle),

  sendMessage: (conversationId, body, attachmentHealthRecordId) =>
    fetch(`${API_BASE}/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ body, attachmentHealthRecordId: attachmentHealthRecordId || null }),
    }).then(handle),

  markRead: (conversationId) =>
    fetch(`${API_BASE}/conversations/${conversationId}/read`, {
      method: 'PATCH',
      headers: authHeaders(),
    }).then(handle),

  /**
   * subscribeToConversation — opens the SSE stream and calls onMessage(msg)
   * for every new message pushed. Returns an unsubscribe function — call it
   * on unmount (aborts the fetch, which the backend's ChatEventBroadcaster
   * detects via emitter.onError/onCompletion and cleans up its side too).
   */
  subscribeToConversation(conversationId, onMessage, onError) {
    const controller = new AbortController();
    const jwt = localStorage.getItem('previu_token');

    fetch(`${API_BASE}/conversations/${conversationId}/stream`, {
      headers: { Authorization: jwt ? `Bearer ${jwt}` : '' },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok || !response.body) {
          onError?.(new Error(`Stream failed (${response.status})`));
          return;
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop(); // keep incomplete line for next chunk

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const raw = line.slice(6).trim();
            if (!raw) continue;
            try {
              onMessage(JSON.parse(raw));
            } catch {
              // malformed frame — skip rather than crash the whole stream
            }
          }
        }
      })
      .catch((e) => {
        if (e.name !== 'AbortError') onError?.(e);
      });

    return () => controller.abort();
  },
};
