# Previu Platform — Frontend Context

> Single source of truth for the Previu Patient Management Platform frontend.
> Read this at the start of every new chat session.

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

## 📁 Frontend File Structure

```
previu-frontend/
├── public/
│   └── index.html
├── src/
│   ├── index.css          ← Full design system + mobile responsive
│   ├── index.js
│   ├── App.js             ← All routes defined here
│   ├── context/
│   │   └── AuthContext.js ← JWT auth, stores {id, email, name, firstName, lastName, role}
│   ├── services/
│   │   └── api.js         ← All API calls — see healthRecordAPI section below
│   ├── components/
│   │   ├── Layout.js      ← Topbar, Sidebar, AppShell
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js
│   │   │   ├── LabTriageTab.js
│   │   │   ├── RFModel.js          ← Pure-JS Random Forest (50 trees, in-browser)
│   │   │   └── labtriage.css
│   │   └── healthrecords/
│   │       ├── HealthRecordsTab.js     ← Full health records UI (upload, timeline, triage)
│   │       ├── useAutoTriage.js        ← 6-step auto-triage pipeline hook
│   │       └── TriageReportModal.js    ← Previu Smart Report — 6 tabs, PDF download ← NEW
│   └── pages/
│       ├── LoginPage.js
│       ├── DashboardPage.js
│       ├── PatientListPage.js
│       ├── PatientDetailPage.js   ← 6 tabs incl. Health Records with View Report button
│       ├── PatientFormPage.js
│       ├── AppointmentsPage.js
│       ├── BookAppointmentPage.js
│       ├── AddressPage.js
│       ├── DoctorsPage.js
│       ├── UsersPage.js
│       ├── ProfilePage.js
│       └── LabTriagePage.js
├── vercel.json
├── package.json
└── .env.example
```

---

## 🎨 Design System

**Brand Colors:**
```css
--brand-dark:   #0d1e35   /* dark navy */
--brand-accent: #b8843a   /* gold */
--brand-green:  #2d7a4f   /* logo green */
--bg-canvas:    #f0ece4   /* warm cream */
--bg-surface:   #ffffff   /* cards */
```

**Fonts:** DM Sans, Playfair Display, DM Mono

**Mobile breakpoint:** 768px

---

## 🔌 API — healthRecordAPI methods (src/services/api.js)

All existing methods plus the following **new methods added this session**:

```js
// Existing
healthRecordAPI.getAll(patientId)
healthRecordAPI.upload(patientId, formData)
healthRecordAPI.getDownloadUrl(patientId, recordId)
healthRecordAPI.updateExtractedText(patientId, recordId, extractedText)
healthRecordAPI.saveTriage(patientId, recordId, triagePayload)
healthRecordAPI.delete(patientId, recordId)

// NEW — added this session
healthRecordAPI.getTriageResult(patientId, recordId)
  // GET /api/patients/{patientId}/health-records/{recordId}/triage/latest
  // Returns full TriageResultDTO.Response for report modal

healthRecordAPI.getTriageHistory(patientId)
  // GET /api/patients/{patientId}/triage-history
  // Returns all triage results for patient (newest first)
  // Used for trajectory chart longitudinal data
```

---

## 📋 TriageReportModal — Architecture (NEW — built this session)

**File:** `src/components/healthrecords/TriageReportModal.js`

A full-screen React Portal modal showing the Previu Smart Report.

### 6 Tabs

| Tab | Content |
|---|---|
| 01 Overview | Consensus score ring, Claude AI findings box, hero biomarker cards (BmCard), clinical recommendation, missing markers warning |
| 02 All Markers | Panels grouped by Out of Range / Borderline / Optimal + RF feature flags table |
| 03 Disease Risk | CVD / Metabolic / Renal risk % cards derived from marker signals |
| 04 Trajectory | `TrajChart` SVG per marker — EARLY CHANGE / INTERVENTION WINDOW / FUTURE TRAJECTORY zones, real Bézier curves, projection dots with values, velocity card, longitudinal comparison table |
| 05 Convergence | TIER 02 Convergence Intelligence — editorial header, 4-col flow diagram (Biomarkers→Patterns→Root Drivers→Outcomes) with SVG Bézier fan lines, system stream legend, root driver deep-dive cards |
| 06 Action Plan | P1/P2/P3 checklist with interactive checkboxes |

### PDF Download
- Opens a `window.open()` popup with `buildPrintHtml()` — self-contained HTML with all 6 sections as continuous scroll
- Includes: biomarker hero grid, full marker table, disease risk, trajectory (longitudinal if available), convergence, action plan
- Popup blocked fallback alert included

### Props
```js
<TriageReportModal
  triageResult={triageResult}      // TriageResultDTO.Response
  healthRecord={healthRecord}      // HealthRecord — used for drawDate on trajectory X axis
  patient={patient}                // Patient — for header initials, name, demographics
  triageHistory={triageHistory}    // TriageResultDTO.Response[] — last 2 prior draws for trajectory
  onClose={fn}
/>
```

### Key technical decisions
- **CSS injected once** — `_cssInjected` module-level flag; Google Fonts loaded via dynamic `<link>`
- **All CSS classes prefixed `rpt-`** — no collision with app `.lt-` styles
- **iOS body scroll lock** — `position:fixed + top:-scrollY` pattern on mount/unmount
- **ESC key closes modal**
- **`type="button"` on all `<button>` elements** — prevents form submit navigation in PatientDetailPage
- **Temporal dead zone fix** — `higherIsBetter` declared before `sq24`/`targetY` in TrajChart

---

## 📊 TrajChart — Trajectory SVG Component

Built inside `TriageReportModal.js`. Renders per-marker trajectory charts.

### Data flow
```
HealthRecordsTab.handleShowReport()
  → Promise.all([getTriageResult, getTriageHistory])
  → triageHistory filtered (excludes current record, max 2 prior draws)
  → passed as triageHistory prop to TriageReportModal
  → TrajectoryTab.buildChartData() per marker:
      - Uses healthRecord.drawDate (not triage.createdAt) for X axis dates
      - Uses h.drawDate from history items (populated by backend fix)
      - Computes real month gaps between draws for X positions
      - Auto-scales yMin/yMax to include projections + threshold
```

### X axis label rules (architect-reviewed)
1. Past draws within 3 months of current → no axis label (too close, shown in draw dates row below chart)
2. Current draw (x=0) → actual draw date e.g. "13 May 2026" (bold)
3. x=+12 → year "2027"
4. x=+24 → suppressed (end labels already there)

### higherIsBetter markers
`['hdl','vo2','egfr','vitamin d','testosterone','albumin']`
For these: intervention projection aims UP, velocity color inverted (falling = bad).

---

## 📐 ConvergenceTab — Architecture

Matches previu.health marketing site design:

```
Editorial header (TIER 02 | CONVERGENCE INTELLIGENCE)
"Biomarkers don't move alone. / We read the pattern beneath."
3-col grid: prose | stats | "Convergence is the earliest truth" callout

Convergence Alert box (dark red) — shown when 2+ drivers active

Flow diagram card:
  Single SVG (preserveAspectRatio="none") with Bézier connector lines
  Absolutely positioned pill items over SVG (same coordinate system)
  4 columns:
    Col 0: BIOMARKERS — system groups (Inflammation, Cardiovascular etc.) with 38px circle icons
    Col 1: PATTERNS — cluster pills (Insulin Resistance Cluster, Chronic Systemic Inflammation etc.)
    Col 2: ROOT DRIVERS — 36px icons in bordered gold box, active/inactive dimming
    Col 3: OUTCOME RISKS — 42px circle icons + uppercase label (split on \n in JSX) + gold arrow

Root driver deep-dive cards — 2-col grid below diagram
System stream color legend
Pattern summary footer
```

### Critical SVG rules
- All path coordinates must be **absolute pixels** — no `%` in `d` attribute
- `posY(colIndex, itemIndex)` computes Y center per item
- `makePath(fc, fi, tc, ti, color, thin)` builds valid cubic Bézier
- Outcome labels: `item.label.split('\n').map(line => <span style={{display:'block'}}>{line}</span>)` — never `.replace('\n','<br/>')`

---

## ✅ Completed Features (this session additions)

- [x] **Health Records — auto-triage pipeline** (`useAutoTriage.js`) — 6-step: pdf.js extract → PATCH extracted text → Claude AI → RF model → save triage result
- [x] **Health Records — "View Report" button** — fetches full triage + history in parallel, opens modal
- [x] **Previu Smart Report modal** — 6 tabs matching previu.health design system
- [x] **Trajectory tab** — SVG charts per marker with real historical data, 3-zone backgrounds, 2 projection lines with dots/labels, velocity card, draw dates row
- [x] **Longitudinal trajectory** — uses last 3 triage results (current + 2 prior), real draw dates on X axis, real month-gap X positions
- [x] **Convergence tab** — TIER 02 design, 4-col flow diagram, SVG fan lines, root driver deep-dives matching previu.health
- [x] **PDF download** — dedicated print window with all 6 sections as continuous scroll HTML
- [x] **Missing markers deduplication** — case-insensitive dedup of Claude + RF missing marker lists
- [x] **`type="button"` on all buttons** — prevents form submit navigation bug

---

## 🔧 Remaining TODO

- [ ] Longitudinal trajectory: show draw dates in Trajectory PDF section
- [ ] Lifestyle Recommendation Engine — Claude-generated, stored in `triage_results.lifestyle_recommendation`
- [ ] Radiology triage — Claude Vision for X-ray/MRI
- [ ] Pre-Call Briefing Dashboard — `/patients/:id/pre-call-briefing`
- [ ] WhatsApp draft from triage via WATI
- [ ] Settings page — navigator profile edit
- [ ] GitHub → Vercel auto-deploy — blocked by Hobby plan
- [ ] Export patients — button exists, not wired

---

## 🚀 Deployment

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
anthropic.api.key = <set>
AWS_ACCESS_KEY_ID = <linked from collected-pantry bucket>
AWS_SECRET_ACCESS_KEY = <linked from collected-pantry bucket>
AWS_ENDPOINT_URL = https://t3.storageapi.dev
AWS_S3_BUCKET_NAME = collected-pantry-wz6wibew
```

---

## 🐛 Known Issues / Notes

- Vercel CLI shows "Unexpected error" after deploy but deployment succeeds
- `patientCode` not returned by backend — frontend generates `PRV-XXXXXXXX` from first 8 chars of UUID
- `aws.endpoint-url` hardcoded in `application.properties` (Railway env var injection unreliable)
- V4 + V5 Flyway migrations applied manually — `validate-on-migrate=false` required permanently
- `target/` must stay in `.dockerignore` and `.gitignore`

---

## 🧠 Auto-Triage Pipeline (useAutoTriage.js)

```
Upload completes (processingStatus = EXTRACTED)
        │
        ├─ Step 1: Extract text via pdf.js (client-side)
        ├─ Step 2: PATCH /health-records/{id}/extracted-text
        ├─ Step 3: POST /api/triage/cardiac → Claude AI response
        ├─ Step 4: Run RFModel.js in-browser (50 trees)
        ├─ Step 5: POST /health-records/{id}/triage → save both results
        └─ Step 6: Refresh health records list
```

Triggered automatically when a blood test PDF is uploaded.
Result is stored in `triage_results` table and surfaced in the "View Report" button.

---

## 🗃 Health Records — Storage Architecture

```
Upload:   Frontend → POST multipart → Backend → Railway bucket → PostgreSQL (r2_key, NOT URL)
Download: Frontend → GET /download  → Backend → S3Presigner (15 min TTL) → { downloadUrl }
Key:      health-records/{patientId}/{recordType}/{uuid}-{filename}
Bucket:   collected-pantry-wz6wibew at https://t3.storageapi.dev (virtual-hosted style)
```
