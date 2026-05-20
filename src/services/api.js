import axios from 'axios';

const API_BASE = process.env.REACT_APP_API_URL || 'https://previuagenticplatform-production.up.railway.app/api';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

// Attach JWT token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('previu_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Auto-logout on 401
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('previu_token');
      localStorage.removeItem('previu_user');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

// ─── Auth ─────────────────────────────────────────────────────────────────
export const authAPI = {
  login: (email, password) =>
    api.post('/auth/login', { email, password }),
  register: (data) =>
    api.post('/auth/register', data),
  googleLogin: (accessToken) =>
    api.post('/auth/social/google', { accessToken }),
  requestOTP: (phone) =>
    api.post('/auth/social/otp/request', { phone }),
  verifyOTP: (phone, otp) =>
    api.post('/auth/social/otp/verify', { phone, otp }),
};

// ─── Patients ─────────────────────────────────────────────────────────────
// GET    /api/patients?page=0&size=10
// GET    /api/patients/search?searchTerm=xxx
// GET    /api/patients/{id}
// POST   /api/patients
// PUT    /api/patients/{id}
// DELETE /api/patients/{id}
// GET    /api/patients/stats/total-active
export const patientAPI = {
  list: (params) => {
    if (params?.search) {
      return api.get('/patients/search', {
        params: { searchTerm: params.search, page: params.page || 0, size: params.size || 10 }
      });
    }
    return api.get('/patients', {
      params: { page: params?.page || 0, size: params?.size || 10 }
    });
  },
  get: (id) =>
    api.get(`/patients/${id}`),
  create: (data) =>
    api.post('/patients', data),
  update: (id, data) =>
    api.put(`/patients/${id}`, data),
  delete: (id) =>
    api.delete(`/patients/${id}`),
  stats: () =>
    api.get('/patients/stats/total-active'),
};

// ─── Addresses ────────────────────────────────────────────────────────────
// GET    /api/patients/{patientId}/addresses
// POST   /api/patients/{patientId}/addresses
// PUT    /api/patients/{patientId}/addresses/{addressId}
// DELETE /api/patients/{patientId}/addresses/{addressId}
export const addressAPI = {
  listByPatient: (patientId) =>
    api.get(`/patients/${patientId}/addresses`),
  create: (patientId, data) =>
    api.post(`/patients/${patientId}/addresses`, data),
  update: (patientId, addressId, data) =>
    api.put(`/patients/${patientId}/addresses/${addressId}`, data),
  delete: (patientId, addressId) =>
    api.delete(`/patients/${patientId}/addresses/${addressId}`),
};

// ─── Appointments ──────────────────────────────────────────────────────────
// POST   /api/appointments
// GET    /api/appointments/{id}
// GET    /api/appointments/patient/{patientId}
// GET    /api/appointments/patient/{patientId}/upcoming
// PATCH  /api/appointments/{id}/status
// DELETE /api/appointments/{id}
export const appointmentAPI = {
  listByPatient: (patientId) =>
    api.get(`/appointments/patient/${patientId}`),
  listUpcomingByPatient: (patientId) =>
    api.get(`/appointments/patient/${patientId}/upcoming`),
  list: (params) =>
    api.get('/appointments', { params }),
  get: (id) =>
    api.get(`/appointments/${id}`),
  create: (data) =>
    api.post('/appointments', data),
  updateStatus: (id, status) =>
    api.patch(`/appointments/${id}/status`, { status }),
  cancel: (id) =>
    api.delete(`/appointments/${id}`),
  availableSlots: (doctorId, date) =>
    api.get('/appointments/available-slots', { params: { doctorId, date } }),
};

// ─── Doctors ───────────────────────────────────────────────────────────────
export const doctorAPI = {
  list: (params) => api.get('/doctors', { params }),
  get: (id) => api.get(`/doctors/${id}`),
  create: (data) => api.post('/doctors', data),
  update: (id, data) => api.put(`/doctors/${id}`, data),
  delete: (id) => api.delete(`/doctors/${id}`),
};

// ─── Health Records ────────────────────────────────────────────────────────
export const recordAPI = {
  listByPatient: (patientId, params) =>
    api.get(`/patients/${patientId}/records`, { params }),
  upload: (patientId, formData) =>
    api.post(`/patients/${patientId}/records`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  delete: (patientId, recordId) =>
    api.delete(`/patients/${patientId}/records/${recordId}`),
};

// ─── Pre-Call Briefing ─────────────────────────────────────────────────────
// GET /api/patients/{patientId}/pre-call-briefing
// Returns aggregated navigator briefing: triage summary, pending actions,
// lifestyle snippet, next appointment, trajectory direction.
export const preCallBriefingAPI = {
  get: (patientId) =>
    api.get(`/patients/${patientId}/pre-call-briefing`),
};

// ─── WATI WhatsApp ─────────────────────────────────────────────────────────
// All WATI calls are proxied through the Spring Boot backend.
// The WATI API key (wati.api.token) never leaves the backend.
//
// POST /api/whatsapp/send-action-plan
//   body: { toPhone, patientName, messageText }
//   → backend calls WhatsAppTool.send() → WATI /api/v1/sendSessionMessage
//   → returns { success: true }
//
// POST /api/whatsapp/send-template
//   body: { toPhone, templateName, broadcastName, parameters }
//   → backend calls WhatsAppTool.sendTemplate() — used for 30/90-day check-ins
export const watiAPI = {
  sendActionPlan: (toPhone, patientName, messageText) =>
    api.post('/whatsapp/send-action-plan', { toPhone, patientName, messageText }),

  sendTemplate: (toPhone, templateName, broadcastName, parameters) =>
    api.post('/whatsapp/send-template', { toPhone, templateName, broadcastName, parameters }),
};


// ─── Stats ────────────────────────────────────────────────────────────────
// GET /api/stats/dashboard
// GET /api/stats/appointments?date=YYYY-MM-DD
// GET /api/stats/patients
export const statsAPI = {
  dashboard: () => api.get('/stats/dashboard'),
  appointments: (date) => api.get('/stats/appointments', { params: date ? { date } : {} }),
  patients: () => api.get('/stats/patients'),
};

// ─── Lab Tests (Partner Catalog) ──────────────────────────────────────────
// GET /api/labtest/catalog/list?minPrice=0&maxPrice=10000&gender=MALE&page=1&pageSize=10
// Response: { isLastPage, nextPage, skuList: [{ id, name, noOfTestsIncluded,
//   testsIncluded: [{ name, code, groupName }], rate: { sellingPrice, listingPrice, currency },
//   flags: { isFastingRequired, isHomeCollectible }, ... }] }
export const labTestAPI = {
  catalogList: (params) =>
    api.get('/labtest/catalog/list', {
      params: {
        minPrice: params?.minPrice ?? 0,
        maxPrice: params?.maxPrice ?? 10000,
        gender:   params?.gender   ?? 'MALE',
        page:     params?.page     ?? 1,
        pageSize: params?.pageSize ?? 5,
      },
    }),

  // POST /api/labtest/slots/search
  // body: { appointmentDate, pincode, patients: [{ name, gender, age, ageType, items: [{id,type,name}] }] }
  slotsSearch: (payload) => api.post('/labtest/slots/search', payload),

  // POST /api/labtest/orders → { orderId, orderNo, status, message, refOrderNo }
  createOrder: (payload) => api.post('/labtest/orders', payload),

  // GET /api/labtest/orders/{orderId} → Thyrocare order details (tracking, patients, price, …)
  getOrder: (orderId, params) =>
    api.get(`/labtest/orders/${encodeURIComponent(orderId)}`, { params }),
};

// ─── Lab Test Orders (persisted bookings) ─────────────────────────────────
// GET  /api/lab-test-orders — listing: testCode, partnerOrderId, patient*, plan, noOfTests, price, createdAt, status
// POST /api/lab-test-orders
// PUT  /api/lab-test-orders/{id}
export const labTestOrderAPI = {
  list: (params) =>
    api.get('/lab-test-orders', {
      params: {
        patientId: params?.patientId,
        status:    params?.status,
        search:    params?.search,
        page:      params?.page ?? 0,
        size:      params?.size ?? 20,
      },
    }),
  get: (id) => api.get(`/lab-test-orders/${id}`),
  create: (data) => api.post('/lab-test-orders', data),
  update: (id, data) => api.put(`/lab-test-orders/${id}`, data),
};

// ─── Navigators (User Management) ─────────────────────────────────────────
// GET    /api/navigators
// GET    /api/navigators/{id}
// POST   /api/navigators
// PUT    /api/navigators/{id}
// PATCH  /api/navigators/{id}/toggle-active
// PATCH  /api/navigators/{id}/change-password
export const navigatorAPI = {
  list: ()       => api.get('/navigators'),
  get:  (id)     => api.get(`/navigators/${id}`),
  create: (data) => api.post('/navigators', data),
  update: (id, data) => api.put(`/navigators/${id}`, data),
  toggleActive: (id) => api.patch(`/navigators/${id}/toggle-active`),
  changePassword: (id, data) => api.patch(`/navigators/${id}/change-password`, data),
};

export const healthRecordAPI = {

  // GET /api/patients/{patientId}/health-records
  // Returns all latest records, ordered by draw date desc.
  // Does NOT include download URLs — use getDownloadUrl for that.
  list: (patientId, page, size) => {
    const params = {};
    if (page !== undefined) params.page = page;
    if (size !== undefined) params.size = size;
    return api.get(`/patients/${patientId}/health-records`, { params });
  },

  // GET /api/patients/{patientId}/health-records/{id}
  get: (patientId, recordId) =>
    api.get(`/patients/${patientId}/health-records/${recordId}`),

  // GET /api/patients/{patientId}/health-records/{id}/download
  // Returns { downloadUrl, expiresAt, fileName }
  // downloadUrl is a pre-signed Railway bucket URL valid for 15 minutes.
  // Open in a new tab: window.open(res.data.downloadUrl, '_blank', 'noopener')
  getDownloadUrl: (patientId, recordId) =>
    api.get(`/patients/${patientId}/health-records/${recordId}/download`),

  // POST /api/patients/{patientId}/health-records (multipart)
  // extractedText: optional — if you've already run pdf.js client-side,
  // send the text here so the backend skips the EXTRACTING state entirely.
  upload: (patientId, file, { recordType, drawDate, labName, notes, extractedText } = {}) => {
    const form = new FormData();
    form.append('file', file);
    if (recordType)     form.append('recordType', recordType);
    if (drawDate)       form.append('drawDate', drawDate);         // YYYY-MM-DD
    if (labName)        form.append('labName', labName);
    if (notes)          form.append('notes', notes);
    if (extractedText)  form.append('extractedText', extractedText);
    return api.post(`/patients/${patientId}/health-records`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  // PATCH /api/patients/{patientId}/health-records/{id}/extracted-text
  // Call after pdf.js finishes client-side extraction.
  saveExtractedText: (patientId, recordId, extractedText) =>
    api.patch(`/patients/${patientId}/health-records/${recordId}/extracted-text`, { extractedText }),

  // PATCH /api/patients/{patientId}/health-records/{id}
  // Update metadata only (draw date, lab name, notes, or corrected extracted text).
  update: (patientId, recordId, data) =>
    api.patch(`/patients/${patientId}/health-records/${recordId}`, data),

  // POST /api/patients/{patientId}/health-records/{id}/triage
  // Persist triage results after both Claude AI + RF model have run.
  // Called from LabTriageEngine.js after a successful analysis.
  saveTriage: (patientId, recordId, triageData) =>
    api.post(`/patients/${patientId}/health-records/${recordId}/triage`, triageData),

  // DELETE /api/patients/{patientId}/health-records/{id}
  delete: (patientId, recordId) =>
    api.delete(`/patients/${patientId}/health-records/${recordId}`),

  // GET /api/patients/{patientId}/health-records/{id}/triage/latest
  // Returns the FULL triage result (all fields including claudeRawResponse,
  // rfFeatureFlags etc.) for rendering the TriageReportModal.
  getTriageResult: (patientId, recordId) =>
    api.get(`/patients/${patientId}/health-records/${recordId}/triage/latest`),
 
  // GET /api/patients/{patientId}/triage-history
  // Returns all triage results for longitudinal trend view.
  getTriageHistory: (patientId) =>
    api.get(`/patients/${patientId}/triage-history`),

  // PATCH /api/patients/{patientId}/health-records/{recordId}/triage/action-plan-checks
  // Persists navigator checkbox state on every toggle from TriageReportModal.
  // Debounced 800ms on the frontend — safe to call frequently.
  // Returns the updated TriageResultDTO.Response so frontend can sync state.
  updateActionPlanChecks: (patientId, recordId, actionPlanCheckedJson) =>
    api.patch(
      `/patients/${patientId}/health-records/${recordId}/triage/action-plan-checks`,
      { actionPlanCheckedJson }
    ),

};

export default api;
