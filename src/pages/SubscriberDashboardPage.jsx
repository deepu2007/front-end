// src/pages/SubscriberDashboardPage.jsx
// Route: /subscriber/dashboard
//
// No Figma frame exists for this screen — see Gap Report shared with Deepu.
// Loading state uses a skeleton (not a spinner) per
// FIGMA_TO_CODE_CHECKLIST Section 4's default when no frame specifies
// otherwise. Empty state reuses the existing EmptyState.jsx component per
// Section 5.

import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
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

function RiskBadge({ level }) {
  const c = RISK_COLORS[level] || RISK_COLORS.UNKNOWN;
  return (
    <span style={{
      display: 'inline-block', padding: '2px 10px', borderRadius: 12,
      fontSize: 12, fontWeight: 600, background: c.bg, color: c.text,
      fontFamily: 'var(--font-body)',
    }}>
      {level}
    </span>
  );
}

function BeneficiaryCardSkeleton() {
  return (
    <div style={{
      border: '1px solid var(--border, #e5e1d8)', borderRadius: 8, padding: 20,
      marginBottom: 16, background: 'var(--bg-surface)',
    }} aria-hidden="true">
      <div style={{ width: '40%', height: 18, background: 'var(--bg-hover)', borderRadius: 4, marginBottom: 12 }} />
      <div style={{ width: '25%', height: 14, background: 'var(--bg-hover)', borderRadius: 4, marginBottom: 8 }} />
      <div style={{ width: '60%', height: 12, background: 'var(--bg-hover)', borderRadius: 4 }} />
    </div>
  );
}

function BeneficiaryCard({ beneficiary, onClick }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onClick(); }}
      style={{
        border: '1px solid var(--border, #e5e1d8)', borderRadius: 8, padding: 20,
        marginBottom: 16, background: 'var(--bg-surface)', cursor: 'pointer',
      }}>
      <div style={{
        fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700,
        color: 'var(--brand-dark)', marginBottom: 8,
      }}>
        {beneficiary.firstName} {beneficiary.lastName}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <RiskBadge level={beneficiary.latestRiskLevel} />
        {beneficiary.previuAge != null && (
          <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontFamily: 'var(--font-body)' }}>
            Previu Age {beneficiary.previuAge}
          </span>
        )}
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', fontFamily: 'var(--font-body)' }}>
        {beneficiary.carePlanStatus === 'ACTION_PLAN_SET' ? 'Action plan set' : 'No action plan yet'}
        {' \u00b7 '}
        {beneficiary.openLabOrders} lab order{beneficiary.openLabOrders === 1 ? '' : 's'} in progress
      </div>
    </div>
  );
}

export default function SubscriberDashboardPage() {
  const { subscriber } = useSubscriber();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [beneficiaries, setBeneficiaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  const loadBeneficiaries = useCallback(async () => {
    if (!subscriber?.subscriberId) return;
    setLoading(true); setError('');
    try {
      const res = await subscriberAPI.beneficiaries(subscriber.subscriberId);
      setBeneficiaries(res.data || []);
    } catch (err) {
      setError('Could not load your family\u2019s data. Please try again.');
      toast.error('Could not load your family\u2019s data.');
    } finally {
      setLoading(false);
    }
  }, [subscriber?.subscriberId, toast]);

  useEffect(() => { loadBeneficiaries(); }, [loadBeneficiaries]);

  const noActivePlan = subscriber?.subscriptionStatus !== 'ACTIVE';

  return (
    <SubscriberAppShell breadcrumbs={[{ label: 'My Family' }]}>
      <div style={{ padding: 24, maxWidth: 720, margin: '0 auto' }}>
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700,
          color: 'var(--brand-dark)', margin: '0 0 4px 0',
        }}>
          My Family
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '0 0 24px 0' }}>
          Hi {subscriber?.firstName}, here's the latest for everyone enrolled.
        </p>

        {noActivePlan && (
          <div style={{
            background: 'var(--amber-bg)', color: 'var(--amber)', borderRadius: 8,
            padding: '12px 16px', marginBottom: 20, fontSize: 14, fontFamily: 'var(--font-body)',
          }}>
            You don't have an active plan yet.{' '}
            <button type="button" onClick={() => navigate('/subscriber/plan')} style={{
              background: 'none', border: 'none', color: 'var(--brand-dark)', fontWeight: 700,
              textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--font-body)', padding: 0,
            }}>
              Choose a plan
            </button>
          </div>
        )}

        {/* 30 Jul 2026 — new. Previously, an active plan showed NOTHING here —
            the only signal of success was the amber warning above simply not
            appearing, which is a confusing non-confirmation. */}
        {!noActivePlan && (
          <div style={{
            background: 'var(--green-bg)', color: 'var(--green)', borderRadius: 8,
            padding: '12px 16px', marginBottom: 20, fontSize: 14, fontFamily: 'var(--font-body)',
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          }}>
            <span>
              Plan: <strong>{subscriber?.subscriptionPlan === 'GUARDIAN_SENTINEL' ? 'Guardian Sentinel' : 'Guardian'}</strong> — Active
            </span>
            <button type="button" onClick={() => navigate('/subscriber/plan')} style={{
              background: 'none', border: 'none', color: 'var(--brand-dark)', fontWeight: 600,
              textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--font-body)', padding: 0, fontSize: 13,
            }}>
              Manage plan
            </button>
          </div>
        )}

        {loading && (
          <>
            <BeneficiaryCardSkeleton />
            <BeneficiaryCardSkeleton />
          </>
        )}

        {!loading && error && (
          <EmptyState
            icon="⚠️"
            title="Something went wrong"
            message={error}
            action={{ label: 'Try again', onClick: loadBeneficiaries }}
          />
        )}

        {!loading && !error && beneficiaries.length === 0 && (
          <EmptyState
            icon="👪"
            title="No family members enrolled yet"
            message={noActivePlan
              ? "Choose a plan to start adding family members."
              : "Add your first family member, or your Navigator can enroll them for you."}
            action={noActivePlan ? undefined : { label: 'Add family member', onClick: () => navigate('/subscriber/add-beneficiary') }}
          />
        )}

        {!loading && !error && beneficiaries.length > 0 && beneficiaries.length < (subscriber?.maxBeneficiaries || 1) && (
          <button type="button" onClick={() => navigate('/subscriber/add-beneficiary')} style={{
            background: 'none', border: '1.5px dashed var(--border, #ddd8cf)', borderRadius: 8,
            padding: '12px 16px', width: '100%', color: 'var(--text-secondary)', fontSize: 14,
            cursor: 'pointer', marginBottom: 16, fontFamily: 'var(--font-body)',
          }}>
            + Add another family member
          </button>
        )}

        {!loading && !error && beneficiaries.map((b) => (
          <BeneficiaryCard key={b.patientId} beneficiary={b}
            onClick={() => navigate(`/subscriber/beneficiaries/${b.patientId}`)} />
        ))}
      </div>
    </SubscriberAppShell>
  );
}
