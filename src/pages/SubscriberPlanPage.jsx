// src/pages/SubscriberPlanPage.jsx
// Route: /subscriber/plan
//
// Plan tiles match the pricing Deepu shared (Guardian AED 899/individual,
// Sentinel AED 1,999/individual) — internal cost-to-serve/margin figures
// from that same source are NOT shown here; those are business-internal,
// never subscriber-facing. No Figma frame exists for this screen — see
// Gap Report.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SubscriberAppShell } from '../components/SubscriberLayout';
import { useSubscriber } from '../context/SubscriberContext';
import { subscriberAPI } from '../services/api';
import { useToast } from '../context/ToastContext';

const PLANS = [
  {
    id: 'GUARDIAN',
    name: 'Guardian',
    tagline: "We actively manage your parents' health.",
    priceAed: 899,
    accent: 'var(--green)',
    features: [
      'Annual T2 blood panel + standard imaging',
      '4 Navigator review calls / year',
      'Red flag escalation within 4 hours',
      '2 hospital escort visits / year',
    ],
  },
  {
    id: 'GUARDIAN_SENTINEL',
    name: 'Guardian Sentinel',
    tagline: 'We stand with your family through serious illness.',
    priceAed: 1999,
    accent: 'var(--brand-accent)',
    features: [
      'Annual T3 blood panel + advanced imaging',
      '12 Navigator calls / year, Medical Director review',
      '2-hour emergency activation',
      'Unlimited escort \u00b7 full oncology navigation',
    ],
  },
];

function PlanTile({ plan, selected, loading, onSelect }) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={() => !loading && onSelect(plan.id)}
      onKeyDown={(e) => { if (!loading && (e.key === 'Enter' || e.key === ' ')) onSelect(plan.id); }}
      style={{
        flex: '1 1 260px', border: `2px solid ${selected ? plan.accent : 'var(--border, #e5e1d8)'}`,
        borderRadius: 12, padding: 24, background: 'var(--bg-surface)',
        cursor: loading ? 'not-allowed' : 'pointer', opacity: loading && !selected ? 0.6 : 1,
        transition: 'border-color 0.15s',
      }}
    >
      <div style={{
        fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700,
        color: plan.accent, marginBottom: 6,
      }}>
        {plan.name}
      </div>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '0 0 16px 0', minHeight: 36 }}>
        {plan.tagline}
      </p>
      <div style={{ fontFamily: 'var(--font-display)', fontSize: 28, fontWeight: 700, color: 'var(--brand-dark)' }}>
        AED {plan.priceAed.toLocaleString()}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 16 }}>per year, individual</div>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: 'var(--text-primary)', lineHeight: 1.7 }}>
        {plan.features.map((f) => <li key={f}>{f}</li>)}
      </ul>
      {selected && loading && (
        <div style={{ marginTop: 16, fontSize: 13, color: plan.accent, fontWeight: 600 }}>
          Setting up checkout\u2026
        </div>
      )}
    </div>
  );
}

export default function SubscriberPlanPage() {
  const { subscriber } = useSubscriber();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [selecting, setSelecting] = useState(null); // plan id currently being ordered
  const [error, setError] = useState('');

  // Only AED pricing exists today (GuardianPlanPricing.java) — a subscriber
  // registered with country=IN would hit a 400 from createPlanOrder; that's
  // a real gap (no INR pricing published yet), surfaced via the error state
  // below rather than silently guessing a converted price here.
  async function handleSelect(planId) {
    if (selecting) return;
    setSelecting(planId); setError('');
    try {
      const res = await subscriberAPI.createPlanOrder(subscriber.subscriberId, planId);
      navigate('/subscriber/checkout', { state: { plan: planId, order: res.data } });
    } catch (err) {
      const msg = err.response?.data?.error || 'Could not start checkout for this plan.';
      setError(msg);
      toast.error(msg);
      setSelecting(null);
    }
  }

  return (
    <SubscriberAppShell breadcrumbs={[{ label: 'My Family', to: '/subscriber/dashboard' }, { label: 'Plan & Billing' }]}>
      <div style={{ padding: 24, maxWidth: 760, margin: '0 auto' }}>
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700,
          color: 'var(--brand-dark)', margin: '0 0 4px 0',
        }}>
          Choose your plan
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '0 0 24px 0' }}>
          Billed in {subscriber?.currency || 'AED'}, once a year.
        </p>

        {error && (
          <div role="alert" style={{
            background: 'var(--red-bg)', color: 'var(--red)', borderRadius: 8,
            padding: '12px 16px', marginBottom: 20, fontSize: 14,
          }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          {PLANS.map((plan) => (
            <PlanTile
              key={plan.id}
              plan={plan}
              selected={selecting === plan.id}
              loading={!!selecting}
              onSelect={handleSelect}
            />
          ))}
        </div>
      </div>
    </SubscriberAppShell>
  );
}
