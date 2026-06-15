import api from './api';

// ── Patient list & detail ─────────────────────────────────────────────────────
export const doctorPatientAPI = {
  // GET /api/doctor/patients?doctorId=&page=&size=&search=
  list: (params) => api.get('/doctor/patients', { params }),

  // GET /api/doctor/patients/{patientId}?doctorEmail=
  getDetail: (patientId, doctorEmail) =>
    api.get(`/doctor/patients/${patientId}`, { params: { doctorEmail } }),
};

// ── Triage reports (read-only from triage_results) ───────────────────────────
export const triageReportAPI = {
  // GET /api/doctor/triage-reports?patientId=
  listByPatient: (patientId) =>
    api.get('/doctor/triage-reports', { params: { patientId } }),
};

// ── Doctor's own action items (doctor_action_items table) ────────────────────
export const doctorActionItemAPI = {
  // GET /api/doctor/action-items?patientId=
  listByPatient: (patientId) =>
    api.get('/doctor/action-items', { params: { patientId } }),

  // POST /api/doctor/action-items  { patientId, doctorId, description, priority, dueDate }
  create: (data) => api.post('/doctor/action-items', data),

  // PUT /api/doctor/action-items/{id}  { completed: true|false }
  update: (id, data) => api.put(`/doctor/action-items/${id}`, data),
};

// ── Clinical notes ────────────────────────────────────────────────────────────
export const doctorNoteAPI = {
  // GET /api/doctor/notes?patientId=
  listByPatient: (patientId) =>
    api.get('/doctor/notes', { params: { patientId } }),

  // POST /api/doctor/notes  { patientId, doctorId, content }
  create: (data) => api.post('/doctor/notes', data),
};

// ── CRITICAL escalation SLA (Sprint 11) ──────────────────────────────────────
//
// Powers EscalationSlaBadge in DoctorTriageView — the 2h SLA countdown timer.
// Constitution §III: "SLA: navigator must acknowledge CRITICAL within 2 hours."
//
// Note: TriageReportDto from the backend (DoctorPortalService Sprint 11)
// already includes escalationStatus + escalationNotifiedAt. This API is a
// belt-and-braces fallback for the deployment transition window and for
// standalone escalation management views.
export const doctorEscalationAPI = {
  // GET /api/doctor/critical-escalations?patientId=
  // Returns all CriticalEscalation rows for a patient, newest first.
  listByPatient: (patientId) =>
    api.get('/doctor/critical-escalations', { params: { patientId } }),

  // POST /api/doctor/critical-escalations/{id}/acknowledge
  // Body: { acknowledgedBy: navigatorId, note: string }
  acknowledge: (escalationId, data) =>
    api.post(`/doctor/critical-escalations/${escalationId}/acknowledge`, data),
};
