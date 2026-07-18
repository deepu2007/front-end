// src/pages/TeamInboxPage.jsx
//
// Navigator↔Doctor conversations — shared by both portals (both already use
// the same AppShell from components/Layout.js, confirmed by reading both
// DoctorPatientDetailPage.jsx and PatientDetailPage.js directly, same as
// StaffConversationPage.jsx's reasoning). Filters the general
// GET /api/conversations list down to NAVIGATOR_DOCTOR only — that endpoint
// returns every conversation the caller is party to regardless of type
// (a navigator also has PATIENT_NAVIGATOR threads, reached separately via
// each patient's own "Chat" button), so this page isn't "my whole inbox,"
// specifically the Nav↔Doctor slice of it.
//
// The picker's eligible-counterparts list is role-aware server-side: a
// navigator sees doctors, a doctor sees navigators — this page only needs
// one "+ New message" button either way.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { AppShell } from '../components/Layout';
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

export default function TeamInboxPage() {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const loadConversations = useCallback(() => {
    setLoading(true);
    chatMessagingAPI.list()
      .then((all) => setConversations(all.filter(c => c.conversationType === 'NAVIGATOR_DOCTOR')))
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

  async function handlePickCounterpart(counterpart) {
    const conversation = await chatMessagingAPI.createOrGet('NAVIGATOR_DOCTOR', counterpart.id);
    setPickerOpen(false);
    loadConversations();
    setActiveId(conversation.id);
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
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              title="New message"
              aria-label="New message"
              style={{
                width: 26, height: 26, borderRadius: '50%', border: '1px solid #ddd5c8',
                background: '#fff', cursor: 'pointer', fontSize: 14,
              }}
            >
              +
            </button>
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
                  {c.counterpartRole === 'DOCTOR' ? 'Doctor' : 'Navigator'}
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

      {pickerOpen && (
        <NewConversationPicker
          conversationType="NAVIGATOR_DOCTOR"
          title="New team message"
          onSelect={handlePickCounterpart}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </AppShell>
  );
}
