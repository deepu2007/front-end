// src/components/SubscriberLinkPanel.jsx
//
// Drop-in panel for PatientDetailPage.js (Feature #1: "Navigator can add
// patients. He would also have permission to detach a patient from a
// subscriber.") — NOT yet wired into PatientDetailPage.js itself; that file
// is 513 lines and wasn't fully reviewed this turn, so rather than risk an
// unreviewed edit, this ships as a self-contained component ready to import.
//
// Integration (in PatientDetailPage.js):
//   import SubscriberLinkPanel from '../components/SubscriberLinkPanel';
//   ...
//   <SubscriberLinkPanel patientId={patient.id} currentSubscriberId={patient.subscriberId} />
//
// Requires patient.subscriberId to be present on the PatientDTO.Response —
// check PatientService.mapToResponse() includes it; if not, that's a small
// backend addition (one line: r.setSubscriberId(...)) needed alongside this.

import { useState } from 'react';
import { patientSubscriberLinkAPI } from '../services/api';
import { useToast } from '../context/ToastContext';

export default function SubscriberLinkPanel({ patientId, currentSubscriberId }) {
  const { toast } = useToast();
  const [subscriberIdInput, setSubscriberIdInput] = useState('');
  const [linkedId, setLinkedId] = useState(currentSubscriberId || null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleLink() {
    if (!subscriberIdInput.trim()) return;
    setSubmitting(true); setError('');
    try {
      await patientSubscriberLinkAPI.updateLink(patientId, subscriberIdInput.trim());
      setLinkedId(subscriberIdInput.trim());
      setSubscriberIdInput('');
      toast.success('Linked to subscriber.');
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not link this patient to that subscriber.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDetach() {
    setSubmitting(true); setError('');
    try {
      await patientSubscriberLinkAPI.updateLink(patientId, null);
      setLinkedId(null);
      toast.success('Detached from subscriber.');
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not detach this patient.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{
      border: '1px solid var(--border, #e5e1d8)', borderRadius: 8, padding: 16,
      marginBottom: 16, background: 'var(--bg-surface, #fff)', fontFamily: 'var(--font-body)',
    }}>
      <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8, color: 'var(--brand-dark, #0d1e35)' }}>
        Guardian Dubai — Subscriber Link
      </div>

      {linkedId ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13 }}>
          <span>Linked to subscriber: <code>{linkedId}</code></span>
          <button type="button" disabled={submitting} onClick={handleDetach} style={{
            background: 'none', border: '1px solid var(--red, #c0392b)', color: 'var(--red, #c0392b)',
            borderRadius: 6, padding: '4px 10px', fontSize: 12, cursor: submitting ? 'not-allowed' : 'pointer',
          }}>
            {submitting ? 'Detaching…' : 'Detach'}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            value={subscriberIdInput}
            onChange={(e) => setSubscriberIdInput(e.target.value)}
            placeholder="Subscriber UUID"
            style={{
              flex: 1, padding: '8px 10px', fontSize: 13, borderRadius: 6,
              border: '1px solid var(--border, #ddd8cf)',
            }}
          />
          <button type="button" disabled={submitting} onClick={handleLink} style={{
            background: 'var(--brand-accent, #b8843a)', color: '#fff', border: 'none',
            borderRadius: 6, padding: '8px 14px', fontSize: 13, cursor: submitting ? 'not-allowed' : 'pointer',
          }}>
            {submitting ? 'Linking…' : 'Link'}
          </button>
        </div>
      )}

      {error && <div style={{ color: 'var(--red, #c0392b)', fontSize: 12, marginTop: 8 }}>{error}</div>}

      <div style={{ fontSize: 11, color: 'var(--text-muted, #9ca3af)', marginTop: 8 }}>
        Note: this takes a raw subscriber UUID for now — no subscriber search/picker exists yet.
        That's a real follow-up if this gets used often.
      </div>
    </div>
  );
}
