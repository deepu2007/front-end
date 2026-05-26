import React from 'react';
import { formatDisplayDate, formatPrice, slotLabel } from '../../../utils/labTestUtils';

export default function ReviewPayStep({
  selectedPatient,
  selectedSku,
  selectedSlot,
  appointmentDate,
  address,
}) {
  return (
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
          <div className="lab-review-value">{formatDisplayDate(appointmentDate)}</div>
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
  );
}
