// src/pages/TeamInboxPage.jsx
//
// Navigator↔Doctor AND Subscriber↔Navigator conversations — shared by both
// portals (both already use the same AppShell from components/Layout.js,
// confirmed by reading both DoctorPatientDetailPage.jsx and
// PatientDetailPage.js directly, same as StaffConversationPage.jsx's
// reasoning). Filters the general GET /api/conversations list down to
// NAVIGATOR_DOCTOR + SUBSCRIBER_NAVIGATOR — that endpoint returns every
// conversation the caller is party to regardless of type (a navigator also
// has PATIENT_NAVIGATOR threads, reached separately via each patient's own
// "Chat" button), so this page is "my staff-initiated inbox" — everything
// EXCEPT the per-patient threads that live on the patient's own page.
//
// 30 Jul 2026 — extended to include SUBSCRIBER_NAVIGATOR (was NAVIGATOR_
// DOCTOR-only). A subscriber's set could grow large the same way a
// navigator's patient set does, so — same reasoning as PatientSearchPicker
// vs NewConversationPicker — starting a NEW subscriber conversation uses
// SubscriberSearchPicker (search-based), not the flat eligible-counterparts
// picker NAVIGATOR_DOCTOR uses (bounded set of doctors).
//
// The NAVIGATOR_DOCTOR picker's eligible-counterparts list is role-aware
// server-side: a navigator sees doctors, a doctor sees navigators.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { chatMessagingAPI } from '../services/chatMessagingAPI';
import { useToast } from '../context/ToastContext';
import { useHumanChat } from '../hooks/useHumanChat';
import HumanChatWindow from '../components/chat/HumanChatWindow';
import NewConversationPicker from '../components/chat/NewConversationPicker';
import SubscriberSearchPicker from '../components/chat/SubscriberSearchPicker';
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
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function TeamInboxPage() {
  const { user } = useAuth();
  // Subscriber↔Navigator only — there is no SUBSCRIBER_DOCTOR conversation
  // type, and GET /api/subscribers/search (SubscriberSearchPicker's backing
  // endpoint) is staff-only (ADMIN/HEALTH_NAVIGATOR) server-side. Without
  // this check a doctor could open the picker and search, then hit a raw
  // 401 "Authentication is required" from the backend instead of never
  // seeing an action that was never available to them.
  const isDoctor = user?.role === 'DOCTOR';
  const { toast } = useToast();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  // 'NAVIGATOR_DOCTOR' | 'SUBSCRIBER_NAVIGATOR' | null (closed) — which
  // picker is open, mirroring PatientCareTeamPage.jsx's pickerType pattern.
  const [pickerType, setPickerType] = useState(null);
  const [searchParams] = useSearchParams();

  const loadConversations = useCallback(() => {
    setLoading(true);
    chatMessagingAPI.list()
      .then((all) => setConversations(
        all.filter(c => c.conversationType === 'NAVIGATOR_DOCTOR' || c.conversationType === 'SUBSCRIBER_NAVIGATOR')
      ))
      .catch((e) => setError(e.message || 'Could not load your team messages.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  // autoSelectedRef also guards the deep-link effect right below — see
  // PatientCareTeamPage.jsx, which has the identical pair.
  const autoSelectedRef = useRef(false);

  // Deep-link from the notification bell (?conversationId=...) — see
  // useNotifications.js. Without this, a team-chat notification's "to" link
  // could only ever point at this page in general, so clicking it just
  // opened whichever conversation the auto-select effect below had already
  // picked — not the one the notification named.
  useEffect(() => {
    const cid = searchParams.get('conversationId');
    if (!cid) return;
    setActiveId(cid);
    autoSelectedRef.current = true;
  }, [searchParams]);

  // Same fix as PatientCareTeamPage.jsx — only auto-select once on initial
  // load, not every time the mobile "← Back" button sets activeId to null.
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

  async function handlePickDoctor(counterpart) {
    const conversation = await chatMessagingAPI.createOrGet('NAVIGATOR_DOCTOR', counterpart.id);
    setPickerType(null);
    loadConversations();
    setActiveId(conversation.id);
  }

  async function handlePickSubscriber(subscriber) {
    try {
      const conversation = await chatMessagingAPI.createOrGet('SUBSCRIBER_NAVIGATOR', subscriber.id);
      setPickerType(null);
      loadConversations();
      setActiveId(conversation.id);
    } catch (e) {
      // Most likely cause: subscriber's plan isn't ACTIVE yet — see
      // ConversationEligibilityService.canMessageSubscriberNavigator().
      toast.error(e.message || 'Could not start that conversation.');
    }
  }

  return (
    <AppShell breadcrumbs={[{ label: 'Team Chat' }]}>
      <style>{`
        @media (max-width: 680px) {
          .chatinbox-wrap { gap: 0 !important; }
          .chatinbox-wrap.has-active .chatinbox-list { display: none !important; }
          .chatinbox-wrap:not(.has-active) .chatinbox-detail { display: none !important; }
          .chatinbox-list, .chatinbox-detail { width: 100% !important; border-radius: 0 !important; }
          .chatinbox-back-btn { display: inline-flex !important; }
        }
      `}</style>
      <div className={`chat-pane chatinbox-wrap${activeId ? ' has-active' : ''}`}>
        {/* Thread list */}
        <div className="chatinbox-list panel" style={{
          width: 280, flexShrink: 0, overflowY: 'auto',
        }}>
          <div className="panel-head">
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--text-primary)' }}>
              Team Chat
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => setPickerType('NAVIGATOR_DOCTOR')}
                title="Message a doctor or navigator"
                aria-label="Message a doctor or navigator"
                className="icon-btn-round"
              >
                <Icon name="stethoscope" size={14} />
              </button>
              {!isDoctor && (
                <button
                  type="button"
                  onClick={() => setPickerType('SUBSCRIBER_NAVIGATOR')}
                  title="Message a subscriber"
                  aria-label="Message a subscriber"
                  className="icon-btn-round"
                >
                  <Icon name="person" size={14} />
                </button>
              )}
            </div>
          </div>

          {loading && <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted)' }}>Loading…</div>}
          {error && <div style={{ padding: 16, fontSize: 13, color: 'var(--red)' }}>{error}</div>}
          {!loading && !error && conversations.length === 0 && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              No conversations yet — tap + to start one.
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
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {c.counterpartRole === 'DOCTOR' ? 'Doctor'
                    : c.counterpartRole === 'SUBSCRIBER' ? 'Subscriber'
                    : 'Navigator'}
                </div>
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

        {/* Active thread */}
        <div className="chatinbox-detail" style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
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

      {pickerType === 'NAVIGATOR_DOCTOR' && (
        <NewConversationPicker
          conversationType="NAVIGATOR_DOCTOR"
          title="New team message"
          onSelect={handlePickDoctor}
          onClose={() => setPickerType(null)}
        />
      )}
      {pickerType === 'SUBSCRIBER_NAVIGATOR' && (
        <SubscriberSearchPicker
          onSelect={handlePickSubscriber}
          onClose={() => setPickerType(null)}
        />
      )}
    </AppShell>
  );
}
