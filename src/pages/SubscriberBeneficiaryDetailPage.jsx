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
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  async function handleFileSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file || !subscriber?.subscriberId) return;

    setUploading(true); setUploadError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('recordType', 'OTHER');
      await subscriberAPI.uploadDocument(subscriber.subscriberId, patientId, formData);
      toast.success('Document uploaded.');
      load(); // refresh the list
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
      const [triageRes, docsRes, apptRes] = await Promise.all([
        subscriberAPI.triageReports(subscriber.subscriberId, patientId),
        subscriberAPI.documents(subscriber.subscriberId, patientId),
        subscriberAPI.appointments(subscriber.subscriberId, patientId),
      ]);
      setTriage(triageRes.data || []);
      setDocuments(docsRes.data || []);
      setAppointments(apptRes.data || []);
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
              <label style={{
                display: 'inline-block', marginBottom: 14, padding: '8px 16px', borderRadius: 8,
                border: '1.5px dashed var(--border, #ddd8cf)', fontSize: 13, fontWeight: 600,
                color: uploading ? 'var(--text-muted)' : 'var(--brand-dark)',
                cursor: uploading ? 'not-allowed' : 'pointer', fontFamily: 'var(--font-body)',
              }}>
                {uploading ? 'Uploading…' : '+ Upload a document'}
                <input type="file" onChange={handleFileSelected} disabled={uploading}
                  style={{ display: 'none' }} accept="image/*,application/pdf" />
              </label>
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
          </>
        )}
      </div>
    </SubscriberAppShell>
  );
}
