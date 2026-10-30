// src/services/prescriptionApi.js
//
// Prescription endpoints for the doctor portal (contract:
// docs/visit-workflow-contract.md, "Prescription"). Responses are unwrapped to
// the body. The PDF helpers go through the shared axios instance so the JWT is
// attached; a plain <a href> to the API would be unauthenticated.

import api from './api';

const body = res => res.data;

/** GET /doctor/drugs?q= (min 2 chars, ≤20) → [{id, name, strength, form, genericName}] */
export const searchDrugs = (q, options = {}) =>
  api.get('/doctor/drugs', { params: { q }, ...options }).then(res => (Array.isArray(res.data) ? res.data : []));

/** POST /doctor/prescriptions → Prescription (DRAFT) */
export const createPrescription = payload => api.post('/doctor/prescriptions', payload).then(body);

/** PUT /doctor/prescriptions/{id} → Prescription; replaces items, DRAFT only. */
export const updatePrescription = (id, payload) => api.put(`/doctor/prescriptions/${id}`, payload).then(body);

export const getPrescription = id => api.get(`/doctor/prescriptions/${id}`).then(body);

export const listPatientPrescriptions = patientId =>
  api.get(`/doctor/patients/${patientId}/prescriptions`).then(res => (Array.isArray(res.data) ? res.data : []));

/** POST /doctor/prescriptions/check → {allergyConflicts: [{drug, allergy}], duplicates: [drug]} (advisory only) */
export const checkPrescription = (patientId, drugNames, options = {}) =>
  api.post('/doctor/prescriptions/check', { patientId, drugNames }, options).then(body);

/** POST /doctor/prescriptions/{id}/sign → Prescription (SIGNED, idempotent) */
export const signPrescription = id => api.post(`/doctor/prescriptions/${id}/sign`).then(body);

/** GET /doctor/prescriptions/{id}/pdf → Blob (application/pdf) */
export const fetchPrescriptionPdf = id =>
  api.get(`/doctor/prescriptions/${id}/pdf`, { responseType: 'blob' }).then(res => res.data);

/**
 * Fetch the PDF with auth and open it in a new tab, or download it when
 * popups are blocked. The object URL is revoked after a minute.
 */
export async function openPrescriptionPdf(id, filename = 'prescription.pdf') {
  const blob = await fetchPrescriptionPdf(id);
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
  const win = window.open(url, '_blank', 'noopener');
  if (!win) {
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
