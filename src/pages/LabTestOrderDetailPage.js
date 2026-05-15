import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { labTestAPI } from '../services/api';
import { loadLabTests } from './LabTestListPage';
import './LabTestOrderDetailPage.css';

const formatApiError = (data) => {
  if (!data || typeof data !== 'object') return '';
  if (Array.isArray(data.errors) && data.errors.length) {
    return data.errors.map((e) => e?.message || e?.code || '').filter(Boolean).join(' ');
  }
  return typeof data.message === 'string' ? data.message : '';
};

const formatMoney = (v, currency = 'INR') => {
  if (v == null || v === '') return '—';
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  const sym = currency === 'INR' ? '₹' : `${currency} `;
  return `${sym}${n.toLocaleString('en-IN')}`;
};

const formatDateTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

const statusBadgeClass = (status) => {
  const s = String(status || '').toUpperCase();
  if (s.includes('COMPLETED')) return 'badge-active';
  if (s.includes('CANCEL')) return 'badge-inactive';
  if (s.includes('PLACED') || s.includes('ORDER')) return 'badge-pending';
  return 'badge-confirmed';
};

export function findLocalLabTestByOrderId(orderId) {
  if (!orderId) return null;
  return loadLabTests().find(
    (t) => t.partnerOrderId === orderId || t.partner?.orderId === orderId,
  ) || null;
}

export default function LabTestOrderDetailPage() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [localRecord, setLocalRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const fetchOrder = useCallback(async (silent = false) => {
    if (!orderId) return;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const res = await labTestAPI.getOrder(orderId);
      setOrder(res.data || null);
    } catch (err) {
      setError(formatApiError(err.response?.data) || err.message || 'Failed to load order details.');
      setOrder(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orderId]);

  useEffect(() => {
    setLocalRecord(findLocalLabTestByOrderId(orderId));
    fetchOrder(false);
  }, [orderId, fetchOrder]);

  const breadcrumbs = [
    { label: 'Lab Tests', to: '/lab-tests' },
    { label: orderId || 'Order' },
  ];

  const tracking = order?.orderTracking || [];
  const patient = order?.patients?.[0];
  const planItem = patient?.items?.[0];
  const tests = planItem?.tests || [];
  const appt = order?.appointmentDetails;
  const price = order?.price;
  const payment = order?.paymentDetails;

  return (
    <AppShell breadcrumbs={breadcrumbs}>
      <div className="lab-order-detail">
        <span className="back-link fade-in-up" onClick={() => navigate('/lab-tests')}>
          ← Back to Lab Tests
        </span>

        {loading ? (
          <div className="loading-state fade-in-up" style={{ padding: '48px 0' }}>
            <div className="spinner" />
            Loading order {orderId}…
          </div>
        ) : error ? (
          <div className="fade-in-up">
            <div className="alert alert-error" style={{ marginBottom: 16 }}>⚠️ {error}</div>
            <button type="button" className="btn btn-secondary" onClick={() => fetchOrder(false)}>
              Retry
            </button>
          </div>
        ) : order ? (
          <>
            <div className="order-hero fade-in-up">
              <div className="order-hero-main">
                <h1>
                  <span className="mono">{order.orderId}</span>
                </h1>
                <div className="order-hero-meta">
                  {order.refOrderNo && (
                    <span>Ref: <span className="mono">{order.refOrderNo}</span> · </span>
                  )}
                  {order.orderType && <span>{order.orderType} collection · </span>}
                  Placed {formatDateTime(order.orderDate) || '—'}
                </div>
                <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className={`badge ${statusBadgeClass(order.orderStatus)}`}>
                    {order.statusText || order.orderStatus || '—'}
                  </span>
                  {order.statusDescription && (
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                      {order.statusDescription}
                    </span>
                  )}
                </div>
                {order.statusComments && (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8, marginBottom: 0 }}>
                    {order.statusComments}
                  </p>
                )}
              </div>
              {order.otp && (
                <div className="order-otp">
                  <div className="order-otp-label">Collection OTP</div>
                  <div className="order-otp-value">{order.otp}</div>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={refreshing}
                onClick={() => fetchOrder(true)}
              >
                {refreshing ? 'Refreshing…' : '↻ Refresh status'}
              </button>
              {localRecord?.patientId && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => navigate(`/patients/${localRecord.patientId}`)}
                >
                  View patient profile →
                </button>
              )}
            </div>

            <div className="lab-order-detail-grid fade-in-up delay-1">
              <div className="lab-order-detail-main">
                {tracking.length > 0 && (
                  <div className="lab-order-card">
                    <div className="lab-order-card-title">Order tracking</div>
                    <ul className="lab-order-tracking">
                      {tracking.map((step, i) => {
                        const attrs = step.attributes || {};
                        const isCurrent = attrs.is_current_status === true;
                        const isDone = attrs.is_completed === true;
                        const isMuted = !isCurrent && !isDone;
                        return (
                          <li
                            key={`${step.status}-${i}`}
                            className={[
                              isCurrent ? 'is-current' : '',
                              isDone ? 'is-done' : '',
                              isMuted ? 'is-muted' : '',
                            ].filter(Boolean).join(' ')}
                          >
                            <span className="lab-order-tracking-dot" aria-hidden />
                            <div className="lab-order-tracking-title">
                              {step.statusText || step.status}
                            </div>
                            {step.statusDescription && (
                              <div className="lab-order-tracking-desc">{step.statusDescription}</div>
                            )}
                            {step.comments && (
                              <div className="lab-order-tracking-desc">{step.comments}</div>
                            )}
                            {step.timestamp && (
                              <div className="lab-order-tracking-time">{formatDateTime(step.timestamp)}</div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {patient && (
                  <div className="lab-order-card">
                    <div className="lab-order-card-title">Patient &amp; tests</div>
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{patient.name}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
                        {patient.gender} · {patient.age} {patient.ageType}
                        {patient.contactNumber && ` · ${patient.contactNumber}`}
                      </div>
                    </div>
                    {planItem && (
                      <div style={{ marginBottom: 12 }}>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{planItem.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {planItem.type} · {planItem.id}
                        </div>
                      </div>
                    )}
                    {tests.length > 0 && (
                      <>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 8 }}>
                          TESTS INCLUDED ({tests.length})
                        </div>
                        <ul className="lab-order-tests-list">
                          {tests.map((t) => (
                            <li key={t.testId}>{t.testId}</li>
                          ))}
                        </ul>
                      </>
                    )}
                    {patient.attributes?.isFastingRequired && (
                      <div style={{ marginTop: 12 }}>
                        <span className="badge badge-pending">Fasting required</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="lab-order-detail-aside">
                <div className="lab-order-card">
                  <div className="lab-order-card-title">Appointment</div>
                  <dl className="lab-order-kv">
                    <div className="lab-order-kv-row">
                      <dt>Date</dt>
                      <dd>{appt?.date || formatDateTime(order.appointmentDate)?.split(',')[0] || '—'}</dd>
                    </div>
                    <div className="lab-order-kv-row">
                      <dt>Time</dt>
                      <dd>
                        {appt?.startTimeIn24HrFormat && appt?.endTimeIn24HrFormat
                          ? `${appt.startTimeIn24HrFormat} – ${appt.endTimeIn24HrFormat}`
                          : appt?.startTimeIn24HrFormat || '—'}
                      </dd>
                    </div>
                    {appt?.slotDurationInMin && (
                      <div className="lab-order-kv-row">
                        <dt>Duration</dt>
                        <dd>{appt.slotDurationInMin} min</dd>
                      </div>
                    )}
                  </dl>
                </div>

                <div className="lab-order-card">
                  <div className="lab-order-card-title">Contact &amp; address</div>
                  <dl className="lab-order-kv">
                    <div className="lab-order-kv-row">
                      <dt>Phone</dt>
                      <dd>{order.contactNumber || '—'}</dd>
                    </div>
                    <div className="lab-order-kv-row">
                      <dt>Email</dt>
                      <dd style={{ fontSize: 12 }}>{order.email || '—'}</dd>
                    </div>
                  </dl>
                  <p style={{ fontSize: 13, lineHeight: 1.55, marginTop: 12, marginBottom: 0, color: 'var(--text-primary)' }}>
                    {order.address?.addressLine1
                      || [order.address?.street, order.address?.city].filter(Boolean).join(', ')
                      || patient?.address
                      || '—'}
                  </p>
                  {order.address?.pincode && (
                    <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, marginBottom: 0 }}>
                      PIN {order.address.pincode}
                    </p>
                  )}
                </div>

                {(price || payment) && (
                  <div className="lab-order-card">
                    <div className="lab-order-card-title">Payment</div>
                    <dl className="lab-order-kv">
                      {payment?.payType && (
                        <div className="lab-order-kv-row">
                          <dt>Pay type</dt>
                          <dd>{payment.payType}</dd>
                        </div>
                      )}
                      {payment?.paidAmount != null && (
                        <div className="lab-order-kv-row">
                          <dt>Paid</dt>
                          <dd>{formatMoney(payment.paidAmount)}</dd>
                        </div>
                      )}
                      {payment?.unpaidAmount != null && Number(payment.unpaidAmount) > 0 && (
                        <div className="lab-order-kv-row">
                          <dt>Unpaid</dt>
                          <dd>{formatMoney(payment.unpaidAmount)}</dd>
                        </div>
                      )}
                      {price?.totalMrp && (
                        <div className="lab-order-kv-row">
                          <dt>MRP</dt>
                          <dd>{formatMoney(price.totalMrp)}</dd>
                        </div>
                      )}
                    </dl>
                    {price?.netPayableAmount != null && (
                      <div className="lab-order-price-total">
                        {formatMoney(price.netPayableAmount || price.totalSellingPrice)}
                      </div>
                    )}
                  </div>
                )}

                {order.phlebo?.name && (
                  <div className="lab-order-card">
                    <div className="lab-order-card-title">Phlebotomist</div>
                    <p style={{ margin: 0, fontWeight: 600 }}>{order.phlebo.name}</p>
                    {order.phlebo.contactNumber && (
                      <p style={{ margin: '6px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                        {order.phlebo.contactNumber}
                      </p>
                    )}
                  </div>
                )}

                {localRecord && (
                  <div className="lab-order-card">
                    <div className="lab-order-card-title">Saved in Previu</div>
                    <dl className="lab-order-kv">
                      <div className="lab-order-kv-row">
                        <dt>Test code</dt>
                        <dd className="mono">{localRecord.testCode || '—'}</dd>
                      </div>
                      {localRecord.razorpayPaymentId && (
                        <div className="lab-order-kv-row">
                          <dt>Razorpay</dt>
                          <dd style={{ fontSize: 11 }} className="mono">{localRecord.razorpayPaymentId}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
