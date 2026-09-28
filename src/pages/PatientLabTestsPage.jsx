// src/pages/PatientLabTestsPage.jsx
// Route: /patient/lab-tests
// Shows the patient's lab test orders.
// Sprint 14 (29 Jun 2026): added appointmentDate/appointmentTime display from child tables.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import PageHead from '../components/PageHead';
import AppointmentsTabs from '../components/AppointmentsTabs';
import EmptyState from '../components/EmptyState';
import { usePatient } from '../context/PatientContext';
import api from '../services/api';
import Icon from '../components/Icon';

const STATUS_COLORS = {
  ORDERED:          { bg: 'var(--amber-bg)', color: 'var(--amber)' },
  CONFIRMED:        { bg: 'var(--green-bg)', color: 'var(--green)' },
  PENDING:          { bg: 'var(--amber-bg)', color: 'var(--amber)' },
  COMPLETED:        { bg: 'var(--blue-bg)',  color: 'var(--blue)'  },
  CANCELLED:        { bg: 'var(--red-bg)',   color: 'var(--red)'   },
  FAILED:           { bg: 'var(--red-bg)',   color: 'var(--red)'   },
  SAMPLE_COLLECTED: { bg: 'var(--green-bg)', color: 'var(--green)' },
  REFUND_REQUESTED: { bg: 'var(--amber-bg)', color: 'var(--amber)' },
  REFUNDED:         { bg: 'var(--bg-subtle)', color: 'var(--text-secondary)' },
};

// Status labels shown to the patient — avoids leaking internal enum values
const STATUS_LABELS = {
  ORDERED:          'Booked',
  CONFIRMED:        'Confirmed',
  PENDING:          'Pending',
  COMPLETED:        'Results Ready',
  CANCELLED:        'Cancelled',
  FAILED:           'Failed',
  SAMPLE_COLLECTED: 'Sample Collected',
  REFUND_REQUESTED: 'Refund Requested',
  REFUNDED:         'Refunded',
};

function statusStyle(status) {
  return STATUS_COLORS[status?.toUpperCase()] ?? { bg: 'var(--bg-subtle)', color: 'var(--text-secondary)' };
}

function statusLabel(status) {
  return STATUS_LABELS[status?.toUpperCase()] ?? (status ?? 'Unknown');
}

/**
 * Formats an ISO date string (YYYY-MM-DD) to "Mon, 30 Jun"
 */
function formatDate(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}

/**
 * Formats a LocalTime string (HH:mm:ss or HH:mm) to "09:00 AM"
 */
function formatTime(timeStr) {
  if (!timeStr) return null;
  const [h, m] = timeStr.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

// 15 Jul 2026: display names matching PanelDefinitionService's registry
// exactly (T1_PANEL.name / T2_PANEL.name / etc in the backend) — used to
// show a consistent Previu panel name even for historical orders whose
// stored `plan` text still holds the raw pre-fix Thyrocare SKU name (e.g.
// "AAROGYAM 1.1"). panelTier was already backfilled for existing orders via
// migration V54, so no new data migration is needed here — this is purely
// a display-time lookup, non-destructive to the underlying stored data.
//
// 16 Sep 2026: ONCOVERYX retired (see backend V130 migration) and is kept
// here ONLY so a patient's past ONCOVERYX order still shows a readable name
// instead of falling back to a raw SKU string — it is no longer offered for
// new orders anywhere. TUMOUR_MALE/TUMOUR_FEMALE added as its replacement.
const PANEL_TIER_DISPLAY_NAMES = {
  T1: 'T1 — Essential Panel',
  T2: 'T2 — Standard Panel',
  T3: 'T3 — Precision Panel',
  ONCOVERYX: 'ONCOVERYX — Cancer Panel',
  TUMOUR_MALE: 'Tumour Panel (Male)',
  TUMOUR_FEMALE: 'Tumour Panel (Female)',
};

function OrderCard({ order, onClick }) {
  const s     = statusStyle(order.status);
  const label = statusLabel(order.status);

  // Order placed date
  const orderedOn = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
    : null;

  // Appointment date/time from child table
  const apptDate = formatDate(order.appointmentDate);
  const apptTime = formatTime(order.appointmentTime);
  const apptLine = apptDate
    ? apptTime ? `${apptDate} · ${apptTime}` : apptDate
    : null;

  // Panel name — prefer the panelTier-derived Previu display name (works for
  // BOTH old orders with raw Thyrocare text stored in `plan`, and new orders
  // — single source of truth either way), fall back to the stored `plan`
  // text (covers any SKU that never resolved to a known panel_tier), then
  // testCode, then short ID.
  const panelName = PANEL_TIER_DISPLAY_NAMES[order.panelTier]
    || order.plan || order.testCode || order.id?.slice(0, 8) || 'Order';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={e => e.key === 'Enter' && onClick()}
      aria-label={`${panelName} — ${label}`}
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '20px 24px',
        boxShadow: 'var(--shadow-sm)',
        cursor: 'pointer',
        transition: 'box-shadow 0.15s, border-color 0.15s',
        // height: 100% — same fix as PatientAppointmentsPage.jsx's Past
        // carousel (this component's own carousel is explicitly modeled on
        // it, per LabTestOrdersCarousel's header comment). The carousel row
        // below has no alignItems override, so it already stretches each
        // card's flex slot to the row's tallest sibling — this card just
        // never filled that slot, sizing to its own (variable: appt line vs
        // ordered-on-only, partnerOrderId present or not, tests/price shown
        // or not) content instead, so two orders in the same row could
        // render at visibly different heights.
        height: '100%',
      }}
      onMouseEnter={e => {
        e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.10)';
        e.currentTarget.style.borderColor = 'var(--brand-accent)';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
        e.currentTarget.style.borderColor = 'var(--border)';
      }}
    >
      {/* Row 1: panel name + status badge */}
      <div style={{
        display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 10,
      }}>
        <div>
          <div style={{
            fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 3,
            fontFamily: 'var(--font-body)',
          }}>
            {panelName}
          </div>

          {/* Appointment date/time — primary date shown to patient */}
          {apptLine ? (
            // flexWrap: 'wrap' — squeezed to the carousel's half-width card,
            // this row is narrower than "Collection: <date> · <time>" fits
            // on one line. Unwrapped, flex's default shrink-before-wrap
            // behavior let the date/time text itself break word-by-word
            // instead of the whole value dropping to its own line intact.
            <div style={{
              display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5,
              fontSize: 13, color: 'var(--text-secondary)', marginBottom: 2,
            }}>
              <Icon name="calendar" size={14} />
              Collection: <strong style={{ color: 'var(--text-primary)' }}>{apptLine}</strong>
            </div>
          ) : orderedOn ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Ordered: {orderedOn}
            </div>
          ) : null}

          {order.partnerOrderId && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              Ref: {order.partnerOrderId}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
            background: s.bg, color: s.color,
            fontFamily: 'var(--font-body)',
          }}>
            {label}
          </span>
          <span style={{ fontSize: 18, color: 'var(--text-muted)' }} aria-hidden="true">›</span>
        </div>
      </div>

      {/* Row 2: tests count + price */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {order.noOfTests != null && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', fontFamily: 'var(--font-body)' }}>
            Tests: <strong style={{ color: 'var(--text-primary)' }}>{order.noOfTests}</strong>
          </div>
        )}
        {order.price != null && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', fontFamily: 'var(--font-body)' }}>
            ₹<strong style={{ color: 'var(--text-primary)' }}>{Number(order.price).toLocaleString('en-IN')}</strong>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Lab test orders as a horizontally-scrolling, 2-up strip rather than a
 * vertical list — a patient can accumulate a long order history, and
 * stacking all of them full-width made the list balloon well past what's
 * worth showing at once (same reasoning, and the same reused nav-arrow
 * pattern — PatientTodayView.jsx's .today-chart-nav — as
 * PatientAppointmentsPage.jsx's Past-appointments carousel).
 */
function LabTestOrdersCarousel({ orders, onOpen }) {
  const containerRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft]   = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 2);
  }, []);

  useEffect(() => { updateScrollButtons(); }, [orders.length, updateScrollButtons]);

  function scrollByPage(direction) {
    const el = containerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth, behavior: 'smooth' });
  }

  return (
    <div style={{ position: 'relative' }}>
      <div
        ref={containerRef}
        onScroll={updateScrollButtons}
        style={{ display: 'flex', gap: 12, overflowX: 'auto', scrollSnapType: 'x mandatory' }}
      >
        {orders.map(o => (
          // flex-basis is exactly half the row (minus half the gap) so
          // precisely 2 cards are ever fully in view — a 3rd, if there is
          // one, sits just past the edge rather than peeking in partially.
          <div key={o.id} style={{ flex: '0 0 calc((100% - 12px) / 2)', minWidth: 0, scrollSnapAlign: 'start' }}>
            <OrderCard order={o} onClick={() => onOpen(o.id)} />
          </div>
        ))}
      </div>
      {canScrollLeft && (
        <button type="button" aria-label="Scroll to earlier lab test orders"
          onClick={() => scrollByPage(-1)} className="today-chart-nav today-chart-nav--left">
          <span aria-hidden="true" style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>
            <Icon name="chevronRight" size={14} />
          </span>
        </button>
      )}
      {canScrollRight && (
        <button type="button" aria-label="Scroll to more lab test orders"
          onClick={() => scrollByPage(1)} className="today-chart-nav today-chart-nav--right">
          <Icon name="chevronRight" size={14} />
        </button>
      )}
    </div>
  );
}

export default function PatientLabTestsPage() {
  const { patient } = usePatient();
  const navigate    = useNavigate();
  const [orders, setOrders]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  useEffect(() => {
    if (!patient?.id) return;
    let cancelled = false;
    api.get(`/lab-test-orders?patientId=${patient.id}&page=0&size=20`)
      .then(res => {
        if (!cancelled) {
          setOrders(res.data?.items ?? res.data?.content ?? res.data?.orders ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not load lab test orders. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [patient?.id]);

  return (
    <PatientAppShell breadcrumbs={[{ label: 'My Appointments', to: '/patient/appointments' }, { label: 'Lab Tests' }]}>
      {/* .page-shell, not full bleed: this page used to run the whole content
          width while My Documents and My Care Plan centred a 680px column, so
          the heading visibly jumped left and right as the patient moved
          through the sidebar. */}
      <div className="page-shell">
        <AppointmentsTabs />
        <PageHead
          eyebrow="Your health journey"
          title="My Lab Tests"
          subtitle="Track your home collection orders, from booking to results."
          actions={(
            <button className="btn btn-accent" onClick={() => navigate('/patient/lab-tests/order')}>
              + Order Lab Test
            </button>
          )}
        />

      {/* Loading */}
      {loading && (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
          Loading orders…
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="alert alert-error" role="alert">{error}</div>
      )}

      {/* Empty state. Was one line of grey text with a span pretending to be a
          link — the only empty screen in the portal with no icon, no heading
          and no real button. */}
      {!loading && !error && orders.length === 0 && (
        <EmptyState
          framed
          icon="vial"
          title="No lab tests booked yet"
          message="Order a panel and a phlebotomist comes to you. Results land here
                   automatically and feed straight into your health story."
          action={{ label: 'Order a lab test', onClick: () => navigate('/patient/lab-tests/order') }}
          secondaryAction={{ label: 'Upload an existing report', onClick: () => navigate('/patient/upload') }}
          hint="Home collection across India, usually within 48 hours."
        />
      )}

      {/* Orders — a horizontally-scrolling 2-up strip, not a vertical list
          (see LabTestOrdersCarousel's own header comment). */}
      {!loading && orders.length > 0 && (
        <LabTestOrdersCarousel
          orders={orders}
          onOpen={id => navigate(`/patient/lab-tests/${id}`)}
        />
      )}
      </div>
    </PatientAppShell>
  );
}
