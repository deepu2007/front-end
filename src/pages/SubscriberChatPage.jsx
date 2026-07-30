// src/pages/SubscriberChatPage.jsx
// Route: /subscriber/chat
//
// Feature #2 — subscriber chat with their care team. Mirrors
// PatientCareTeamPage.jsx almost exactly: chatMessagingAPI, useHumanChat,
// HumanChatWindow, and NewConversationPicker are all already
// role-agnostic (chatMessagingAPI just reads the shared previu_token;
// useHumanChat/HumanChatWindow operate purely on conversationId/senderId,
// never on role) — reused completely unmodified here. Only one difference
// from the patient version: a subscriber has a single relationship type
// (SUBSCRIBER_NAVIGATOR — no doctor relationship of their own), so there's
// one "+ Message" button, not two.
//
// No Figma frame exists for this screen — same minimal styling as every
// other Guardian Dubai page built so far.

import { useState, useEffect, useCallback, useRef } from 'react';
import { SubscriberAppShell } from '../components/SubscriberLayout';
import { useSubscriber } from '../context/SubscriberContext';
import { useToast } from '../context/ToastContext';
import { chatMessagingAPI } from '../services/chatMessagingAPI';
import { useHumanChat } from '../hooks/useHumanChat';
import HumanChatWindow from '../components/chat/HumanChatWindow';
import NewConversationPicker from '../components/chat/NewConversationPicker';

function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

function formatWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function SubscriberChatPage() {
  const { subscriber } = useSubscriber();
  const { toast } = useToast();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const loadConversations = useCallback(() => {
    setLoading(true);
    chatMessagingAPI.list()
      .then(setConversations)
      .catch((e) => setError(e.message || 'Could not load your messages.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  // Same auto-select-most-recent-once pattern as PatientCareTeamPage.jsx.
  const autoSelectedRef = useRef(false);
  useEffect(() => {
    if (autoSelectedRef.current) return;
    if (activeId || conversations.length === 0) return;
    const mostRecent = conversations.reduce((latest, c) => {
      const cTime = new Date(c.lastMessageAt || c.createdAt).getTime();
      const latestTime = new Date(latest.lastMessageAt || latest.createdAt).getTime();
      return cTime > latestTime ? c : latest;
    });
    setActiveId(mostRecent.id);
    autoSelectedRef.current = true;
  }, [conversations, activeId]);

  const active = conversations.find(c => c.id === activeId) || null;
  const chat = useHumanChat(activeId);

  async function handlePickCounterpart(counterpart) {
    try {
      const conversation = await chatMessagingAPI.createOrGet('SUBSCRIBER_NAVIGATOR', counterpart.id);
      setPickerOpen(false);
      loadConversations();
      setActiveId(conversation.id);
    } catch (e) {
      toast.error(e.message || 'Could not start that conversation.');
    }
  }

  const noActivePlan = subscriber?.subscriptionStatus !== 'ACTIVE';

  return (
    <SubscriberAppShell breadcrumbs={[{ label: 'Chat with Navigator' }]}>
      <style>{`
        @media (max-width: 680px) {
          .subchat-wrap { gap: 0 !important; height: calc(100dvh - 100px) !important; }
          .subchat-wrap.has-active .subchat-list { display: none !important; }
          .subchat-wrap:not(.has-active) .subchat-detail { display: none !important; }
          .subchat-list, .subchat-detail { width: 100% !important; border-radius: 0 !important; }
          .subchat-back-btn { display: inline-flex !important; }
        }
      `}</style>

      {noActivePlan && (
        <div style={{
          maxWidth: 900, margin: '0 auto 16px', background: 'var(--amber-bg)', color: 'var(--amber)',
          borderRadius: 8, padding: '12px 16px', fontSize: 14, fontFamily: 'var(--font-body)',
        }}>
          Chat with your Navigator opens once your plan is active.
        </div>
      )}

      <div className={`subchat-wrap${activeId ? ' has-active' : ''}`} style={{
        display: 'flex', gap: 16, height: 'calc(100dvh - 140px)',
        maxWidth: 900, margin: '0 auto', opacity: noActivePlan ? 0.5 : 1,
        pointerEvents: noActivePlan ? 'none' : 'auto',
      }}>
        <div className="subchat-list" style={{
          width: 280, flexShrink: 0, overflowY: 'auto',
          border: '1px solid var(--border, #ddd8cf)', borderRadius: 12,
          background: 'var(--bg-surface, #fff)',
        }}>
          <div style={{
            padding: '14px 16px', borderBottom: '1px solid var(--border, #ddd8cf)',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span style={{ fontFamily: 'var(--font-display, serif)', fontSize: 16, color: 'var(--text-primary, #1a1a2e)' }}>
              Care Team
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              title="Message a navigator"
              aria-label="Message a navigator"
              style={{
                width: 26, height: 26, borderRadius: '50%', border: '1px solid var(--border, #ddd8cf)',
                background: 'var(--bg-surface, #fff)', cursor: 'pointer', fontSize: 12,
              }}
            >
              💬
            </button>
          </div>

          {loading && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted, #9c9488)' }}>Loading…</div>
          )}
          {error && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--red, #c0392b)' }}>{error}</div>
          )}
          {!loading && !error && conversations.length === 0 && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted, #9c9488)', lineHeight: 1.6 }}>
              No conversations yet. Tap the message icon to reach your Navigator.
            </div>
          )}

          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveId(c.id)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '12px 16px', border: 'none', borderBottom: '1px solid var(--border, #f0ece4)',
                background: c.id === activeId ? 'var(--bg-subtle, #f7f4ef)' : 'transparent',
                cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
              }}
            >
              <div style={{
                width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                background: 'var(--brand-accent, #b8843a)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 700,
              }}>
                {initials(c.counterpartName)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: 600, color: 'var(--text-primary, #1a1a2e)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {c.counterpartName}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted, #9c9488)' }}>Navigator</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span style={{ fontSize: 10, color: 'var(--text-muted, #9c9488)' }}>{formatWhen(c.lastMessageAt)}</span>
                {c.unreadCount > 0 && (
                  <span style={{
                    minWidth: 16, height: 16, borderRadius: 8, background: 'var(--red, #c0392b)',
                    color: '#fff', fontSize: 10, fontWeight: 700, display: 'flex',
                    alignItems: 'center', justifyContent: 'center', padding: '0 4px',
                  }}>
                    {c.unreadCount}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        <div className="subchat-detail" style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          {active ? (
            <HumanChatWindow
              counterpartName={active.counterpartName}
              counterpartRole={active.counterpartRole}
              counterpartId={active.counterpartId}
              messages={chat.messages}
              loading={chat.loading}
              error={chat.error}
              sending={chat.sending}
              onSend={chat.sendMessage}
              onBack={() => setActiveId(null)}
            />
          ) : (
            <div style={{
              height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-muted, #9c9488)', fontSize: 13,
              border: '1px solid var(--border, #ddd8cf)', borderRadius: 12,
              background: 'var(--bg-surface, #fff)',
            }}>
              Select a conversation to view messages.
            </div>
          )}
        </div>
      </div>

      {pickerOpen && (
        <NewConversationPicker
          conversationType="SUBSCRIBER_NAVIGATOR"
          title="Message a navigator"
          onSelect={handlePickCounterpart}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </SubscriberAppShell>
  );
}
