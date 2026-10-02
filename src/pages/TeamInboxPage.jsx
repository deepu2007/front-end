// src/pages/TeamInboxPage.jsx
//
// Navigator↔Doctor, Navigator↔Navigator (teammate/admin chat) AND
// Subscriber↔Navigator conversations — shared by both portals (both already
// use the same AppShell from components/Layout.js, confirmed by reading
// both DoctorPatientDetailPage.jsx and PatientDetailPage.js directly, same
// as StaffConversationPage.jsx's reasoning). Filters the general GET
// /api/conversations list down to NAVIGATOR_DOCTOR + SUBSCRIBER_NAVIGATOR +
// NAVIGATOR_NAVIGATOR — that endpoint returns every conversation the caller
// is party to regardless of type (a navigator also has PATIENT_NAVIGATOR
// threads, reached separately via each patient's own "Chat" button), so
// this page is "my staff-initiated inbox" — everything EXCEPT the
// per-patient threads that live on the patient's own page.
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
//
// NAVIGATOR_NAVIGATOR — added so a navigator (or admin; both are logins in
// the same `navigators` table) can reach a fellow TEAMMATE, not just a
// doctor or a subscriber. Navigator-only (not shown to a doctor caller,
// same isDoctor gate the subscriber button already uses) — a doctor's own
// "message a navigator" need is already served by the stethoscope button.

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
import avatarTint, { avatarAccentFill } from '../utils/avatarTint';
import Icon from '../components/Icon';
import EmptyState from '../components/EmptyState';

function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
}

// Mirrors PatientCareTeamPage.jsx's displayFirstName — a doctor's `name`
// starts with a "Dr"/"Dr." title, so a bare first-token split only ever
// returns the title and drops the actual name.
function displayFirstName(name, role) {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  if (role === 'DOCTOR' && /^dr\.?$/i.test(parts[0])) {
    return parts.length > 1 ? `Dr. ${parts[1]}` : 'Dr.';
  }
  return parts[0];
}

function roleLabel(role) {
  if (role === 'DOCTOR') return 'Doctor';
  if (role === 'SUBSCRIBER') return 'Subscriber';
  return 'Navigator';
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
  // 'ALL' | 'DOCTOR' | 'NAVIGATOR' | 'SUBSCRIBER' — the strip's own filter,
  // same pattern as PatientCareTeamPage.jsx's.
  const [filter, setFilter] = useState('ALL');
  const [searchParams] = useSearchParams();

  const loadConversations = useCallback(() => {
    setLoading(true);
    chatMessagingAPI.list()
      .then((all) => setConversations(
        all.filter(c => c.conversationType === 'NAVIGATOR_DOCTOR'
          || c.conversationType === 'SUBSCRIBER_NAVIGATOR'
          || c.conversationType === 'NAVIGATOR_NAVIGATOR')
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

  async function handlePickTeammate(counterpart) {
    const conversation = await chatMessagingAPI.createOrGet('NAVIGATOR_NAVIGATOR', counterpart.id);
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

  // Always the same All / Doctors / Navigators row as PatientCareTeamPage.jsx,
  // so the two strips look and behave alike — it used to appear only when
  // more than one role was present, with tabs derived from whichever roles
  // happened to show up. Navigators also get Subscribers: a doctor never has
  // a SUBSCRIBER_NAVIGATOR thread (same isDoctor gate as the picker button).
  const filterOptions = [
    ['ALL', 'All'], ['DOCTOR', 'Doctors'], ['NAVIGATOR', 'Navigators'],
    ...(isDoctor ? [] : [['SUBSCRIBER', 'Subscribers']]),
  ];
  const filteredConversations = conversations.filter(c => filter === 'ALL' || c.counterpartRole === filter);

  // Same as PatientCareTeamPage.jsx's selectFilter — switching tabs opens
  // the new list's first thread, so the panel below never sits empty just
  // because the previously-active thread doesn't match the new filter.
  function selectFilter(value) {
    setFilter(value);
    const list = conversations.filter(c => value === 'ALL' || c.counterpartRole === value);
    if (list.length > 0) setActiveId(list[0].id);
  }

  return (
    <AppShell breadcrumbs={[{ label: 'Team Chat' }]}>
      {/* Same horizontal filterable avatar strip as PatientCareTeamPage.jsx,
          replacing the old fixed 280px vertical list + mobile "← Back"
          swap — compact at any width, so no two-pane collapse breakpoint
          or page-local mobile CSS is needed here either. */}
      <div className="chat-pane" style={{ flexDirection: 'column', gap: 14 }}>
        {/* Thread strip */}
        <div className="panel" style={{ flexShrink: 0, padding: '14px 16px' }}>
          <div className="panel-head" style={{ marginBottom: 16, flexWrap: 'nowrap' }}>
            <span style={{
              fontSize: 11, fontWeight: 700, color: 'var(--text-muted)',
              textTransform: 'uppercase', letterSpacing: '.08em', flexShrink: 0,
            }}>
              Team Chat
            </span>

            <div className="tabs-bar" style={{ margin: 0, flexShrink: 1, minWidth: 0 }}>
              {filterOptions.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={`tab-btn${filter === value ? ' active' : ''}`}
                  onClick={() => selectFilter(value)}
                  style={{
                    padding: '6px 12px', fontSize: 12.5,
                    ...(filter === value ? { background: 'var(--teal)', color: 'var(--brand-dark)' } : null),
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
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
                  onClick={() => setPickerType('NAVIGATOR_NAVIGATOR')}
                  title="Message a teammate"
                  aria-label="Message a teammate"
                  className="icon-btn-round"
                >
                  <Icon name="people" size={14} />
                </button>
              )}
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

          {loading && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading…</div>
          )}
          {error && (
            <div style={{ fontSize: 13, color: 'var(--red)' }}>{error}</div>
          )}
          {!loading && !error && conversations.length === 0 && (
            <EmptyState
              compact
              icon="chat"
              title="No conversations yet"
              message="Use a button above to start one."
            />
          )}
          {!loading && !error && conversations.length > 0 && filteredConversations.length === 0 && (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              No {roleLabel(filter).toLowerCase()}s in your team chat yet.
            </div>
          )}

          <div style={{
            display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 2,
            scrollSnapType: 'x mandatory',
          }}>
            {filteredConversations.map((c) => {
              const isActive = c.id === activeId;
              const accent = avatarAccentFill(c.counterpartName);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveId(c.id)}
                  title={`${c.counterpartName} — ${roleLabel(c.counterpartRole)}`}
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
                    padding: '20px 10px 16px', cursor: 'pointer', minWidth: 0,
                    flex: '0 0 calc((100% - 24px) / 3)', scrollSnapAlign: 'start',
                    background: 'var(--bg-subtle)',
                    border: isActive ? `2px solid ${accent}` : '1px solid var(--border)',
                    borderRadius: 'var(--radius-lg)',
                  }}
                >
                  <div style={{ position: 'relative' }}>
                    <div
                      className={`avatar ${avatarTint(c.counterpartName)}`}
                      aria-hidden="true"
                      style={{
                        width: 56, height: 56, fontSize: 18,
                        boxShadow: isActive ? `0 0 0 2px var(--bg-subtle), 0 0 0 4px ${accent}` : 'none',
                      }}
                    >
                      {initials(c.counterpartName)}
                    </div>
                    {c.unreadCount > 0 && (
                      <span style={{
                        position: 'absolute', top: -2, right: -2, minWidth: 19, height: 19,
                        borderRadius: 999, background: 'var(--red)', color: 'var(--text-on-brand-dark)',
                        fontSize: 10.5, fontWeight: 700, display: 'flex', alignItems: 'center',
                        justifyContent: 'center', padding: '0 4px', border: '2px solid var(--bg-subtle)',
                      }}>
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                  <div style={{
                    fontSize: 14, fontWeight: 700, color: 'var(--text-primary)',
                    textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap', width: '100%',
                  }}>
                    {displayFirstName(c.counterpartName, c.counterpartRole)}
                  </div>
                  <div style={{
                    fontSize: 11.5, fontWeight: 600,
                    color: isActive ? accent : 'var(--text-muted)',
                  }}>
                    {roleLabel(c.counterpartRole)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active thread */}
        <div style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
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
            />
          ) : (
            <div className="panel" style={{
              height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <EmptyState
                icon="chat"
                title="No conversation open"
                message="Pick someone from the strip above to read the thread and reply."
              />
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
      {pickerType === 'NAVIGATOR_NAVIGATOR' && (
        <NewConversationPicker
          conversationType="NAVIGATOR_NAVIGATOR"
          title="Message a teammate"
          onSelect={handlePickTeammate}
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
