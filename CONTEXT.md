# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 02 June 2026 (synced from repo)
> Repo: https://github.com/deepu-previu/previu-frontend

---

## 🌐 Live URLs

| Service | URL |
|---|---|
| Frontend (Vercel) | https://previu-nav-app.vercel.app |
| Backend API base | https://previuagenticplatform-production.up.railway.app/api |
| GitHub (frontend) | https://github.com/deepu-previu/previu-frontend |
| GitHub (backend) | https://github.com/deepu-previu/PreviuAgenticPlatform |

---

## 👤 Test Users

| Name | Email / Phone | Password | Role | Login URL |
|---|---|---|---|---|
| Deepu Nair | deepu@previu.health | Previu@2026 | ADMIN | /nav-login |
| Rakesh Kumar | rakesh@previu.health | Previu@2026 | ADMIN | /nav-login |
| Patient | phone + OTP | — | PATIENT | /login |

---

## 🏗 Tech Stack

| Layer | Detail |
|---|---|
| Framework | React 18.2 |
| Routing | React Router v6.22 |
| HTTP client | Axios 1.6.7 |
| Styling | Custom CSS design system — no Tailwind, no MUI |
| Fonts | DM Sans (body), Playfair Display (headings), DM Mono |
| Auth | JWT stored in `localStorage` as `previu_token` |
| Navigator session | `previu_token` + `previu_user` |
| Patient session | `previu_token` + `previu_patient` |
| ML Model | Random Forest — 50 pure-JS decision trees, in-browser (`RFModel.js`) |
| Payments | Razorpay Standard Checkout (`razorpay.js`) |
| Deploy | Vercel — `npx vercel deploy build --prod` |

---

## 🎨 Design System

```css
/* index.css — global tokens */
--brand-dark:   #0d1e35   /* navy — header, sidebar, user bubbles */
--brand-accent: #b8843a   /* gold — send button, active tabs, chips */
--bg-canvas:    #f0ece4   /* cream — message canvas */
--bg-surface:   #ffffff   /* cards */

/* DoctorPortal.css — mirrors above */
--dp-navy:     #0d1e35
--dp-navy-mid: #162b4a
--dp-gold:     #b8843a
```

**Mobile breakpoint:** 768px — all pages are mobile-first.

---

## 📁 File Structure

```
previu-frontend/
├── public/index.html
├── src/
│   ├── index.css                    ← Full design system + mobile responsive
│   ├── index.js
│   ├── App.js                       ← All routes, PatientProvider, PatientRoute, PrivateRoute
│   │
│   ├── context/
│   │   ├── AuthContext.js           ← useAuth() — navigator/doctor JWT session
│   │   │                              shape: {id, email, name, firstName, lastName, role}
│   │   │                              401 interceptor in api.js → redirects to /nav-login
│   │   └── PatientContext.js        ← usePatient() — patient session
│   │                                  reads previu_patient from localStorage
│   │                                  logout() clears previu_token + previu_patient → /login
│   │
│   ├── services/
│   │   ├── api.js                   ← All Axios calls (navigator + patient portal)
│   │   │                              Base URL: REACT_APP_API_URL or Railway URL
│   │   │                              Request interceptor: attaches Bearer token
│   │   │                              Response interceptor: 401 → clears storage → /nav-login
│   │   ├── doctorApi.js             ← Doctor portal API (Sprint 8)
│   │   ├── chatService.js           ← Patient chat SSE streaming
│   │   ├── toolRouter.js            ← Claude tool_use executor (Thyrocare + appointments)
│   │   └── razorpay.js              ← Razorpay Standard Checkout helper
│   │                                  openRazorpayCheckout() — key from REACT_APP_RAZORPAY_KEY_ID
│   │
│   ├── hooks/
│   │   ├── useChat.js               ← Chat state, streaming, tool call deduplication
│   │   └── useLabTestBooking.js     ← Navigator lab test booking flow (multi-step)
│   │
│   ├── utils/
│   │   ├── triageUtils.js
│   │   ├── whatsappUtils.js
│   │   └── labTestUtils.js          ← Slot helpers, order builders, STATUS_COLORS,
│   │                                  ageFromDob, generateTestCode, VIEW_ORDER_LOCK_MS
│   │
│   ├── components/
│   │   ├── Layout.js                ← Navigator + Doctor AppShell (Topbar + role-based Sidebar)
│   │   │                              NAV array: hideForDoctor + doctorOnly flags
│   │   │                              DOCTOR sidebar: My Patients, Appointments, Settings
│   │   │                              ⚠ /doctor/triage-reports has NO sidebar nav item yet
│   │   ├── PatientLayout.js         ← Patient AppShell
│   │   │                              PATIENT_NAV items:
│   │   │                              Chat Assistant (/patient/chat)
│   │   │                              My Appointments (/patient/appointments)
│   │   │                              Book Appointment (/patient/appointments/book)
│   │   │                              My Lab Tests (/patient/lab-tests)
│   │   │                              Order Lab Test (/patient/lab-tests/order)
│   │   │                              Settings (/patient/settings)
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js   ← Core triage logic + UI (reused in doctor portal TODO)
│   │   │   ├── LabTriageTab.js      ← Thin wrapper for PatientDetailPage tab
│   │   │   ├── RFModel.js           ← 50-tree Random Forest, pure JS, in-browser
│   │   │   └── labtriage.css
│   │   ├── healthrecords/
│   │   │   ├── HealthRecordsTab.js
│   │   │   ├── TriageReportModal.js
│   │   │   └── useAutoTriage.js
│   │   └── features/
│   │       ├── chat/
│   │       │   ├── ChatWidget.jsx      ← Floating bubble (navy + gold ring)
│   │       │   ├── ChatWindow.jsx      ← Navy header, cream canvas, gold send button
│   │       │   ├── MessageBubble.jsx   ← Navy user bubbles, timestamps, avatar
│   │       │   ├── ToolStatusCard.jsx  ← Gold pill — shows tool execution status
│   │       │   └── QuickReplyChip.jsx  ← Gold chips for quick replies
│   │       └── labtest/               ← Navigator lab test booking stepper components
│   │           ├── BookingStepper.jsx
│   │           ├── PatientSearchStep.jsx
│   │           ├── PlanCatalogStep.jsx
│   │           ├── AddressSlotStep.jsx
│   │           ├── OrderSummary.jsx
│   │           └── ReviewPayStep.jsx
│   │
│   └── pages/
│       │
│       ├── ── Auth ──────────────────────────────────────────────────────────
│       ├── LoginPage.js                  ← /nav-login (navigator email + password)
│       ├── RegisterPage.js               ← /register
│       │
│       ├── ── Navigator / Admin ─────────────────────────────────────────────
│       ├── DashboardPage.js              ← /dashboard
│       ├── PatientListPage.js            ← /patients
│       ├── PatientDetailPage.js          ← /patients/:id (6 tabs incl. Lab Triage)
│       ├── PatientFormPage.js            ← /patients/new + /patients/:id/edit
│       ├── AppointmentsPage.js           ← /appointments
│       ├── BookAppointmentPage.js        ← /appointments/new
│       ├── AddressPage.js                ← /patients/:id/addresses
│       ├── DoctorsPage.js                ← /doctors
│       ├── UsersPage.js                  ← /users (ADMIN only)
│       ├── ProfilePage.js                ← /settings + /profile
│       │                                   3 tabs: Details | Edit Profile | Password
│       │                                   Edit Profile: PUT /api/navigators/{id}
│       ├── LabTriagePage.js              ← /lab-triage
│       ├── LabTestListPage.js            ← /lab-tests
│       ├── LabTestFormPage.js            ← /lab-tests/new
│       ├── LabTestFormPage.css
│       ├── LabTestOrderDetailPage.js     ← /lab-tests/orders/:orderId (navigator view)
│       ├── LabTestOrderDetailPage.css
│       ├── PreCallBriefingPage.js        ← /patients/:id/pre-call-briefing
│       ├── SlotPicker.js                 ← /book (public)
│       ├── WelcomePage.js                ← /welcome (WhatsApp entry, mounts ChatWidget)
│       │
│       ├── ── Doctor Portal ─────────────────────────────────────────────────
│       ├── DoctorPatientsPage.jsx        ← /doctor/patients
│       │                                   Stat strip + debounced search + table/cards
│       ├── DoctorPatientDetailPage.jsx   ← /doctor/patients/:patientId
│       │                                   Tabs: Overview | Key Findings | Disease Risk |
│       │                                         AI Action Plan | Lifestyle | Prescription | Notes
│       │                                   stripMarkdown() — strips **bold** from Claude text
│       │                                   ExpandableText — 220 char preview + Read more
│       ├── DoctorAppointmentsPage.jsx    ← /doctor/appointments
│       │                                   Filter tabs: upcoming | past | all
│       ├── DoctorPortal.css              ← Mobile-first, 768px breakpoint, navy+gold
│       │
│       ├── ── Patient Portal ────────────────────────────────────────────────
│       ├── PatientLoginPage.jsx          ← /login (OTP + Password tabs)
│       │                                   On success → /patient/chat
│       ├── ChatPage.jsx                  ← /patient/chat and /chat (alias)
│       │                                   Reads patient from localStorage directly
│       ├── PatientAppointmentsPage.jsx   ← /patient/appointments
│       ├── PatientBookAppointmentPage.jsx← /patient/appointments/book
│       ├── PatientLabTestsPage.jsx       ← /patient/lab-tests
│       ├── PatientLabTestOrderDetailPage.jsx ← /patient/lab-tests/:orderId
│       │                                   GET /api/lab-test-orders/{id}
│       ├── PatientOrderLabTestPage.jsx   ← /patient/lab-tests/order (3-step flow)
│       └── PatientSettingsPage.jsx       ← /patient/settings
│                                           Edit Profile: PUT /api/patients/{id}
│                                           Change Password: POST /api/patient-auth/change-password
```

---

## 🗺 Route Map

| Path | Component | Guard | Role |
|---|---|---|---|
| `/nav-login` | LoginPage | — | Public |
| `/login` | PatientLoginPage | — | Public |
| `/welcome` | WelcomePage | — | Public |
| `/book` | SlotPicker | — | Public |
| `/register` | RegisterPage | — | Public |
| `/` | Redirect → /dashboard or /doctor/patients | PrivateRoute | Any |
| `/dashboard` | DashboardPage | PrivateRoute | NAVIGATOR/ADMIN |
| `/patients` | PatientListPage | PrivateRoute | Any |
| `/patients/:id` | PatientDetailPage | PrivateRoute | Any |
| `/lab-triage` | LabTriagePage | PrivateRoute | Any |
| `/lab-tests` | LabTestListPage | PrivateRoute | Any |
| `/lab-tests/orders/:id` | LabTestOrderDetailPage | PrivateRoute | Any |
| `/settings` | ProfilePage | PrivateRoute | Any |
| `/users` | UsersPage | PrivateRoute | ADMIN |
| `/doctor/patients` | DoctorPatientsPage | PrivateRoute | DOCTOR |
| `/doctor/patients/:id` | DoctorPatientDetailPage | PrivateRoute | DOCTOR |
| `/doctor/appointments` | DoctorAppointmentsPage | PrivateRoute | DOCTOR |
| `/doctor/triage-reports` | Placeholder 🚧 | PrivateRoute | DOCTOR |
| `/patient/chat` | ChatPage | PatientRoute | PATIENT |
| `/chat` | ChatPage | PatientRoute | PATIENT |
| `/patient/appointments` | PatientAppointmentsPage | PatientRoute | PATIENT |
| `/patient/appointments/book` | PatientBookAppointmentPage | PatientRoute | PATIENT |
| `/patient/lab-tests` | PatientLabTestsPage | PatientRoute | PATIENT |
| `/patient/lab-tests/:orderId` | PatientLabTestOrderDetailPage | PatientRoute | PATIENT |
| `/patient/lab-tests/order` | PatientOrderLabTestPage | PatientRoute | PATIENT |
| `/patient/settings` | PatientSettingsPage | PatientRoute | PATIENT |

**Route guards:**
- `PrivateRoute` — checks `useAuth().user`; redirects to `/nav-login` if null
- `PatientRoute` — checks `localStorage.previu_patient`; redirects to `/login` if null
- DOCTOR role: root `/` and `/dashboard` redirect to `/doctor/patients`

---

## 🔌 API Reference — src/services/api.js

All calls go through Axios instance with `previu_token` Bearer header and 401 auto-logout.

```js
// ── Patients ─────────────────────────────────────────────────────────────────
patientAPI.list(params)                    // GET /api/patients (or /patients/search)
patientAPI.get(id)                         // GET /api/patients/{id}
patientAPI.create(data)                    // POST /api/patients
patientAPI.update(id, data)               // PUT /api/patients/{id}
patientAPI.delete(id)                      // DELETE /api/patients/{id}
patientAPI.stats()                         // GET /api/patients/stats/total-active

// ── Addresses ────────────────────────────────────────────────────────────────
addressAPI.listByPatient(patientId)
addressAPI.create(patientId, data)
addressAPI.update(patientId, addressId, data)
addressAPI.delete(patientId, addressId)

// ── Appointments ─────────────────────────────────────────────────────────────
appointmentAPI.listByPatient(patientId)
appointmentAPI.listUpcomingByPatient(patientId)
appointmentAPI.list(params)
appointmentAPI.create(data)
appointmentAPI.updateStatus(id, status)
appointmentAPI.cancel(id)
appointmentAPI.availableSlots(doctorId, date)

// ── Doctors ──────────────────────────────────────────────────────────────────
doctorAPI.list(params)
doctorAPI.get(id)
doctorAPI.create(data)
doctorAPI.update(id, data)
doctorAPI.delete(id)

// ── Health Records ────────────────────────────────────────────────────────────
healthRecordAPI.list(patientId, page, size)
healthRecordAPI.get(patientId, recordId)
healthRecordAPI.getDownloadUrl(patientId, recordId)
healthRecordAPI.upload(patientId, file, { recordType, drawDate, labName, notes, extractedText })
healthRecordAPI.saveExtractedText(patientId, recordId, extractedText)
healthRecordAPI.update(patientId, recordId, data)
healthRecordAPI.saveTriage(patientId, recordId, triageData)
healthRecordAPI.delete(patientId, recordId)
healthRecordAPI.getTriageResult(patientId, recordId)
healthRecordAPI.getTriageHistory(patientId)
healthRecordAPI.updateActionPlanChecks(patientId, recordId, json)

// ── Lab Tests (Thyrocare proxy) ───────────────────────────────────────────────
labTestAPI.catalogList(params)             // GET /api/labtest/catalog/list
labTestAPI.slotsSearch(payload)            // POST /api/labtest/slots/search
labTestAPI.createOrder(payload)            // POST /api/labtest/orders
labTestAPI.getOrder(orderId, params)       // GET /api/labtest/orders/{orderId}

// ── Lab Test Orders (persisted) ───────────────────────────────────────────────
labTestOrderAPI.list(params)               // GET /api/lab-test-orders
labTestOrderAPI.get(id)                    // GET /api/lab-test-orders/{id}
labTestOrderAPI.create(data)               // POST /api/lab-test-orders
labTestOrderAPI.update(id, data)           // PUT /api/lab-test-orders/{id}
labTestOrderAPI.refundRequest(data)        // POST /api/lab-test-orders/refund-request

// ── Navigators ────────────────────────────────────────────────────────────────
navigatorAPI.list()
navigatorAPI.get(id)
navigatorAPI.create(data)
navigatorAPI.update(id, data)              // PUT /api/navigators/{id} ✅ PRESENT
navigatorAPI.toggleActive(id)
navigatorAPI.changePassword(id, data)

// ── Pre-Call Briefing ─────────────────────────────────────────────────────────
preCallBriefingAPI.get(patientId)

// ── Payments ──────────────────────────────────────────────────────────────────
paymentAPI.sendPaymentLink(data)

// ── WATI WhatsApp ─────────────────────────────────────────────────────────────
watiAPI.sendActionPlan(toPhone, patientName, messageText)
watiAPI.sendTemplate(toPhone, templateName, broadcastName, parameters)

// ── Stats ─────────────────────────────────────────────────────────────────────
statsAPI.dashboard()
statsAPI.appointments(date)
statsAPI.patients()
```

---

## 🔌 Doctor API — src/services/doctorApi.js

```js
// All calls pass doctorEmail (from useAuth().user.email) — NOT doctorId
doctorPatientAPI.list({ doctorEmail, page, size, search })
doctorPatientAPI.getDetail(patientId, doctorEmail)
triageReportAPI.listByPatient(patientId)
doctorActionItemAPI.listByPatient(patientId)
doctorActionItemAPI.create({ patientId, doctorEmail, description, priority })
doctorActionItemAPI.update(id, { completed })          // PUT /api/doctor/action-items/{id}
doctorNoteAPI.listByPatient(patientId)
doctorNoteAPI.create({ patientId, doctorEmail, content })

// DoctorAppointmentsPage uses api.get directly:
api.get('/doctor/appointments', { params: { doctorEmail, filter } })
// filter = 'upcoming' | 'past' | 'all'
```

⚠ **Known stale comment in doctorApi.js:** `doctorPatientAPI.list` JSDoc says `doctorId` but actual param passed is `doctorEmail`.

---

## 💬 Patient Chat Architecture

```
PatientLoginPage / WelcomePage
  → previu_token + previu_patient → localStorage
  ↓
ChatWidget (WelcomePage floating) or ChatPage (/patient/chat or /chat)
  → useChat.js (state, streaming, tool deduplication)
  → chatService.js
  → POST /api/chat/message  (SSE — text/event-stream)
  → on tool_use → toolRouter.js → Previu APIs
  → tool_result → next POST /api/chat/message
  → max 5 iterations, early break if all results are errors
```

**Token optimisation:**
- `pruneCatalogFromHistory()` — replaces catalog tool_result with a summary once a test is selected
- `trimToolResult()` — catalog trimmed to 20 items, essential fields only, **sku.type always included**
- Backend `ChatService.java` trims conversation history to last 10 messages

---

## ⚙️ toolRouter.js — Key Rules

| Rule | Detail |
|---|---|
| `normaliseContactNumber()` | Top-level contact → `+91-XXXXXXXXXX` |
| `normalisePatientContactNumber()` | Patient-level contact → plain 10-digit (no prefix) |
| `normaliseType()` | Trusts valid catalog types (OFFER/SSKU/PSKU/OSKU); remaps Package/SKU → SSKU only |
| `stripFalseValues()` | Recursively strips all `false` booleans (Thyrocare rejects any `false`) |
| `REQUIRED_FALSE_FIELDS` | Whitelist preserving `isReportHardCopyRequired` + `isPdpcOrder` through strip |
| `refOrderNo` | Always overwritten: `PRV-{last8PatientId}-{last6Timestamp}` = max 19 chars |
| Item fields | Whitelisted to `id, type, name, origin` only — no catalog boolean spread |
| Documents default | `{ attributes: '{}', documentPath: 'N/A', documentType: 'N/A' }` |
| `pincode` | Always coerced to `String()` |
| UUID validation | `doctorId` for `book_appointment` validated as UUID before sending |

---

## ✅ Completed Sprints

### Sprint 7 — Patient Portal (May 2026)
- [x] PatientContext + PatientLayout + PatientRoute guard
- [x] PatientAppointmentsPage, PatientBookAppointmentPage
- [x] PatientLabTestsPage, PatientOrderLabTestPage (3-step)
- [x] PatientLabTestOrderDetailPage (/patient/lab-tests/:orderId)
- [x] PatientSettingsPage (edit profile + change password)
- [x] ChatPage at /patient/chat and /chat alias
- [x] ProfilePage: Edit Profile tab (navigator name + phone)
- [x] Chat UI: navy+gold design tokens

### Sprint 7.1 — Thyrocare Lab Order Fixes (26 May 2026)
- [x] All toolRouter.js normalisers and safeguards (see toolRouter Key Rules above)
- [x] chatService.js trimToolResult() includes sku.type

### Sprint 8 — Doctor Portal (28 May 2026)
- [x] DoctorPatientsPage — stat strip, debounced search, responsive table/cards
- [x] DoctorPatientDetailPage — 7 tabs, stripMarkdown(), ExpandableText
- [x] DoctorAppointmentsPage — Upcoming/Past/All filter
- [x] doctorApi.js — full service layer
- [x] Layout.js role-based sidebar (hideForDoctor / doctorOnly)
- [x] DoctorPortal.css — mobile-first, navy+gold
- [x] App.js doctor portal routes + DOCTOR root redirect

---

## 🔧 Remaining TODO (Frontend)

- [ ] `/doctor/triage-reports` — placeholder in App.js; backend endpoint exists; **sidebar nav item not added to Layout.js yet**
- [ ] Doctor portal: mobile bottom tab bar for DOCTOR role (DoctorLayout component)
- [ ] Doctor portal: Full triage tabs in DoctorPatientDetailPage — add `claudeRawResponse` to TriageReportDto (backend), then render via existing `LabTriageEngine.js`
- [ ] Doctor portal: AI-accept action plan items → `source=AI_ACCEPTED` flow
- [ ] Fix stale comment in `doctorApi.js` — `doctorPatientAPI.list` says `doctorId` but passes `doctorEmail`
- [ ] Frontend: stale-data warning when `source="previu"` on lab order detail page
- [ ] Export patients CSV — button exists in PatientListPage, not wired
- [ ] Add "Forgot password" patient flow (OTP-based reset)
- [ ] Sprint 9 — Wearable Integration (Terra Phase 1) — patient "Connect your wearable" UI

---

## 🌿 Environment Variables

```bash
REACT_APP_API_URL=https://previuagenticplatform-production.up.railway.app/api
REACT_APP_GOOGLE_CLIENT_ID=<google-oauth-client-id>
REACT_APP_RAZORPAY_KEY_ID=<rzp_test_... or rzp_live_...>
```
