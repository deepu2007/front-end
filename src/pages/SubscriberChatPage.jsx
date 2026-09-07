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
import avatarTint from '../utils/avatarTint';
import Icon from '../components/Icon';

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
          .subchat-wrap { gap: 0 !important; }
          .subchat-wrap.has-active .subchat-list { display: none !important; }
          .subchat-wrap:not(.has-active) .subchat-detail { display: none !important; }
          .subchat-list, .subchat-detail { width: 100% !important; border-radius: 0 !important; }
          .subchat-back-btn { display: inline-flex !important; }
        }
      `}</style>

      {noActivePlan && (
        <div className="alert" style={{
          maxWidth: 900, margin: '0 auto 16px', background: 'var(--amber-bg)', color: 'var(--amber)',
        }}>
          Chat with your Navigator opens once your plan is active.
        </div>
      )}

      <div className={`chat-pane subchat-wrap${activeId ? ' has-active' : ''}`} style={{
        opacity: noActivePlan ? 0.5 : 1,
        pointerEvents: noActivePlan ? 'none' : 'auto',
      }}>
        <div className="subchat-list panel" style={{
          width: 280, flexShrink: 0, overflowY: 'auto',
        }}>
          <div className="panel-head">
            <span style={{
              fontSize: 13, fontWeight: 700, color: 'var(--text-primary)',
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              Care Team
            </span>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              title="Message a navigator"
              aria-label="Message a navigator"
              className="icon-btn-round"
            >
              <Icon name="chat" size={14} />
            </button>
          </div>

          {loading && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted)' }}>Loading…</div>
          )}
          {error && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--red)' }}>{error}</div>
          )}
          {!loading && !error && conversations.length === 0 && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              No conversations yet. Tap the message icon to reach your Navigator.
            </div>
          )}

          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveId(c.id)}
              className={`panel-row${c.id === activeId ? ' active' : ''}`}
            >
              <div className={`avatar avatar--sm ${avatarTint(c.counterpartName)}`} aria-hidden="true">
                {initials(c.counterpartName)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: 600, color: 'var(--text-primary)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {c.counterpartName}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Navigator</div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{formatWhen(c.lastMessageAt)}</span>
                {c.unreadCount > 0 && (
                  <span className="tab-count" style={{ marginLeft: 0 }}>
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
            <div className="panel" style={{
              height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text-muted)', fontSize: 13,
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
