// src/pages/PatientCarePlanPage.jsx
// Route: /patient/care-plan
//
// Patient-facing view of navigator-assigned action items.
// Read-only — patients can see their care plan but cannot modify it.
//
// API: GET /api/patients/{patientId}/care-plan
// Returns items sorted newest-first, includes completed items.
//
// Gap Report — PatientCarePlanPage.jsx
// ✅ Confirmed: read-only action items list, priority badges, completion state
// ⚠️ Assumptions: No Figma frame. Follows PatientLayout + existing page patterns.
// ❌ Missing Figma frames: All states. Fallback: consistent with PatientHealthTimeline.jsx.
// 🔗 Existing: PatientLayout, usePatient(), useToast(), design tokens
// 🚫 Deviations: None

import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';

const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// Test runs (automated and manual) write action items against real patient
// records and tag them "[TEST]" — "[TEST] Toggle round-trip", "[TEST] Automated
// test prescription item — safe to delete" — and nothing cleans them up. A
// patient whose record has been used for testing opened this page and read 44
// of them mixed in with their actual care.
//
// CarePlanAssembler now drops them server-side, which is where the rule belongs
// (every other consumer of the care plan gets it too). This guard is here only
// so the patient view is clean against an API that has not been deployed yet,
// and so a marker that reaches the client some other way still never renders as
// care. It is a marker check, not a parser — the clinical text still arrives
// ready to render.
const TEST_ITEM_MARKER = /\[TEST\]/i;

const isTestItem = item => TEST_ITEM_MARKER.test(item?.description || '');

// ── Priority styling ──────────────────────────────────────────────────────

const PRIORITY_CONFIG = {
  URGENT:  { label: 'Urgent',  bg: 'var(--red-bg)',    color: 'var(--red)',          icon: '🚨' },
  HIGH:    { label: 'High',    bg: 'var(--amber-bg)',  color: 'var(--amber)',        icon: '⚠️' },
  MEDIUM:  { label: 'Medium',  bg: 'var(--blue-bg)',   color: 'var(--blue)',         icon: '📋' },
  LOW:     { label: 'Low',     bg: 'var(--bg-subtle)', color: 'var(--text-muted)',   icon: '📝' },
  ROUTINE: { label: 'Routine', bg: 'var(--bg-subtle)', color: 'var(--text-muted)',   icon: '📝' },
};

function PriorityBadge({ priority }) {
  const cfg = PRIORITY_CONFIG[priority] || PRIORITY_CONFIG.ROUTINE;
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, padding: '3px 9px',
      borderRadius: 20, letterSpacing: '0.05em', textTransform: 'uppercase',
      background: cfg.bg, color: cfg.color,
      fontFamily: 'var(--font-body)',
    }}>
      {cfg.label}
    </span>
  );
}

function DueDate({ date }) {
  if (!date) return null;
  const due   = new Date(date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overdue = due < today;
  const soon    = !overdue && (due - today) / 86400000 <= 7;

  return (
    <span style={{
      fontSize: 12, fontFamily: 'var(--font-body)',
      color: overdue ? 'var(--red)' : soon ? 'var(--amber)' : 'var(--text-muted)',
    }}>
      {overdue ? '⏰ Overdue · ' : soon ? '⏳ Due soon · ' : '📅 '}
      {due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })}
    </span>
  );
}

function ActionItemCard({ item }) {
  const cfg = PRIORITY_CONFIG[item.priority] || PRIORITY_CONFIG.ROUTINE;

  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: `1px solid ${item.completed ? 'var(--border, #ddd8cf)' : cfg.bg}`,
      borderLeft: `4px solid ${item.completed ? 'var(--border, #ddd8cf)' : cfg.color}`,
      borderRadius: 10, padding: '16px 18px',
      opacity: item.completed ? 0.7 : 1,
      transition: 'opacity 0.2s',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
        {/* Completion indicator */}
        <div style={{
          width: 22, height: 22, borderRadius: '50%', flexShrink: 0,
          border: `2px solid ${item.completed ? 'var(--green)' : cfg.color}`,
          background: item.completed ? 'var(--green-bg)' : 'transparent',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          marginTop: 1,
        }}>
          {item.completed && (
            <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
              <path d="M1 4L3.5 6.5L9 1" stroke="var(--green)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{
            margin: '0 0 8px', fontSize: 14, fontWeight: 500,
            color: item.completed ? 'var(--text-muted)' : 'var(--text-primary)',
            fontFamily: 'var(--font-body)', lineHeight: 1.6,
            textDecoration: item.completed ? 'line-through' : 'none',
          }}>
            {/* Rendered verbatim. The server strips its own "[AUTO] triage:… |
                ACUTE ALERT | HIGH |" metadata now — see ActionItemDescription and
                CarePlanAssembler on the backend.
                This used to parse that format here, in the JSX, which put a
                parser for a SERVER storage format in one client view. Every other
                consumer of the same field either reimplemented it or leaked the
                metadata to a human, and content-based de-duplication was
                impossible server-side because the clinical text was only ever
                recovered in the browser — which is how DEF-013's three identical
                cards got through (three different triage ids, one identical
                instruction). */}
            {item.description}
          </p>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <PriorityBadge priority={item.priority} />
            <DueDate date={item.dueDate} />
            {item.completed && (
              <span style={{ fontSize: 12, color: 'var(--green)', fontFamily: 'var(--font-body)' }}>
                ✓ Completed
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────

function EmptyCarePlan() {
  const navigate = useNavigate();
  return (
    <div style={{
      textAlign: 'center', padding: '48px 24px',
      background: 'var(--bg-surface)', borderRadius: 12,
      border: '1px solid var(--border, #ddd8cf)',
    }}>
      <div style={{ fontSize: 40, marginBottom: 16 }}>📋</div>
      <div style={{
        fontSize: 18, fontWeight: 600, color: 'var(--text-primary)',
        fontFamily: 'var(--font-display)', marginBottom: 8,
      }}>
        No care plan yet
      </div>
      <p style={{
        fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7,
        fontFamily: 'var(--font-body)', maxWidth: 320, margin: '0 auto 20px',
      }}>
        Your care plan will appear here once your navigator or doctor assigns action items
        after reviewing your health reports.
      </p>
      <button
        type="button"
        onClick={() => navigate('/patient/chat')}
        style={{
          border: 'none', borderRadius: 8, padding: '10px 20px',
          fontSize: 13, fontWeight: 600, cursor: 'pointer',
          background: 'var(--brand-dark)', color: 'var(--text-inverse)',
          fontFamily: 'var(--font-body)',
        }}
      >
        Ask Previu about next steps
      </button>
    </div>
  );
}

// ── Skeleton loader ───────────────────────────────────────────────────────

function Skeleton() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[1, 2, 3].map(i => (
        <div key={i} style={{
          height: 88, borderRadius: 10,
          background: 'var(--bg-subtle)', animation: 'pulse 1.5s ease-in-out infinite',
        }} />
      ))}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function PatientCarePlanPage() {
  const { patient }           = usePatient();
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [filter, setFilter]   = useState('open'); // open | completed | all
  const fetchedRef            = useRef(false);

  useEffect(() => {
    if (!patient?.id || fetchedRef.current) return;
    fetchedRef.current = true;

    async function fetchCarePlan() {
      try {
        const token = localStorage.getItem('previu_token');
        const res   = await fetch(
          `${API_BASE}/patients/${patient.id}/care-plan`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        // Filtered before it reaches state, so the Open/Done/Total counts and
        // the filter tabs are all counting real care items only.
        setItems(Array.isArray(data) ? data.filter(i => !isTestItem(i)) : []);
      } catch (e) {
        setError('Could not load your care plan. Please try again.');
      } finally {
        setLoading(false);
      }
    }

    fetchCarePlan();
  }, [patient?.id]);

  const filtered = items.filter(item => {
    if (filter === 'open')      return !item.completed;
    if (filter === 'completed') return item.completed;
    return true;
  });

  const openCount      = items.filter(i => !i.completed).length;
  const completedCount = items.filter(i =>  i.completed).length;

  return (
    <PatientAppShell breadcrumbs={[{ label: 'My Care Plan' }]}>
      <div style={{
        maxWidth: 680, margin: '0 auto', padding: '24px 16px 60px',
      }}>
        {/* Header */}
        <div style={{ marginBottom: 24 }}>
          <div style={{
            fontSize: 11, fontWeight: 700, letterSpacing: '0.1em',
            textTransform: 'uppercase', color: 'var(--brand-accent)',
            fontFamily: 'var(--font-body)', marginBottom: 6,
          }}>
            Your health journey
          </div>
          <h1 style={{
            fontFamily: 'var(--font-display)', fontSize: 24,
            color: 'var(--text-primary)', margin: '0 0 8px',
          }}>
            My Care Plan
          </h1>
          <p style={{
            fontSize: 14, color: 'var(--text-secondary)',
            fontFamily: 'var(--font-body)', lineHeight: 1.6, margin: 0,
          }}>
            Action items assigned by your health navigator and doctor.
          </p>
        </div>

        {/* Stats row */}
        {!loading && items.length > 0 && (
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 10, marginBottom: 20,
          }}>
            {[
              { label: 'Open', value: openCount,      color: 'var(--red)'   },
              { label: 'Done', value: completedCount, color: 'var(--green)' },
              { label: 'Total', value: items.length,  color: 'var(--text-primary)' },
            ].map(s => (
              <div key={s.label} style={{
                background: 'var(--bg-surface)', borderRadius: 10, padding: '14px 16px',
                border: '1px solid var(--border, #ddd8cf)', textAlign: 'center',
              }}>
                <div style={{
                  fontSize: 26, fontWeight: 700, color: s.color,
                  fontFamily: 'var(--font-mono)', lineHeight: 1,
                }}>
                  {s.value}
                </div>
                <div style={{
                  fontSize: 11, color: 'var(--text-muted)', marginTop: 4,
                  fontFamily: 'var(--font-body)', textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}>
                  {s.label}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Filter tabs */}
        {!loading && items.length > 0 && (
          <div style={{
            display: 'flex', gap: 6, marginBottom: 16,
          }}>
            {[
              { key: 'open',      label: `Open (${openCount})` },
              { key: 'completed', label: `Done (${completedCount})` },
              { key: 'all',       label: 'All' },
            ].map(tab => (
              <button
                key={tab.key} type="button"
                onClick={() => setFilter(tab.key)}
                style={{
                  padding: '6px 14px', borderRadius: 20, cursor: 'pointer',
                  fontSize: 12, fontWeight: filter === tab.key ? 600 : 400,
                  fontFamily: 'var(--font-body)',
                  border: `1.5px solid ${filter === tab.key ? 'var(--brand-dark)' : 'var(--border, #ddd8cf)'}`,
                  background: filter === tab.key ? 'var(--brand-dark)' : 'var(--bg-surface)',
                  color: filter === tab.key ? 'var(--text-inverse)' : 'var(--text-secondary)',
                  transition: 'all 0.15s',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Content */}
        {loading && <Skeleton />}

        {error && !loading && (
          <div role="alert" style={{
            padding: '16px', borderRadius: 10, fontSize: 13,
            background: 'var(--red-bg)', color: 'var(--red)',
            fontFamily: 'var(--font-body)',
          }}>
            {error}
          </div>
        )}

        {!loading && !error && items.length === 0 && <EmptyCarePlan />}

        {!loading && !error && items.length > 0 && filtered.length === 0 && (
          <div style={{
            textAlign: 'center', padding: '32px', color: 'var(--text-muted)',
            fontSize: 13, fontFamily: 'var(--font-body)',
          }}>
            No {filter} items.
          </div>
        )}

        {!loading && !error && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filtered.map(item => (
              <ActionItemCard key={item.id} item={item} />
            ))}
          </div>
        )}

        {/* Chat CTA at bottom */}
        {!loading && !error && items.length > 0 && (
          <div style={{
            marginTop: 28, padding: '16px 18px', borderRadius: 12,
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border, #ddd8cf)',
            display: 'flex', alignItems: 'center', gap: 14,
          }}>
            <div style={{ fontSize: 22, flexShrink: 0 }}>💬</div>
            <div style={{ flex: 1 }}>
              <div style={{
                fontWeight: 600, fontSize: 13, color: 'var(--text-primary)',
                fontFamily: 'var(--font-body)', marginBottom: 3,
              }}>
                Questions about your care plan?
              </div>
              <div style={{
                fontSize: 12, color: 'var(--text-secondary)', fontFamily: 'var(--font-body)',
              }}>
                Ask the Previu Assistant to explain any item or help you take the next step.
              </div>
            </div>
            <a
              href="/patient/chat"
              style={{
                padding: '8px 14px', borderRadius: 8, textDecoration: 'none',
                fontSize: 12, fontWeight: 600, color: 'var(--text-inverse)',
                background: 'var(--brand-dark)', fontFamily: 'var(--font-body)',
                flexShrink: 0,
              }}
            >
              Open chat
            </a>
          </div>
        )}
      </div>
    </PatientAppShell>
  );
}
