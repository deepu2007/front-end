import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { labTestOrderAPI } from '../services/api';

const VIEW_ORDER_LOCK_MS = 5 * 60 * 1000; // 5 minutes

/** Returns minutes remaining before the order is viewable, or 0 if already unlocked. */
const minsUntilViewable = (createdAt) => {
  if (!createdAt) return 0;
  const elapsed = Date.now() - new Date(createdAt).getTime();
  const remaining = VIEW_ORDER_LOCK_MS - elapsed;
  return remaining > 0 ? Math.ceil(remaining / 60_000) : 0;
};

const BREADCRUMBS = [{ label: 'Lab Tests' }];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const asUuidOrNull = (v) => {
  if (v == null || v === '') return null;
  const s = String(v);
  return UUID_RE.test(s) ? s : null;
};

const STATUS_COLORS = {
  ORDERED:    'badge-pending',
  COLLECTED:  'badge-confirmed',
  COMPLETED:  'badge-active',
  CANCELLED:  'badge-inactive',
};

/** Normalize Thyrocare create-order API body (may be only `{ orderId }`). */
export function parsePartnerCreateOrderResponse(data) {
  if (!data || typeof data !== 'object') return {};
  const nested = data.data && typeof data.data === 'object' ? data.data : null;
  const src = nested || data;
  return {
    orderId: src.orderId || src.order_id || null,
    orderNo: src.orderNo || src.order_no || null,
    status: src.status || null,
    message: src.message || null,
    refOrderNo: src.refOrderNo || src.ref_order_no || null,
    raw: data,
  };
}

/**
 * Record persisted after Razorpay + Thyrocare create order.
 * Includes the request payload sent to the partner and the partner response.
 */
export function buildLabTestStorageRecord({
  createOrderPayload,
  partnerResponse,
  razorpay,
  patient,
  sku,
  slot,
  appointmentDate,
}) {
  const partner = parsePartnerCreateOrderResponse(partnerResponse);
  const refOrderNo =
    partner.refOrderNo
    || createOrderPayload?.attributes?.refOrderNo
    || null;
  const price =
    sku?.rate?.sellingPrice ?? sku?.rate?.listingPrice ?? null;

  return {
    id: `lt_${Date.now()}`,
    testCode: refOrderNo,
    patientId: patient?.id ?? null,
    patientName: `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim(),
    patientCode: patient?.patientCode || (patient?.id ? `PRV-${String(patient.id).padStart(5, '0')}` : ''),
    patientPhone: patient?.phone || '',
    patientEmail: patient?.email || '',
    plan: sku?.name || '',
    planId: sku?.id || '',
    planType: sku?.type || '',
    noOfTests: sku?.noOfTestsIncluded ?? sku?.testsIncluded?.length ?? null,
    testsIncluded: sku?.testsIncluded || [],
    price,
    currency: sku?.rate?.currency || 'INR',
    fastingRequired: sku?.flags?.isFastingRequired ? 'Yes' : 'No',
    priority: 'Routine',
    status: 'ORDERED',
    appointmentDate: appointmentDate || createOrderPayload?.appointment?.date || '',
    appointmentTime:
      createOrderPayload?.appointment?.startTime
      || slot?.startTime
      || slot?.slotTime
      || slot?.time
      || '',
    appointmentEndTime: slot?.endTime || slot?.toTime || '',
    appointmentTimeZone: createOrderPayload?.appointment?.timeZone || 'Asia/Kolkata',
    collectionAddress: createOrderPayload?.address || null,
    partnerOrderId: partner.orderId,
    partnerOrderNo: partner.orderNo,
    partnerOrderStatus: partner.status,
    partnerOrderMessage: partner.message,
    razorpayPaymentId: razorpay?.razorpay_payment_id || null,
    razorpayOrderId: razorpay?.razorpay_order_id || null,
    razorpaySignature: razorpay?.razorpay_signature || null,
    partner: {
      provider: 'thyrocare',
      orderId: partner.orderId,
      orderNo: partner.orderNo,
      status: partner.status,
      message: partner.message,
      refOrderNo,
      createOrderRequest: createOrderPayload,
      createOrderResponse: partner.raw,
    },
    payment: {
      provider: 'razorpay',
      paymentId: razorpay?.razorpay_payment_id || null,
      orderId: razorpay?.razorpay_order_id || null,
      signature: razorpay?.razorpay_signature || null,
    },
    createdAt: new Date().toISOString(),
  };
}

/** Payload for POST /api/lab-test-orders */
export function buildLabTestOrderApiPayload(stored, { collectionAddressId = null, navigatorId = null } = {}) {
  const parseTime = (t) => {
    if (!t) return null;
    const s = String(t);
    return s.length === 5 ? `${s}:00` : s;
  };
  const externalPatientRef =
    stored.partner?.createOrderRequest?.patients?.[0]?.attributes?.externalPatientId
    || String(stored.patientId || '')
    || null;

  return {
    patientId: asUuidOrNull(stored.patientId),
    navigatorId: asUuidOrNull(navigatorId),
    testCode: stored.testCode,
    status: stored.status || 'ORDERED',
    patientName: stored.patientName,
    patientCode: stored.patientCode,
    patientPhone: stored.patientPhone,
    patientEmail: stored.patientEmail,
    externalPatientRef: externalPatientRef || '',
    planId: stored.planId,
    planName: stored.plan || stored.planName,
    noOfTests: stored.noOfTests ?? stored.testsIncluded?.length ?? null,
    price: stored.price,
    currency: stored.currency || 'INR',
    fastingRequired: stored.fastingRequired,
    appointmentDate: stored.appointmentDate || null,
    appointmentTime: parseTime(stored.appointmentTime),
    appointmentEndTime: parseTime(stored.appointmentEndTime),
    appointmentTimeZone: stored.appointmentTimeZone || 'Asia/Kolkata',
    collectionAddressId: asUuidOrNull(collectionAddressId),
    partnerProvider: stored.partner?.provider || 'thyrocare',
    partnerOrderId: stored.partnerOrderId || stored.partner?.orderId,
    partnerOrderStatus: stored.partnerOrderStatus || stored.partner?.status || stored.status,
    partnerRefOrderNo: stored.partner?.refOrderNo || stored.testCode,
    razorpayPaymentId: stored.razorpayPaymentId || stored.payment?.paymentId,
    razorpayOrderId: stored.razorpayOrderId || stored.payment?.orderId,
    razorpaySignature: stored.razorpaySignature || stored.payment?.signature,
  };
}

export default function LabTestListPage() {
  const navigate = useNavigate();
  const [tests, setTests]         = useState([]);
  const [total, setTotal]         = useState(0);
  const [stats, setStats]         = useState({ total: 0, ordered: 0, completed: 0, createdToday: 0 });
  const [loading, setLoading]     = useState(true);
  const [listError, setListError] = useState('');
  const [search, setSearch]       = useState('');
  const [statusFilter, setStatus] = useState('ALL');
  const [, setTick]               = useState(0); // drives countdown re-renders

  // Re-render every 30s so countdown labels stay accurate while the page is open
  useEffect(() => {
    const id = setInterval(() => setTick(n => n + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const fetchTests = useCallback(async () => {
    setLoading(true);
    setListError('');
    try {
      const res = await labTestOrderAPI.list({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        search: search.trim() || undefined,
        page: 0,
        size: 20,
      });
      const items = res.data?.items || [];
      setTests(items);
      setTotal(res.data?.total ?? 0);
      const s = res.data?.stats;
      if (s) {
        setStats({
          total: s.total ?? 0,
          ordered: s.ordered ?? 0,
          completed: s.completed ?? 0,
          createdToday: s.createdToday ?? 0,
        });
      } else {
        setStats({
          total: items.length,
          ordered: items.filter(t => t.status === 'ORDERED').length,
          completed: items.filter(t => t.status === 'COMPLETED').length,
          createdToday: items.filter(t => {
            if (!t.createdAt) return false;
            return new Date(t.createdAt).toDateString() === new Date().toDateString();
          }).length,
        });
      }
    } catch (err) {
      setTests([]);
      setTotal(0);
      setStats({ total: 0, ordered: 0, completed: 0, createdToday: 0 });
      setListError(
        err.response?.data?.message
          || err.message
          || 'Could not load lab test orders.',
      );
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => { fetchTests(); }, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [fetchTests, search]);

  const filtered = tests;

  return (
    <AppShell breadcrumbs={BREADCRUMBS}>
      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Lab Tests</div>
          <div className="page-subtitle">Order, track, and manage patient lab tests</div>
        </div>
        <div className="page-actions">
          <button className="btn btn-primary" onClick={() => navigate('/lab-tests/new')}>
            + Create Lab Test
          </button>
        </div>
      </div>

      <div className="stats-row fade-in-up delay-1">
        <div className="stat-card">
          <div className="stat-label">Total Lab Tests</div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-change">all time</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Ordered</div>
          <div className="stat-value" style={{ color: 'var(--amber)' }}>{stats.ordered}</div>
          <div className="stat-change">awaiting collection</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Completed</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{stats.completed}</div>
          <div className="stat-change">results available</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Created Today</div>
          <div className="stat-value" style={{ color: 'var(--brand-blue)' }}>{stats.createdToday}</div>
          <div className="stat-change">new orders</div>
        </div>
      </div>

      {listError && (
        <div className="alert alert-error fade-in-up delay-1" style={{ marginBottom: 16 }}>
          ⚠️ {listError}
        </div>
      )}

      <div className="toolbar fade-in-up delay-2">
        <div className="search-input-wrap">
          <span className="search-icon">🔍</span>
          <input
            className="search-input"
            placeholder="Search by patient, plan, test code, or Thyrocare order ID…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        {['ALL', 'ORDERED', 'COLLECTED', 'COMPLETED', 'CANCELLED'].map(s => (
          <button
            key={s}
            className={`btn btn-sm ${statusFilter === s ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setStatus(s)}
          >
            {s === 'ALL' ? 'All Status' : s.charAt(0) + s.slice(1).toLowerCase()}
          </button>
        ))}
      </div>

      <div className="table-wrap fade-in-up delay-3">
        <table>
          <thead>
            <tr>
              <th>Test Code</th>
              <th>Thyrocare ID</th>
              <th>Patient</th>
              <th>Plan</th>
              <th>Tests</th>
              <th>Price</th>
              <th>Created</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9}>
                  <div className="loading-state">
                    <div className="spinner" />
                    Loading lab tests…
                  </div>
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <div className="empty-state">
                    <div className="empty-icon">🧪</div>
                    <div className="empty-title">No lab tests found</div>
                    <div className="empty-desc">
                      {search || statusFilter !== 'ALL'
                        ? 'Try adjusting your search or filters'
                        : 'Click + Create Lab Test to order your first one'}
                    </div>
                  </div>
                </td>
              </tr>
            ) : filtered.map(t => (
              <tr key={t.id}>
                <td><span className="mono">{t.testCode}</span></td>
                <td>
                  <span className="mono" title="Thyrocare partner order ID">
                    {t.partnerOrderId || t.partner?.orderId || '—'}
                  </span>
                </td>
                <td>
                  <div style={{ fontWeight: 700 }}>{t.patientName || '—'}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                    {t.patientCode || ''}{t.patientPhone ? ` · ${t.patientPhone}` : ''}
                  </div>
                </td>
                <td>{t.plan || t.planName || '—'}</td>
                <td>{t.noOfTests ?? t.testsIncluded?.length ?? '—'}</td>
                <td>
                  {t.price != null
                    ? `${t.currency === 'INR' ? '₹' : (t.currency || '')}${Number(t.price).toLocaleString('en-IN')}`
                    : '—'}
                </td>
                <td>
                  {t.createdAt
                    ? new Date(t.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '—'}
                </td>
                <td>
                  <span className={`badge ${STATUS_COLORS[t.status] || 'badge-pending'}`}>
                    {t.status || 'Ordered'}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
                    {(t.partnerOrderId || t.partner?.orderId) && (() => {
                      const minsLeft = minsUntilViewable(t.createdAt);
                      const locked   = minsLeft > 0;
                      return (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => navigate(`/lab-tests/orders/${t.partnerOrderId || t.partner.orderId}`)}
                          disabled={locked}
                          title={locked ? `Thyrocare is processing this order. Try again in ~${minsLeft} min.` : undefined}
                          style={locked ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                        >
                          {locked ? `⏳ ~${minsLeft}m` : 'View order →'}
                        </button>
                      );
                    })()}
                    {t.patientId && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => navigate(`/patients/${t.patientId}`)}
                      >
                        Patient →
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="table-footer">
          <span>
            {loading ? 'Loading…' : `Showing ${filtered.length} of ${total || tests.length} lab test${(total || tests.length) !== 1 ? 's' : ''}`}
          </span>
        </div>
      </div>
    </AppShell>
  );
}
