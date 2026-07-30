// src/pages/SubscriberAddBeneficiaryPage.jsx
// Route: /subscriber/add-beneficiary
//
// No Figma frame exists for this screen — styled per existing conventions
// (same input/button style objects as SubscriberLoginPage.jsx), same as
// every other Guardian Dubai screen built so far.
//
// Beneficiaries are always Kerala parents (per Guardian_Dubai_Operating_
// Manual_v1.0) — phone is always an Indian number here regardless of the
// subscriber's own country, matching SubscriberBeneficiaryService's backend
// validation.

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SubscriberAppShell } from '../components/SubscriberLayout';
import { useSubscriber } from '../context/SubscriberContext';
import { subscriberAPI } from '../services/api';
import { useToast } from '../context/ToastContext';

const inputStyle = {
  width: '100%', boxSizing: 'border-box',
  border: '1.5px solid var(--border, #ddd8cf)',
  borderRadius: 'var(--radius-md)',
  padding: '12px 14px', fontSize: 15,
  fontFamily: 'var(--font-body)',
  color: 'var(--text-primary)',
  background: 'var(--bg-subtle)',
  outline: 'none',
};

const labelStyle = {
  display: 'block', fontSize: 13, fontWeight: 600,
  color: 'var(--text-secondary)', marginBottom: 6, fontFamily: 'var(--font-body)',
};

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function SubscriberAddBeneficiaryPage() {
  const { subscriber } = useSubscriber();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gender, setGender] = useState('');
  const [relationship, setRelationship] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!consentGiven) {
      setError('Please confirm you have your family member\u2019s consent to enroll them.');
      return;
    }
    if (dateOfBirth && dateOfBirth > todayISO()) {
      setError('Date of birth cannot be in the future.');
      return;
    }
    setError(''); setSubmitting(true);
    try {
      const res = await subscriberAPI.addBeneficiary(subscriber.subscriberId, {
        firstName, lastName, phone, dateOfBirth, gender, relationship, consentGiven,
      });
      toast.success(
        res.data.wasExistingPatient
          ? 'Linked to your existing family record.'
          : 'Family member added!'
      );
      navigate('/subscriber/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.message || 'Could not add this family member.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SubscriberAppShell breadcrumbs={[
      { label: 'My Family', to: '/subscriber/dashboard' },
      { label: 'Add family member' },
    ]}>
      <div style={{ padding: 24, maxWidth: 480, margin: '0 auto' }}>
        <h1 style={{
          fontFamily: 'var(--font-display)', fontSize: 22, fontWeight: 700,
          color: 'var(--brand-dark)', margin: '0 0 4px 0',
        }}>
          Add a family member
        </h1>
        <p style={{ fontSize: 14, color: 'var(--text-secondary)', margin: '0 0 24px 0' }}>
          Your plan covers up to {subscriber?.maxBeneficiaries || 1} family member{subscriber?.maxBeneficiaries === 2 ? 's' : ''}.
        </p>

        <form onSubmit={handleSubmit}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle} htmlFor="ben-first">First name</label>
              <input id="ben-first" style={inputStyle} value={firstName}
                onChange={e => setFirstName(e.target.value)} required />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle} htmlFor="ben-last">Last name</label>
              <input id="ben-last" style={inputStyle} value={lastName}
                onChange={e => setLastName(e.target.value)} required />
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={labelStyle} htmlFor="ben-phone">Phone (India)</label>
            <input id="ben-phone" style={inputStyle} value={phone} type="tel"
              placeholder="9876543210" onChange={e => setPhone(e.target.value)} required />
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              10-digit Indian mobile number. No need to add +91.
            </span>
          </div>

          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle} htmlFor="ben-dob">Date of birth</label>
              <input id="ben-dob" style={inputStyle} type="date" max={todayISO()}
                value={dateOfBirth} onChange={e => setDateOfBirth(e.target.value)} required />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle} htmlFor="ben-gender">Gender</label>
              <select id="ben-gender" style={inputStyle} value={gender}
                onChange={e => setGender(e.target.value)} required>
                <option value="">Select</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle} htmlFor="ben-relationship">Relationship (optional)</label>
            <input id="ben-relationship" style={inputStyle} value={relationship}
              placeholder="Mother, Father…" onChange={e => setRelationship(e.target.value)} />
          </div>

          <label style={{
            display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13,
            color: 'var(--text-secondary)', marginBottom: 20, fontFamily: 'var(--font-body)',
          }}>
            <input type="checkbox" checked={consentGiven}
              onChange={e => setConsentGiven(e.target.checked)}
              style={{ marginTop: 3 }} />
            <span>
              I confirm I have my family member's consent to enroll them with Previu and share their health
              information with their Navigator and care team.
            </span>
          </label>

          {error && (
            <div role="alert" style={{ fontSize: 13, color: 'var(--red)', marginBottom: 16 }}>
              {error}
            </div>
          )}

          <button type="submit" disabled={submitting} style={{
            width: '100%', border: 'none', borderRadius: 'var(--radius-md)', padding: '13px 18px',
            fontSize: 15, fontWeight: 600, color: 'var(--text-inverse)', fontFamily: 'var(--font-body)',
            background: submitting ? 'var(--text-muted)' : 'var(--brand-accent)',
            cursor: submitting ? 'not-allowed' : 'pointer',
          }}>
            {submitting ? 'Adding…' : 'Add family member'}
          </button>
        </form>
      </div>
    </SubscriberAppShell>
  );
}
