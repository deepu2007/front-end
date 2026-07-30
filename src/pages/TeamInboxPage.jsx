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
import { AppShell } from '../components/Layout';
import { chatMessagingAPI } from '../services/chatMessagingAPI';
import { useToast } from '../context/ToastContext';
import { useHumanChat } from '../hooks/useHumanChat';
import HumanChatWindow from '../components/chat/HumanChatWindow';
import NewConversationPicker from '../components/chat/NewConversationPicker';
import SubscriberSearchPicker from '../components/chat/SubscriberSearchPicker';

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
  const { toast } = useToast();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  // 'NAVIGATOR_DOCTOR' | 'SUBSCRIBER_NAVIGATOR' | null (closed) — which
  // picker is open, mirroring PatientCareTeamPage.jsx's pickerType pattern.
  const [pickerType, setPickerType] = useState(null);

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

  // Same fix as PatientCareTeamPage.jsx — only auto-select once on initial
  // load, not every time the mobile "← Back" button sets activeId to null.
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
          .chatinbox-wrap { gap: 0 !important; height: calc(100dvh - 100px) !important; }
          .chatinbox-wrap.has-active .chatinbox-list { display: none !important; }
          .chatinbox-wrap:not(.has-active) .chatinbox-detail { display: none !important; }
          .chatinbox-list, .chatinbox-detail { width: 100% !important; border-radius: 0 !important; }
          .chatinbox-back-btn { display: inline-flex !important; }
        }
      `}</style>
      <div className={`chatinbox-wrap${activeId ? ' has-active' : ''}`} style={{ display: 'flex', gap: 16, height: 'calc(100dvh - 140px)', maxWidth: 900, margin: '0 auto' }}>
        {/* Thread list */}
        <div className="chatinbox-list" style={{
          width: 280, flexShrink: 0, overflowY: 'auto',
          border: '1px solid #ddd5c8', borderRadius: 12, background: '#fff',
        }}>
          <div style={{
            padding: '14px 16px', borderBottom: '1px solid #ddd5c8',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          }}>
            <span style={{ fontFamily: "'Playfair Display', serif", fontSize: 16, color: '#0d1e35' }}>
              Team Chat
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => setPickerType('NAVIGATOR_DOCTOR')}
                title="Message a doctor or navigator"
                aria-label="Message a doctor or navigator"
                style={{
                  width: 26, height: 26, borderRadius: '50%', border: '1px solid #ddd5c8',
                  background: '#fff', cursor: 'pointer', fontSize: 12,
                }}
              >
                🩺
              </button>
              <button
                type="button"
                onClick={() => setPickerType('SUBSCRIBER_NAVIGATOR')}
                title="Message a subscriber"
                aria-label="Message a subscriber"
                style={{
                  width: 26, height: 26, borderRadius: '50%', border: '1px solid #ddd5c8',
                  background: '#fff', cursor: 'pointer', fontSize: 12,
                }}
              >
                🇦🇪
              </button>
            </div>
          </div>

          {loading && <div style={{ padding: 16, fontSize: 13, color: '#7a6e62' }}>Loading…</div>}
          {error && <div style={{ padding: 16, fontSize: 13, color: '#b22020' }}>{error}</div>}
          {!loading && !error && conversations.length === 0 && (
            <div style={{ padding: 16, fontSize: 13, color: '#7a6e62', lineHeight: 1.6 }}>
              No conversations yet — tap + to start one.
            </div>
          )}

          {conversations.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setActiveId(c.id)}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 10,
                padding: '12px 16px', border: 'none', borderBottom: '1px solid #f0ece4',
                background: c.id === activeId ? '#f7f4ef' : 'transparent',
                cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit',
              }}
            >
              <div style={{
                width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                background: '#b8843a', color: '#fff', display: 'flex',
                alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700,
              }}>
                {initials(c.counterpartName)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: 600, color: '#0d1e35',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {c.counterpartName}
                </div>
                <div style={{ fontSize: 11, color: '#9c9488' }}>
                  {c.counterpartRole === 'DOCTOR' ? 'Doctor'
                    : c.counterpartRole === 'SUBSCRIBER' ? 'Subscriber'
                    : 'Navigator'}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span style={{ fontSize: 10, color: '#9c9488' }}>{formatWhen(c.lastMessageAt)}</span>
                {c.unreadCount > 0 && (
                  <span style={{
                    minWidth: 16, height: 16, borderRadius: 8, background: '#c0392b',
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
            <div style={{
              height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#9c9488', fontSize: 13, border: '1px solid #ddd5c8', borderRadius: 12, background: '#fff',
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
