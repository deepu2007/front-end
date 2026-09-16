// src/pages/PatientCareTeamPage.jsx
// Route: /patient/care-team
//
// Lists the patient's conversations with their doctor(s) and navigator(s),
// and renders the open thread inline. "+ Message" buttons let the patient
// start a new conversation themselves — picks from getEligibleCounterparts
// (doctors they have a qualifying appointment with; any navigator, since
// that pair is unrestricted today).

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { useToast } from '../context/ToastContext';
import { chatMessagingAPI } from '../services/chatMessagingAPI';
import { careTeamAPI } from '../services/careTeamAPI';
import { useHumanChat } from '../hooks/useHumanChat';
import HumanChatWindow from '../components/chat/HumanChatWindow';
import NewConversationPicker from '../components/chat/NewConversationPicker';
import avatarTint from '../utils/avatarTint';
import EmptyState from '../components/EmptyState';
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

export default function PatientCareTeamPage() {
  const { patient } = usePatient();
  const { toast } = useToast();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [pickerType, setPickerType] = useState(null); // 'PATIENT_DOCTOR' | 'PATIENT_NAVIGATOR' | null (closed)
  const [searchParams] = useSearchParams();

  // DEF-018 / DEF-019 / DEF-032 — the care team is now loaded from
  // GET /api/patients/{id}/care-team, not from the conversation list.
  //
  // This page used to render chatMessagingAPI.list() directly, which defined the
  // care team as "whoever I happen to have a chat thread with". Three defects
  // came out of that:
  //   DEF-018 — a doctor showed with role "Navigator", because the role rendered
  //             was the CONVERSATION's role, a property of the thread rather
  //             than of the person.
  //   DEF-019 — a doctor with a real appointment but no thread yet was missing
  //             entirely: no thread meant no row to render.
  //   DEF-032 — the same confusion from the other side.
  //
  // The care team is a clinical fact — the assigned navigator plus the doctors
  // the patient has an appointment with — and it exists whether or not anyone has
  // sent a message. Conversation state (unread count, last activity) is merged
  // ONTO each member, which is the correct direction: a thread is a property of a
  // relationship, not the other way round.
  const loadCareTeam = useCallback(() => {
    if (!patient?.id) return;
    setLoading(true);
    Promise.allSettled([
      careTeamAPI.list(patient.id),
      chatMessagingAPI.list(),
    ])
      .then(([teamRes, convRes]) => {
        if (teamRes.status === 'rejected') {
          setError(teamRes.reason?.message || 'Could not load your care team.');
          return;
        }
        const team = Array.isArray(teamRes.value) ? teamRes.value : [];
        const threads = convRes.status === 'fulfilled' && Array.isArray(convRes.value)
          ? convRes.value
          : [];
        const threadById = new Map(threads.map(t => [t.id, t]));

        const teamMembers = team.map(m => {
          const thread = m.conversationId ? threadById.get(m.conversationId) : null;
          return {
            ...m,
            // conversationId may be null — that is "no thread yet", not an error.
            unreadCount:   thread?.unreadCount || 0,
            lastMessageAt: thread?.lastMessageAt || null,
          };
        });

        // "Message a navigator" offers EVERY navigator, not just the one
        // assigned to this patient (that pair is unrestricted — see
        // NewConversationPicker's header comment) — so a PATIENT_NAVIGATOR
        // thread can exist with someone the care team list doesn't cover.
        // Without this, such a thread has nowhere to attach: `active` only
        // ever matches by care-team membership, so the pane sat on
        // "No conversation open" forever even though the conversation was
        // created successfully server-side. Surface it as its own row.
        const coveredConversationIds = new Set(
          teamMembers.map(m => m.conversationId).filter(Boolean)
        );
        const extraMembers = threads
          .filter(t => (
            (t.conversationType === 'PATIENT_DOCTOR' || t.conversationType === 'PATIENT_NAVIGATOR')
            && !coveredConversationIds.has(t.id)
          ))
          .map(t => ({
            id: t.counterpartId,
            name: t.counterpartName,
            role: t.counterpartRole,
            specialty: null,
            conversationId: t.id,
            unreadCount: t.unreadCount || 0,
            lastMessageAt: t.lastMessageAt || null,
          }));

        setMembers(prev => {
          const knownConversationIds = new Set([
            ...teamMembers.map(m => m.conversationId).filter(Boolean),
            ...extraMembers.map(m => m.conversationId),
          ]);
          // A conversation just created locally (e.g. via "Message a
          // navigator") has zero messages, and listConversationsForPatient()
          // deliberately excludes zero-message threads (DEF-033) — so it is
          // absent from `threads` above until the first message is sent.
          // Without this, the very refetch meant to merge it in instead wipes
          // out the optimistic row attachConversation() just added: the pane
          // the patient just opened snaps back to "No conversation open" even
          // though the conversation exists server-side and is already marked
          // active. Keep any locally-known member the fresh fetch doesn't
          // cover yet — it naturally rejoins via extraMembers once a message
          // is sent and the thread starts showing up in the real list.
          const stillPending = prev.filter(m => (
            m.conversationId && !knownConversationIds.has(m.conversationId)
          ));
          return [...teamMembers, ...extraMembers, ...stillPending];
        });
        setError(null);
      })
      .finally(() => setLoading(false));
  }, [patient?.id]);

  useEffect(() => { loadCareTeam(); }, [loadCareTeam]);

  // autoSelectedRef also guards the deep-link effect right below — both are
  // "pick the initial conversation" logic, and only one may win.
  const autoSelectedRef = useRef(false);

  // Deep-link from the notification bell (?conversationId=...) — see
  // useNotifications.js. Runs before the auto-select-most-recent effect
  // below and marks autoSelectedRef so that effect never overrides it: a
  // notification names a SPECIFIC thread, and without this the bell's "to"
  // link could only ever point at this page in general, so clicking any
  // unread-message notification just opened whatever conversation happened
  // to be most recently active — not the one the notification was about.
  useEffect(() => {
    const cid = searchParams.get('conversationId');
    if (!cid) return;
    setActiveId(cid);
    autoSelectedRef.current = true;
  }, [searchParams]);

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
  useEffect(() => {
    if (autoSelectedRef.current) return;
    if (activeId) return;
    // Only members who already have a thread are auto-selectable — there is
    // nothing to open for a member the patient has never messaged, and opening
    // one on their behalf would create the never-initiated conversations DEF-033
    // was about.
    const withThreads = members.filter(m => m.conversationId);
    if (withThreads.length === 0) return;
    const mostRecent = withThreads.reduce((latest, m) => (
      new Date(m.lastMessageAt || 0).getTime() > new Date(latest.lastMessageAt || 0).getTime()
        ? m : latest
    ));
    setActiveId(mostRecent.conversationId);
    autoSelectedRef.current = true;
  }, [members, activeId]);

  // `activeId ?` is load-bearing, not defensive noise. A care-team member with
  // no thread yet has conversationId === null (DEF-019 — the member exists as a
  // clinical fact whether or not anyone has messaged), and activeId is null when
  // nothing is selected. So a bare find() matched null === null and returned a
  // member the patient had never opened: the right-hand pane rendered a chat
  // window for them, headed with their name, stuck on "Loading conversation…"
  // (useHumanChat(null) never clears its initial loading state) with a live-
  // looking message box that silently dropped everything typed into it —
  // sendMessage returns early without a conversationId, so not one request left
  // the browser. A brand-new patient could not chat at all, and got no error
  // saying so.
  //
  // Only this page is exposed: the three sibling inboxes match on c.id, a
  // conversation's own id, which is never null.
  const active = activeId ? (members.find(m => m.conversationId === activeId) || null) : null;
  const chat = useHumanChat(activeId);

  /**
   * Records a freshly created thread against the member it belongs to.
   *
   * `counterpart` (optional, `{ id, name, role }`) is only used when
   * `memberId` isn't already in `members` — e.g. any navigator can be
   * messaged via "Message a navigator", not just the assigned one, so the
   * picked counterpart may not be a care-team member at all. Without adding
   * a row for them here, `active` (which only ever matches by care-team
   * membership) can't resolve this conversation until the loadCareTeam()
   * refetch below lands and merges it in — this just removes that gap.
   */
  function attachConversation(memberId, conversationId, counterpart) {
    setMembers(prev => {
      if (prev.some(m => m.id === memberId)) {
        return prev.map(m => (m.id === memberId ? { ...m, conversationId } : m));
      }
      if (!counterpart) return prev;
      return [...prev, {
        id: memberId,
        name: counterpart.name,
        role: counterpart.role,
        specialty: null,
        conversationId,
        unreadCount: 0,
        lastMessageAt: null,
      }];
    });
  }

  /**
   * Opens a member's thread, creating it on first use.
   *
   * A member with no conversationId is normal (DEF-019) — the thread is created
   * here, when the patient actually chooses to message them, rather than being
   * pre-created for everyone (which is what left patients with inbox entries they
   * had never started — DEF-033).
   */
  async function openMemberThread(member) {
    if (member.conversationId) {
      setActiveId(member.conversationId);
      return;
    }
    try {
      const conversation = await chatMessagingAPI.createOrGet(
        member.conversationType, member.id,
      );
      // Attach the new thread to this member locally BEFORE re-fetching.
      // `active` resolves by matching activeId against a member's
      // conversationId, so until loadCareTeam() returns a member carrying it
      // there is nothing for the new id to match — and the pane the patient
      // just opened falls back to the empty state. Whether that is visible at
      // all depends on how quickly the care-team fetch answers, which is
      // exactly the kind of thing that works on a fast connection and flickers
      // on a slow one. The re-fetch below is still authoritative; this only
      // removes the gap.
      attachConversation(member.id, conversation.id);
      setActiveId(conversation.id);
      loadCareTeam();
    } catch (e) {
      toast.error(e.message || 'Could not start that conversation.');
    }
  }

  async function handlePickCounterpart(counterpart) {
    try {
      const conversation = await chatMessagingAPI.createOrGet(pickerType, counterpart.id);
      setPickerType(null);
      // Same gap as above, but here it's the common case rather than the
      // exception: the picker offers any navigator, not only the assigned
      // one, so `counterpart` is very often not an existing care-team
      // member. Pass it through so attachConversation can add a row for
      // them immediately instead of relying solely on loadCareTeam()
      // below to merge them in once its refetch lands.
      attachConversation(counterpart.id, conversation.id, counterpart);
      setActiveId(conversation.id);
      loadCareTeam();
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
          .chatinbox-wrap { gap: 0 !important; }
          .chatinbox-wrap.has-active .chatinbox-list { display: none !important; }
          .chatinbox-wrap:not(.has-active) .chatinbox-detail { display: none !important; }
          .chatinbox-list, .chatinbox-detail { width: 100% !important; border-radius: 0 !important; }
          .chatinbox-back-btn { display: inline-flex !important; }
        }
      `}</style>
      <div className={`chat-pane chatinbox-wrap${activeId ? ' has-active' : ''}`}>
        {/* Thread list */}
        {/* .panel, not an inline border: this surface had no box-shadow, unlike
            every .card in the app, so a white panel sat on cream 1.18:1 away
            from it with a 1.20:1 line around it and nothing else. */}
        <div className="chatinbox-list panel" style={{
          width: 280, flexShrink: 0, overflowY: 'auto',
        }}>
          <div className="panel-head">
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--text-primary)' }}>
              Care Team
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="icon-btn-round"
                onClick={() => setPickerType('PATIENT_DOCTOR')}
                title="Message a doctor"
                aria-label="Message a doctor"
              >
                <Icon name="stethoscope" size={14} />
              </button>
              <button
                type="button"
                className="icon-btn-round"
                onClick={() => setPickerType('PATIENT_NAVIGATOR')}
                title="Message a navigator"
                aria-label="Message a navigator"
              >
                <Icon name="chat" size={14} />
              </button>
            </div>
          </div>

          {loading && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--text-muted)' }}>Loading…</div>
          )}
          {error && (
            <div style={{ padding: 16, fontSize: 13, color: 'var(--red)' }}>{error}</div>
          )}
          {!loading && !error && members.length === 0 && (
            /* compact + unframed: this sits INSIDE the members panel, so the
               shared surface/border would nest a card in a card. */
            <EmptyState
              compact
              icon="people"
              title="No care team yet"
              message="Your navigator appears here once assigned, and your doctor once you
                       have an appointment."
            />
          )}

          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => openMemberThread(m)}
              /* .panel-row carries the gold focus ring. These are <button>s and
                 had none — they are not .card-row, where the shared ring lives,
                 so a keyboard user could not see which member they were on. */
              className={`panel-row${m.conversationId && m.conversationId === activeId ? ' active' : ''}`}
            >
              <div className={`avatar avatar--sm ${avatarTint(m.name)}`} aria-hidden="true">
                {initials(m.name)}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                  fontSize: 13, fontWeight: 600, color: 'var(--text-primary)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {m.name}
                </div>
                {/* DEF-018: role comes from the MEMBER, resolved server-side from
                    which table the person is in. It used to be read off the
                    conversation, which is how a doctor showed as "Navigator". */}
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {m.role === 'DOCTOR' ? 'Doctor' : 'Navigator'}
                  {m.specialty ? ` · ${m.specialty}` : ''}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  {m.conversationId ? formatWhen(m.lastMessageAt) : 'Message'}
                </span>
                {m.unreadCount > 0 && (
                  <span className="tab-count" style={{ marginLeft: 0 }}>
                    {m.unreadCount}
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
              counterpartName={active.name}
              counterpartRole={active.role}
              counterpartId={active.id}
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
            }}>
              {/* Unframed: the wrapper above is already the surface. Was one
                  line of muted 13px text — the last bare "nothing here" string
                  on a new patient's screens. */}
              <EmptyState
                icon="people"
                title="No conversation open"
                message="Pick someone from your care team to read the thread and reply."
              />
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
