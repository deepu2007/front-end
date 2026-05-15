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
| File storage | Railway native bucket (collected-pantry-wz6wibew) — S3-compatible via t3.storageapi.dev |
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
│   ├── App.js             ← All routes defined here (includes /lab-triage, /records)
│   ├── logo.png           ← Previu logo (needs transparent background PNG)
│   ├── context/
│   │   └── AuthContext.js ← JWT auth, stores {id, email, name, firstName, lastName, role}
│   ├── services/
│   │   └── api.js         ← All API calls: patientAPI, appointmentAPI, addressAPI,
│   │                         doctorAPI, navigatorAPI, statsAPI, healthRecordAPI
│   ├── components/
│   │   ├── Layout.js      ← Topbar, Sidebar (with profile+logout), AppShell
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js  ← Core dual-model triage UI (Claude AI + Random Forest)
│   │   │   ├── LabTriageTab.js     ← Thin wrapper used inside PatientDetailPage tab
│   │   │   ├── RFModel.js          ← Pure-JS Random Forest (50 trees, in-browser)
│   │   │   └── labtriage.css       ← Triage-specific styles using Previu brand tokens
│   │   └── healthrecords/
│   │       └── HealthRecordsTab.js ← Full health records UI (upload modal, timeline,
│   │                                  type filters, download, delete, acute alert banner)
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
- `GET /api/stats/dashboard`
- `GET /api/stats/appointments?date=YYYY-MM-DD`
- `GET /api/stats/patients`

### Triage (AI proxy — requires JWT)
- `POST /api/triage/cardiac` body: `{ labText: string }` → `{ result: string (JSON), success: bool, error: string }`

### Health Records (requires JWT)
- `GET    /api/patients/{patientId}/health-records` → list all latest records ordered by draw date desc
- `GET    /api/patients/{patientId}/health-records/{id}` → single record
- `POST   /api/patients/{patientId}/health-records` → multipart upload (file + form fields)
- `GET    /api/patients/{patientId}/health-records/{id}/download` → `{ downloadUrl, expiresAt, fileName }` — pre-signed URL, 15 min TTL
- `PATCH  /api/patients/{patientId}/health-records/{id}` → update metadata
- `PATCH  /api/patients/{patientId}/health-records/{id}/extracted-text` → body: `{ extractedText }` — called after client-side pdf.js extraction
- `POST   /api/patients/{patientId}/health-records/{id}/triage` → save triage result
- `DELETE /api/patients/{patientId}/health-records/{id}` → hard delete from bucket + DB

### Webhooks (no auth required)
- `POST /webhook/whatsapp` — WATI WhatsApp messages
- `POST /webhook/calendly` — Calendly booking events
- `POST /webhook/results`
- `GET  /slots` — Available slots for WATI chatbot

---

## 📦 Key Backend Files

| File | Package | Notes |
|---|---|---|
| `SecurityConfig.java` | `config` | CORS allows `*.vercel.app`, DELETE health-records restricted to ADMIN/HEALTH_NAVIGATOR |
| `AppConfig.java` | `patient.config` | RestTemplate bean |
| `StorageConfig.java` | `patient.config` | AWS SDK v2 S3Client + S3Presigner wired to Railway bucket (t3.storageapi.dev, virtual-hosted style, region auto) |
| `Patient.java` | `patient.entity` | Has addresses + appointments relationships |
| `HealthRecord.java` | `patient.entity` | @Enumerated(STRING) with VARCHAR columns (no custom PG enum types) |
| `TriageResult.java` | `patient.entity` | Stores Claude AI + RF model outputs + consensus + lifestyle recommendation |
| `HealthRecordDTO.java` | `patient.dto` | UploadRequest, UpdateRequest, Response, DownloadUrlResponse |
| `TriageResultDTO.java` | `patient.dto` | SaveRequest, Summary, Response |
| `HealthRecordRepository.java` | `patient.repository` | Plain JPQL queries — markOlderVersionsNotLatest uses JPQL (columns are VARCHAR) |
| `TriageResultRepository.java` | `patient.repository` | Acute alert queries, longitudinal triage lookups |
| `StorageService.java` | `patient.service` | R2 upload, pre-signed URL gen (15 min TTL), delete |
| `HealthRecordService.java` | `patient.service` | Upload orchestration, status routing, triage save, consensus logic |
| `HealthRecordController.java` | `patient.controller` | 8 REST endpoints |
| `TriageController.java` | `patient.controller` | POST /api/triage/cardiac — Anthropic proxy |

---

## 🗄 Database Migrations Run

| Migration | Description |
|---|---|
| V1 | create patient management tables |
| V2__add_patient_new_fields.sql | Added: current_medications, emergency_contact_name/phone/relationship, status, date_of_birth |
| V3__add_appointment_calendly_fields.sql | Added: appointment_type, consultation_mode, calendly_event_uri, calendly_reschedule_url, calendly_cancel_url |
| V4 (manual) | Created health_records + triage_results tables. Applied manually via Railway query editor. Registered in flyway_schema_history with checksum -1. |
| V5 (manual) | Converted enum columns to VARCHAR. Applied manually. Registered in flyway_schema_history with checksum -1. |

**Important Flyway note:** V4 and V5 were applied manually (not via file). `spring.flyway.validate-on-migrate=false` is set to prevent checksum mismatch errors on startup.

---

## 🗄 Health Records Schema (plain VARCHAR — no custom PG enum types)

```sql
health_records:
  id UUID, patient_id UUID, record_type VARCHAR(50), file_name VARCHAR(500),
  r2_key VARCHAR(1000),  -- Railway bucket object key — NEVER store URL
  mime_type, file_size_bytes, draw_date DATE, lab_name,
  processing_status VARCHAR(50),  -- UPLOADED|EXTRACTING|EXTRACTED|TRIAGED|NEEDS_MANUAL_REVIEW|FAILED
  extracted_text TEXT, is_latest BOOLEAN,
  uploaded_by UUID, uploaded_at, notes, source VARCHAR(50), created_at, updated_at

triage_results:
  id UUID, health_record_id UUID, patient_id UUID, triage_type VARCHAR(50),
  claude_risk_level VARCHAR(20), claude_risk_score INT, claude_key_findings TEXT,
  claude_recommendation TEXT, claude_missing_markers TEXT, claude_raw_response TEXT,
  rf_risk_level VARCHAR(20), rf_risk_score INT, rf_confidence INT,
  rf_trees_used INT, rf_total_trees INT, rf_missing_keys TEXT, rf_feature_flags TEXT,
  consensus_risk_level VARCHAR(20), consensus_risk_score INT,
  has_acute_alert BOOLEAN, acute_alert_detail TEXT,
  lifestyle_recommendation TEXT, lifestyle_generated_at,
  radiology_findings TEXT, radiology_urgency VARCHAR(50), radiology_region VARCHAR(100),
  triggered_by VARCHAR(50), created_at, updated_at
```

---

## 🗝 Key Field Names (important for frontend compatibility)

### PatientDTO fields
```
firstName, lastName, email, phone (NOT mobileNumber)
dateOfBirth (LocalDate), age (computed from DOB)
gender (enum: MALE, FEMALE, OTHER)
bloodType (NOT bloodGroup)
medicalHistory (NOT primaryDiagnosis)
allergies, currentMedications
emergencyContactName, emergencyContactPhone, emergencyRelationship
status (String: ACTIVE, PENDING, INACTIVE)
isActive (Boolean)
```

### HealthRecordDTO.Response fields
```
id, patientId, recordType, fileName, mimeType, fileSizeBytes,
drawDate, labName, processingStatus, isLatest,
uploadedByName, uploadedAt, notes, source,
latestTriage (TriageResultDTO.Summary — null if not triaged),
downloadUrl (only populated by /download endpoint, null in list)
```

### HealthRecordAPI upload form fields
```
file        — multipart file (required)
recordType  — BLOOD_TEST|XRAY|MRI|CT_SCAN|ECG|PRESCRIPTION|DISCHARGE_SUMMARY|VACCINATION|OTHER
drawDate    — YYYY-MM-DD (required)
labName     — optional
notes       — optional
extractedText — optional, send if pdf.js already extracted text client-side
```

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
anthropic.api.key = <set>
AWS_ACCESS_KEY_ID = <linked from collected-pantry bucket>
AWS_SECRET_ACCESS_KEY = <linked from collected-pantry bucket>
AWS_ENDPOINT_URL = https://t3.storageapi.dev
AWS_S3_BUCKET_NAME = collected-pantry-wz6wibew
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
- [x] **Lab Triage — honest missing marker handling**
- [x] **Health Records — file upload** (PDF, JPG, PNG up to 50MB → Railway bucket)
- [x] **Health Records — clinical timeline** (grouped by draw date, type filter tabs)
- [x] **Health Records — download** (pre-signed URL via `/download` endpoint, 15 min TTL)
- [x] **Health Records — delete** (removes from bucket + DB)
- [x] **Health Records — document types** (Blood Test, X-Ray, MRI, CT Scan, ECG, Prescription, Discharge, Vaccination, Other)
- [x] **Health Records — upload modal** (React Portal — works on all screen sizes, iOS Safari compatible)
- [x] **Health Records — acute alert banner** (shown when triage result has hasAcuteAlert=true)
- [x] **Health Records — status chips** (Uploaded, Extracting, Ready, Triaged, Needs Review, Failed)

---

## 🔧 Remaining / TODO

- [ ] **Health Records — auto-triage on upload** — after upload, auto-extract PDF text client-side and run both models, save result via POST /health-records/{id}/triage
- [ ] **Health Records — status polling** — poll GET /health-records/{id} after upload until status changes from EXTRACTING
- [ ] **Lab Triage — unified preventive health report** — replace side-by-side with 3-layer output: Acute Alert, 10-Year CVD Risk (consensus), Modifiable Risk Factors traffic light
- [ ] **Lab Triage — save results to Health Records** — wire triage output to POST /health-records/{id}/triage
- [ ] **Longitudinal trend view** — trend arrows per marker across 2+ blood test draws
- [ ] **Lifestyle Recommendation Engine** — Claude-generated patient-facing plan stored in triage_results.lifestyle_recommendation
- [ ] **Radiology triage** — Claude Vision prompt for X-ray/MRI images
- [ ] **Pre-Call Briefing Dashboard** — /patients/:id/pre-call-briefing page
- [ ] **WhatsApp draft from triage** — auto-draft via WATI after triage completes
- [ ] **Settings page** — navigator profile edit
- [ ] **Logo** — needs transparent background PNG from designer
- [ ] **GitHub → Vercel auto-deploy** — blocked by Hobby plan team restriction
- [ ] **Export patients** — Export button exists on UI but not wired up

---

## 🐛 Known Issues / Notes

- Vercel CLI shows "Unexpected error" after deploy but deployment actually succeeds
- `patientCode` field not returned by backend — frontend generates `PRV-XXXXXXXX` from first 8 chars of UUID
- Health Records `processing_status` stays as "Extracting…" after upload — auto-triage not yet wired
- Railway bucket download URL: pre-signed URLs use virtual-hosted style (`https://collected-pantry-wz6wibew.t3.storageapi.dev/key`)
- `aws.endpoint-url` is hardcoded as `https://t3.storageapi.dev` in application.properties (Railway env var injection was unreliable)
- V4 and V5 Flyway migrations were applied manually — `validate-on-migrate=false` is required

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
        │
        └─► RFModel.js (in-browser, sync)
              parseMarkersForRF(claudeMarkers)
              runRandomForest(features)
              50 decision trees — only trees whose required features present actually vote
```

### RF Model design decisions
- **No median filling** — missing markers are excluded, not substituted
- **Tree skipping** — each tree returns `null` if it needs an absent feature
- **Transparent coverage** — result includes `treesUsed / totalTrees` and `missingKeys[]`
- **Confidence penalty** — `confidence = agreement × (1 - sum of missing feature weights)`

---

## 🗃 Health Records — Storage Architecture

```
Upload flow:
  Frontend → POST /api/patients/{id}/health-records (multipart)
           → Backend uploads bytes to Railway bucket (collected-pantry-wz6wibew)
           → Returns r2_key (object key, NOT a URL)
           → PostgreSQL stores metadata + r2_key

Download flow:
  Frontend → GET /api/patients/{id}/health-records/{id}/download
           → Backend calls S3Presigner.presignGetObject (15 min TTL)
           → Returns { downloadUrl, expiresAt, fileName }
           → Frontend opens downloadUrl in new tab

Key format: health-records/{patientId}/{recordType}/{uuid}-{filename}
Bucket: collected-pantry-wz6wibew
Endpoint: https://t3.storageapi.dev (virtual-hosted style)
```
