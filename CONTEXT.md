# Previu Platform — Frontend Context

> Single source of truth for the Previu Patient Management Platform frontend.
> Read this at the start of every new chat session.
> Last updated: 18 May 2026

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
│   ├── App.js                 ← All routes — includes /patients/:id/pre-call-briefing (Sprint 3)
│   ├── context/
│   │   └── AuthContext.js     ← useAuth() hook — stores {id, email, name, firstName, lastName, role}
│   │                            id decoded from JWT sub claim via decodeJwtId() (Sprint 1 fix)
│   │                            IMPORTANT: exports useAuth() hook only — NOT AuthContext directly
│   ├── services/
│   │   └── api.js             ← All API calls — healthRecordAPI, preCallBriefingAPI
│   ├── utils/
│   │   └── triageUtils.js     ← NEW Sprint 1 — pure action plan logic (no React imports)
│   │                            buildActionPlan, serializeActionPlan, deserializeActionPlan,
│   │                            deserializeCheckedState, toggleCheckedState, groupByPriority
│   ├── components/
│   │   ├── Layout.js          ← Topbar, Sidebar, AppShell
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js
│   │   │   ├── LabTriageTab.js
│   │   │   ├── RFModel.js     ← Pure-JS Random Forest (50 trees, in-browser)
│   │   │   └── labtriage.css
│   │   └── healthrecords/
│   │       ├── HealthRecordsTab.js
│   │       ├── useAutoTriage.js    ← 6-step pipeline — sends actionPlanJson in Step 5 (Sprint 1)
│   │       └── TriageReportModal.js ← Previu Smart Report — 7 tabs + PDF download
│   │                                  Tab 07 Lifestyle added Sprint 2
│   │                                  ActionPlanTab persistent checkboxes Sprint 1
│   └── pages/
│       ├── LoginPage.js
│       ├── DashboardPage.js
│       ├── PatientListPage.js
│       ├── PatientDetailPage.js    ← tabs incl. Health Records with View Report button
│       ├── PatientFormPage.js
│       ├── AppointmentsPage.js
│       ├── BookAppointmentPage.js
│       ├── AddressPage.js
│       ├── DoctorsPage.js
│       ├── UsersPage.js
│       ├── ProfilePage.js
│       ├── LabTriagePage.js
│       ├── LabTestListPage.js
│       ├── LabTestFormPage.js
│       ├── LabTestOrderDetailPage.js
│       └── PreCallBriefingPage.js  ← NEW Sprint 3 — navigator pre-call briefing UI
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

**CSS namespace rules:**
- App-wide classes: no prefix
- Report modal: `rpt-` prefix
- Pre-Call Briefing page: `pcb-` prefix
- Always use a prefix for new component CSS to prevent collisions

---

## 🔌 API — src/services/api.js

### healthRecordAPI
```js
healthRecordAPI.list(patientId, page, size)
healthRecordAPI.get(patientId, recordId)
healthRecordAPI.getDownloadUrl(patientId, recordId)
healthRecordAPI.upload(patientId, file, { recordType, drawDate, labName, notes, extractedText })
healthRecordAPI.saveExtractedText(patientId, recordId, extractedText)
healthRecordAPI.update(patientId, recordId, data)
healthRecordAPI.saveTriage(patientId, recordId, triageData)
healthRecordAPI.getTriageResult(patientId, recordId)     // GET triage/latest
healthRecordAPI.getTriageHistory(patientId)              // GET triage-history
healthRecordAPI.updateActionPlanChecks(patientId, recordId, actionPlanCheckedJson)  // Sprint 1
healthRecordAPI.delete(patientId, recordId)
```

### preCallBriefingAPI (Sprint 3)
```js
preCallBriefingAPI.get(patientId)   // GET /api/patients/{id}/pre-call-briefing
```

---

## 📋 TriageReportModal — Architecture

**File:** `src/components/healthrecords/TriageReportModal.js`

Full-screen React Portal modal — Previu Smart Report.

### 7 Tabs

| Tab | ID | Content |
|---|---|---|
| 01 Overview | `overview` | Consensus score ring, Claude AI findings, hero biomarker cards, recommendation, missing markers |
| 02 All Markers | `markers` | Out of Range / Borderline / Optimal panels + RF feature flags table |
| 03 Disease Risk | `risk` | CVD / Metabolic / Renal risk % cards |
| 04 Trajectory | `trajectory` | SVG TrajChart per marker — 3 zones, Bézier curves, projection dots, velocity card |
| 05 Convergence | `convergence` | 4-col flow diagram — Biomarkers→Patterns→Root Drivers→Outcomes |
| 06 Action Plan | `actions` | P1/P2/P3 checklist — **persistent checkbox state** via PATCH endpoint (Sprint 1) |
| 07 Lifestyle | `lifestyle` | Layer 3 AI recommendation — 3 states: generating / available / legacy (Sprint 2) |

### Props
```js
<TriageReportModal
  triageResult={triageResult}      // TriageResultDTO.Response
  healthRecord={healthRecord}      // HealthRecord — drawDate for trajectory X axis
  patient={patient}                // Patient — header initials, name, demographics
  triageHistory={triageHistory}    // TriageResultDTO.Response[] — last 2 prior draws
  onClose={fn}
/>
```

### Key technical decisions
- **CSS injected once** — `_cssInjected` module flag; new tab CSS appended to `REPORT_CSS` constant
- **All CSS classes prefixed `rpt-`** — no collision with app styles
- **iOS body scroll lock** — `position:fixed + top:-scrollY` on mount/unmount
- **ESC key closes modal**
- **`type="button"` on all buttons** — prevents form submit navigation
- **`useAuth()` called at modal level** — passed as `navigatorId` prop to `ActionPlanTab`
  (do NOT call `useAuth()` inside conditionally-rendered child components)
- **Checkbox debounce: 800ms** — before PATCH fires
- **Legacy fallback**: pre-V6 records build action plan live from `claudeRawResponse`

### ActionPlanTab — checkbox persistence (Sprint 1)
```
User ticks checkbox
  → setDone() (optimistic UI)
  → toggleCheckedState() from triageUtils.js (immutable update)
  → debounce 800ms
  → healthRecordAPI.updateActionPlanChecks(patientId, recordId, JSON.stringify(newState))
  → backend PATCH persists to action_plan_checked_json
  → on modal reopen: useState initialised from triageResult.actionPlanCheckedJson
```

### LifestyleTab states (Sprint 2)
1. **Generating** — `lifestyleRecommendation` is null (async not complete yet)
2. **Available** — recommendation rendered as paragraphs (split on `\n\n`)
3. **Legacy** — pre-Sprint 2 record; navigator prompted to rerun triage

---

## 🧠 triageUtils.js — src/utils/triageUtils.js (Sprint 1)

Pure functions — no React imports. Single source of truth for action plan logic.
Import from here in ALL components — never duplicate this logic.

```js
buildActionPlan(triage, missing)           // builds P1/P2/P3 items from triage result
serializeActionPlan(actionPlan)            // → JSON string for backend storage (null if empty)
deserializeActionPlan(actionPlanJson)      // → ActionItem[] (safe for null input)
deserializeCheckedState(checkedJson)       // → { id: { checked, checkedAt, checkedBy } }
toggleCheckedState(state, id, checked, navigatorId) // immutable update
groupByPriority(items)                     // → { P1: [], P2: [], P3: [] }
```

**Action item IDs** (stable string keys — never use array index):
- `"acute"` — acute alert (only present if `hasAcuteAlert`)
- `"rec"` — clinical recommendation
- `"miss"` — missing markers (only present if missing.length > 0)
- `"follow"` — 90-day re-panel (always present)

---

## 🧠 Auto-Triage Pipeline (useAutoTriage.js)

```
Upload completes (processingStatus = EXTRACTED)
        │
        ├─ Step 1: Extract text via pdf.js (client-side)
        ├─ Step 2: PATCH /health-records/{id}/extracted-text
        ├─ Step 3: POST /api/triage/cardiac → Claude AI response
        ├─ Step 4: Run RFModel.js in-browser (50 trees)
        ├─ Step 5: POST /health-records/{id}/triage → save with actionPlanJson  ← Sprint 1
        └─ Step 6: Refresh health records list
```

**Sprint 1 addition in Step 5:**
- `buildActionPlan(partialTriage, allMissing)` called before POST
- `serializeActionPlan(actionPlan)` included in payload as `actionPlanJson`
- Missing markers deduped: case-insensitive union of Claude + RF missing lists

---

## 📋 PreCallBriefingPage — Sprint 3

**Route:** `/patients/:id/pre-call-briefing`

**Sections:**
1. Patient header + risk badge (colour-coded by level)
2. Acute alert banner (shown only if `hasAcuteAlert`)
3. Triage summary card — draw date, trajectory direction (↓↑→), delta scores
4. Pending action items — unchecked P1/P2/P3 from `action_plan_checked_json`
5. Next appointment card
6. Lifestyle snippet card (first 300 chars)

**Trajectory directions:**
- `IMPROVING` ↓ green — delta ≤ -5
- `STABLE` → gold — delta within ±5
- `WORSENING` ↑ red — delta ≥ 5
- `INSUFFICIENT_DATA` — only one draw exists

**No-triage state:** rendered when `triageAvailable = false` — prompt to upload blood test.

---

## 📊 TrajChart — Trajectory SVG Component

```
TrajectoryTab.buildChartData() per marker:
  - Uses healthRecord.drawDate (not triage.createdAt) for X axis
  - Computes real month gaps between draws for X positions
  - Auto-scales yMin/yMax to include projections + threshold
```

**higherIsBetter markers:**
`['hdl','vo2','egfr','vitamin d','testosterone','albumin']`

---

## 📐 ConvergenceTab — Architecture

4-col flow diagram: Biomarkers → Patterns → Root Drivers → Outcomes

**Critical SVG rules:**
- All path coordinates must be absolute pixels — no `%` in `d` attribute
- `posY(colIndex, itemIndex)` computes Y center per item
- Outcome labels: `item.label.split('\n').map(...)` — never `.replace('\n','<br/>')`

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
- Backend login response does NOT return `id` — decoded from JWT `sub` claim in `AuthContext.js`

---

## ✅ Completed Features

### Sprint 1 — Action Plan Persistence (May 2026)
- [x] V6 migration: `action_plan_json` + `action_plan_checked_json` on `triage_results`
- [x] `triageUtils.js` — pure action plan utils, single source of truth
- [x] `useAutoTriage.js` — builds + sends `actionPlanJson` in Step 5 payload
- [x] `TriageReportModal` ActionPlanTab — persistent checkboxes, completion timestamps
- [x] `AuthContext.js` — `decodeJwtId()` reads navigator id from JWT `sub` claim

### Sprint 2 — Layer 3 Lifestyle Recommendation Engine (May 2026)
- [x] `LifestyleRecommendationService` — `@Async` Claude call, 65s rate limit delay
- [x] `AsyncConfig` — bounded `lifestyleExecutor` thread pool
- [x] `TriageReportModal` Tab 07 Lifestyle — 3 states (generating / available / legacy)
- [x] `TriageResultDTO.Response` — `lifestyleGeneratedAt` field added

### Sprint 3 — Pre-Call Briefing Dashboard (May 2026)
- [x] `PreCallBriefingService` + `PreCallBriefingController` + `PreCallBriefingDTO`
- [x] `AppointmentRepository` — `findNextAppointmentByPatientId` (fixed from `scheduledAt`)
- [x] `PreCallBriefingPage.js` — full navigator briefing UI, mobile responsive
- [x] `App.js` — `/patients/:id/pre-call-briefing` route

---

## 🔧 Remaining TODO

- [ ] Wire "Start Call" button on PatientDetailPage → `/patients/:id/pre-call-briefing`
- [ ] WhatsApp Action Plan draft via WATI (Sprint 4)
- [ ] Draw dates in Trajectory PDF section (`buildPrintHtml()`)
- [ ] Export patients CSV — button exists, not wired
- [ ] Settings page — navigator profile edit
- [ ] Radiology triage — Claude Vision for X-ray/MRI
