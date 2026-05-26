// src/pages/PatientLabTestsPage.jsx
// Route: /patient/lab-tests
// Shows the patient's lab test orders.

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import api from '../services/api';

const STATUS_COLORS = {
  ORDERED:          { bg: '#fef9c3', color: '#713f12' },
  CONFIRMED:        { bg: '#e8f5ec', color: '#166534' },
  PENDING:          { bg: '#fef9c3', color: '#713f12' },
  COMPLETED:        { bg: '#f0f4ff', color: '#3730a3' },
  CANCELLED:        { bg: '#fee2e2', color: '#c0392b' },
  FAILED:           { bg: '#fee2e2', color: '#c0392b' },
  SAMPLE_COLLECTED: { bg: '#e8f5ec', color: '#166534' },
  REFUND_REQUESTED: { bg: '#fff7ed', color: '#9a3412' },
  REFUNDED:         { bg: '#f1f5f9', color: '#475569' },
};

function statusStyle(status) {
  return STATUS_COLORS[status?.toUpperCase()] ?? { bg: '#f1f5f9', color: '#475569' };
}

function OrderCard({ order, onClick }) {
  const s  = statusStyle(order.status);
  const dt = order.createdAt
    ? new Date(order.createdAt).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
    : '—';

  return (
    <div
      onClick={onClick}
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius-lg)',
        padding: '20px 24px',
        boxShadow: 'var(--shadow-sm)',
        cursor: 'pointer',
        transition: 'box-shadow 0.15s, border-color 0.15s',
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
      <div style={{ display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 3 }}>
            {order.plan ?? order.testCode ?? order.id?.slice(0, 8) ?? 'Order'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {dt}
            {order.partnerOrderId ? ` · Ref: ${order.partnerOrderId}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{
            padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
            background: s.bg, color: s.color,
          }}>
            {order.status ?? 'Unknown'}
          </span>
          <span style={{ fontSize: 18, color: 'var(--text-muted)' }}>›</span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {order.noOfTests != null && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Tests: <strong>{order.noOfTests}</strong>
          </div>
        )}
        {order.price != null && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Amount: <strong>₹{order.price}</strong>
          </div>
        )}
        {order.currency && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {order.currency}
          </div>
        )}
      </div>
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
    api.get(`/lab-test-orders?patientId=${patient.id}&page=0&size=20`)
      .then(res => setOrders(res.data?.items ?? res.data?.content ?? res.data?.orders ?? []))
      .catch(() => setError('Could not load lab test orders.'))
      .finally(() => setLoading(false));
  }, [patient?.id]);

  return (
    <PatientAppShell breadcrumbs={[{ label: 'My Lab Tests' }]}>
      <div style={{ display: 'flex', justifyContent: 'space-between',
        alignItems: 'center', marginBottom: 24 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700,
            color: 'var(--text-primary)', marginBottom: 4 }}>
            My Lab Tests
          </h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Track your home collection orders
          </p>
        </div>
        <button
          onClick={() => navigate('/patient/lab-tests/order')}
          style={{
            padding: '10px 20px', borderRadius: 'var(--radius-md)',
            background: 'var(--brand-accent)', border: 'none',
            color: '#fff', fontWeight: 600, fontSize: 14,
            cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          + Order Lab Test
        </button>
      </div>

      {loading && (
        <div style={{ textAlign: 'center', padding: 60, color: 'var(--text-muted)' }}>
          Loading orders…
        </div>
      )}

      {error && (
        <div style={{ padding: 16, background: '#fee2e2', borderRadius: 8,
          color: '#c0392b', fontSize: 14, marginBottom: 20 }}>
          {error}
        </div>
      )}

      {!loading && !error && orders.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 0',
          color: 'var(--text-muted)', fontSize: 14 }}>
          No lab test orders yet.{' '}
          <span
            onClick={() => navigate('/patient/lab-tests/order')}
            style={{ color: 'var(--brand-accent)', cursor: 'pointer', fontWeight: 600 }}
          >
            Order one now →
          </span>
        </div>
      )}

      {!loading && orders.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {orders.map((o, i) => (
            <OrderCard
              key={o.id ?? i}
              order={o}
              onClick={() => navigate(`/patient/lab-tests/${o.id}`)}
            />
          ))}
        </div>
      )}
    </PatientAppShell>
  );
}
