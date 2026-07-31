// src/pages/SubscriberBeneficiaryDetailPage.jsx
// Route: /subscriber/beneficiaries/:patientId
//
// Features #3 (blood test reports/triage/documents) and #5 (appointments).
// No Figma frame exists — stacked read-only sections, matching the rest of
// this portal's minimal styling. All three calls are gated server-side by
// SubscriberAccessGuard.canViewPatient() — a subscriber requesting a
// patientId that isn't their own linked beneficiary gets a 403, not data.

import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { SubscriberAppShell } from '../components/SubscriberLayout';
import { useSubscriber } from '../context/SubscriberContext';
import { subscriberAPI } from '../services/api';
import { useToast } from '../context/ToastContext';
import EmptyState from '../components/EmptyState';
import { useAutoTriage, TRIAGE_STAGES } from '../components/healthrecords/useAutoTriage';

const RISK_COLORS = {
  HIGH:     { bg: 'var(--red-bg)',   text: 'var(--red)' },
  MODERATE: { bg: 'var(--amber-bg)', text: 'var(--amber)' },
  LOW:      { bg: 'var(--green-bg)', text: 'var(--green)' },
  UNKNOWN:  { bg: 'var(--bg-subtle)', text: 'var(--text-muted)' },
};

function SectionCard({ title, children }) {
  return (
    <div style={{ marginBottom: 32 }}>
      <h2 style={{
        fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 700,
        color: 'var(--brand-dark)', margin: '0 0 12px 0',
      }}>
        {title}
      </h2>
      {children}
    </div>
  );
}

function Row({ children }) {
  return (
    <div style={{
      border: '1px solid var(--border, #e5e1d8)', borderRadius: 8, padding: '14px 16px',
      marginBottom: 10, background: 'var(--bg-surface)', fontSize: 14, fontFamily: 'var(--font-body)',
    }}>
      {children}
    </div>
  );
}

export default function SubscriberBeneficiaryDetailPage() {
  const { patientId } = useParams();
  const { subscriber } = useSubscriber();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [triage, setTriage] = useState(null);
  const [documents, setDocuments] = useState(null);
  const [appointments, setAppointments] = useState(null);
  const [notes, setNotes] = useState(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const autoTriage = useAutoTriage();

  // Bound to this subscriber+patient — matches healthRecordAPI's own
  // (patientId, recordId, ...) shape exactly, so useAutoTriage's default
  // patient-upload behavior needs no changes, just these two functions
  // swapped in via apiOverrides.
  const subscriberApiOverrides = subscriber?.subscriberId ? {
    saveExtractedText: (pId, recordId, text) =>
      subscriberAPI.saveExtractedText(subscriber.subscriberId, pId, recordId, text),
    saveTriage: (pId, recordId, triageData) =>
      subscriberAPI.saveTriage(subscriber.subscriberId, pId, recordId, triageData),
  } : {};

  /**
   * isBloodTest=true: upload as BLOOD_TEST and run the full Claude+RF
   * triage pipeline afterward (Feature #3's "run triage" piece).
   * isBloodTest=false: plain document upload (Feature #4), no triage.
   */
  async function handleFileSelected(e, isBloodTest) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file || !subscriber?.subscriberId) return;

    setUploading(true); setUploadError(''); autoTriage.reset();
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('recordType', isBloodTest ? 'BLOOD_TEST' : 'OTHER');
      const uploadRes = await subscriberAPI.uploadDocument(subscriber.subscriberId, patientId, formData);
      toast.success(isBloodTest ? 'Blood test uploaded — running triage…' : 'Document uploaded.');
      load(); // refresh the document list immediately, don't wait on triage

      if (isBloodTest) {
        const triageResult = await autoTriage.runAutoTriage(
          uploadRes.data, file, null, patientId, null, subscriberApiOverrides
        );
        if (triageResult) {
          toast.success('Triage complete.');
          load(); // refresh again — triage report now exists too
        } else if (autoTriage.triageError) {
          toast.error(autoTriage.triageError);
        }
      }
    } catch (err) {
      const msg = err.response?.data?.error || err.response?.data?.message || 'Could not upload this document.';
      setUploadError(msg);
      toast.error(msg);
    } finally {
      setUploading(false);
    }
  }

  const load = useCallback(async () => {
    if (!subscriber?.subscriberId) return;
    setError('');
    try {
      const [triageRes, docsRes, apptRes, notesRes] = await Promise.all([
        subscriberAPI.triageReports(subscriber.subscriberId, patientId),
        subscriberAPI.documents(subscriber.subscriberId, patientId),
        subscriberAPI.appointments(subscriber.subscriberId, patientId),
        subscriberAPI.notes(subscriber.subscriberId, patientId),
      ]);
      setTriage(triageRes.data || []);
      setDocuments(docsRes.data || []);
      setAppointments(apptRes.data || []);
      setNotes(notesRes.data || []);
    } catch (err) {
      if (err.response?.status === 403) {
        setError('You don\u2019t have access to this family member\u2019s records.');
      } else {
        setError('Could not load this family member\u2019s records. Please try again.');
        toast.error('Could not load records.');
      }
    }
  }, [subscriber?.subscriberId, patientId, toast]);

  useEffect(() => { load(); }, [load]);

  const loading = triage === null && !error;

  return (
    <SubscriberAppShell breadcrumbs={[
      { label: 'My Family', to: '/subscriber/dashboard' },
      { label: 'Family member' },
    ]}>
      <div style={{ padding: 24, maxWidth: 720, margin: '0 auto' }}>
        <button type="button" onClick={() => navigate('/subscriber/dashboard')} style={{
          background: 'none', border: 'none', color: 'var(--text-secondary)', fontSize: 13,
          cursor: 'pointer', padding: 0, marginBottom: 16, fontFamily: 'var(--font-body)',
        }}>
          ← Back to My Family
        </button>

        {error && (
          <EmptyState icon="⚠️" title="Something went wrong" message={error}
            action={{ label: 'Try again', onClick: load }} />
        )}

        {loading && !error && (
          <div style={{ color: 'var(--text-muted)', fontSize: 14 }}>Loading…</div>
        )}

        {!loading && !error && (
          <>
            <SectionCard title="Blood Test Reports & Triage">
              {triage.length === 0 && (
                <EmptyState icon="🩸" title="No reports yet"
                  message="Reports will appear here once a lab test is processed." />
              )}
              {triage.map((t) => {
                const c = RISK_COLORS[t.consensusRiskLevel] || RISK_COLORS.UNKNOWN;
                return (
                  <Row key={t.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span style={{
                        display: 'inline-block', padding: '2px 10px', borderRadius: 12,
                        fontSize: 12, fontWeight: 600, background: c.bg, color: c.text,
                      }}>
                        {t.consensusRiskLevel}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {t.createdAt ? new Date(t.createdAt).toLocaleDateString() : ''}
                      </span>
                    </div>
                    {t.claudeKeyFindings && (
                      <div style={{ color: 'var(--text-primary)' }}>{t.claudeKeyFindings}</div>
                    )}
                    {t.hasAcuteAlert && (
                      <div style={{ color: 'var(--red)', fontWeight: 600, marginTop: 6, fontSize: 13 }}>
                        ⚠️ Red flag — your Navigator has been notified
                      </div>
                    )}
                  </Row>
                );
              })}
            </SectionCard>

            <SectionCard title="Documents">
              <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
                <label style={{
                  display: 'inline-block', padding: '8px 16px', borderRadius: 8,
                  border: '1.5px dashed var(--brand-accent, #b8843a)', fontSize: 13, fontWeight: 600,
                  color: uploading ? 'var(--text-muted)' : 'var(--brand-accent)',
                  cursor: uploading ? 'not-allowed' : 'pointer', fontFamily: 'var(--font-body)',
                }}>
                  {uploading ? 'Uploading…' : '🩸 Upload blood test (PDF) & run triage'}
                  <input type="file" onChange={(e) => handleFileSelected(e, true)} disabled={uploading}
                    style={{ display: 'none' }} accept="application/pdf" />
                </label>
                <label style={{
                  display: 'inline-block', padding: '8px 16px', borderRadius: 8,
                  border: '1.5px dashed var(--border, #ddd8cf)', fontSize: 13, fontWeight: 600,
                  color: uploading ? 'var(--text-muted)' : 'var(--brand-dark)',
                  cursor: uploading ? 'not-allowed' : 'pointer', fontFamily: 'var(--font-body)',
                }}>
                  {uploading ? 'Uploading…' : '📄 Upload other document'}
                  <input type="file" onChange={(e) => handleFileSelected(e, false)} disabled={uploading}
                    style={{ display: 'none' }} accept="image/*,application/pdf" />
                </label>
              </div>

              {autoTriage.isTriaging && (
                <div style={{
                  fontSize: 13, color: 'var(--brand-accent)', marginBottom: 14,
                  display: 'flex', alignItems: 'center', gap: 8,
                }}>
                  <span>⏳</span> {TRIAGE_STAGES[autoTriage.stage]?.label || 'Processing…'}
                </div>
              )}
              {autoTriage.stage === 'FAILED' && autoTriage.triageError && (
                <div style={{ fontSize: 13, color: 'var(--red)', marginBottom: 14 }}>
                  {autoTriage.triageError}
                </div>
              )}

              {uploadError && (
                <div style={{ color: 'var(--red)', fontSize: 13, marginBottom: 10 }}>{uploadError}</div>
              )}
              {documents.length === 0 && (
                <EmptyState icon="📄" title="No documents yet"
                  message="Uploaded reports and files will appear here." />
              )}
              {documents.map((d) => (
                <Row key={d.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{d.fileName || d.recordType}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {d.uploadedAt ? new Date(d.uploadedAt).toLocaleDateString() : ''}
                    </span>
                  </div>
                </Row>
              ))}
            </SectionCard>

            <SectionCard title="Appointments">
              {appointments.length === 0 && (
                <EmptyState icon="📅" title="No appointments yet"
                  message="Upcoming and past doctor appointments will appear here." />
              )}
              {appointments.map((a) => (
                <Row key={a.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{a.doctorName ? `Dr. ${a.doctorName}` : 'Doctor'} — {a.appointmentType}</span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {a.appointmentDate} {a.appointmentTime}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{a.status}</div>
                </Row>
              ))}
            </SectionCard>

            {/* 30 Jul 2026 — Enhancement #4: Navigator/Doctor notes visible
                to the subscriber. Read-only — subscribers can view but not
                add notes, same as they can view but not create appointments. */}
            <SectionCard title="Care Team Notes">
              {notes.length === 0 && (
                <EmptyState icon="📝" title="No notes yet"
                  message="Notes from your Navigator or Doctor will appear here." />
              )}
              {notes.map((n) => (
                <Row key={n.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--brand-dark)' }}>
                      {n.authorName || 'Care Team'}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {n.createdAt ? new Date(n.createdAt).toLocaleDateString() : ''}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-primary)' }}>{n.content}</div>
                </Row>
              ))}
            </SectionCard>
          </>
        )}
      </div>
    </SubscriberAppShell>
  );
}
