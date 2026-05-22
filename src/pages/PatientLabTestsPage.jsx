// src/pages/PatientLabTestsPage.jsx
// Route: /patient/lab-tests
// Shows the patient's lab test orders.

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { labTestAPI } from '../services/api';

const STATUS_COLORS = {
  CONFIRMED:    { bg: '#e8f5ec', color: '#166534' },
  PENDING:      { bg: '#fef9c3', color: '#713f12' },
  COMPLETED:    { bg: '#f0f4ff', color: '#3730a3' },
  CANCELLED:    { bg: '#fee2e2', color: '#c0392b' },
  SAMPLE_COLLECTED: { bg: '#e8f5ec', color: '#166534' },
};

function statusStyle(status) {
  return STATUS_COLORS[status?.toUpperCase()] ?? { bg: '#f1f5f9', color: '#475569' };
}

function OrderCard({ order }) {
  const s   = statusStyle(order.status);
  const dt  = order.appointmentDate
    ? new Date(order.appointmentDate).toLocaleDateString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
      })
    : '—';

  return (
    <div style={{
      background: 'var(--bg-surface)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-lg)',
      padding: '20px 24px',
      boxShadow: 'var(--shadow-sm)',
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--text-primary)', marginBottom: 3 }}>
            {order.orderNo ?? order.id?.slice(0, 8) ?? 'Order'}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {dt}{order.appointmentTime ? ` · ${order.appointmentTime}` : ''}
          </div>
        </div>
        <span style={{
          padding: '4px 12px', borderRadius: 20, fontSize: 12, fontWeight: 600,
          background: s.bg, color: s.color,
        }}>
          {order.status ?? 'Unknown'}
        </span>
      </div>

      {/* Tests */}
      {order.patients?.[0]?.items?.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {order.patients[0].items.map((item, i) => (
            <span key={i} style={{
              padding: '3px 10px', borderRadius: 20, fontSize: 12,
              background: 'var(--bg-subtle)', color: 'var(--text-secondary)',
              border: '1px solid var(--border)',
            }}>
              {item.name ?? item.id}
            </span>
          ))}
        </div>
      )}

      {order.price?.totalAmount && (
        <div style={{ marginTop: 10, fontSize: 13, color: 'var(--text-muted)' }}>
          Amount: ₹{order.price.totalAmount}
        </div>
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
    // Fetch orders for this patient
    labTestAPI.catalogList({ patientId: patient.id, pageSize: 0 })
      .catch(() => null)
      .finally(() => {
        // Use the lab-test-orders endpoint filtered by patientId
        fetch(`${process.env.REACT_APP_API_URL || 'https://previuagenticplatform-production.up.railway.app/api'}/lab-test-orders?patientId=${patient.id}&page=0&size=20`, {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('previu_token')}`,
            'Content-Type': 'application/json',
          },
        })
          .then(r => r.ok ? r.json() : Promise.reject(r.status))
          .then(data => setOrders(data.content ?? data.orders ?? data ?? []))
          .catch(() => setError('Could not load lab test orders.'))
          .finally(() => setLoading(false));
      });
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
          {orders.map((o, i) => <OrderCard key={o.id ?? i} order={o} />)}
        </div>
      )}
    </PatientAppShell>
  );
}
