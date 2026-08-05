// src/components/features/chat/MessageBubble.jsx
// UPDATED: navy user bubbles, gold accents, cream background — matches navigator portal

import React from 'react';
import ToolStatusCard from './ToolStatusCard';
import MarkerTrendWidget from './MarkerTrendWidget';
import TriageReportCard from './TriageReportCard';
import LabTestPaymentCard from './LabTestPaymentCard';
import AppointmentPaymentCard from './AppointmentPaymentCard';
import { TRIAGE_STAGES } from '../../healthrecords/useAutoTriage';
import { RECORD_TYPES_QUICK } from '../../../constants/recordTypes';

const C = {
  navy:          '#0d1e35',
  gold:          '#b8843a',
  goldLight:     '#f5ede0',
  goldBorder:    '#e8d0aa',
  white:         '#ffffff',
  gray200:       '#e8e4dc',
  textPrimary:   '#1a1a2e',
  textMuted:     '#9c9488',
};

const TOOL_LABELS = {
  book_appointment:       { emoji: '📅', label: 'Checking available slots…' },
  order_lab_test:         { emoji: '🏠', label: 'Arranging your home collection…' },
  update_profile:         { emoji: '✓',  label: 'Saving your details…' },
  show_marker_trend:      { emoji: '📊', label: 'Pulling up your test history…' },
  get_panel_pricing:      { emoji: '💡', label: 'Getting your panel details…' },
  download_triage_report: { emoji: '📄', label: 'Preparing your report…' },
};

// 17 Jul 2026: chat-based upload (Sprint 15). 'UPLOADING' precedes
// useAutoTriage's own pipeline (the raw multipart save), so it isn't part of
// its TRIAGE_STAGES enum — added here, everything else reuses those exact
// labels so the wording matches the dedicated /patient/upload page exactly.
const UPLOAD_STAGE_LABELS = {
  UPLOADING: 'Uploading your report…',
  ...Object.fromEntries(Object.entries(TRIAGE_STAGES).map(([k, v]) => [k, v.label])),
};

function AssistantAvatar({ size = 32 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%',
      background: C.goldLight,
      border: `2px solid ${C.goldBorder}`,
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: size * 0.45, flexShrink: 0, alignSelf: 'flex-end',
    }}>
      🩺
    </div>
  );
}

export default function MessageBubble({ message, timestamp, compact, onConfirmUploadType }) {
  const { role, text, streaming, toolStatuses = [], error } = message;

  // 17 Jul 2026: document-type picker (Sprint 15 follow-up). Shown right
  // after a 📎 attach, before anything is uploaded — closes the earlier
  // mistagging gap (chat used to guess BLOOD_TEST vs OTHER from file format
  // alone) by asking the patient what the document actually is. Chips call
  // back into useChat.js's confirmUploadType(), which is what actually
  // fires the upload with the chosen recordType.
  if (role === 'document_type_picker') {
    const { pickerId, fileName, answered, chosenType, suggestedType } = message;
    const chosenConfig = answered ? RECORD_TYPES_QUICK.find(t => t.value === chosenType) : null;

    return (
      <div style={{
        display: 'flex', flexDirection: 'row', alignItems: 'flex-end', minWidth: 0,
        gap: 8, marginBottom: compact ? 10 : 14,
      }}>
        <AssistantAvatar size={compact ? 28 : 32} />
        <div style={{
          maxWidth: 300, minWidth: 0, padding: '12px 16px', borderRadius: '4px 16px 16px 16px',
          background: C.goldLight, border: `1.5px solid ${C.goldBorder}`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 14 }}>📎</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: C.textPrimary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {fileName || 'Your file'}
            </span>
          </div>

          {answered ? (
            <div style={{ fontSize: 12, color: C.textMuted }}>
              Saved as {chosenConfig ? `${chosenConfig.icon} ${chosenConfig.label}` : chosenType}
            </div>
          ) : (
            <>
              {/* DEF-015: the suggested type is pre-highlighted, so the common
                  case is confirming one chip rather than choosing among five.
                  With no filename signal suggestedType is null and this reads as
                  the original open question. */}
              <div style={{ fontSize: 12, color: C.textMuted, marginBottom: 8 }}>
                {suggestedType
                  ? 'This looks like a ' +
                    (RECORD_TYPES_QUICK.find(t => t.value === suggestedType)?.label
                      || 'document').toLowerCase() +
                    ' — tap to confirm, or pick another.'
                  : 'What kind of document is this?'}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {RECORD_TYPES_QUICK.map(t => (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => onConfirmUploadType?.(pickerId, t.value)}
                    style={{
                      padding: '6px 12px', borderRadius: 20,
                      // Suggested chip is filled rather than outlined — the
                      // difference has to be visible at a glance for the
                      // pre-selection to save the patient anything.
                      border: `1px solid ${C.goldBorder}`,
                      background: t.value === suggestedType ? C.goldBorder : C.white,
                      color: C.textPrimary,
                      fontSize: 12,
                      fontWeight: t.value === suggestedType ? 700 : 500,
                      cursor: 'pointer', fontFamily: 'inherit',
                    }}
                  >
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // 17 Jul 2026: chat-based upload progress (Sprint 15). Lives entirely as a
  // display-only widget message — the actual upload/triage pipeline runs in
  // useChat.js's confirmUploadType(), which keeps updating this same
  // message's `stage` field in place (matched by uploadId, not array index).
  if (role === 'upload_status') {
    const isFailed  = message.stage === 'FAILED';
    const isSkipped = message.stage === 'SKIPPED';
    const isDone    = message.stage === 'DONE';
    const label = isSkipped
      ? 'Saved — only PDF blood test reports are auto-analyzed today.'
      : (UPLOAD_STAGE_LABELS[message.stage] || 'Working on it…');

    return (
      <div style={{
        display: 'flex', flexDirection: 'row', alignItems: 'flex-end', minWidth: 0,
        gap: 8, marginBottom: compact ? 10 : 14,
      }}>
        <AssistantAvatar size={compact ? 28 : 32} />
        <div style={{
          maxWidth: 280, minWidth: 0, padding: '12px 16px', borderRadius: '4px 16px 16px 16px',
          background: isFailed ? 'var(--red-bg, #fdecea)' : C.goldLight,
          border: `1.5px solid ${isFailed ? 'var(--red, #c0392b)' : C.goldBorder}`,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span style={{ fontSize: 14 }}>{isFailed ? '⚠' : isDone ? '✅' : '📎'}</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: C.textPrimary }}>
              {message.fileName || 'Your report'}
            </span>
          </div>
          <div style={{ fontSize: 12, color: isFailed ? 'var(--red, #c0392b)' : C.textMuted }}>
            {isFailed ? (message.errorText || 'Something went wrong — please try again.') : label}
          </div>
          {!isFailed && !isDone && !isSkipped && (
            <div style={{ marginTop: 8, height: 3, borderRadius: 2, background: C.gray200, overflow: 'hidden' }}>
              <div style={{
                height: '100%', width: '40%', background: C.gold, borderRadius: 2,
                animation: 'upload-progress 1.2s ease-in-out infinite',
              }} />
            </div>
          )}
        </div>
        <style>{`
          @keyframes upload-progress {
            0%   { transform: translateX(-100%); }
            100% { transform: translateX(350%); }
          }
        `}</style>
      </div>
    );
  }

  // Sprint 13 (20 Jun): inline marker trend widget
  // ⚠ Constitution §III: displays raw data only — no clinical interpretation.
  // ⚠ PENDING Dr. Ajay Kumar sign-off before go-live.
  if (role === 'marker_trend') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'row', alignItems: 'flex-end', minWidth: 0,
        gap: 8, marginBottom: compact ? 10 : 14,
      }}>
        <div style={{
          width: compact ? 28 : 32, height: compact ? 28 : 32,
          borderRadius: '50%', background: C.goldLight,
          border: `2px solid ${C.goldBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, flexShrink: 0, alignSelf: 'flex-end',
        }}>🩺</div>
        <MarkerTrendWidget
          data={message.data}
          markerName={message.markerName}
          unit={message.unit}
        />
      </div>
    );
  }

  // 15 Jul 2026: inline triage report card — rendered when the
  // download_triage_report tool resolves. Clicking the card triggers the
  // actual print/download (see TriageReportCard.jsx); this bubble is purely
  // the card container, same layout pattern as marker_trend above.
  if (role === 'triage_report_card') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'row', alignItems: 'flex-end', minWidth: 0,
        gap: 8, marginBottom: compact ? 10 : 14,
      }}>
        <div style={{
          width: compact ? 28 : 32, height: compact ? 28 : 32,
          borderRadius: '50%', background: C.goldLight,
          border: `2px solid ${C.goldBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, flexShrink: 0, alignSelf: 'flex-end',
        }}>🩺</div>
        <TriageReportCard
          patient={message.patient}
          triageResult={message.triageResult}
          triageHistory={message.triageHistory}
          reportId={message.reportId}
          drawDate={message.drawDate}
          riskLevel={message.riskLevel}
          riskScore={message.riskScore}
        />
      </div>
    );
  }

  // 15 Jul 2026: inline lab-test payment card — rendered when create_order
  // resolves. Clicking the card is what actually opens Razorpay Checkout
  // and, on success, creates the Thyrocare order (see LabTestPaymentCard.jsx);
  // this bubble is purely the card container, same layout pattern as the
  // two card types above.
  if (role === 'lab_test_payment_card') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'row', alignItems: 'flex-end', minWidth: 0,
        gap: 8, marginBottom: compact ? 10 : 14,
      }}>
        <div style={{
          width: compact ? 28 : 32, height: compact ? 28 : 32,
          borderRadius: '50%', background: C.goldLight,
          border: `2px solid ${C.goldBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, flexShrink: 0, alignSelf: 'flex-end',
        }}>🩺</div>
        <LabTestPaymentCard
          patient={message.patient}
          panelName={message.panelName}
          testCode={message.testCode}
          orderPayload={message.orderPayload}
        />
      </div>
    );
  }

  // 16 Jul 2026: inline appointment payment card — same pattern as
  // lab_test_payment_card above, for doctor appointments.
  if (role === 'appointment_payment_card') {
    return (
      <div style={{
        display: 'flex', flexDirection: 'row', alignItems: 'flex-end', minWidth: 0,
        gap: 8, marginBottom: compact ? 10 : 14,
      }}>
        <div style={{
          width: compact ? 28 : 32, height: compact ? 28 : 32,
          borderRadius: '50%', background: C.goldLight,
          border: `2px solid ${C.goldBorder}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 14, flexShrink: 0, alignSelf: 'flex-end',
        }}>🩺</div>
        <AppointmentPaymentCard
          patient={message.patient}
          doctorId={message.doctorId}
          doctorName={message.doctorName}
          appointmentType={message.appointmentType}
          appointmentPayload={message.appointmentPayload}
        />
      </div>
    );
  }

  const isUser = role === 'user';
  const avatarSz = compact ? 28 : 32;

  return (
    <div style={{
      display: 'flex',
      flexDirection: isUser ? 'row-reverse' : 'row',
      alignItems: 'flex-end',
      gap: 8,
      marginBottom: compact ? 10 : 14,
      animation: 'slide-up 0.18s ease',
    }}>
      {/* Assistant avatar */}
      {!isUser && <AssistantAvatar size={avatarSz} />}

      <div style={{
        display: 'flex', flexDirection: 'column',
        alignItems: isUser ? 'flex-end' : 'flex-start',
        maxWidth: compact ? '82%' : '75%',
        gap: 4,
      }}>
        {/* Tool status cards */}
        {!isUser && toolStatuses.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
            {toolStatuses.map((ts, i) => (
              <ToolStatusCard
                key={`${ts.toolName}-${i}`}
                toolName={ts.toolName}
                status={ts.status}
                labels={TOOL_LABELS}
              />
            ))}
          </div>
        )}

        {/* Bubble */}
        {(text || streaming) && (
          <div style={{
            padding: compact ? '9px 13px' : '11px 15px',
            borderRadius: isUser
              ? '18px 18px 4px 18px'
              : '18px 18px 18px 4px',
            // User: navy (matches app header/sidebar)
            // Assistant: white card with warm border (matches app cards)
            background: isUser ? C.navy : C.white,
            color: isUser ? C.white : C.textPrimary,
            fontSize: compact ? 13 : 14,
            lineHeight: 1.65,
            boxShadow: isUser
              ? '0 1px 6px rgba(13,30,53,0.25)'
              : '0 1px 3px rgba(0,0,0,0.06)',
            border: isUser ? 'none' : `1px solid ${C.gray200}`,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            ...(error ? { borderColor: '#fca5a5', background: '#fff5f5' } : {}),
          }}>
            {text}
            {streaming && (
              <span style={{
                display: 'inline-block', width: 7, height: 13,
                background: isUser ? 'rgba(255,255,255,0.7)' : C.gold,
                borderRadius: 1, marginLeft: 3, verticalAlign: 'middle',
                animation: 'cursor-blink 0.9s step-end infinite',
              }} />
            )}
          </div>
        )}

        {/* Timestamp */}
        {timestamp && !streaming && (
          <span style={{
            fontSize: 10, color: C.textMuted,
            marginTop: 1,
            paddingLeft: isUser ? 0 : 2,
            paddingRight: isUser ? 2 : 0,
          }}>
            {timestamp}
          </span>
        )}
      </div>

      {/* Spacer for user side */}
      {isUser && <div style={{ width: avatarSz, flexShrink: 0 }} />}
    </div>
  );
}
