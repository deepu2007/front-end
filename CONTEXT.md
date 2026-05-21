# Previu Platform — Frontend Context

> Single source of truth for the Previu Patient Management Platform frontend.
> Read this at the start of every new chat session.
> Last updated: 21 May 2026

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
| Auth | JWT (BCrypt passwords) — navigator: `previu_token` + `previu_user`; patient: `previu_token` + `previu_patient` |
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
│   ├── App.js                 ← All routes — see Routing section below
│   ├── context/
│   │   └── AuthContext.js     ← useAuth() hook — navigator JWT auth only
│   │                            {id, email, name, firstName, lastName, role}
│   │                            id decoded from JWT sub claim via decodeJwtId() (Sprint 1)
│   │                            401 interceptor in api.js redirects to /nav-login
│   ├── services/
│   │   ├── api.js             ← All Axios API calls (navigator portal)
│   │   │                        JWT key: previu_token, user key: previu_user
│   │   │                        API_BASE: REACT_APP_API_URL env var
│   │   │                        healthRecordAPI, preCallBriefingAPI, watiAPI,
│   │   │                        labTestAPI, patientAPI, appointmentAPI, etc.
│   │   ├── chatService.js     ← NEW Sprint 6 — patient chat SSE streaming
│   │   │                        calls /api/chat/message (Spring Boot proxy)
│   │   │                        single-turn protocol, strips markdown
│   │   └── toolRouter.js      ← NEW Sprint 6 — executes Claude tool_use blocks
│   │                            book_appointment / order_lab_test / update_profile
│   ├── hooks/
│   │   └── useChat.js         ← NEW Sprint 6 — chat state, streaming, tool deduplication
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
│   │   ├── healthrecords/
│   │   │   ├── HealthRecordsTab.js  ← autoOpenRecordId prop (Sprint 4)
│   │   │   ├── useAutoTriage.js     ← 6-step pipeline
│   │   │   └── TriageReportModal.js ← 7 tabs + PDF + WhatsApp Draft (Sprint 4)
│   │   └── features/
│   │       └── chat/               ← NEW Sprint 6 — patient chat UI
│   │           ├── ChatWidget.jsx  ← floating bubble (bottom-right) for patient pages
│   │           ├── ChatWindow.jsx  ← full chat UI — green header, message list, input
│   │           ├── MessageBubble.jsx ← bubbles with timestamps, avatar, pre-wrap text
│   │           ├── ToolStatusCard.jsx ← green pill showing tool-call status
│   │           └── QuickReplyChip.jsx ← suggested action chips
│   └── pages/
│       ├── LoginPage.js            ← navigator email + password (now at /nav-login)
│       ├── PatientLoginPage.jsx    ← NEW Sprint 6 — patient login at /login
│       │                             two tabs: OTP (WhatsApp) + Password
│       │                             mustChangePassword: inline change-password screen
│       │                             on success: stores previu_token + previu_patient → /chat
│       ├── ChatPage.jsx            ← NEW Sprint 6 — standalone full-screen chat at /chat
│       ├── WelcomePage.js          ← UPDATED Sprint 6 — patient WhatsApp session token entry
│       │                             now stores previu_token + previu_patient after resolve
│       │                             mounts ChatWidget once patientId confirmed
│       ├── DashboardPage.js
│       ├── PatientListPage.js
│       ├── PatientDetailPage.js    ← "📋 View Call Brief" button (Sprint 4)
│       │                             reads ?recordId param, passes to HealthRecordsTab
│       ├── PatientFormPage.js
│       ├── AppointmentsPage.js
│       ├── BookAppointmentPage.js
│       ├── AddressPage.js
│       ├── DoctorsPage.js
│       ├── UsersPage.js
│       ├── ProfilePage.js
│       ├── LabTriagePage.js
│       ├── LabTestListPage.js      ← Sprint 5
│       ├── LabTestFormPage.js      ← Sprint 5
│       ├── LabTestOrderDetailPage.js ← Sprint 5
│       ├── SlotPicker.js           ← patient appointment booking via WhatsApp link
│       ├── RegisterPage.js         ← patient self-registration
│       └── PreCallBriefingPage.js  ← Sprint 3
├── vercel.json
├── package.json
└── .env.example
```

---

## 🔀 Routing

| Route | Component | Access |
|---|---|---|
| `/login` | `PatientLoginPage` | Public — OTP or password |
| `/nav-login` | `LoginPage` | Public — navigator email/password |
| `/chat` | `ChatPage` | Patient JWT (`previu_token`) |
| `/welcome` | `WelcomePage` | Public — WhatsApp session token |
| `/book` | `SlotPicker` | Public |
| `/register` | `RegisterPage` | Public |
| `/dashboard` | `DashboardPage` | Navigator JWT (PrivateRoute) |
| `/patients` and all other `/` routes | various | Navigator JWT (PrivateRoute) |

`PrivateRoute` checks `useAuth()` → redirects to `/nav-login` (NOT `/login`) on missing session.
`api.js` 401 interceptor → redirects to `/nav-login` (NOT `/login`).

---

## 🔑 localStorage Keys

| Key | Contains | Set by | Read by |
|---|---|---|---|
| `previu_token` | JWT string | Navigator login, PatientLoginPage, WelcomePage | api.js interceptor, chatService.js, toolRouter.js |
| `previu_user` | Navigator user object | AuthContext (navigator login) | AuthContext |
| `previu_patient` | `{id, firstName, lastName, phone, email}` | WelcomePage, PatientLoginPage | ChatPage, ChatWidget, useChat |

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

**Chat UI colors (Previu green theme):**
```css
green:      #1a7a3c
greenDark:  #0f5a2a
greenLight: #e8f5ec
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
  // ⚠ Uses sendSessionMessage — requires active 24-hour WATI session
watiAPI.sendTemplate(toPhone, templateName, broadcastName, parameters)
```

### labTestAPI (Sprint 5)
```js
labTestAPI.catalogList(params)        // GET /api/labtest/catalog/list
labTestAPI.slotsSearch(payload)       // POST /api/labtest/slots/search
labTestAPI.createOrder(payload)       // POST /api/labtest/orders
labTestAPI.getOrder(orderId, params)  // GET /api/labtest/orders/{orderId}
```

---

## 💬 Patient Chat Architecture — NEW Sprint 6

```
Patient logs in (/login) or arrives via WhatsApp (/welcome?token=xxx)
  → previu_token (patient JWT) + previu_patient stored in localStorage

ChatWidget (floating bubble, bottom-right) mounts on WelcomePage after patientId resolved
ChatPage (/chat) — standalone full-screen version

Flow:
  useChat hook → chatService.js
  → POST /api/chat/message (Spring Boot proxy — Anthropic never called from browser)
  → SSE stream: text_delta / tool_use / stop / error events
  → on tool_use: toolRouter.js calls Previu REST APIs with patient JWT
  → tool result sent back as next message in loop (max 5 iterations)
```

**Single-turn protocol**: one Anthropic call per `/api/chat/message` request.
**Tools**: `book_appointment`, `order_lab_test`, `update_profile` (all require `confirmed=true` before write).
**Appointment date rule**: today to +7 days only (validated backend + system prompt).
**Markdown**: stripped in `chatService.js` before display.

---

## 📋 TriageReportModal — 7 Tabs

| Tab | ID | Content |
|---|---|---|
| 01 Overview | `overview` | Score ring, Claude findings, biomarker cards, recommendation |
| 02 All Markers | `markers` | Out of Range / Borderline / Optimal + RF feature flags |
| 03 Disease Risk | `risk` | CVD / Metabolic / Renal risk % cards |
| 04 Trajectory | `trajectory` | SVG TrajChart per marker, Bézier curves, projection dots |
| 05 Convergence | `convergence` | 4-col flow: Biomarkers→Patterns→Root Drivers→Outcomes |
| 06 Action Plan | `actions` | P1/P2/P3 checklist + persistent checkboxes + WhatsApp Draft (Sprint 4) |
| 07 Lifestyle | `lifestyle` | Layer 3 AI recommendation — generating / available / legacy |

### ActionPlanTab — WhatsApp Draft (Sprint 4)
```
Navigator clicks "💬 WhatsApp Draft"
  → buildWhatsAppDraft(patient, triage, actions, drawDate) from whatsappUtils.js
  → Draft modal — editable textarea
  → Navigator clicks "Open in WhatsApp →"
  → watiAPI.sendActionPlan() + openWhatsAppDraft() (WhatsApp Web fallback)
```

### Key technical decisions
- `useAuth()` called at modal level — passed as `navigatorId` prop to `ActionPlanTab`
- Checkbox debounce: 800ms
- Legacy fallback: pre-V6 records build action plan live from `claudeRawResponse`
- CSS appended to `REPORT_CSS` constant — never create separate style injection

---

## 🧠 triageUtils.js — src/utils/triageUtils.js (Sprint 1)

Pure functions — no React imports.
```js
buildActionPlan(triage, missing)
serializeActionPlan(actionPlan)
deserializeActionPlan(actionPlanJson)
deserializeCheckedState(checkedJson)
toggleCheckedState(state, id, checked, navigatorId)
groupByPriority(items)
```
**Action item IDs:** `"acute"` `"rec"` `"miss"` `"follow"`

---

## 🧠 whatsappUtils.js — src/utils/whatsappUtils.js (Sprint 4)

Pure functions — no React imports.
```js
buildWhatsAppDraft(patient, triage, actionItems, drawDate)
formatPhoneForWhatsApp(phone)   // 10-digit India → 91 prefix
buildWhatsAppLink(phone, message)
openWhatsAppDraft(phone, message)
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

**"View Full Report →"** navigates to:
`/patients/{id}?tab=Health+Records&recordId={healthRecordId}`
→ `PatientDetailPage` reads `?recordId` → passes `autoOpenRecordId` to `HealthRecordsTab`
→ `HealthRecordsTab` useEffect fires once (via `autoOpenFiredRef`) → auto-opens report modal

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
# NOTE: REACT_APP_ANTHROPIC_API_KEY is NOT needed — Anthropic called server-side only
```

**Railway:**
```
JWT_SECRET, SPRING_DATASOURCE_URL, calendly.api.token
ANTHROPIC_API_KEY    ← used by ChatService (server-side only)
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
- Backend navigator login does NOT return `id` — decoded from JWT `sub` (= email)
- **WhatsApp Draft**: WATI `sendSessionMessage` requires active 24-hour session. Fallback: WhatsApp Web.
- **Thyrocare sandbox** (`api-sandbox.thyrocare.com`) times out intermittently → 502. Retry resolves it.
- **WATI OTP template** (`patient_otp`): body must start with plain text, not a variable — WhatsApp rejects otherwise.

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
- [x] watiAPI.sendActionPlan + WATI backend endpoint
- [x] PatientDetailPage — "📋 View Call Brief" button
- [x] PreCallBriefingPage — View Full Report → auto-opens report modal
- [x] HealthRecordsTab — autoOpenRecordId prop + fired-once useEffect

### Sprint 5 — Lab Test Integration UI (May 2026)
- [x] LabTestListPage, LabTestFormPage, LabTestOrderDetailPage
- [x] labTestAPI in api.js (catalogList, slotsSearch, createOrder, getOrder)

### Sprint 6 — Patient Chat + Auth (May 2026)
- [x] PatientLoginPage — /login with OTP tab + Password tab
- [x] mustChangePassword inline change-password screen
- [x] LoginPage moved to /nav-login; api.js 401 → /nav-login
- [x] WelcomePage updated — stores previu_token + previu_patient after session resolve
- [x] ChatWidget — floating green bubble, mounts on WelcomePage
- [x] ChatWindow, MessageBubble (timestamps, avatar), ToolStatusCard, QuickReplyChip
- [x] useChat hook — streaming, tool status deduplication
- [x] chatService.js — SSE proxy to /api/chat/message, markdown stripping
- [x] toolRouter.js — book_appointment, order_lab_test, update_profile
- [x] ChatPage — standalone /chat route

---

## 🔧 Remaining TODO

- [ ] WhatsApp: switch to sendTemplate("navigator_action_plan") once approved
- [ ] Add `selfRegistered=true` + `password` fields to RegisterPage form submission
- [ ] Add "Forgot password" patient flow (OTP-based reset)
- [ ] Draw dates in Trajectory PDF section (buildPrintHtml())
- [ ] Export patients CSV — button exists, not wired
- [ ] Settings page — navigator profile edit
- [ ] Radiology triage — Claude Vision for X-ray/MRI
- [ ] Sprint 7 — Wearable Integration (Terra Phase 1)
- [ ] Frontend: display source="previu" stale-data warning on lab order detail page
