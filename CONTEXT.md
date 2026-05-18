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
│   ├── App.js                 ← All routes — /patients/:id/pre-call-briefing added Sprint 3
│   ├── context/
│   │   └── AuthContext.js     ← useAuth() hook — exports hook ONLY, not context object
│   │                            {id, email, name, firstName, lastName, role}
│   │                            id decoded from JWT sub claim via decodeJwtId() (Sprint 1)
│   ├── services/
│   │   └── api.js             ← healthRecordAPI, preCallBriefingAPI, watiAPI (Sprint 4)
│   │                            API_BASE fallback: previuagenticplatform-production.up.railway.app
│   ├── utils/
│   │   ├── triageUtils.js     ← Sprint 1 — pure action plan logic, no React imports
│   │   └── whatsappUtils.js   ← Sprint 4 — buildWhatsAppDraft, formatPhoneForWhatsApp,
│   │                            openWhatsAppDraft (wa.me deep link)
│   ├── components/
│   │   ├── Layout.js
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js
│   │   │   ├── LabTriageTab.js
│   │   │   ├── RFModel.js     ← Pure-JS Random Forest (50 trees, in-browser)
│   │   │   └── labtriage.css
│   │   └── healthrecords/
│   │       ├── HealthRecordsTab.js  ← autoOpenRecordId prop (Sprint 4) — auto-opens
│   │       │                          report modal when navigating from Pre-Call Briefing
│   │       ├── useAutoTriage.js     ← 6-step pipeline, sends actionPlanJson in Step 5
│   │       └── TriageReportModal.js ← 7 tabs + PDF + WhatsApp Draft (Sprint 4)
│   └── pages/
│       ├── LoginPage.js
│       ├── DashboardPage.js
│       ├── PatientListPage.js
│       ├── PatientDetailPage.js  ← "📋 View Call Brief" button (Sprint 4)
│       │                           reads ?recordId param, passes to HealthRecordsTab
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
│       └── PreCallBriefingPage.js  ← Sprint 3 — navigator pre-call briefing UI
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
- Report modal: `rpt-` prefix
- Pre-Call Briefing: `pcb-` prefix
- Always namespace new component CSS to prevent collisions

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
healthRecordAPI.getTriageResult(patientId, recordId)
healthRecordAPI.getTriageHistory(patientId)
healthRecordAPI.updateActionPlanChecks(patientId, recordId, actionPlanCheckedJson)
healthRecordAPI.delete(patientId, recordId)
```

### preCallBriefingAPI (Sprint 3)
```js
preCallBriefingAPI.get(patientId)
```

### watiAPI (Sprint 4)
```js
watiAPI.sendActionPlan(toPhone, patientName, messageText)
  // POST /api/whatsapp/send-action-plan
  // ⚠ Uses sendSessionMessage — requires active 24-hour WATI session
  // Falls back to WhatsApp Web if no active session
  // TODO: switch to sendTemplate once navigator_action_plan template approved

watiAPI.sendTemplate(toPhone, templateName, broadcastName, parameters)
  // POST /api/whatsapp/send-template
  // Use for template-based sends (e.g. booking_confirmed)
```

---

## 📋 TriageReportModal — 7 Tabs

| Tab | ID | Content |
|---|---|---|
| 01 Overview | `overview` | Score ring, Claude findings, biomarker cards, recommendation |
| 02 All Markers | `markers` | Out of Range / Borderline / Optimal + RF feature flags |
| 03 Disease Risk | `risk` | CVD / Metabolic / Renal risk % cards |
| 04 Trajectory | `trajectory` | SVG TrajChart per marker, Bézier curves, projection dots |
| 05 Convergence | `convergence` | 4-col flow: Biomarkers→Patterns→Root Drivers→Outcomes |
| 06 Action Plan | `actions` | P1/P2/P3 checklist + persistent checkboxes + **WhatsApp Draft** (Sprint 4) |
| 07 Lifestyle | `lifestyle` | Layer 3 AI recommendation — generating / available / legacy |

### ActionPlanTab — WhatsApp Draft (Sprint 4)
```
Navigator clicks "💬 WhatsApp Draft"
  → buildWhatsAppDraft(patient, triage, actions, drawDate) from whatsappUtils.js
  → Draft modal opens — editable textarea, spell check enabled
  → Navigator reviews + edits

Navigator clicks "Open in WhatsApp →"
  → watiAPI.sendActionPlan(phone, firstName, waDraft) — WATI backend send
  → openWhatsAppDraft(phone, waDraft) — WhatsApp Web always opens as fallback
  → Button shows "Sending…" → "✓ Sent!" for 3 seconds

Patient.phone field used for toPhone.
If WATI session not active → WATI fails silently, WhatsApp Web opens (navigator sends manually).
```

### Key technical decisions
- `useAuth()` called at modal level — passed as `navigatorId` prop to `ActionPlanTab`
- Checkbox debounce: 800ms
- Legacy fallback: pre-V6 records build action plan live from `claudeRawResponse`
- CSS appended to `REPORT_CSS` constant — never create separate style injection

---

## 🧠 triageUtils.js — src/utils/triageUtils.js (Sprint 1)

Pure functions — no React imports. Single source of truth for action plan logic.

```js
buildActionPlan(triage, missing)
serializeActionPlan(actionPlan)       // null for empty array
deserializeActionPlan(actionPlanJson) // [] for null/malformed
deserializeCheckedState(checkedJson)  // {} for null/malformed
toggleCheckedState(state, id, checked, navigatorId) // immutable
groupByPriority(items)                // { P1, P2, P3 }
```

**Action item IDs:** `"acute"` `"rec"` `"miss"` `"follow"`

---

## 🧠 whatsappUtils.js — src/utils/whatsappUtils.js (Sprint 4)

Pure functions — no React imports.

```js
buildWhatsAppDraft(patient, triage, actionItems, drawDate)
  // Builds full message: greeting, plain-language risk framing,
  // P1/P2/P3 items with 🔴🟡🟢 emojis, closing line
  // v5.7 Agent 06 rules: plain language, non-catastrophic, max 3 P1 items

formatPhoneForWhatsApp(phone)
  // Handles 10-digit India numbers → adds 91 prefix
  // Returns null for invalid numbers

buildWhatsAppLink(phone, message)  // wa.me URL
openWhatsAppDraft(phone, message)  // window.open with noopener,noreferrer
```

---

## 🧠 Auto-Triage Pipeline (useAutoTriage.js)

```
Upload → Step 1: pdf.js extract → Step 2: PATCH extracted text
       → Step 3: POST /triage/cardiac (Claude)
       → Step 4: RFModel.js (in-browser)
       → Step 5: POST /health-records/{id}/triage (with actionPlanJson)
       → Step 6: Refresh records list
```

---

## 📋 PreCallBriefingPage (Sprint 3)

**Route:** `/patients/:id/pre-call-briefing`
**Navigation:** "📋 View Call Brief" button on PatientDetailPage header

**Sections:** patient header + risk badge, acute alert banner, triage card
(draw date, trajectory, delta), pending P1/P2/P3 actions, next appointment,
lifestyle snippet

**"View Full Report →"** navigates to:
`/patients/{id}?tab=Health+Records&recordId={healthRecordId}`
→ `PatientDetailPage` reads `?recordId` param
→ passes `autoOpenRecordId` to `HealthRecordsTab`
→ `HealthRecordsTab` useEffect fires once after records load → auto-opens report modal

**autoOpenRecordId useEffect pattern (critical):**
- Uses `autoOpenFiredRef` — fires exactly once, prevents re-trigger on re-renders
- Inlines fetch logic — does NOT depend on `handleShowReport` (unstable reference)
- Stable dep array: `[autoOpenRecordId, loading, records, patientId]`

---

## 🚀 Deployment

### Frontend
```bash
npm run build
npx vercel deploy build --prod
```

### Environment Variables

**Vercel:**
```
REACT_APP_API_URL = https://previuagenticplatform-production.up.railway.app/api
```

**Railway:**
```
JWT_SECRET, SPRING_DATASOURCE_URL, calendly.api.token, anthropic.api.key
AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY
AWS_ENDPOINT_URL = https://t3.storageapi.dev
AWS_S3_BUCKET_NAME = collected-pantry-wz6wibew
wati.api.endpoint, wati.api.token
```

---

## 🐛 Known Issues / Notes

- Vercel CLI shows "Unexpected error" after deploy but succeeds
- `patientCode` not in backend — frontend generates `PRV-XXXXXXXX` from UUID
- `aws.endpoint-url` hardcoded in `application.properties`
- V4 + V5 Flyway migrations manual — `validate-on-migrate=false` permanent
- `target/` must stay in `.dockerignore` and `.gitignore`
- Backend login does NOT return `id` — decoded from JWT `sub` (= email)
- **WhatsApp Draft**: WATI `sendSessionMessage` requires active 24-hour session.
  If patient has not messaged WATI number recently, message is not delivered.
  Fallback: WhatsApp Web opens for navigator to send manually.
  Fix: use `sendTemplate("navigator_action_plan")` once approved — works anytime.

---

## ✅ Completed Features

### Sprint 1 — Action Plan Persistence (May 2026)
- [x] V6 migration + triageUtils.js + ActionPlanTab persistent checkboxes
- [x] AuthContext decodeJwtId() — checkedBy populated

### Sprint 2 — Layer 3 Lifestyle Recommendation Engine (May 2026)
- [x] Tab 07 Lifestyle — 3 states: generating / available / legacy
- [x] Fix: LazyInitializationException — LifestyleContext POJO pattern

### Sprint 3 — Pre-Call Briefing Dashboard (May 2026)
- [x] PreCallBriefingPage + route + API
- [x] Fix: AppointmentRepository scheduledAt → appointmentDate

### Sprint 4 — WhatsApp Action Plan + Navigation (May 2026)
- [x] whatsappUtils.js — buildWhatsAppDraft, formatPhoneForWhatsApp
- [x] TriageReportModal ActionPlanTab — WhatsApp Draft button + modal
- [x] watiAPI.sendActionPlan + WATI backend endpoint wired
- [x] PatientDetailPage — "📋 View Call Brief" button
- [x] PreCallBriefingPage — View Full Report → auto-opens report modal
- [x] HealthRecordsTab — autoOpenRecordId prop + fired-once useEffect

---

## 🔧 Remaining TODO

- [ ] WhatsApp: switch to sendTemplate("navigator_action_plan") once approved
- [ ] Draw dates in Trajectory PDF section (buildPrintHtml())
- [ ] Export patients CSV — button exists, not wired
- [ ] Settings page — navigator profile edit
- [ ] Radiology triage — Claude Vision for X-ray/MRI
- [ ] Sprint 5 — Wearable Integration (Terra Phase 1)
