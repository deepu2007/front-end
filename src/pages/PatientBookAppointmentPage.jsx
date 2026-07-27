// src/pages/PatientBookAppointmentPage.jsx
// Route: /patient/appointments/book
// Patient selects a doctor, date and available slot then confirms booking.

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PatientAppShell } from '../components/PatientLayout';
import { usePatient } from '../context/PatientContext';
import { doctorAPI, appointmentAPI, walletAPI } from '../services/api';
import { payAndCreateAppointment, payAndCreateAppointmentWithWallet } from '../utils/appointmentPayment';

// Date helpers
function today() { return new Date().toISOString().slice(0, 10); }
function maxDate() {
  const d = new Date(); d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
}
function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

export default function PatientBookAppointmentPage() {
  const { patient } = usePatient();
  const navigate    = useNavigate();

  const [doctors, setDoctors]     = useState([]);
  const [slots, setSlots]         = useState([]);
  const [loadingDocs, setLoadingDocs]   = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting]     = useState(false);
  const [success, setSuccess]           = useState(false);
  const [error, setError]               = useState('');

  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [selectedDate, setSelectedDate]     = useState(today());
  const [selectedSlot, setSelectedSlot]     = useState('');
  const [apptType, setApptType]             = useState('CONSULTATION');
  const [walletBalanceMinorUnits, setWalletBalanceMinorUnits] = useState(0);

  // 27 Jul 2026: new — powers the "Pay with wallet" option below.
  useEffect(() => {
    if (!patient?.id) return;
    walletAPI.getBalance(patient.id)
      .then(res => setWalletBalanceMinorUnits(res.data.balanceMinorUnits || 0))
      .catch(() => { /* silent — wallet option just won't show if this fails */ });
  }, [patient?.id]);

  // Load doctors
  useEffect(() => {
    doctorAPI.list()
      .then(res => setDoctors((res.data ?? []).filter(d => d.isAvailable)))
      .catch(() => setError('Could not load doctors.'))
      .finally(() => setLoadingDocs(false));
  }, []);

  // Load slots when doctor + date change
  useEffect(() => {
    if (!selectedDoctor || !selectedDate) { setSlots([]); return; }
    setLoadingSlots(true);
    setSelectedSlot('');
    appointmentAPI.availableSlots(selectedDoctor, selectedDate)
      .then(res => {
        const d = res.data;
        if (Array.isArray(d)) setSlots(d);
        else if (Array.isArray(d?.slots)) setSlots(d.slots);
        else if (Array.isArray(d?.availableSlots)) setSlots(d.availableSlots);
        else setSlots([]);
      })
      .catch(() => setSlots([]))
      .finally(() => setLoadingSlots(false));
  }, [selectedDoctor, selectedDate]);

  async function handleBook(usingWallet) {
    if (!selectedDoctor || !selectedDate || !selectedSlot) {
      setError('Please select a doctor, date and time slot.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      // 16 Jul 2026: was calling appointmentAPI.create() directly with no
      // payment step at all — same gap PatientOrderLabTestPage.jsx had
      // before it was fixed. Now gated on a verified Razorpay payment
      // first — see src/utils/appointmentPayment.js. Flat ₹250 today
      // (AppointmentPricingService resolves the actual amount server-side;
      // this page never trusts a client-side number for the real charge).
      const appointmentTime = typeof selectedSlot === 'string' ? selectedSlot : selectedSlot?.startTime;
      const doctor = doctors.find(d => d.id === selectedDoctor);
      const doctorName = doctor ? `Dr. ${doctor.firstName || ''} ${doctor.lastName || ''}`.trim() : undefined;

      const appointmentPayload = {
        patientId:       patient.id,
        doctorId:        selectedDoctor,
        appointmentDate: selectedDate,
        appointmentTime,
        appointmentType: apptType,
      };

      // 27 Jul 2026: routes to the wallet-combined checkout when the patient
      // picked "Pay with wallet" — same two functions used by the chat
      // ordering flow (src/utils/appointmentPayment.js), not a separate
      // implementation.
      const payFn = usingWallet ? payAndCreateAppointmentWithWallet : payAndCreateAppointment;
      const result = await payFn({
        patientId:    patient.id,
        doctorId:     selectedDoctor,
        appointmentType: apptType,
        doctorName,
        patientName:  `${patient.firstName || ''} ${patient.lastName || ''}`.trim(),
        patientEmail: patient.email,
        patientPhone: patient.phone,
        appointmentPayload,
      });

      if (result.success) {
        setSuccess(true);
        return;
      }

      // Distinct wording per failure point, same reasoning as
      // PatientOrderLabTestPage.jsx — "click to retry" only makes sense
      // for a cancelled/failed payment attempt, not for the
      // appointment-creation-after-payment case, which needs support
      // contact instead of a naive retry (retrying could mean paying twice).
      if (result.reason === 'payment_cancelled') {
        setError('Payment was not completed. Click "Pay & Confirm Appointment" to try again.');
      } else if (result.reason === 'payment_failed') {
        setError(`Payment failed: ${result.message || 'please try again.'}`);
      } else if (result.reason === 'appointment_creation_failed') {
        setError(result.message);
      } else {
        setError(result.message || 'Could not book appointment. Please try again.');
      }
    } catch (e) {
      setError(e?.response?.data?.message ?? 'Could not book appointment. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <PatientAppShell breadcrumbs={[
        { label: 'My Appointments', to: '/patient/appointments' },
        { label: 'Booking Confirmed' },
      ]}>
        <div style={{ maxWidth: 480, margin: '60px auto', textAlign: 'center' }}>
          <div style={{ fontSize: 56, marginBottom: 16 }}>✅</div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 22,
            color: 'var(--text-primary)', marginBottom: 8 }}>
            Appointment Confirmed!
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginBottom: 28 }}>
            Your appointment on <strong>{formatDate(selectedDate)}</strong> at{' '}
            <strong>{typeof selectedSlot === 'string' ? selectedSlot : selectedSlot?.formattedTime ?? selectedSlot?.startTime}</strong> has been booked.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
            <button
              onClick={() => navigate('/patient/appointments')}
              style={{
                padding: '10px 20px', borderRadius: 'var(--radius-md)',
                background: 'var(--brand-accent)', border: 'none',
                color: '#fff', fontWeight: 600, fontSize: 14,
                cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              View Appointments
            </button>
            <button
              onClick={() => { setSuccess(false); setSelectedSlot(''); setSelectedDoctor(''); }}
              style={{
                padding: '10px 20px', borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border)',
                background: 'var(--bg-subtle)', color: 'var(--text-secondary)',
                fontSize: 14, cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              Book Another
            </button>
          </div>
        </div>
      </PatientAppShell>
    );
  }

  const inputStyle = {
    width: '100%', boxSizing: 'border-box',
    border: '1.5px solid var(--border)',
    borderRadius: 'var(--radius-md)',
    padding: '10px 14px', fontSize: 14,
    fontFamily: 'var(--font-body)',
    color: 'var(--text-primary)',
    background: 'var(--bg-subtle)',
    outline: 'none',
  };

  return (
    <PatientAppShell breadcrumbs={[
      { label: 'My Appointments', to: '/patient/appointments' },
      { label: 'Book Appointment' },
    ]}>
      <div style={{ maxWidth: 560 }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 24, fontWeight: 700,
          color: 'var(--text-primary)', marginBottom: 6 }}>
          Book an Appointment
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 28 }}>
          Choose a doctor and a convenient time slot.
        </p>

        {error && (
          <div style={{ padding: '10px 14px', background: '#fee2e2', borderRadius: 8,
            color: '#c0392b', fontSize: 13, marginBottom: 20 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Doctor */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)',
              display: 'block', marginBottom: 6 }}>
              Select Doctor
            </label>
            {loadingDocs ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading doctors…</div>
            ) : (
              <select
                value={selectedDoctor}
                onChange={e => setSelectedDoctor(e.target.value)}
                style={inputStyle}
              >
                <option value="">— Choose a doctor —</option>
                {doctors.map(d => (
                  <option key={d.id} value={d.id}>
                    Dr. {d.firstName} {d.lastName}
                    {d.specialty ? ` · ${d.specialty}` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Appointment Type */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)',
              display: 'block', marginBottom: 6 }}>
              Appointment Type
            </label>
            <select
              value={apptType}
              onChange={e => setApptType(e.target.value)}
              style={inputStyle}
            >
              <option value="CONSULTATION">Consultation</option>
              <option value="FOLLOW_UP">Follow Up</option>
              <option value="REVIEW">Review</option>
            </select>
          </div>

          {/* Date */}
          <div>
            <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)',
              display: 'block', marginBottom: 6 }}>
              Preferred Date
            </label>
            <input
              type="date"
              value={selectedDate}
              min={today()}
              max={maxDate()}
              onChange={e => setSelectedDate(e.target.value)}
              style={inputStyle}
            />
            <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
              Bookings available up to 7 days from today
            </div>
          </div>

          {/* Slots */}
          {selectedDoctor && selectedDate && (
            <div>
              <label style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)',
                display: 'block', marginBottom: 6 }}>
                Available Time Slots
              </label>
              {loadingSlots ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading slots…</div>
              ) : slots.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)',
                  padding: '12px 14px', background: 'var(--bg-subtle)',
                  borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
                  No slots available for this date. Try another date.
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {slots.map((slot, i) => {
                    // Slot may be a string "HH:mm" or an object {startTime, formattedTime, available}
                    const slotKey   = typeof slot === 'string' ? slot : (slot.startTime ?? i);
                    const slotLabel = typeof slot === 'string' ? slot : (slot.formattedTime ?? slot.startTime ?? String(i));
                    const isSelected = typeof slot === 'string'
                      ? selectedSlot === slot
                      : selectedSlot?.startTime === slot.startTime;
                    const isUnavailable = typeof slot === 'object' && slot.available === false;
                    return (
                      <button
                        key={slotKey}
                        type="button"
                        disabled={isUnavailable}
                        onClick={() => setSelectedSlot(slot)}
                        style={{
                          padding: '8px 16px', borderRadius: 20, fontSize: 13,
                          fontWeight: 500, fontFamily: 'inherit',
                          cursor: isUnavailable ? 'not-allowed' : 'pointer',
                          opacity: isUnavailable ? 0.45 : 1,
                          border: isSelected
                            ? '2px solid var(--brand-accent)'
                            : '1.5px solid var(--border)',
                          background: isSelected
                            ? 'var(--brand-accent)' : 'var(--bg-surface)',
                          color: isSelected ? '#fff' : 'var(--text-primary)',
                          transition: 'all 0.15s',
                        }}
                      >
                        {slotLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Consultation fee — flat ₹250 today, matches AppointmentPricingService's
              current behaviour; server always resolves the actual charge
              independently, this is display-only. */}
          {selectedDoctor && selectedDate && selectedSlot && (
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '10px 14px', background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)', border: '1px solid var(--border)',
              fontSize: 13,
            }}>
              <span style={{ color: 'var(--text-secondary)' }}>Consultation Fee</span>
              <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>₹250</span>
            </div>
          )}

          {/* Confirm button */}
          <button
            type="button"
            onClick={() => handleBook(false)}
            disabled={submitting || !selectedDoctor || !selectedDate || !selectedSlot}
            style={{
              padding: '12px 24px', borderRadius: 'var(--radius-md)',
              background: (!selectedDoctor || !selectedDate || !selectedSlot || submitting)
                ? 'var(--text-muted)' : 'var(--brand-accent)',
              border: 'none', color: '#fff', fontWeight: 600, fontSize: 15,
              cursor: (!selectedDoctor || !selectedDate || !selectedSlot || submitting)
                ? 'not-allowed' : 'pointer',
              fontFamily: 'inherit', marginTop: 8,
              transition: 'background 0.2s',
            }}
          >
            {submitting ? 'Processing…' : 'Pay & Confirm Appointment'}
          </button>

          {/* 27 Jul 2026: new — wallet payment option, only shown once there's
              an actual balance to offer. Mirrors the chat card's approach. */}
          {walletBalanceMinorUnits > 0 && selectedDoctor && selectedDate && selectedSlot && (
            <button
              type="button"
              onClick={() => handleBook(true)}
              disabled={submitting}
              style={{
                padding: '10px 24px', borderRadius: 'var(--radius-md)',
                background: 'var(--bg-surface)',
                border: '1.5px solid var(--brand-dark)', color: 'var(--brand-dark)',
                fontWeight: 600, fontSize: 14,
                cursor: submitting ? 'not-allowed' : 'pointer',
                fontFamily: 'inherit', marginTop: 4,
              }}
            >
              👛 Pay with wallet (₹{(walletBalanceMinorUnits / 100).toLocaleString('en-IN')} available)
            </button>
          )}
        </div>
      </div>
    </PatientAppShell>
  );
}
