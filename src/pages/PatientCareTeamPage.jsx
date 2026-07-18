// src/pages/PatientCareTeamPage.jsx
// Route: /patient/care-team
//
// Lists the patient's conversations with their doctor(s) and navigator(s),
// and renders the open thread inline. "+ Message" buttons let the patient
// start a new conversation themselves — picks from getEligibleCounterparts
// (doctors they have a qualifying appointment with; any navigator, since
// that pair is unrestricted today).

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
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
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export default function PatientCareTeamPage() {
  const { patient } = usePatient();
  const toast = useToast();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [pickerType, setPickerType] = useState(null); // 'PATIENT_DOCTOR' | 'PATIENT_NAVIGATOR' | null (closed)

  const loadConversations = useCallback(() => {
    setLoading(true);
    chatMessagingAPI.list()
      .then(setConversations)
      .catch((e) => setError(e.message || 'Could not load your care team messages.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { loadConversations(); }, [loadConversations]);

  // Auto-select the most recently active conversation once the list loads
  // — otherwise the right-hand panel sits on "Select a conversation to view
  // messages" even when there's an obvious most-recent thread to show.
  // Picks explicitly by lastMessageAt (falling back to createdAt for a
  // thread with no messages yet) rather than trusting the list's own order
  // to stay sorted that way. Only fires when nothing is selected yet, so it
  // won't yank the view away from whatever the patient is actively reading
  // on a later re-fetch.
  // 18 Jul 2026 fix: this used to re-run and re-select the same conversation
  // every time activeId became null — including when the mobile "← Back"
  // button explicitly set it to null to return to the list. Invisible on
  // desktop (which never sets activeId to null in normal use — clicking a
  // different thread goes straight from one id to another), but on mobile
  // it meant Back appeared to do nothing: it snapped straight back to the
  // same conversation before the list was ever visible. autoSelectedRef
  // makes this fire only once, on initial load — never again afterward,
  // regardless of how many times the patient explicitly backs out.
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
      const conversation = await chatMessagingAPI.createOrGet(pickerType, counterpart.id);
      setPickerType(null);
      loadConversations();
      setActiveId(conversation.id);
    } catch (e) {
      toast.error(e.message || 'Could not start that conversation.');
    }
  }

  return (
    <PatientAppShell breadcrumbs={[{ label: 'Care Team' }]}>
      {/* 18 Jul 2026: mobile master-detail pattern — on a phone-width
          viewport, a fixed 280px list + a flex chat panel side by side
          simply doesn't fit (confirmed directly: the chat panel was
          bleeding off the right edge of the screen on an actual iPhone).
          Below 680px, show ONE pane at a time — the list by default, the
          full-width thread once one is selected — with a "← Back" control
          (rendered by HumanChatWindow via its onBack prop) to return.
          Shared verbatim across PatientCareTeamPage / PatientMessagesInboxPage
          / TeamInboxPage, all three of which have this same two-pane shape. */}
      <style>{`
        @media (max-width: 680px) {
          .chatinbox-wrap { gap: 0 !important; height: calc(100dvh - 100px) !important; }
          .chatinbox-wrap.has-active .chatinbox-list { display: none !important; }
          .chatinbox-wrap:not(.has-active) .chatinbox-detail { display: none !important; }
          .chatinbox-list, .chatinbox-detail { width: 100% !important; border-radius: 0 !important; }
          .chatinbox-back-btn { display: inline-flex !important; }
        }
      `}</style>
      <div className={`chatinbox-wrap${activeId ? ' has-active' : ''}`} style={{
        display: 'flex', gap: 16, height: 'calc(100dvh - 140px)',
        maxWidth: 900, margin: '0 auto',
      }}>
        {/* Thread list */}
        <div className="chatinbox-list" style={{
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
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                onClick={() => setPickerType('PATIENT_DOCTOR')}
                title="Message a doctor"
                aria-label="Message a doctor"
                style={{
                  width: 26, height: 26, borderRadius: '50%', border: '1px solid var(--border, #ddd8cf)',
                  background: 'var(--bg-surface, #fff)', cursor: 'pointer', fontSize: 12,
                }}
              >
                🩺
              </button>
              <button
                type="button"
                onClick={() => setPickerType('PATIENT_NAVIGATOR')}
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
          </div>

          {loading && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted, #9c9488)' }}>Loading…</div>
          )}
          {error && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--red, #c0392b)' }}>{error}</div>
          )}
          {!loading && !error && conversations.length === 0 && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted, #9c9488)', lineHeight: 1.6 }}>
              No conversations yet. Your doctor or navigator can start one with you.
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
                <div style={{ fontSize: 11, color: 'var(--text-muted, #9c9488)' }}>
                  {c.counterpartRole === 'DOCTOR' ? 'Doctor' : 'Navigator'}
                </div>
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
              color: 'var(--text-muted, #9c9488)', fontSize: 13,
              border: '1px solid var(--border, #ddd8cf)', borderRadius: 12,
              background: 'var(--bg-surface, #fff)',
            }}>
              Select a conversation to view messages.
            </div>
          )}
        </div>
      </div>

      {pickerType && (
        <NewConversationPicker
          conversationType={pickerType}
          title={pickerType === 'PATIENT_DOCTOR' ? 'Message a doctor' : 'Message a navigator'}
          onSelect={handlePickCounterpart}
          onClose={() => setPickerType(null)}
        />
      )}
    </PatientAppShell>
  );
}
