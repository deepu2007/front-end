# Previu Platform — Project Context

> This file is the single source of truth for the Previu Patient Management Platform.
> Read this at the start of every new chat session to get full context.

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
| Auth | JWT (BCrypt passwords) |
| AI / LLM | Anthropic Claude Sonnet 4 (proxied via Spring Boot backend) |
| ML Model | Random Forest — 50 pure-JS decision trees, runs in-browser (no server) |
| File storage | Not yet implemented (S3 planned) |
| Webhooks | WATI (WhatsApp), Calendly |
| Deploy frontend | Vercel (manual CLI deploy — `npx vercel deploy build --prod`) |
| Deploy backend | Railway (auto-deploy from GitHub push) |

---

## 📁 Frontend Structure

```
previu-frontend/
├── public/
│   └── index.html
├── src/
│   ├── index.css          ← Full design system + mobile responsive
│   ├── index.js
│   ├── App.js             ← All routes defined here (includes /lab-triage)
│   ├── logo.png           ← Previu logo (needs transparent background PNG)
│   ├── context/
│   │   └── AuthContext.js ← JWT auth, stores {id, email, name, firstName, lastName, role}
│   ├── services/
│   │   └── api.js         ← All API calls: patientAPI, appointmentAPI, addressAPI,
│   │                         doctorAPI, navigatorAPI, statsAPI
│   ├── components/
│   │   ├── Layout.js      ← Topbar, Sidebar (with profile+logout), AppShell
│   │   └── labtriage/
│   │       ├── LabTriageEngine.js  ← Core dual-model triage UI (Claude AI + Random Forest)
│   │       ├── LabTriageTab.js     ← Thin wrapper used inside PatientDetailPage tab
│   │       ├── RFModel.js          ← Pure-JS Random Forest (50 trees, in-browser)
│   │       └── labtriage.css       ← Triage-specific styles using Previu brand tokens
│   └── pages/
│       ├── LoginPage.js
│       ├── DashboardPage.js
│       ├── PatientListPage.js
│       ├── PatientDetailPage.js   ← 6 tabs: Overview, Appointments, Health Records,
│       │                             Addresses, Notes, Lab Triage
│       ├── PatientFormPage.js     ← Add + Edit patient
│       ├── AppointmentsPage.js
│       ├── BookAppointmentPage.js ← Patient typeahead search + calendar + slots
│       ├── AddressPage.js
│       ├── DoctorsPage.js
│       ├── UsersPage.js           ← Admin only
│       ├── ProfilePage.js
│       └── LabTriagePage.js       ← Standalone Lab Triage page (sidebar nav item)
├── vercel.json
├── package.json
└── .env.example
```

---

## 🎨 Design System

**Brand Colors (from previu.health):**
```css
--brand-dark:   #0d1e35   /* dark navy — sidebar, topbar, primary buttons */
--brand-accent: #b8843a   /* gold — CTAs, active nav, highlights */
--brand-green:  #2d7a4f   /* logo green */
--bg-canvas:    #f0ece4   /* warm cream page background */
--bg-surface:   #ffffff   /* card backgrounds */
```

**Fonts:** DM Sans (Google Fonts), Playfair Display, DM Mono

**Mobile breakpoint:** 768px — hamburger drawer sidebar, single-column grids, card-style tables

---

## 🔌 Backend API Endpoints

### Auth
- `POST /api/auth/login` → `{ token, email, firstName, lastName, role, id }`
- `POST /api/auth/register`

### Patients
- `GET  /api/patients?page=0&size=10`
- `GET  /api/patients/search?searchTerm=xxx`
- `GET  /api/patients/{id}`
- `POST /api/patients`
- `PUT  /api/patients/{id}`
- `DELETE /api/patients/{id}` (soft delete — sets isActive=false)
- `GET  /api/patients/stats/total-active` → `{ totalActive: N }`

### Addresses
- `GET    /api/patients/{patientId}/addresses`
- `POST   /api/patients/{patientId}/addresses`
- `PUT    /api/patients/{patientId}/addresses/{addressId}`
- `DELETE /api/patients/{patientId}/addresses/{addressId}`

### Appointments
- `GET    /api/appointments?page=0&size=20`
- `GET    /api/appointments/{id}`
- `GET    /api/appointments/patient/{patientId}`
- `GET    /api/appointments/patient/{patientId}/upcoming`
- `POST   /api/appointments`
- `PATCH  /api/appointments/{id}/status` body: `{ status: "CONFIRMED" }`
- `DELETE /api/appointments/{id}` (cancels)
- `GET    /api/appointments/available-slots?doctorId=xxx&date=2026-05-10`

### Doctors
- `GET    /api/doctors`
- `GET    /api/doctors/{id}`
- `POST   /api/doctors`
- `PUT    /api/doctors/{id}`
- `DELETE /api/doctors/{id}`

### Navigators (User Management — Admin only)
- `GET    /api/navigators`
- `GET    /api/navigators/{id}`
- `POST   /api/navigators`
- `PUT    /api/navigators/{id}`
- `PATCH  /api/navigators/{id}/toggle-active`
- `PATCH  /api/navigators/{id}/change-password`

### Stats
- `GET /api/stats/dashboard` → `{ totalActive, totalPatients, newThisMonth, newThisWeek, appointmentsToday, appointmentsPending, appointmentsConfirmed, appointmentsThisMonth }`
- `GET /api/stats/appointments?date=YYYY-MM-DD`
- `GET /api/stats/patients`

### Triage (AI proxy — requires JWT)
- `POST /api/triage/cardiac` body: `{ labText: string }` → `{ result: string (JSON), success: bool, error: string }`
  - Proxies lab text to Anthropic Claude Sonnet 4 server-side
  - API key stored as Railway env var `anthropic.api.key`
  - Returns structured JSON: risk_level, risk_score, markers[], key_findings, recommendation, missing_markers[]

### Webhooks (no auth required)
- `POST /webhook/whatsapp` — WATI WhatsApp messages
- `POST /webhook/calendly` — Calendly booking events
- `POST /webhook/results`
- `GET  /slots` — Available slots for WATI chatbot

---

## 📦 Key Backend Files

| File | Package | Notes |
|---|---|---|
| `SecurityConfig.java` | `config` | CORS allows `*.vercel.app`, OPTIONS preflight permitted |
| `AppConfig.java` | `patient.config` | RestTemplate bean |
| `Patient.java` | `patient.entity` | Has addresses + appointments relationships |
| `PatientAppointment.java` | `patient.entity` | Has Calendly fields, appointmentType, consultationMode |
| `PatientDTO.java` | `patient.dto` | Fields: phone, dateOfBirth, bloodType, medicalHistory, emergencyContact*, currentMedications, status |
| `AppointmentDTO.java` | `patient.dto` | Has SlotsResponse, AvailableSlot, CalendlyBookRequest |
| `TriageController.java` | `patient.controller` | POST /api/triage/cardiac — Anthropic proxy |
| `TriageService.java` | `patient.service` | Calls Anthropic API using RestTemplate, returns raw JSON string |
| `TriageDTO.java` | `patient.dto` | TriageRequest { labText }, TriageResponse { result, success, error } |
| `StatsController.java` | `patient.controller` | Dashboard stats |
| `NavigatorController.java` | `patient.controller` | User management |
| `WebhookController.java` | `webhooks` | Calendly + WATI |

---

## 🗄 Database Migrations Run

| Migration | Description |
|---|---|
| V2__add_patient_new_fields.sql | Added: current_medications, emergency_contact_name/phone/relationship, status, date_of_birth |
| V3__add_appointment_calendly_fields.sql | Added: appointment_type, consultation_mode, calendly_event_uri, calendly_reschedule_url, calendly_cancel_url |
| create_admin_users.sql | Created deepu@previu.health and rakesh@previu.health as ADMIN |

---

## 🚀 Deployment Instructions

### Frontend
```bash
cd previu-frontend
npm run build
npx vercel deploy build --prod
# Link to: previu-health/previu-nav-app
```

### Backend
Push to GitHub → Railway auto-deploys from `main` branch.

### Environment Variables

**Vercel:**
```
REACT_APP_API_URL = https://previuagenticplatform-production.up.railway.app/api
```

**Railway (Spring Boot):**
```
JWT_SECRET = <set>
SPRING_DATASOURCE_URL = <set>
calendly.api.token = <set>
calendly.event.type.uri = <set>
anthropic.api.key = <set>       ← NEW — required for Lab Triage
```

---

## ✅ Completed Features

- [x] Login / JWT auth
- [x] Dashboard with live stats (8 stat cards)
- [x] Patient list — search, filter, pagination
- [x] Add / Edit patient — all fields
- [x] Patient detail — 6 tabs (Overview, Appointments, Health Records, Addresses, Notes, Lab Triage)
- [x] Address management — add, edit, delete
- [x] Book appointment — patient search typeahead, calendar, time slots
- [x] Appointment history — list, cancel
- [x] Doctors management — add, edit, toggle availability
- [x] User management — admin-only, create/edit/disable, password reset
- [x] Profile page — view details, change password
- [x] Calendly integration — slot fetch, webhook sync to DB
- [x] Mobile responsive — hamburger drawer, card tables, single-column forms
- [x] Previu brand colors + logo
- [x] **Lab Triage — standalone page** (`/lab-triage`) in sidebar nav
- [x] **Lab Triage — patient tab** (6th tab in PatientDetailPage, passes patient context)
- [x] **Lab Triage — PDF upload** (client-side text extraction via pdf.js CDN)
- [x] **Lab Triage — Claude AI model** (proxied via Spring Boot `/api/triage/cardiac`)
- [x] **Lab Triage — Random Forest model** (50 pure-JS trees, runs entirely in-browser)
- [x] **Lab Triage — dual model results** shown side-by-side with agreement/disagreement banner
- [x] **Lab Triage — honest missing marker handling** (RF skips trees requiring absent markers, shows "Not tested" warning, reports X/50 trees used, penalises confidence score)

---

## 🔧 Remaining / TODO

- [ ] **Health Records** — file upload/download (S3 decision pending)
- [ ] **Lab Triage — unified preventive health report** — replace side-by-side score comparison with 3-layer clinical output: Acute Alert, 10-Year CVD Risk (consensus), Modifiable Risk Factors traffic light + plain-English "What this means for you" summary
- [ ] **Lab Triage — save results to Health Records** — wire triage output to `/api/health-records` once that endpoint exists
- [ ] **Settings page** — navigator profile edit
- [ ] **Logo** — needs transparent background PNG from designer
- [ ] **GitHub → Vercel auto-deploy** — blocked by Hobby plan team restriction; workaround is manual CLI deploy
- [ ] **Navigator stats** — `newThisWeek` added to `/stats/dashboard` but PatientRepository needs `countByCreatedAtBetween` verified
- [ ] **Appointment confirmation flow** — currently all booked as SCHEDULED; consider auto-confirm or navigator confirm step
- [ ] **Export patients** — Export button exists on UI but not wired up

---

## 🐛 Known Issues / Notes

- Vercel CLI shows "Unexpected error" after deploy but deployment actually succeeds — check dashboard to confirm
- GitHub push deployments are blocked on Hobby plan when commit author doesn't match Vercel account — use `npx vercel deploy build --prod` instead
- Logo currently uses SVG recreation — replace with transparent PNG when available
- `patientCode` field not returned by backend (no dedicated code column) — frontend generates `PRV-XXXXXXXX` from first 8 chars of UUID
- Phone numbers from test data show without formatting (e.g. `911000110001`) — consider adding formatting utility
- Lab Triage RF score vs Claude AI score will legitimately differ — RF answers "acute cardiac event pattern", Claude AI answers "overall cardiovascular risk". This is by design. Next iteration will unify into a single 3-layer preventive health report.
- Scanned/image-based PDFs cannot be text-extracted by pdf.js — user must paste text manually via "Paste Report" tab

---

## 🧠 Lab Triage — Architecture Notes

### How the dual-model triage works

```
User uploads PDF / pastes text / enters markers
        │
        ├─► pdf.js (CDN, in-browser) extracts text from PDF
        │
        ├─► POST /api/triage/cardiac  ──► Spring Boot ──► Anthropic API
        │         { labText }               TriageService    Claude Sonnet 4
        │                                                     returns JSON
        │
        └─► RFModel.js (in-browser, sync)
              parseMarkersForRF(claudeMarkers)
              runRandomForest(features)
              50 decision trees — only trees whose required features
              are present in the report actually vote
              Missing markers → excluded, shown as "Not tested"
              Confidence penalised by missing feature importance weight
```

### RF Model design decisions
- **No median filling** — missing markers are excluded, not substituted
- **Tree skipping** — each tree returns `null` if it needs an absent feature; null votes are discarded
- **Transparent coverage** — result includes `treesUsed / totalTrees` and `missingKeys[]`
- **Confidence penalty** — `confidence = agreement × (1 - sum of missing feature weights)`
- **Feature importance** weights from Cleveland Heart Disease dataset literature

### Why Claude and RF scores differ
- Claude AI answers: "What is this person's overall long-term cardiovascular risk?" — reasons holistically, penalises missing markers conservatively
- RF answers: "Do the available markers match an acute cardiac event pattern?" — only scores what is present, neutral on missing data
- These are complementary, not contradictory. Next iteration will present them as a unified 3-layer clinical opinion.
