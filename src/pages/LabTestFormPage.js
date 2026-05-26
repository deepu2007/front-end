import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../components/Layout';
import { patientAPI, labTestAPI, addressAPI } from '../services/api';
import { openRazorpayCheckout } from '../services/razorpay';
import { buildLabTestStorageRecord, buildLabTestOrderApiPayload } from './LabTestListPage';
import { labTestOrderAPI } from '../services/api';
import { useAuth } from '../context/AuthContext';
import './LabTestFormPage.css';

// ─── Helpers ───────────────────────────────────────────────────────────────
const generateTestCode = () => `LAB-${Date.now().toString().slice(-6)}`;

const ageFromDob = (dob) => {
  if (!dob) return null;
  const d = new Date(dob);
  if (isNaN(d)) return null;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24 * 365.25));
};

const defaultCatalogGenderFromPatient = (g) => {
  const u = String(g || '').toUpperCase();
  if (u === 'FEMALE' || u === 'F') return 'FEMALE';
  if (u === 'MALE' || u === 'M') return 'MALE';
  if (u === 'OTHER' || u === 'OTHERS' || u === 'NON-BINARY' || u === 'NON_BINARY') return 'OTHERS';
  return 'MALE';
};

const formatPrice = (rate) => {
  if (!rate) return '—';
  const cur = rate.currency === 'INR' ? '₹' : (rate.currency || '');
  const sell = rate.sellingPrice ?? rate.listingPrice;
  if (sell == null) return '—';
  return `${cur}${Number(sell).toLocaleString('en-IN')}`;
};

const groupTests = (testsIncluded = []) => {
  const map = new Map();
  for (const t of testsIncluded) {
    const g = t.groupName || 'OTHER';
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(t);
  }
  return Array.from(map.entries()).map(([groupName, tests]) => ({ groupName, tests }));
};

const tomorrowISO = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Thyrocare allows booking up to 7 days ahead */
const maxBookingDateISO = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
};

const formatDisplayDate = (iso) => {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00`);
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
};

const BOOKING_STEPS = [
  { id: 1, label: 'Patient', hint: 'Who is the test for?' },
  { id: 2, label: 'Test plan', hint: 'Choose a package' },
  { id: 3, label: 'Schedule', hint: 'Address & time slot' },
  { id: 4, label: 'Pay', hint: 'Confirm & pay' },
];

function BookingStepper({ currentStep }) {
  return (
    <nav className="lab-stepper fade-in-up" aria-label="Booking progress">
      {BOOKING_STEPS.map((step, i) => {
        const done = currentStep > step.id;
        const active = currentStep === step.id;
        return (
          <div key={step.id} className={`lab-stepper-item${done ? ' is-complete' : ''}${active ? ' is-active' : ''}`}>
            <div className="lab-stepper-node" aria-current={active ? 'step' : undefined}>
              {done ? '✓' : step.id}
            </div>
            <div className="lab-stepper-text">
              <div className="lab-stepper-label">{step.label}</div>
              <div className="lab-stepper-hint">{step.hint}</div>
            </div>
            {i < BOOKING_STEPS.length - 1 && <div className="lab-stepper-line" aria-hidden />}
          </div>
        );
      })}
    </nav>
  );
}

function OrderSummary({
  selectedPatient,
  selectedSku,
  selectedSlot,
  appointmentDate,
  address,
  formatPrice,
  slotLabel,
}) {
  const checklist = [
    { label: 'Patient selected', done: !!selectedPatient },
    { label: 'Test plan chosen', done: !!selectedSku },
    { label: 'Slot confirmed', done: !!selectedSlot },
  ];

  return (
    <aside className="lab-booking-aside fade-in-up delay-2">
      <div className="lab-summary-card">
        <div className="lab-summary-header">
          <h3>Order summary</h3>
          <p>Complete each step to book a home collection</p>
        </div>
        <div className="lab-summary-body">
          <ul className="lab-summary-checklist">
            {checklist.map((c) => (
              <li key={c.label} className={c.done ? 'is-done' : ''}>
                <span>{c.done ? '✓' : '○'}</span> {c.label}
              </li>
            ))}
          </ul>

          <div className="lab-summary-row">
            <div className="lab-summary-icon">👤</div>
            <div>
              <div className="lab-summary-label">Patient</div>
              <div className={`lab-summary-value${!selectedPatient ? ' is-muted' : ''}`}>
                {selectedPatient
                  ? `${selectedPatient.firstName} ${selectedPatient.lastName}`
                  : 'Not selected'}
              </div>
              {selectedPatient && (
                <div className="lab-summary-value is-muted" style={{ fontSize: 11, marginTop: 2 }}>
                  {selectedPatient.phone || 'No phone'}
                </div>
              )}
            </div>
          </div>

          <div className="lab-summary-row">
            <div className="lab-summary-icon">🧪</div>
            <div>
              <div className="lab-summary-label">Test plan</div>
              <div className={`lab-summary-value${!selectedSku ? ' is-muted' : ''}`}>
                {selectedSku ? selectedSku.name : 'Not selected'}
              </div>
              {selectedSku && (
                <div className="lab-summary-value is-muted" style={{ fontSize: 11, marginTop: 2 }}>
                  {selectedSku.noOfTestsIncluded ?? selectedSku.testsIncluded?.length ?? 0} tests
                </div>
              )}
            </div>
          </div>

          <div className="lab-summary-row">
            <div className="lab-summary-icon">📅</div>
            <div>
              <div className="lab-summary-label">Appointment</div>
              <div className={`lab-summary-value${!selectedSlot ? ' is-muted' : ''}`}>
                {selectedSlot
                  ? `${formatDisplayDate(appointmentDate)} · ${slotLabel(selectedSlot)}`
                  : appointmentDate
                    ? formatDisplayDate(appointmentDate)
                    : 'Pick date & slot'}
              </div>
            </div>
          </div>

          {address?.pincode && (
            <div className="lab-summary-row">
              <div className="lab-summary-icon">📍</div>
              <div>
                <div className="lab-summary-label">Collection address</div>
                <div className="lab-summary-value">
                  {[address.addressLine1, address.city].filter(Boolean).join(', ')}
                </div>
                <div className="lab-summary-value is-muted" style={{ fontSize: 11, marginTop: 2 }}>
                  PIN {address.pincode}
                </div>
              </div>
            </div>
          )}
        </div>

        {selectedSku && (
          <div className="lab-summary-total">
            <div className="lab-summary-total-label">Total</div>
            <div className="lab-summary-total-amount">{formatPrice(selectedSku.rate)}</div>
          </div>
        )}

      </div>
    </aside>
  );
}

/** User-visible text from `{ errors: [{ code, message }] }` or top-level `message`. */
const formatLabTestApiErrorBody = (data) => {
  if (!data || typeof data !== 'object') return '';
  if (Array.isArray(data.errors) && data.errors.length) {
    return data.errors
      .map((e) => (e && typeof e === 'object' ? (e.message || e.code || '') : String(e)).trim())
      .filter(Boolean)
      .join(' ');
  }
  if (typeof data.message === 'string' && data.message.trim()) return data.message.trim();
  return '';
};

const formatSlotsSearchError = (err) => {
  const fromBody = formatLabTestApiErrorBody(err.response?.data);
  if (fromBody) return fromBody;
  return err?.message || 'Failed to fetch slots.';
};

/** Same shape as {@link AddressPage} — POST /patients/{id}/addresses */
const EMPTY_NEW_ADDR = {
  addressType: 'HOME',
  street: '',
  city: '',
  state: 'Karnataka',
  zipCode: '',
  country: 'India',
  landmark: '',
  isDefault: false,
};

const INDIAN_STATES = [
  'Karnataka', 'Tamil Nadu', 'Maharashtra', 'Telangana', 'Kerala',
  'Andhra Pradesh', 'Delhi', 'Gujarat', 'Rajasthan', 'Other',
];

/** Map saved patient address record → Thyrocare / lab order address shape */
const mapPatientRecordToLabAddress = (addr) => {
  if (!addr) {
    return {
      houseNo: '', street: '', addressLine1: '', addressLine2: '',
      landmark: '', city: '', state: 'Karnataka', country: 'India', pincode: '',
    };
  }
  return {
    houseNo: '',
    street:       addr.street || '',
    addressLine1: addr.addressLine1 || addr.street || '',
    addressLine2: addr.addressLine2 || addr.area || '',
    landmark:     addr.landmark || '',
    city:         addr.city || '',
    state:        addr.state || 'Karnataka',
    country:      addr.country || 'India',
    pincode:      String(addr.zipCode ?? addr.pincode ?? ''),
  };
};

/** Map AddressPage-style form → lab order address (used for slots + order payload) */
const newAddrFormToLabAddress = (form) => ({
  houseNo: '',
  street:       form.street || '',
  addressLine1: form.street || '',
  addressLine2: '',
  landmark:     form.landmark || '',
  city:         form.city || '',
  state:        form.state || 'Karnataka',
  country:      form.country || 'India',
  pincode:      String(form.zipCode || ''),
});

// Try a few likely shapes for the slots/search response since the controller
// returns raw JsonNode passthrough from the partner.
const extractSlots = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  return (
    data.slotsList || data.slots || data.timeSlots ||
    data.availableSlots || data.data?.slots || data.data?.slotsList || []
  );
};

const slotLabel = (s) => {
  if (!s) return '';
  const start = s.startTime || s.slotTime || s.time || s.from || '';
  const end   = s.endTime   || s.toTime   || s.to   || '';
  return end ? `${start} – ${end}` : start;
};

const slotStart = (s) => s?.startTime || s?.slotTime || s?.time || s?.from || '';
const slotIsAvailable = (s) =>
  s?.available !== false && s?.isAvailable !== false && s?.isBlocked !== true;

// ─── Page ──────────────────────────────────────────────────────────────────
export default function LabTestFormPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Patient search
  const [patientQuery,    setPatientQuery]    = useState('');
  const [patientResults,  setPatientResults]  = useState([]);
  const [selectedPatient, setSelectedPatient] = useState(null);
  const [searchLoading,   setSearchLoading]   = useState(false);
  const [showDropdown,    setShowDropdown]    = useState(false);
  const searchRef = useRef(null);

  // Catalog / Plans
  const [skuList,        setSkuList]        = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError,   setCatalogError]   = useState('');
  const [page,           setPage]           = useState(1);
  const [isLastPage,     setIsLastPage]     = useState(true);
  const [priceMin,       setPriceMin]       = useState(0);
  const [priceMax,       setPriceMax]       = useState(10000);
  const [expandedSku,    setExpandedSku]    = useState(null);
  const [selectedSku,    setSelectedSku]    = useState(null);

  // Address & Slot (lab order shape mirrors Thyrocare CreateOrderRequest.address)
  const [address, setAddress] = useState(() => mapPatientRecordToLabAddress(null));
  const [patientAddresses, setPatientAddresses] = useState([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  /** 'saved' = pick from patient profile; 'new' = AddressPage-style form for this order only */
  const [addressMode, setAddressMode] = useState('saved');
  const [selectedSavedAddressId, setSelectedSavedAddressId] = useState(null);
  const [newAddrForm, setNewAddrForm] = useState(() => ({ ...EMPTY_NEW_ADDR }));
  const [savingPatientAddress, setSavingPatientAddress] = useState(false);
  const [addressFormMessage, setAddressFormMessage] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(tomorrowISO());
  const [slots,         setSlots]         = useState([]);
  const [slotsLoading,  setSlotsLoading]  = useState(false);
  const [slotsError,    setSlotsError]    = useState('');
  const [selectedSlot,  setSelectedSlot]  = useState(null);

  /** Cleared when plan is cleared; avoids duplicate auto slot-search for the same (plan + gender). */
  const lastAutoSlotKeyRef = useRef('');

  const [error,            setError]            = useState('');

  // ── Post-payment phase state ──────────────────────────────────────────────
  /** 'idle' | 'paying' | 'saving' | 'retry' | 'refund' */
  const [orderPhase,       setOrderPhase]       = useState('idle');
  /** Number of failed POST /lab-test-orders attempts (0 = none yet). */
  const [orderAttempt,     setOrderAttempt]     = useState(0);
  /** Razorpay response — stored after payment so the refund handler can use it. */
  const [savedRzp,         setSavedRzp]         = useState(null);
  /** Request body preserved for manual retries (ref = synchronous, no batching). */
  const savedApiBodyRef   = useRef(null);
  const savedPartnerIdRef = useRef(null);
  /** True while a refund API call is in flight. */
  const [refundRequesting, setRefundRequesting] = useState(false);
  /** Populated only when refund API call fails (success navigates away). */
  const [refundResult,     setRefundResult]     = useState(null);

  // ── Patient search ───────────────────────────────────────────────────────
  const searchPatients = useCallback(async (q) => {
    if (q.length < 2) { setPatientResults([]); setShowDropdown(false); return; }
    setSearchLoading(true);
    try {
      const res = await patientAPI.list({ search: q, size: 8 });
      const list = Array.isArray(res.data)
        ? res.data
        : (res.data?.patients || res.data?.content || []);
      setPatientResults(list);
      setShowDropdown(true);
    } catch {
      setPatientResults([]);
    } finally {
      setSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => searchPatients(patientQuery), 300);
    return () => clearTimeout(t);
  }, [patientQuery, searchPatients]);

  useEffect(() => {
    const handler = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setShowDropdown(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // ── On patient change → reset downstream + load addresses (same API as Address page) ─
  useEffect(() => {
    if (!selectedPatient) {
      setPatientAddresses([]);
      setSelectedSavedAddressId(null);
      setAddressMode('saved');
      setNewAddrForm({ ...EMPTY_NEW_ADDR });
      setAddress(mapPatientRecordToLabAddress(null));
      setAddressFormMessage('');
      setSkuList([]); setSelectedSku(null); setExpandedSku(null);
      setSlots([]); setSelectedSlot(null);
      return;
    }
    setSelectedSku(null); setExpandedSku(null);
    setSlots([]); setSelectedSlot(null);
    setAddressFormMessage('');

    setAddressesLoading(true);
    addressAPI.listByPatient(selectedPatient.id)
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : (r.data?.content || []);
        setPatientAddresses(list);
        if (list.length > 0) {
          setAddressMode('saved');
          const pick = list.find((a) => a.isDefault) || list[0];
          setSelectedSavedAddressId(pick.id);
          setAddress(mapPatientRecordToLabAddress(pick));
          setNewAddrForm({ ...EMPTY_NEW_ADDR });
        } else {
          setAddressMode('new');
          setSelectedSavedAddressId(null);
          const blank = { ...EMPTY_NEW_ADDR };
          setNewAddrForm(blank);
          setAddress(newAddrFormToLabAddress(blank));
        }
      })
      .catch(() => {
        setPatientAddresses([]);
        setAddressMode('new');
        setSelectedSavedAddressId(null);
        const blank = { ...EMPTY_NEW_ADDR };
        setNewAddrForm(blank);
        setAddress(newAddrFormToLabAddress(blank));
      })
      .finally(() => setAddressesLoading(false));
  }, [selectedPatient]);

  // ── Catalog fetch ─────────────────────────────────────────────────────────
  const fetchCatalog = useCallback(async (targetPage, append) => {
    if (!selectedPatient) return;
    setCatalogLoading(true);
    setCatalogError('');
    try {
      const gender = defaultCatalogGenderFromPatient(selectedPatient.gender);
      const res = await labTestAPI.catalogList({
        minPrice: Number(priceMin) || 0,
        maxPrice: Number(priceMax) || 10000,
        gender,
        page:     targetPage,
        pageSize: 3,
      });
      const data = res.data || {};
      const incoming = Array.isArray(data.skuList) ? data.skuList : [];
      setSkuList(prev => append ? [...prev, ...incoming] : incoming);
      setIsLastPage(Boolean(data.isLastPage));
      setPage(targetPage);
    } catch (err) {
      setCatalogError(
        formatLabTestApiErrorBody(err.response?.data) ||
        err.response?.data?.message ||
        'Failed to load lab test plans from catalog.'
      );
      if (!append) setSkuList([]);
    } finally {
      setCatalogLoading(false);
    }
  }, [selectedPatient, priceMin, priceMax]);

  useEffect(() => {
    if (selectedPatient) fetchCatalog(1, false);
  }, [selectedPatient, fetchCatalog]);

  // ── Slot search ────────────────────────────────────────────────────────
  const handleSearchSlots = useCallback(async () => {
    if (!selectedSku) { setSlotsError('Select a plan first.'); return; }
    if (!selectedPatient) { setSlotsError('Select a patient first.'); return; }
    if (!appointmentDate) { setSlotsError('Pick an appointment date.'); return; }
    if (!address.pincode) { setSlotsError('Enter a pincode.'); return; }
    setSlotsLoading(true);
    setSlotsError('');
    setSelectedSlot(null);
    try {
      const age = ageFromDob(selectedPatient.dateOfBirth) ?? 30;
      const gender = defaultCatalogGenderFromPatient(selectedPatient.gender);
      const payload = {
        appointmentDate,
        pincode: Number(address.pincode),
        patients: [{
          name:   `${selectedPatient.firstName || ''} ${selectedPatient.lastName || ''}`.trim(),
          gender,
          age:    String(age),
          ageType: 'YEAR',
          items:  [{
            id:   selectedSku.id,
            type: selectedSku.type || 'SSKU',
            name: selectedSku.name,
          }],
        }],
      };
      const res = await labTestAPI.slotsSearch(payload);
      const apiErr = formatLabTestApiErrorBody(res.data);
      if (apiErr) {
        setSlotsError(apiErr);
        setSlots([]);
      } else {
        setSlots(extractSlots(res.data));
      }
    } catch (err) {
      setSlotsError(formatSlotsSearchError(err));
      setSlots([]);
    } finally {
      setSlotsLoading(false);
    }
  }, [selectedSku, selectedPatient, appointmentDate, address.pincode]);

  // Auto-search slots once per (plan + mapped patient gender) when date + pincode are valid
  useEffect(() => {
    if (!selectedSku?.id) {
      lastAutoSlotKeyRef.current = '';
      return;
    }
    if (!selectedPatient || !appointmentDate || !address.pincode) return;
    const gender = defaultCatalogGenderFromPatient(selectedPatient.gender);
    const key = `${selectedSku.id}|${gender}`;
    if (lastAutoSlotKeyRef.current === key) return;
    lastAutoSlotKeyRef.current = key;
    void handleSearchSlots();
  }, [selectedSku, selectedPatient, appointmentDate, address.pincode, handleSearchSlots]);

  // ── Build CreateOrderRequest payload (kept in state so user can preview) ─
  const buildOrderPayload = () => {
    if (!selectedPatient || !selectedSku || !selectedSlot) return null;
    const age = ageFromDob(selectedPatient.dateOfBirth) ?? 30;
    const fullName = `${selectedPatient.firstName || ''} ${selectedPatient.lastName || ''}`.trim();
    const start = slotStart(selectedSlot);

    return {
      address: {
        houseNo:      address.houseNo      || '',
        street:       address.street       || '',
        addressLine1: address.addressLine1 || '',
        addressLine2: address.addressLine2 || '',
        landmark:     address.landmark     || '',
        city:         address.city         || '',
        state:        address.state        || '',
        country:      address.country      || 'India',
        pincode:      Number(address.pincode) || 0,
      },
      email:         selectedPatient.email || '',
      contactNumber: '+91-'+ (selectedPatient.phone.replace(/^\+91/, '') || ''),
      appointment: {
        date:      appointmentDate,
        startTime: start,
        timeZone:  'Asia/Kolkata',
      },
      origin: {
        platform:   'WEB',
        appId:      'previu',
        portalType: 'NAVIGATOR',
        enteredBy:  'navigator',
        source:     'previu-portal',
      },
      referredBy: { doctorId: '', doctorName: '' },
      paymentDetails: { payType: 'POSTPAID' },
      attributes: {
        remarks:                  '',
        phleboNotes:              '',
        campId:                   '',
        isReportHardCopyRequired: false,
        refOrderNo:               generateTestCode(),
        collectionType:           'HOME_COLLECTION',
        alertMessage:             [],
      },
      config: {
        communication: {
          shareReport:  true,
          shareReceipt: true,
          shareModes:   { whatsapp: true, email: true },
        },
      },
      patients: [{
        name:    fullName,
        gender:  defaultCatalogGenderFromPatient(selectedPatient.gender),
        age:     age,
        ageType: 'YEAR',
        contactNumber: '+91-'+ (selectedPatient.phone.replace(/^\+91/, '') || ''),
        email:         selectedPatient.email || '',
        attributes: {
          ulcUniqueCode:     '',
          patientAddress:    [address.addressLine1, address.city, address.state, address.pincode].filter(Boolean).join(', '),
          externalPatientId: String(selectedPatient.id || ''),
        },
        items: [{
          id:   selectedSku.id,
          type: selectedSku.type || 'SSKU',
          name: selectedSku.name,
          origin: { enteredBy: 'navigator', platform: 'WEB' },
        }],
        documents: [],
      }],
      price: {
        discounts: [],
        // Thyrocare requires type FLAT | PERCENTAGE; use zero pass-on when none applies
        incentivePasson: { type: 'FLAT', value: '0' },
      },
      orderOptions: { isPdpcOrder: true },
    };
  };

  const priceInPaise = () => {
    const v = selectedSku?.rate?.sellingPrice ?? selectedSku?.rate?.listingPrice;
    return Math.max(100, Math.round(Number(v || 0) * 100));
  };

  // ── Save order to backend (single attempt — no Razorpay involved) ─────────
  const runOrderSave = async (apiBody, failsSoFar) => {
    setOrderPhase('saving');
    setError('');
    try {
      await labTestOrderAPI.create(apiBody);
      navigate('/lab-tests');
    } catch {
      const newFailCount = failsSoFar + 1;
      setOrderAttempt(newFailCount);
      if (newFailCount >= 3) {
        setOrderPhase('refund');
        setError(
          'Order could not be saved after 3 attempts. Your payment was received — ' +
          'please use the Refund button below.'
        );
      } else {
        setOrderPhase('retry');
        setError(
          `Order save failed (attempt ${newFailCount}/3). ` +
          `${3 - newFailCount} retry attempt${3 - newFailCount === 1 ? '' : 's'} remaining.`
        );
      }
    }
  };

  // ── Razorpay → Thyrocare → first save attempt ────────────────────────────
  const handleProceedToPayment = async () => {
    setError('');
    setOrderPhase('idle');
    setOrderAttempt(0);
    setRefundResult(null);
    setSavedRzp(null);
    savedApiBodyRef.current  = null;
    savedPartnerIdRef.current = null;

    const payload = buildOrderPayload();
    if (!payload) { setError('Please complete patient, plan, and slot.'); return; }

    setOrderPhase('paying');

    // ── Step 1: Razorpay checkout ──────────────────────────────────────────
    let rzpResp;
    try {
      rzpResp = await openRazorpayCheckout({
        amount:      priceInPaise(),
        currency:    selectedSku?.rate?.currency || 'INR',
        name:        'Previu Health',
        description: selectedSku?.name || 'Lab Test',
        prefill: {
          name:    `${selectedPatient.firstName || ''} ${selectedPatient.lastName || ''}`.trim(),
          email:   selectedPatient.email || '',
          contact: selectedPatient.phone || '',
        },
        notes: {
          patientId: String(selectedPatient.id || ''),
          planId:    selectedSku.id,
          planName:  selectedSku.name,
          slotDate:  appointmentDate,
          slotStart: slotStart(selectedSlot),
        },
        themeColor: '#1a7a3a',
      });
    } catch (err) {
      setError(err.message || 'Payment failed.');
      setOrderPhase('idle');
      return;
    }

    if (!rzpResp) {
      setOrderPhase('idle');
      return;
    }

    setSavedRzp(rzpResp);

    // ── Step 2: Lab-partner order (Thyrocare) — best-effort, failure still saves Previu record ─
    let partnerOrderId = null;
    let apiBody = null;

    try {
      const orderRes = await labTestAPI.createOrder(payload);
      const partnerBody = orderRes.data || {};
      partnerOrderId = partnerBody.orderId || partnerBody.order_id || null;

      const stored = buildLabTestStorageRecord({
        createOrderPayload: payload,
        partnerResponse:    partnerBody,
        razorpay:           rzpResp,
        patient:            selectedPatient,
        sku:                selectedSku,
        slot:               selectedSlot,
        appointmentDate,
      });

      apiBody = buildLabTestOrderApiPayload(stored, {
        collectionAddressId: selectedSavedAddressId,
        navigatorId:         user?.id,
      });
    } catch (err) {
      // Thyrocare failed — still attempt to save the Previu order without a partner order ID
      const msg = formatLabTestApiErrorBody(err.response?.data) || err.message || 'Lab-partner order creation failed.';
      setError('Payment received — ' + msg + ' Saving order record...');

      const stored = buildLabTestStorageRecord({
        createOrderPayload: payload,
        partnerResponse:    {},
        razorpay:           rzpResp,
        patient:            selectedPatient,
        sku:                selectedSku,
        slot:               selectedSlot,
        appointmentDate,
      });

      apiBody = buildLabTestOrderApiPayload(stored, {
        collectionAddressId: selectedSavedAddressId,
        navigatorId:         user?.id,
      });
    }

    if (!apiBody?.patientId) {
      setError('Patient ID is missing or invalid. Cannot save lab test order.');
      setOrderPhase('idle');
      return;
    }

    // Store for manual retries (refs update synchronously — no React batching)
    savedApiBodyRef.current  = apiBody;
    savedPartnerIdRef.current = partnerOrderId;

    // ── Step 3: First save attempt ────────────────────────────────────────
    await runOrderSave(apiBody, 0);
  };

  // ── Manual retry — calls POST /api/lab-test-orders only (no Razorpay) ──────
  const handleRetry = () => {
    if (savedApiBodyRef.current) {
      runOrderSave(savedApiBodyRef.current, orderAttempt);
    }
  };

  // ── Refund handler ────────────────────────────────────────────────────────
  const handleRequestRefund = async () => {
    setRefundRequesting(true);
    setRefundResult(null);
    try {
      await labTestOrderAPI.refundRequest({
        patientId:         selectedPatient?.id,
        razorpayPaymentId: savedRzp?.razorpay_payment_id,
        razorpayOrderId:   savedRzp?.razorpay_order_id,
        razorpaySignature: savedRzp?.razorpay_signature,
        amount:            selectedSku?.rate?.sellingPrice ?? selectedSku?.rate?.listingPrice,
        currency:          selectedSku?.rate?.currency || 'INR',
        planId:            selectedSku?.id,
        planName:          selectedSku?.name,
        noOfTests:         selectedSku?.noOfTestsIncluded ?? selectedSku?.testsIncluded?.length,
        patientName:       `${selectedPatient?.firstName || ''} ${selectedPatient?.lastName || ''}`.trim(),
        patientPhone:      selectedPatient?.phone,
        patientEmail:      selectedPatient?.email,
        reason:            'Order creation failed after retries',
      });
      navigate('/lab-tests');
    } catch (err) {
      setRefundResult({
        success: false,
        message:
          formatLabTestApiErrorBody(err.response?.data) ||
          err.message ||
          'Failed to submit refund request. Please contact support directly.',
      });
      setRefundRequesting(false);
    }
  };

  // ── UI ─────────────────────────────────────────────────────────────────
  const breadcrumbs = [
    { label: 'Lab Tests', to: '/lab-tests' },
    { label: 'Create Lab Test' },
  ];

  const handleLoadMore = () => {
    if (isLastPage || catalogLoading) return;
    fetchCatalog(page + 1, true);
  };

  const clearSlotsAfterAddressChange = () => {
    setSelectedSlot(null);
    lastAutoSlotKeyRef.current = '';
  };

  const selectSavedAddress = (addr) => {
    if (!addr) return;
    setSelectedSavedAddressId(addr.id);
    setAddress(mapPatientRecordToLabAddress(addr));
    clearSlotsAfterAddressChange();
  };

  const switchToSavedAddresses = () => {
    if (!patientAddresses.length) return;
    setAddressMode('saved');
    const pick = patientAddresses.find((a) => a.id === selectedSavedAddressId)
      || patientAddresses.find((a) => a.isDefault)
      || patientAddresses[0];
    selectSavedAddress(pick);
  };

  const switchToNewAddressForm = () => {
    setAddressMode('new');
    setSelectedSavedAddressId(null);
    const blank = { ...EMPTY_NEW_ADDR };
    setNewAddrForm(blank);
    setAddress(newAddrFormToLabAddress(blank));
    clearSlotsAfterAddressChange();
  };

  const setNewAddr = (k) => (e) => {
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setNewAddrForm((f) => {
      const next = { ...f, [k]: value };
      setAddress(newAddrFormToLabAddress(next));
      return next;
    });
    clearSlotsAfterAddressChange();
  };

  const handleSaveNewAddressToPatient = async () => {
    if (!selectedPatient) return;
    const f = newAddrForm;
    if (!f.street?.trim() || !f.city?.trim() || !String(f.zipCode || '').trim()) {
      setAddressFormMessage('Street, city, and PIN code are required to save.');
      return;
    }
    setSavingPatientAddress(true);
    setAddressFormMessage('');
    try {
      await addressAPI.create(selectedPatient.id, f);
      const r = await addressAPI.listByPatient(selectedPatient.id);
      const list = Array.isArray(r.data) ? r.data : (r.data?.content || []);
      setPatientAddresses(list);
      setAddressMode('saved');
      const pick = list.find((a) => a.isDefault) || list[list.length - 1];
      if (pick) selectSavedAddress(pick);
      setAddressFormMessage('Address saved to patient profile.');
    } catch (err) {
      setAddressFormMessage(
        err.response?.data?.message
          || (err.response?.data?.errors ? JSON.stringify(err.response.data.errors) : '')
          || 'Failed to save address.',
      );
    } finally {
      setSavingPatientAddress(false);
    }
  };

  const currentStep = !selectedPatient ? 1 : !selectedSku ? 2 : !selectedSlot ? 3 : 4;
  return (
    <AppShell breadcrumbs={breadcrumbs}>
      <div className="lab-booking">
      <span className="back-link fade-in-up" onClick={() => navigate('/lab-tests')}>
        ← Back to Lab Tests
      </span>

      <div className="page-header fade-in-up">
        <div>
          <div className="page-title">Create Lab Test</div>
          <div className="page-subtitle">
            {!selectedPatient ? 'Search and select a patient to view available plans'
              : !selectedSku ? 'Choose a lab test plan from the catalog'
              : !selectedSlot ? 'Pick an appointment slot at the patient location'
              : 'Review and proceed to payment'}
          </div>
        </div>
      </div>

      {error && <div className="alert alert-error fade-in-up">⚠️ {error}</div>}

      {/* ── Saving spinner (first attempt or manual retry in flight) ──── */}
      {orderPhase === 'saving' && (
        <div className="alert fade-in-up" style={{
          background: 'var(--blue-bg, #e8f4fd)',
          border: '1.5px solid var(--brand-blue, #1a7a9a)',
          color: 'var(--brand-blue, #1a7a9a)',
          display: 'flex', alignItems: 'center', gap: 12,
        }}>
          <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2, borderColor: 'var(--brand-blue, #1a7a9a)', borderTopColor: 'transparent' }} />
          {orderAttempt === 0 ? 'Payment successful! Saving your order…' : `Retrying… (attempt ${orderAttempt + 1}/3)`}
        </div>
      )}

      {/* ── Refund section — shown after all 3 retries fail ── */}
      {orderPhase === 'refund' && (
        <div className="fade-in-up" style={{
          background: 'var(--bg-surface)',
          border: '2px solid #e74c3c',
          borderRadius: 'var(--radius-md)',
          padding: '20px 24px',
          marginBottom: 16,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <span style={{ fontSize: 22 }}>💳</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                Payment received — order save failed
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
                {savedRzp?.razorpay_payment_id
                  ? `Razorpay Payment ID: ${savedRzp.razorpay_payment_id}`
                  : 'Your payment was captured by Razorpay.'}
              </div>
            </div>
          </div>

          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16, lineHeight: 1.6 }}>
            All save attempts failed. Click <strong>Request Refund</strong> to initiate a refund —
            you will be redirected once the request is submitted.
            <br />
            <strong style={{ color: '#c0392b' }}>Do not navigate away before clicking the button below.</strong>
          </p>
          {refundResult && (
            <div className="alert alert-error" style={{ marginBottom: 12 }}>
              ⚠️ {refundResult.message}
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleRequestRefund}
            disabled={refundRequesting}
            style={{ background: '#e74c3c', borderColor: '#e74c3c', minWidth: 160 }}
          >
            {refundRequesting
              ? <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div className="spinner" style={{ width: 14, height: 14, borderWidth: 2 }} />
                  Requesting…
                </span>
              : '↩ Request Refund'}
          </button>
        </div>
      )}

      <BookingStepper currentStep={currentStep} />

      <form onSubmit={(e) => { e.preventDefault(); handleProceedToPayment(); }}>
        <div className="lab-booking-layout">
        <div className="lab-booking-main">
        {/* ── Step 1 — Patient ─────────────────────────────────────────── */}
        <div
          className="form-section fade-in-up delay-1"
          style={{
            overflow: 'visible',
            position: 'relative',
            zIndex: showDropdown ? 50 : 'auto',
          }}
        >
          <div className="form-section-title">
            <span className={`lab-step-badge${currentStep > 1 ? ' is-done' : ''}`}>1</span>
            Select patient
          </div>
          <div className="form-section-subtitle">
            Search by name or phone to find who this home collection is for.
          </div>

          {selectedPatient ? (
            <div className="lab-patient-card">
              <div className="lab-patient-avatar">
                {selectedPatient.firstName?.[0]}{selectedPatient.lastName?.[0]}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
                  {selectedPatient.firstName} {selectedPatient.lastName}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                  <span className="mono">
                    {selectedPatient.patientCode || `PRV-${String(selectedPatient.id).padStart(5, '0')}`}
                  </span>
                  {selectedPatient.gender && ` · ${selectedPatient.gender}`}
                  {ageFromDob(selectedPatient.dateOfBirth) != null && ` · ${ageFromDob(selectedPatient.dateOfBirth)} yrs`}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  {selectedPatient.phone && `📞 ${selectedPatient.phone}`}
                  {selectedPatient.email && ` · ✉️ ${selectedPatient.email}`}
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm"
                onClick={() => { setSelectedPatient(null); setPatientQuery(''); }}>
                ✕ Change
              </button>
            </div>
          ) : (
            <div ref={searchRef} style={{ position: 'relative' }}>
              <label className="form-label">Patient <span className="required">*</span></label>
              <div className="search-input-wrap" style={{ maxWidth: '100%' }}>
                <span className="search-icon">🔍</span>
                <input
                  className="search-input"
                  style={{ maxWidth: '100%', paddingRight: searchLoading ? 36 : 12 }}
                  placeholder="Search patient by name or phone…"
                  value={patientQuery}
                  onChange={e => { setPatientQuery(e.target.value); setError(''); }}
                  autoFocus
                />
                {searchLoading && (
                  <div style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }}>
                    <div className="spinner" style={{ width: 16, height: 16, borderWidth: 2 }} />
                  </div>
                )}
              </div>
              {showDropdown && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, right: 0,
                  background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)',
                  border: '1.5px solid var(--border)', boxShadow: 'var(--shadow-lg)',
                  zIndex: 9999, maxHeight: 300, overflowY: 'auto', marginTop: 4,
                }}>
                  {patientResults.length === 0 ? (
                    <div style={{ padding: '16px', fontSize: 13, color: 'var(--text-muted)', textAlign: 'center' }}>
                      No patients found for "{patientQuery}"
                    </div>
                  ) : patientResults.map(p => (
                    <div key={p.id}
                      onClick={() => { setSelectedPatient(p); setShowDropdown(false); setPatientQuery(''); }}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 12,
                        padding: '11px 16px', cursor: 'pointer',
                        borderBottom: '1px solid var(--bg-subtle)',
                      }}
                      onMouseEnter={e => e.currentTarget.style.background = 'var(--bg-hover)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >
                      <div style={{
                        width: 36, height: 36, borderRadius: '50%',
                        background: 'var(--blue-bg)', display: 'flex',
                        alignItems: 'center', justifyContent: 'center',
                        fontSize: 13, fontWeight: 700, color: 'var(--brand-blue)', flexShrink: 0,
                      }}>
                        {p.firstName?.[0]}{p.lastName?.[0]}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{p.firstName} {p.lastName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>
                          {p.patientCode || `PRV-${String(p.id).padStart(5, '0')}`}
                          {p.phone && ` · ${p.phone}`}
                        </div>
                      </div>
                      <span className={`badge badge-${p.status === 'ACTIVE' ? 'active' : 'pending'}`}
                        style={{ fontSize: 10 }}>
                        {p.status || 'Active'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {patientQuery.length > 0 && patientQuery.length < 2 && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6, paddingLeft: 4 }}>
                  Type at least 2 characters to search
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── Step 2 — Plan Catalog ───────────────────────────────────── */}
        {selectedPatient && (
          <div className="form-section fade-in-up delay-2">
            <div className="form-section-title">
              <span className={`lab-step-badge${currentStep > 2 ? ' is-done' : ''}`}>2</span>
              Choose a test plan
            </div>
            <div className="form-section-subtitle">
              Tap a plan to select it. Home collection plans show a house badge.
            </div>

            {/*
            <div className="form-grid" style={{ marginBottom: 16 }}>
              <div className="form-group">
                <label className="form-label">Min Price (₹)</label>
                <input className="form-input" type="number" min={0}
                  value={priceMin} onChange={e => setPriceMin(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Max Price (₹)</label>
                <input className="form-input" type="number" min={0}
                  value={priceMax} onChange={e => setPriceMax(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Gender (from patient)</label>
                <input
                  className="form-input readonly"
                  readOnly
                  value={defaultCatalogGenderFromPatient(selectedPatient.gender)}
                  title="Mapped from the selected patient record for partner APIs (MALE / FEMALE / OTHERS)"
                />
                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
                  Record: {selectedPatient.gender || '—'} · used for catalog, slots, and order (not editable here).
                </div>
              </div>
              <div className="form-group" style={{ display: 'flex', alignItems: 'flex-end' }}>
                <button type="button" className="btn btn-secondary"
                  onClick={handleFilterApply} disabled={catalogLoading}>
                  {catalogLoading ? 'Loading…' : '🔄 Apply Filters'}
                </button>
              </div>
            </div>
            */}

            {catalogError && (
              <div className="alert alert-error" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ flex: 1 }}>⚠️ {catalogError}</span>
                {!catalogLoading && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => fetchCatalog(1, false)}>
                    ↺ Retry
                  </button>
                )}
              </div>
            )}

            {catalogLoading && skuList.length === 0 ? (
              <div className="loading-state" style={{ padding: '40px 0' }}>
                <div className="spinner" />Loading plans…
              </div>
            ) : skuList.length === 0 ? (
              <div className="empty-state" style={{ padding: '40px 0' }}>
                <div className="empty-icon">🧪</div>
                <div className="empty-title">No plans found</div>
                <div className="empty-desc">No packages match for this patient. Try again later or contact support.</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {skuList.map(sku => {
                  const isSelected = selectedSku?.id === sku.id;
                  const isExpanded = expandedSku === sku.id;
                  const groups = groupTests(sku.testsIncluded);
                  return (
                    <div
                      key={sku.id}
                      role="button"
                      tabIndex={0}
                      className={`lab-plan-card${isSelected ? ' is-selected' : ''}`}
                      onClick={() => setSelectedSku(isSelected ? null : sku)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedSku(isSelected ? null : sku);
                        }
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>{sku.name}</div>
                            {sku.flags?.isFastingRequired && (
                              <span className="badge badge-pending" style={{ fontSize: 10 }}>🍽 Fasting Required</span>
                            )}
                            {sku.flags?.isHomeCollectible && (
                              <span className="badge badge-confirmed" style={{ fontSize: 10 }}>🏠 Home Collection</span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                            {sku.noOfTestsIncluded ?? sku.testsIncluded?.length ?? 0} tests included
                            {' · '}<span className="mono">{sku.id}</span>
                            {sku.type ? ` · ${sku.type}` : ''}
                          </div>
                        </div>
                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                          <div className="lab-plan-price">{formatPrice(sku.rate)}</div>
                          {sku.rate?.discountPercentage && Number(sku.rate.discountPercentage) > 0 && (
                            <div style={{ fontSize: 11, color: 'var(--green)' }}>{sku.rate.discountPercentage}% off</div>
                          )}
                        </div>
                      </div>

                      <div className="lab-plan-actions">
                        <span className={`badge ${isSelected ? 'badge-active' : 'badge-pending'}`}>
                          {isSelected ? '✓ Selected' : 'Tap card to select'}
                        </span>
                        <button type="button" className="btn btn-ghost btn-sm"
                          onClick={(e) => { e.stopPropagation(); setExpandedSku(isExpanded ? null : sku.id); }}>
                          {isExpanded ? '▲ Hide tests' : `▼ View ${sku.testsIncluded?.length || 0} tests`}
                        </button>
                      </div>

                      {isExpanded && (
                        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px dashed var(--border)' }}>
                          {groups.length === 0 ? (
                            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>No test details available.</div>
                          ) : (
                            <div style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                              gap: 12,
                            }}>
                              {groups.map(g => (
                                <div key={g.groupName} style={{
                                  background: 'var(--bg-subtle, #fafafa)',
                                  border: '1px solid var(--border)',
                                  borderRadius: 'var(--radius-sm, 6px)',
                                  padding: '10px 12px',
                                }}>
                                  <div style={{
                                    fontSize: 11, fontWeight: 700, color: 'var(--brand-blue)',
                                    textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 8,
                                  }}>
                                    {g.groupName} <span style={{ color: 'var(--text-muted)' }}>({g.tests.length})</span>
                                  </div>
                                  <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                                    {g.tests.map(t => (
                                      <li key={`${g.groupName}-${t.code}-${t.name}`}
                                        style={{ fontSize: 12, padding: '3px 0', display: 'flex', gap: 6 }}>
                                        <span style={{ color: 'var(--green)' }}>•</span>
                                        <span style={{ flex: 1 }}>{t.name}</span>
                                        <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                          {t.code}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {!isLastPage && (
                  <button type="button" className="btn btn-ghost"
                    onClick={handleLoadMore} disabled={catalogLoading}
                    style={{ alignSelf: 'center', marginTop: 4 }}>
                    {catalogLoading ? 'Loading…' : '↓ Load more plans'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Step 3 — Address, Date, Slots ───────────────────────────── */}
        {selectedPatient && selectedSku && (
          <div className="form-section fade-in-up delay-3">
            <div className="form-section-title">
              <span className={`lab-step-badge${currentStep > 3 ? ' is-done' : ''}`}>3</span>
              Collection address &amp; time slot
            </div>
            <div className="form-section-subtitle">
              Where should the phlebotomist visit, and when should the sample be collected?
            </div>
            <div className="lab-hint-banner">
              <span aria-hidden>💡</span>
              <span>
                <strong>Booking window:</strong> Appointments can be scheduled from tomorrow up to 7 days ahead.
                Slots load automatically when you pick a date and have a valid PIN code.
              </span>
            </div>

            {addressesLoading ? (
              <div className="loading-state" style={{ padding: '28px 0' }}>
                <div className="spinner" />
                Loading patient addresses…
              </div>
            ) : (
              <>
                <div style={{
                  display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10,
                  marginBottom: 16, fontSize: 13, color: 'var(--text-muted)',
                }}>
                  <span>Prefilled from the patient profile (same data as Add Address).</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => navigate(`/patients/${selectedPatient.id}/addresses`)}
                  >
                    Open Address Management →
                  </button>
                </div>

                {patientAddresses.length > 0 && (
                  <div className="lab-segment" role="tablist" aria-label="Address source">
                    <button
                      type="button"
                      className={addressMode === 'saved' ? 'is-active' : ''}
                      onClick={switchToSavedAddresses}
                    >
                      Saved addresses
                    </button>
                    <button
                      type="button"
                      className={addressMode === 'new' ? 'is-active' : ''}
                      onClick={switchToNewAddressForm}
                    >
                      New address
                    </button>
                  </div>
                )}

                {addressMode === 'saved' && patientAddresses.length > 0 && (
                  <div
                    style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14, marginBottom: 22 }}
                  >
                    {patientAddresses.map((addr) => (
                      <div
                        key={addr.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => selectSavedAddress(addr)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') selectSavedAddress(addr); }}
                        className={`address-card${addr.isDefault ? ' primary' : ''}${selectedSavedAddressId === addr.id ? ' is-selected' : ''}`}
                        style={{ cursor: 'pointer', position: 'relative' }}
                      >
                        {addr.isDefault && (
                          <div style={{ position: 'absolute', top: 14, right: 14 }}>
                            <span className="badge badge-confirmed">Default</span>
                          </div>
                        )}
                        <div style={{
                          fontSize: 12, fontWeight: 700, color: 'var(--text-muted)',
                          textTransform: 'uppercase', letterSpacing: '0.6px', marginBottom: 10,
                        }}>
                          🏠 {addr.addressType || 'HOME'}
                        </div>
                        <div style={{ fontSize: 14, lineHeight: 1.75, color: 'var(--text-primary)' }}>
                          <strong>{addr.street || addr.addressLine1}</strong>
                          {(addr.area || addr.addressLine2) && (
                            <><br />{addr.area || addr.addressLine2}</>
                          )}
                          <br />
                          {addr.city}, {addr.state} – {addr.zipCode}
                          <br />
                          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>{addr.country}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(addressMode === 'new' || patientAddresses.length === 0) && (
                  <div style={{ marginBottom: 22 }}>
                    {patientAddresses.length === 0 && (
                      <div className="empty-state" style={{ padding: '16px 14px', marginBottom: 14, textAlign: 'left' }}>
                        <div className="empty-icon" style={{ fontSize: 28 }}>📍</div>
                        <div className="empty-title" style={{ fontSize: 14 }}>No addresses on file</div>
                        <div className="empty-desc" style={{ fontSize: 13 }}>
                          Enter the collection address below. You can save it to the patient profile with the button at the bottom.
                        </div>
                      </div>
                    )}
                    <div className="form-section-title" style={{ marginBottom: 14, fontSize: 12 }}>
                      {patientAddresses.length === 0 ? 'Collection address' : 'New address for this order'}
                    </div>
                    <div className="form-grid three-col">
                      <div className="form-group">
                        <label className="form-label">Address Type</label>
                        <select className="form-select" value={newAddrForm.addressType} onChange={setNewAddr('addressType')}>
                          <option value="HOME">Home</option>
                          <option value="OFFICE">Office</option>
                          <option value="OTHER">Other</option>
                        </select>
                      </div>
                      <div className="form-group" style={{ gridColumn: '2 / 4' }}>
                        <label className="form-label">Street / Building <span className="required">*</span></label>
                        <input
                          className="form-input"
                          value={newAddrForm.street}
                          onChange={setNewAddr('street')}
                          placeholder="Flat no., Building, Street"
                          required
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">City <span className="required">*</span></label>
                        <input className="form-input" value={newAddrForm.city} onChange={setNewAddr('city')} placeholder="City" required />
                      </div>
                      <div className="form-group">
                        <label className="form-label">State</label>
                        <select className="form-select" value={newAddrForm.state} onChange={setNewAddr('state')}>
                          {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
                        </select>
                      </div>
                      <div className="form-group">
                        <label className="form-label">PIN Code <span className="required">*</span></label>
                        <input
                          className="form-input"
                          value={newAddrForm.zipCode}
                          onChange={setNewAddr('zipCode')}
                          placeholder="6-digit PIN"
                          inputMode="numeric"
                          maxLength={6}
                          required
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Country <span className="required">*</span></label>
                        <input
                          className="form-input"
                          value={newAddrForm.country}
                          onChange={setNewAddr('country')}
                          placeholder="Country"
                          required
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Landmark</label>
                        <input
                          className="form-input"
                          value={newAddrForm.landmark}
                          onChange={setNewAddr('landmark')}
                          placeholder="Nearby landmark (optional)"
                        />
                      </div>
                      <div className="form-group form-full" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        <input type="checkbox" id="lab-addr-default" checked={newAddrForm.isDefault} onChange={setNewAddr('isDefault')} />
                        <label htmlFor="lab-addr-default" style={{ fontSize: 13, cursor: 'pointer', fontWeight: 500 }}>
                          Set as default address when saving to profile
                        </label>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={savingPatientAddress}
                        onClick={handleSaveNewAddressToPatient}
                      >
                        {savingPatientAddress ? 'Saving…' : '✓ Save address to patient profile'}
                      </button>
                    </div>
                  </div>
                )}

                {addressFormMessage && (
                  <div
                    className={
                      addressFormMessage.toLowerCase().includes('fail')
                        || addressFormMessage.toLowerCase().includes('required')
                        ? 'alert alert-error'
                        : 'alert alert-success'
                    }
                    style={{ marginBottom: 14 }}
                  >
                    {addressFormMessage}
                  </div>
                )}

                <div className="form-section-title" style={{ marginTop: 8, marginBottom: 10, borderBottom: 'none', paddingBottom: 0 }}>
                  Pick date &amp; time
                </div>
                <div className="lab-date-row">
                  <div className="form-group">
                    <label className="form-label">Appointment date <span className="required">*</span></label>
                    <input
                      className="form-input"
                      type="date"
                      value={appointmentDate}
                      min={tomorrowISO()}
                      max={maxBookingDateISO()}
                      onChange={(e) => { setAppointmentDate(e.target.value); setSelectedSlot(null); }}
                      required
                    />
                    <p className="lab-field-hint">Tomorrow through {formatDisplayDate(maxBookingDateISO())}</p>
                  </div>
                  <div className="form-group" style={{ display: 'flex', alignItems: 'flex-end' }}>
                    <button type="button" className="btn btn-secondary" onClick={handleSearchSlots} disabled={slotsLoading}>
                      {slotsLoading ? 'Searching…' : 'Refresh slots'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {slotsError && <div className="alert alert-error" style={{ marginTop: 14 }}>⚠️ {slotsError}</div>}

            <div className="lab-slots-panel">
              <div className="form-label" style={{ marginBottom: 10 }}>
                Available time slots
                {slotsLoading && <span style={{ fontWeight: 400, marginLeft: 8, color: 'var(--text-muted)' }}>· loading…</span>}
              </div>
              {slots.length === 0 && !slotsLoading ? (
                <p className="lab-field-hint" style={{ marginTop: 0 }}>
                  {slotsError
                    ? 'Fix the issue above, then refresh slots.'
                    : 'Choose a date with a valid PIN code, then tap Refresh slots.'}
                </p>
              ) : (
                <div className="lab-slot-grid">
                  {slots.map((s, i) => {
                    const avail = slotIsAvailable(s);
                    const isSel = selectedSlot &&
                      slotStart(selectedSlot) === slotStart(s) &&
                      (selectedSlot.endTime || '') === (s.endTime || '');
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={!avail}
                        onClick={() => avail && setSelectedSlot(s)}
                        className={`lab-slot-btn${isSel ? ' is-selected' : ''}`}
                        title={avail ? 'Select this slot' : 'Not available'}
                      >
                        <span>{slotLabel(s) || '—'}</span>
                        {isSel && <span className="lab-slot-check">Selected</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Step 4 — Review & Pay ───────────────────────────────────── */}
        {selectedPatient && selectedSku && selectedSlot && (
          <div className="form-section fade-in-up delay-4">
            <div className="form-section-title">
              <span className="lab-step-badge is-done">4</span>
              Review &amp; pay
            </div>
            <div className="form-section-subtitle">
              Confirm the details below. You will complete payment securely via Razorpay.
            </div>

            <div className="lab-review-grid">
              <div className="lab-review-item">
                <div className="lab-review-label">Patient</div>
                <div className="lab-review-value">
                  {selectedPatient.firstName} {selectedPatient.lastName}
                </div>
                <div className="lab-review-meta">{selectedPatient.phone}</div>
              </div>
              <div className="lab-review-item">
                <div className="lab-review-label">Test plan</div>
                <div className="lab-review-value">{selectedSku.name}</div>
                <div className="lab-review-meta">
                  {selectedSku.noOfTestsIncluded} tests · {formatPrice(selectedSku.rate)}
                </div>
              </div>
              <div className="lab-review-item">
                <div className="lab-review-label">Appointment</div>
                <div className="lab-review-value">
                  {formatDisplayDate(appointmentDate)}
                </div>
                <div className="lab-review-meta">{slotLabel(selectedSlot)} · Asia/Kolkata</div>
              </div>
              <div className="lab-review-item">
                <div className="lab-review-label">Collection address</div>
                <div className="lab-review-value">
                  {[address.addressLine1, address.city, address.state].filter(Boolean).join(', ')}
                </div>
                <div className="lab-review-meta">PIN {address.pincode}</div>
              </div>
            </div>

            <div className="lab-summary-total" style={{ borderRadius: 'var(--radius-sm)', marginTop: 4 }}>
              <div className="lab-summary-total-label">Amount due</div>
              <div className="lab-summary-total-amount">{formatPrice(selectedSku.rate)}</div>
            </div>
          </div>
        )}

        </div>

        <OrderSummary
          selectedPatient={selectedPatient}
          selectedSku={selectedSku}
          selectedSlot={selectedSlot}
          appointmentDate={appointmentDate}
          address={address}
          formatPrice={formatPrice}
          slotLabel={slotLabel}
        />
        </div>

        <div className="lab-booking-footer">
        <div className="form-actions fade-in-up delay-4">
          {orderPhase === 'retry' ? (
            <>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-primary)' }}>
                  Order save failed — attempt {orderAttempt}/3
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                  Payment was captured. {3 - orderAttempt} retry attempt{3 - orderAttempt === 1 ? '' : 's'} remaining.
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-lg" onClick={handleRetry}>
                ↺ Retry ({3 - orderAttempt} left)
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => navigate('/lab-tests')}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                className="btn btn-primary btn-lg"
                type="submit"
                disabled={orderPhase !== 'idle' || !selectedPatient || !selectedSku || !selectedSlot}
              >
                {orderPhase === 'paying'
                  ? 'Processing payment…'
                  : orderPhase === 'saving'
                    ? 'Saving order…'
                    : orderPhase === 'refund'
                      ? 'Order failed — use refund above'
                      : selectedSku
                        ? `💳 Pay ${formatPrice(selectedSku.rate)} & Create Order`
                        : '💳 Proceed to Payment'}
              </button>
              <button className="btn btn-ghost" type="button" onClick={() => navigate('/lab-tests')}>
                Cancel
              </button>
              {(!selectedPatient || !selectedSku || !selectedSlot) && (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', alignSelf: 'center' }}>
                  ℹ {!selectedPatient
                      ? 'Select a patient'
                      : !selectedSku
                        ? 'Select a plan'
                        : 'Select an appointment slot'} to continue
                </div>
              )}
            </>
          )}
        </div>
        </div>
      </form>
      </div>
    </AppShell>
  );
}
