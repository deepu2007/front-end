// src/services/visitApi.js
//
// Clinic-visit endpoints used by the doctor portal (contract:
// docs/visit-workflow-contract.md). Paths are relative to the axios instance's
// /api base. Every function resolves to the response body, not the axios
// response, so callers never reach into `.data`.

import api from './api';
import { LOAD_TIMEOUT_MS } from './doctorApi';

const LOAD = { timeout: LOAD_TIMEOUT_MS };
const body = res => res.data;

// ── Queue ────────────────────────────────────────────────────────────────────
/** GET /doctor/queue/next → QueueEntry, or null on 204 (nobody waiting). */
export const getNextInQueue = () =>
  api.get('/doctor/queue/next', LOAD).then(res => (res.status === 204 || !res.data ? null : res.data));

/** GET /clinic/queue?date=&doctorId= → QueueEntry[] (a doctor sees only their own). */
export const getClinicQueue = (params = {}) =>
  api.get('/clinic/queue', { params, ...LOAD }).then(res => (Array.isArray(res.data) ? res.data : []));

/** POST /doctor/appointments/{id}/start-consultation → QueueEntry (ARRIVED → IN_CONSULTATION). */
export const startConsultation = appointmentId =>
  api.post(`/doctor/appointments/${appointmentId}/start-consultation`).then(body);

// ── Visit ────────────────────────────────────────────────────────────────────
/** POST /doctor/visits {appointmentId} → Visit (idempotent get-or-create). */
export const ensureVisit = appointmentId =>
  api.post('/doctor/visits', { appointmentId }).then(body);

export const getVisit = id => api.get(`/doctor/visits/${id}`, LOAD).then(body);

/** PUT /doctor/visits/{id} → Visit. DRAFT only (409 once signed). */
export const updateVisit = (id, payload) => api.put(`/doctor/visits/${id}`, payload).then(body);

/** POST /doctor/visits/{id}/sign → Visit. Idempotent. */
export const signVisit = id => api.post(`/doctor/visits/${id}/sign`).then(body);

// ── Vitals (read) ────────────────────────────────────────────────────────────
/** GET /clinic/patients/{id}/vitals?limit= → VitalsReading[] newest first. */
export const getPatientVitals = (patientId, limit = 1) =>
  api.get(`/clinic/patients/${patientId}/vitals`, { params: { limit }, ...LOAD })
    .then(res => (Array.isArray(res.data) ? res.data : []));
