// src/pages/StaffConversationPage.jsx
//
// Shared by both doctor and navigator routes — both portals already use the
// same AppShell (components/Layout.js), confirmed by reading both
// DoctorPatientDetailPage.jsx and PatientDetailPage.js directly, so one
// page serves both rather than maintaining two near-identical copies.
//
// Routes (see App.js):
//   /doctor/patients/:patientId/chat  → conversationType="PATIENT_DOCTOR"
//   /patients/:patientId/chat         → conversationType="PATIENT_NAVIGATOR"
//     (navigator portal's existing unprefixed /patients/:id convention)
//
// On mount, create-or-gets the conversation with that patient (the backend
// resolves "my own id" — doctor/navigator — from the JWT; this page only
// ever sends the patient's id). If no eligible relationship exists yet
// (PATIENT_DOCTOR requires an appointment — see ConversationEligibilityService),
// the backend's 400 is shown as a plain-language message, not a crash.

import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { chatMessagingAPI } from '../services/chatMessagingAPI';
import { useHumanChat } from '../hooks/useHumanChat';
import HumanChatWindow from '../components/chat/HumanChatWindow';

export default function StaffConversationPage({ conversationType }) {
  const { patientId } = useParams();
  const navigate = useNavigate();

  const [conversation, setConversation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!patientId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    chatMessagingAPI.createOrGet(conversationType, patientId)
      .then((c) => { if (!cancelled) setConversation(c); })
      .catch((e) => { if (!cancelled) setError(e.message || 'Could not open this conversation.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [patientId, conversationType]);

  const chat = useHumanChat(conversation?.id);

  return (
    <AppShell breadcrumbs={[{ label: 'Chat' }]}>
      <div style={{ height: 'calc(100dvh - 140px)', maxWidth: 700, margin: '0 auto' }}>
        {loading && (
          <div style={{ padding: 24, fontSize: 13, color: '#7a6e62' }}>Opening conversation…</div>
        )}

        {!loading && error && (
          <div style={{
            padding: '20px 24px', borderRadius: 12, background: '#fef0f0',
            border: '1px solid #f0b0b0', color: '#b22020', fontSize: 13, lineHeight: 1.6,
          }}>
            {error}
            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                className="dp-btn dp-btn-ghost"
                onClick={() => navigate(-1)}
              >
                ← Back
              </button>
            </div>
          </div>
        )}

        {!loading && !error && conversation && (
          <HumanChatWindow
            counterpartName={conversation.counterpartName}
            counterpartRole={conversation.counterpartRole}
            counterpartId={conversation.counterpartId}
            messages={chat.messages}
            loading={chat.loading}
            error={chat.error}
            sending={chat.sending}
            onSend={chat.sendMessage}
          />
        )}
      </div>
    </AppShell>
  );
}
