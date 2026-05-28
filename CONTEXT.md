# Previu Platform — Frontend Context

> Single source of truth for the Previu Patient Management Platform frontend.
> Read this at the start of every new chat session.
> Last updated: 28 May 2026

---

## 🌐 Live URLs

| Service | URL |
|---|---|
| Frontend (Vercel) | https://previu-nav-app.vercel.app |
| Backend (Railway) | https://previuagenticplatform-production.up.railway.app |
| Backend API base | https://previuagenticplatform-production.up.railway.app/api |
| GitHub (backend) | https://github.com/deepu-previu/PreviuAgenticPlatform |
| GitHub (frontend) | https://github.com/deepu-previu/previu-frontend |

---

## 👤 Admin Users

| Name | Email | Password | Role |
|---|---|---|---|
| Deepu Nair | deepu@previu.health | Previu@2026 | ADMIN |
| Rakesh Kumar | rakesh@previu.health | Previu@2026 | ADMIN |

---

## 🏗 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, React Router v6, Axios |
| Styling | Custom CSS design system (no Tailwind/MUI) |
| Fonts | DM Sans (body), Playfair Display (headings), DM Mono |
| Backend | Spring Boot 3.2, Java 17 |
| Database | PostgreSQL (Railway managed) |
| Auth | JWT — navigator: `previu_token` + `previu_user`; patient: `previu_token` + `previu_patient` |
| AI / LLM | Anthropic Claude Sonnet 4 (proxied via Spring Boot — never called from browser) |
| ML Model | Random Forest — 50 pure-JS decision trees, runs in-browser (RFModel.js) |
| File storage | Railway native bucket (collected-pantry-wz6wibew) — S3-compatible via t3.storageapi.dev |
| Webhooks | WATI (WhatsApp), Calendly |
| Deploy frontend | Vercel (manual CLI deploy — `npx vercel deploy build --prod`) |
| Deploy backend | Railway (auto-deploy from GitHub push) |

---

## 📁 Frontend File Structure

```
previu-frontend/
├── public/
│   └── index.html
├── src/
│   ├── index.css              ← Full design system + mobile responsive
│   ├── index.js
│   ├── App.js                 ← All routes + PatientProvider + PatientRoute guard
│   ├── context/
│   │   ├── AuthContext.js     ← useAuth() — navigator JWT auth
│   │   │                        {id, email, name, firstName, lastName, role}
│   │   │                        401 interceptor in api.js → /nav-login
│   │   └── PatientContext.js  ← Sprint 7 — usePatient() — patient session
│   │                            reads previu_patient from localStorage
│   │                            logout() clears previu_token + previu_patient → /login
│   ├── services/
│   │   ├── api.js             ← All Axios API calls (navigator portal)
│   │   │                        navigatorAPI.update(id, data) ← ADD if missing
│   │   │                        labTestAPI, patientAPI, appointmentAPI, doctorAPI, etc.
│   │   ├── doctorApi.js       ← Sprint 8 — Doctor portal API calls
│   │   │                        doctorPatientAPI.list(params) — GET /api/doctor/patients?doctorEmail=
│   │   │                        doctorPatientAPI.getDetail(patientId, doctorEmail)
│   │   │                        triageReportAPI.listByPatient(patientId) — read-only from triage_results
│   │   │                        doctorActionItemAPI.listByPatient / create / update
│   │   │                        doctorNoteAPI.listByPatient / create
│   │   │                        ⚠ All calls use doctorEmail not doctorId — JWT subject is email
│   │   ├── chatService.js     ← Patient chat SSE streaming
│   │   │                        pruneCatalogFromHistory() — removes catalog once test selected
│   │   │                        trimToolResult() — catalog trimmed to 20 items
│   │   │                        ⚠ trimToolResult MUST include sku.type — Thyrocare requires
│   │   │                          exact type from catalog in order items (Sprint 7.1 fix)
│   │   │                        loop cap: 5 iterations, early break on all-error results
│   │   └── toolRouter.js      ← Claude tool_use executor
│   │                            book_appointment: UUID validation for doctorId
│   │                            order_lab_test: buildSafeSlotRequest(), buildCompleteOrderRequest()
│   │                            normaliseContactNumber(): top-level → +91-XXXXXXXXXX
│   │                            normalisePatientContactNumber(): patient-level → plain 10-digit
│   │                            normaliseType(): trusts valid catalog types (OFFER/SSKU/PSKU/OSKU)
│   │                              only remaps known-bad aliases: Package/SKU → SSKU
│   │                            stripFalseValues(): strips all false booleans recursively
│   │                              REQUIRED_FALSE_FIELDS whitelist preserves:
│   │                              isReportHardCopyRequired + isPdpcOrder
│   │                            refOrderNo: PRV-{last8ofPatientId}-{last6ofTimestamp}
│   │                              always-overwritten (Claude bypasses if(!o.attributes) guard)
│   │                              max 19 chars — within Thyrocare 25-char limit
│   │                            item fields whitelisted: id, type, name, origin only
│   │                            documents default: {attributes:'{}', documentPath:'N/A', documentType:'N/A'}
│   │                            pincode always coerced to String()
│   ├── hooks/
│   │   └── useChat.js         ← Chat state, streaming, tool deduplication
│   ├── utils/
│   │   ├── triageUtils.js
│   │   └── whatsappUtils.js
│   ├── components/
│   │   ├── Layout.js          ← Navigator AppShell (Topbar + Sidebar)
│   │   ├── PatientLayout.js   ← Sprint 7 — Patient AppShell
│   │   │                        same CSS classes as Layout.js
│   │   │                        PATIENT_NAV: Chat, Appointments, Book, Lab Tests,
│   │   │                        Order Lab Test, Settings
│   │   ├── labtriage/
│   │   ├── healthrecords/
│   │   └── features/
│   │       └── chat/
│   │           ├── ChatWidget.jsx   ← floating bubble — navy + gold ring
│   │           ├── ChatWindow.jsx   ← navy header, cream canvas, gold send button
│   │           ├── MessageBubble.jsx ← navy user bubbles, timestamps, avatar
│   │           ├── ToolStatusCard.jsx ← gold pill
│   │           └── QuickReplyChip.jsx ← gold chips
│   └── pages/
│       ├── LoginPage.js            ← navigator at /nav-login
│       ├── PatientLoginPage.jsx    ← patient at /login (OTP + Password tabs)
│       │                             redirects to /patient/chat on success
│       ├── ChatPage.jsx            ← /patient/chat — PatientAppShell + ChatWindow
│       │                             reads patient from localStorage directly (no context dep)
│       ├── WelcomePage.js          ← /welcome — WhatsApp token entry, mounts ChatWidget
│       ├── ProfilePage.js          ← UPDATED Sprint 7 — 3 tabs: Details, Edit Profile, Password
│       │                             Edit Profile: PUT /api/navigators/{id}
│       ├── PatientAppointmentsPage.jsx  ← /patient/appointments
│       ├── PatientBookAppointmentPage.jsx ← /patient/appointments/book
│       ├── PatientLabTestsPage.jsx      ← /patient/lab-tests
│       │                                  uses api.get('/lab-test-orders?patientId=...')
│       ├── PatientOrderLabTestPage.jsx  ← /patient/lab-tests/order
│       │                                  3-step: choose test → slots → confirm
│       ├── PatientSettingsPage.jsx      ← /patient/settings
│       │                                  Edit Profile: PUT /api/patients/{id}
│       │                                  Change Password: POST /api/patient-auth/change-password
│       ├── DashboardPage.js
│       ├── PatientListPage.js
│       ├── PatientDetailPage.js
│       ├── PatientFormPage.js
│       ├── AppointmentsPage.js
│       ├── BookAppointmentPage.js
│       ├── AddressPage.js
│       ├── DoctorsPage.js
│       ├── UsersPage.js
│       ├── LabTriagePage.js
│       ├── LabTestListPage.js
│       ├── LabTestFormPage.js
│       ├── LabTestOrderDetailPage.js
│       ├── SlotPicker.js
│       ├── RegisterPage.js
│       ├── PreCallBriefingPage.js
│       ├── DoctorPatientsPage.jsx      ← Sprint 8 — /doctor/patients
│       │                                  patient list with stat strip, search, table/card layout
│       │                                  uses doctorEmail param (not doctorId — JWT subject is email)
│       ├── DoctorPatientDetailPage.jsx ← Sprint 8 — /doctor/patients/:patientId
│       │                                  tabbed: Overview, Triage reports, Action plan, Notes
│       │                                  AI action plan (read-only, gold) + Doctor action plan (interactive, navy)
│       │                                  stripMarkdown() + ExpandableText for Claude triage text
│       ├── DoctorAppointmentsPage.jsx  ← Sprint 8 — /doctor/appointments
│       │                                  Upcoming/Past/All filter tabs
│       │                                  filtered by logged-in doctor only
│       └── DoctorPortal.css            ← Sprint 8 — shared styles for all doctor portal pages
├── vercel.json
├── package.json
└── .env.example
```

---

## 🔀 Routing

| Route | Component | Access |
|---|---|---|
| `/doctor/patients` | `DoctorPatientsPage` | PrivateRoute (DOCTOR role) |
| `/doctor/patients/:patientId` | `DoctorPatientDetailPage` | PrivateRoute (DOCTOR role) |
| `/doctor/appointments` | `DoctorAppointmentsPage` | PrivateRoute (DOCTOR role) |
| `/doctor/triage-reports` | `Placeholder` | PrivateRoute (DOCTOR role) |
| `/login` | `PatientLoginPage` | Public — OTP or password |
| `/nav-login` | `LoginPage` | Public — navigator email/password |
| `/patient/chat` | `ChatPage` | PatientRoute |
| `/patient/appointments` | `PatientAppointmentsPage` | PatientRoute |
| `/patient/appointments/book` | `PatientBookAppointmentPage` | PatientRoute |
| `/patient/lab-tests` | `PatientLabTestsPage` | PatientRoute |
| `/patient/lab-tests/order` | `PatientOrderLabTestPage` | PatientRoute |
| `/patient/settings` | `PatientSettingsPage` | PatientRoute |
| `/chat` | `ChatPage` | PatientRoute (legacy alias) |
| `/welcome` | `WelcomePage` | Public |
| `/dashboard` and all `/` routes | various | PrivateRoute (navigator JWT) |

`PrivateRoute` → `/nav-login` on missing navigator session.
`PatientRoute` → `/login` on missing `previu_patient` in localStorage.

---

## 🔑 localStorage Keys

| Key | Contains | Set by | Read by |
|---|---|---|---|
| `previu_token` | JWT string | Navigator login, PatientLoginPage, WelcomePage | api.js interceptor, chatService.js, toolRouter.js |
| `previu_user` | Navigator user object | AuthContext | AuthContext |
| `previu_patient` | `{id, firstName, lastName, phone, email}` | PatientLoginPage, WelcomePage | ChatPage, PatientLayout, PatientContext, PatientSettingsPage |

---

## 🎨 Design System

**Brand Colors (navigator portal + patient portal):**
```css
--brand-dark:   #0d1e35   /* navy — header, sidebar, user bubbles */
--brand-accent: #b8843a   /* gold — send button, active tabs, chips */
--bg-canvas:    #f0ece4   /* cream — message canvas */
--bg-surface:   #ffffff   /* cards */
```

**Fonts:** DM Sans, Playfair Display, DM Mono  
**Mobile breakpoint:** 768px

---

## 🔌 API — src/services/api.js

Key APIs used by patient portal (all go through Axios interceptor with `previu_token`):

```js
// Appointments
appointmentAPI.listByPatient(patientId)
appointmentAPI.availableSlots(doctorId, date)
appointmentAPI.create(data)

// Doctors
doctorAPI.list()

// Lab tests
labTestAPI.catalogList(params)
labTestAPI.slotsSearch(payload)
labTestAPI.createOrder(payload)

// Lab test orders (patient views their own)
api.get(`/lab-test-orders?patientId=${id}&page=0&size=20`)

// Patient profile update
api.put(`/patients/${id}`, data)

// Navigator profile update — ADD IF MISSING
navigatorAPI.update(id, data)  // PUT /api/navigators/{id}

// Doctor portal (Sprint 8) — all in doctorApi.js
doctorPatientAPI.list({ doctorEmail, page, size, search })
doctorPatientAPI.getDetail(patientId, doctorEmail)
triageReportAPI.listByPatient(patientId)
doctorActionItemAPI.listByPatient(patientId)
doctorActionItemAPI.create({ patientId, doctorEmail, description, priority })
doctorActionItemAPI.update(id, { completed })
doctorNoteAPI.listByPatient(patientId)
doctorNoteAPI.create({ patientId, doctorEmail, content })
// GET /api/doctor/appointments?doctorEmail=&filter=upcoming|past|all  (via api.get)
```

---

## 💬 Patient Chat Architecture

```
PatientLoginPage / WelcomePage → previu_token + previu_patient → localStorage
ChatWidget (WelcomePage floating bubble) or ChatPage (/patient/chat)
  → useChat → chatService.js
  → POST /api/chat/message (SSE)
  → tool_use → toolRouter.js → Previu APIs
  → result → next /api/chat/message (max 5 iterations)
```

**Token optimisation:**
- `pruneCatalogFromHistory()` — replaces catalog tool_result with summary once test selected
- `trimToolResult()` — catalog trimmed to 20 items + essential fields only (~300 tokens vs 8k+)
- History trimmed to last 10 messages in `ChatService.java`

---

## ✅ Completed Features

### Sprint 1–6 (unchanged — see history)

### Sprint 7 — Patient Portal + Bug Fixes (May 2026)
- [x] PatientContext + usePatient() hook
- [x] PatientLayout — PatientAppShell matching navigator portal exactly
- [x] PatientRoute guard in App.js + PatientProvider wrapping
- [x] PatientAppointmentsPage (/patient/appointments)
- [x] PatientBookAppointmentPage (/patient/appointments/book)
- [x] PatientLabTestsPage (/patient/lab-tests) — uses api.get not raw fetch
- [x] PatientOrderLabTestPage (/patient/lab-tests/order) — 3-step flow
- [x] PatientSettingsPage (/patient/settings) — edit profile + change password
- [x] PatientLoginPage redirect fixed /chat → /patient/chat
- [x] ChatPage reads patient from localStorage directly (no context dependency)
- [x] ProfilePage: Edit Profile tab added (navigator name + phone update)
- [x] Chat UI: navy+gold design tokens matching navigator portal
- [x] toolRouter: buildCompleteOrderRequest() with all Thyrocare fields
- [x] toolRouter: normaliseType() module-scoped, UUID doctorId validation
- [x] chatService: pruneCatalogFromHistory() + trimToolResult()
- [x] chatService: loop cap 5, early break on errors
- [x] Fix: OTP login normalisePhone() in all PatientAuthService methods
- [x] Fix: password login normalisePhone() in loginWithPassword() + setPassword()
- [x] Fix: buildAuthResponse() uses storedPhone (DB value) as JWT subject
- [x] Fix: createPatient() normaliseForDuplicateCheck() before phone duplicate check
- [x] Fix: SocialAuthService uses sendTemplate("patient_otp_auth") not send()
- [x] Fix: OtpTokenRepository main branch restored (findByPhone + deleteByPhone)

### Sprint 7.1 — Thyrocare Lab Order Fixes (26 May 2026)
- [x] Fix: `toolRouter.js` — `input` → `toolInput` in `buildCompleteOrderRequest` (ReferenceError silently crashed tool loop)
- [x] Fix: `toolRouter.js` — `normaliseContactNumber()` for top-level `+91-XXXXXXXXXX` format
- [x] Fix: `toolRouter.js` — `normalisePatientContactNumber()` added — patient-level plain 10-digit (no +91- prefix)
- [x] Fix: `toolRouter.js` — `refOrderNo` truncated to `PRV-{8}-{6}` = 19 chars (Thyrocare max 25)
- [x] Fix: `toolRouter.js` — `refOrderNo` always-overwritten unconditionally (Claude bypassed `if(!o.attributes)` guard)
- [x] Fix: `toolRouter.js` — item fields whitelisted to `id, type, name, origin` only (catalog booleans leaked in via `...item` spread)
- [x] Fix: `toolRouter.js` — `stripFalseValues()` recursive cleaner — Thyrocare rejects any `false` in payload
- [x] Fix: `toolRouter.js` — `REQUIRED_FALSE_FIELDS` whitelist preserves `isReportHardCopyRequired` + `isPdpcOrder` through strip
- [x] Fix: `toolRouter.js` — `normaliseType()` now trusts valid catalog types; only remaps `Package/SKU → SSKU`; warns on unknown
- [x] Fix: `toolRouter.js` — `pincode` always coerced to `String()`
- [x] Fix: `toolRouter.js` — documents default `documentPath/documentType` changed from `''` to `'N/A'`
- [x] Fix: `chatService.js` — `trimToolResult()` now includes `sku.type` field (was stripped; Claude defaulted to SSKU)

### Sprint 8 — Doctor Portal (28 May 2026)
- [x] DoctorPatientsPage — patient list, stat strip, debounced search, table (desktop) / cards (mobile)
- [x] DoctorPatientDetailPage — tabbed detail: Overview, Triage reports, Action plan, Notes
- [x] Action plan: AI action plan (read-only, gold left border) + Doctor action plan (interactive, navy left border)
- [x] stripMarkdown() helper — strips **bold** from Claude-generated triage text
- [x] ExpandableText component — truncates triage text at 220 chars with Read more toggle
- [x] DoctorAppointmentsPage — /doctor/appointments with Upcoming/Past/All filter tabs
- [x] doctorApi.js — full API service layer for doctor portal
- [x] Layout.js — role-based sidebar: DOCTOR sees My Patients, Appointments, Triage Reports, Settings only
- [x] Layout.js — hideForDoctor flag hides navigator-only items (Dashboard, Patients, Lab Tests, Health Records, Doctors)
- [x] App.js — /doctor/patients, /doctor/patients/:patientId, /doctor/appointments, /doctor/triage-reports routes
- [x] DoctorPortal.css — mobile-first stylesheet, 768px desktop breakpoint, Previu navy+gold tokens
- [x] Fix: doctorEmail used throughout (not doctorId) — navigator JWT subject is email not UUID
- [x] Fix: AppShell wrapper added to all doctor portal pages for consistent nav/sidebar

---

## 🔧 Remaining TODO

- [ ] **OPEN:** Verify `AAROGYAM11` is valid Thyrocare order item ID — call `GET /api/labtest/catalog/list` and check raw `id` + `type` per SKU. Thyrocare OFFER-type IDs look like `PROJ1019763`, not `AAROGYAM11`
- [ ] navigatorAPI.update(id, data) — add to api.js + SecurityConfig HEALTH_NAVIGATOR role
- [ ] WATI: create + approve `patient_credentials` template (3 params: name, phone, password)
- [ ] Add "Forgot password" patient flow (OTP-based reset)
- [ ] Draw dates in Trajectory PDF section
- [ ] Export patients CSV — button exists, not wired
- [ ] Radiology triage — Claude Vision
- [ ] Sprint 9 — Wearable Integration (Terra Phase 1)
- [ ] Frontend: display source="previu" stale-data warning on lab order detail page
- [ ] Doctor portal: primaryCondition field returns null — add to patients table or derive from triage results
- [ ] Doctor portal: Triage Reports page (/doctor/triage-reports) — currently a placeholder
- [ ] Doctor portal: Priority 2 — mobile bottom tab bar for DOCTOR role (DoctorLayout component)
- [ ] Doctor portal: Full triage tabs (Disease Risk, All Markers, Trajectory, Convergence) in patient detail — requires adding `claudeRawResponse` to `TriageReportDto` and reusing existing `LabTriageEngine.js`. Currently showing Overview, Key Findings, Action Plan, Lifestyle only. `claudeRawResponse` already exists on `TriageResult.java` — just needs passing through the DTO and rendering via `LabTriageEngine.js`.
