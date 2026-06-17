# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 16 June 2026 — evening (Sprint 12 — all 4 patient screens live and confirmed working in production. App.js + PatientLayout wired. PatientAppShell import fix. Known issues from live testing documented.)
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
| Dr Sajuu John | sad@saw.com | Pass1234! | DOCTOR | /nav-login |
| Patient (Rahul Dravid) | phone: see CONTEXT | OTP or password | PATIENT | /login |

**⚠ Doctor test credentials:** `sad@saw.com` / `Pass1234!` — use in `tests/.env` as `DOCTOR_EMAIL` / `DOCTOR_PASSWORD`. This account has 3 patients assigned (Monicali Yadav, Virender Sehwag, Rahul Dravid).

### Key test patients
| Name | UUID | Notes |
|---|---|---|
| Rahul Dravid | `2a4c01ca-2322-4a62-8a13-bff9cb85fba0` | 5 draws, Previu Age=46.8, delta=+3.8. Used in chat tests. |
| Virender Sehwag | `ff151861-8f39-4cf1-91cd-4c1fa1537b23` | First draw. V23 backfilled to MODERATE. Not valid for first-draw LOW tests. |

---

## 🏗 Tech Stack

| Layer | Detail |
|---|---|
| Framework | React 18.2 |
| Routing | React Router v6.22 |
| HTTP client | Axios 1.6.7 (navigator portal) · `fetch()` (patient pages — no JWT interceptor needed for public routes) |
| Styling | Custom CSS design system — no Tailwind, no MUI |
| Auth | JWT in `localStorage` as `previu_token` (navigator) · `previu_patient` + `previu_token` (patient) |
| ML Model | Server-side — `POST /api/rf-score` (RFModel.js deleted Sprint 10) |
| Deploy | Vercel — `npx vercel deploy build --prod` |

---

## 🎨 Design Tokens (key)

```css
--brand-dark: #0d1e35  --brand-accent: #b8843a
--bg-canvas: #f0ece4   --bg-surface: #ffffff  --bg-subtle: #f7f4ef  --bg-hover: #ede8df
--text-primary: #1a1a2e  --text-secondary: #4a5568  --text-muted: #8a8f9a  --text-inverse: #ffffff
--green: #2d7a4f   --green-bg: #e8f5ee
--amber: #b8843a   --amber-bg: #fdf3e3
--red: #c0392b     --red-bg: #fdecea
--blue: #0d1e35    --blue-bg: #e8edf5
--purple: #6c3fa0  --purple-bg: #f3ecfd
--font-body: 'DM Sans'  --font-display: 'Playfair Display'  --font-mono: 'DM Mono'
--radius-md: 10px  --radius-lg: 16px

/* Doctor portal (DoctorPortal.css) */
--dp-navy: #0d1e35  --dp-gold: #b8843a  --dp-amber: #7a4f08
--dp-surface: #ffffff  --dp-border: #e5e1d8  --dp-muted: #6b7280
```

**⚠ No hardcoded hex values** (except `AVATAR_PALETTES`). Zero Tailwind. Zero MUI. All colors via `var(--token-name)`.

---

## 📁 Key File Structure

```
previu-frontend/
├── src/
│   ├── components/
│   │   ├── ConsentCapture.jsx          ← NEW Sprint 12 (16 Jun 2026)
│   │   │   DPDP §6 four-layer consent UI used in RegisterPage step 1
│   │   │   Layer 1 (CORE_SERVICE): required. Layer 4 (RESEARCH): optional.
│   │   │   CORE_CONSENT_TEXT must match ConsentService.CORE_CONSENT_TEXT exactly
│   │   │   onConsentComplete({ consentGiven, layers }) callback to parent
│   │   │
│   │   ├── PatientLayout.js            ← Patient AppShell. Nav items:
│   │   │   Chat, My Health Story, My Appointments, Book Appointment,
│   │   │   Lab Tests, My Biological Age, Settings
│   │   │   ⚠ TODO: add "My Care Plan" nav item (not yet committed to repo)
│   │   │
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js      ← RF → POST /api/rf-score
│   │   │   └── RFModel.js              ← DELETED Sprint 10
│   │   ├── healthrecords/
│   │   │   └── useAutoTriage.js        ← RF → POST /api/rf-score, no fallback
│   │   └── doctor/
│   │       └── DoctorTriageView.jsx    ← PreviuAgeWidget, ErrorBoundary on Disease Risk
│   │
│   ├── pages/
│   │   ├── ConsentCapture.jsx          ← NEW Sprint 12 — consent component
│   │   ├── PatientOnboardingPage.jsx   ← NEW Sprint 12 (16 Jun 2026)
│   │   │   Route: /patient/onboarding (⚠ not yet in App.js — needs wiring)
│   │   │   3-step: Welcome → Risk intake (Constitution §VIII) → First action CTA
│   │   │   Saves medicalHistory/allergies/medications via PUT /api/patients/{id}
│   │   │   Sets previu_onboarding_complete in localStorage when done
│   │   │
│   │   ├── PatientCarePlanPage.jsx     ← NEW Sprint 12 (16 Jun 2026)
│   │   │   Route: /patient/care-plan (⚠ not yet in App.js — needs wiring)
│   │   │   GET /api/patients/{id}/care-plan
│   │   │   Shows navigator action items. Filter: open | completed | all.
│   │   │   Strips [AUTO] prefix from descriptions before display.
│   │   │   Empty state → "Ask HealthBot about next steps"
│   │   │
│   │   ├── PatientTriageResultPage.jsx ← NEW Sprint 12 (16 Jun 2026)
│   │   │   Route: /patient/results/:triageId? (⚠ not yet in App.js — needs wiring)
│   │   │   GET /api/patients/{id}/triage-history → find by triageId or use [0]
│   │   │   Shows plain-language risk state (GREEN/AMBER/RED/CRITICAL)
│   │   │   RISK_CONFIG: label, meaning, actions[], chatPrompt per state
│   │   │   Stores chatPrompt in sessionStorage('previu_chat_prompt') for ChatPage pre-fill
│   │   │   Emergency 112 notice shown for HIGH/CRITICAL
│   │   │
│   │   ├── RegisterPage.js             ← UPDATED Sprint 12 (16 Jun 2026)
│   │   │   Now a 2-step flow: Step 1 = ConsentCapture, Step 2 = registration form
│   │   │   Sends: { patient: {...}, consentGiven: true } to POST /api/public/patients
│   │   │   ⚠ Body shape changed — old flat shape returns 422 from backend
│   │   │   StepIndicator component shows progress (step 1 of 2 / step 2 of 2)
│   │   │
│   │   ├── DoctorPatientsPage.jsx      ← FIXED Sprint 12 (16 Jun 2026)
│   │   │   d.content → d.patients (backend returns 'patients' key, not 'content')
│   │   │   useCallback dep [user?.id] → [user?.email] (stale closure fix)
│   │   │
│   │   ├── PatientHealthTimeline.jsx   ← Sprint 10: /patient/timeline
│   │   ├── PatientPreviuAgePage.jsx    ← Sprint 10: /patient/previu-age
│   │   ├── DoctorTriageReportsPage.jsx ← Sprint 10: live (was Placeholder)
│   │   └── PatientLoginPage.jsx        ← Login path: /api/patient-auth/login ✅ (fixed Sprint 12)
│   │
│   ├── context/
│   │   ├── AuthContext.js              ← Navigator/Doctor auth. useAuth() only — never import directly.
│   │   └── PatientContext.js           ← Patient auth. usePatient() only — never import directly.
│   │
│   ├── services/
│   │   └── api.js                      ← Axios instance. API_BASE from REACT_APP_API_URL env.
│   │                                     401/403 interceptor → /nav-login (navigator) or /login (patient)
│   │
│   └── App.js                          ← UPDATED Sprint 12. All 3 new routes wired: ✅
│                                           /patient/onboarding → PatientOnboardingPage ✅
│                                           /patient/care-plan  → PatientCarePlanPage ✅
│                                           /patient/results/:triageId? → PatientTriageResultPage ✅
│
└── tests/
    ├── lib.js                          ← 150s AbortController timeout on api()
    ├── run.js                          ← UPDATED Sprint 12: sprint12 suite registered
    │   Available suites: auth, fix1, fix2, fix3, sprint1, sprint2, threshold,
    │   orchestrator, escalation, confidence, previuage, llmclient, biomarker,
    │   layer9, phiaudit, chat, layer11, sprint12
    └── suite/
        ├── tc01-auth.js                ← FIXED Sprint 12: d.content → d.patients (TC-02/03)
        ├── tc123-sprint11-chat-pii.js  ← FIXED Sprint 12:
        │   SSE event type: text_delta (not content_block_delta)
        │   Login path: /patient-auth/login (not /auth/patient/login)
        │   TC-132 keywords: added 'concerned', 'right away', 'provider', 'care team'
        └── tc143-sprint12-patient-features.js ← NEW Sprint 12
            TC-143–162: consent gate, care plan, triage history, consent integrity
            ⚠ TC-145/146 fail if orphan throwaway patients in DB:
              DELETE FROM patients WHERE email LIKE 'throwaway+%@previu-test.invalid';
```

---

## 🔌 API Surface (patient-facing)

### Patient portal endpoints
```
POST /api/public/patients              ← Registration. Body: { patient: {...}, consentGiven: true }
                                          Returns 422 CONSENT_REQUIRED if consentGiven != true
POST /api/patient-auth/login           ← Password login. NOT /api/auth/patient/login (404)
POST /api/patient-auth/send-otp        ← OTP step 1
POST /api/patient-auth/verify-otp      ← OTP step 2
GET  /api/patients/{id}/triage-history ← All triage results. Patient JWT allowed.
GET  /api/patients/{id}/care-plan      ← NEW. Navigator action items. Patient JWT allowed.
GET  /api/previu-age/{patientId}        ← Latest Previu Age (204 if <2 draws)
GET  /api/previu-age/{patientId}/history ← All scores oldest-first
POST /api/chat/message                 ← SSE streaming HealthBot. Patient JWT allowed.
```

### API patterns
```js
// API_BASE — always from env, never hardcoded
const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// Patient token key
const token = localStorage.getItem('previu_token');

// DoctorPortal response shape (common gotcha):
// Backend returns: { patients: [...], totalPages, totalElements, stats }
// NOT: { content: [...] }  ← this was the bug fixed in DoctorPatientsPage
setPatients(d.patients || []);  // ✅ correct
setPatients(d.content  || []);  // ❌ always empty

// PreviuAge — no double /api/:
// API_BASE already ends in /api, so:
fetch(`${API_BASE}/previu-age/${patientId}`)  // ✅
fetch(`${API_BASE}/api/previu-age/${patientId}`)  // ❌ 500 error

// Chat SSE event type (ClaudeApiClient rewrites raw Anthropic events):
if (evt.type === 'text_delta' && evt.text)  // ✅ ClaudeApiClient format
if (evt.type === 'content_block_delta')     // ❌ raw Anthropic format (never reaches client)
```

---

## 🧪 Integration Tests

162 tests total. Run: `node tests/run.js <suite>`

| Suite | Tests | Status |
|---|---|---|
| auth | TC-01–TC-04 | ✅ all passing — including TC-03 (d.patients fix) |
| chat | TC-123–TC-132 | ✅ all 10 passing |
| layer11 | TC-133–TC-142 | ✅ all 10 passing |
| sprint12 | TC-143–TC-162 | ⚠ 22/24 passing. TC-145/146 fail if orphan DB rows present. |

```bash
node tests/run.js chat          # 14 passed (auth + chat)
node tests/run.js sprint12      # 22 passed · 2 failed (TC-145/146 — see DB cleanup note)
node tests/run.js auth chat layer11 sprint12  # full Sprint 11+12 suite
```

**TC-145/146 fix:** Clean orphan rows before running:
```sql
DELETE FROM patients WHERE email LIKE 'throwaway+%@previu-test.invalid';
```

---

## ✅ Live Patient Screens — Sprint 12 (confirmed production, 16 Jun 2026)

All four new patient screens are live and confirmed working on `previu-nav-app.vercel.app`:

| Page | Route | Status | Screenshot notes |
|---|---|---|---|
| `PatientOnboardingPage.jsx` | `/patient/onboarding` | ✅ Live | Step 3 (first action CTA) confirmed rendering. My Care Plan visible in sidebar. |
| `PatientCarePlanPage.jsx` | `/patient/care-plan` | ✅ Live | Rahul Dravid: 3 open, 39 done, 42 total. Filter tabs working. URGENT badges correct. |
| `PatientTriageResultPage.jsx` | `/patient/results` | ✅ Live | Rahul: 1 June 2026 result. GREEN hero card. 8 marker pills (Elevated/Normal/Low). Key findings from claudeRawResponse. |
| `ConsentCapture.jsx` + `RegisterPage.js` | `/register` | ✅ Live | 2-step flow working. V29 patient_consents rows written on registration. |

### ⚠️ Known issues from live testing (fix in Sprint 12)

**Issue 1 — Care plan descriptions show raw format**
Items show `"ACUTE ALERT | MODERATE | eGFR critically low — urgent renal review."` — the `[AUTO]` prefix stripping regex works correctly, but `TriageActionOrchestrator` stores descriptions with `"ACUTE ALERT | MODERATE | "` prefix that is NOT wrapped in `[AUTO]`. These clinical-internal labels are showing through to the patient.
- **Fix:** Update `TriageActionOrchestrator` to store patient-readable descriptions. Priority labels (URGENT, source=AUTO_TRIAGE) are already separate fields — don't repeat them in the description text.

**Issue 2 — Triage result shows GREEN despite multiple elevated CVD markers**
Rahul Dravid's most recent result (d76d8120, 1 Jun 2026) shows `consensus_risk_level = LOW` in the DB, but claudeKeyFindings says "Multiple cardiovascular risk factors: elevated LDL (151 mg/dL), unfavorable TG/HDL ratio (3.55), hs-CRP in red zone." This is a **triage scoring issue** — not a UI bug. Flag for Dr. Ajay clinical review.

**Issue 3 — No entry point from patient dashboard to `/patient/results`**
`PatientTriageResultPage` is only reachable by direct URL. Need to wire:
- `PatientHealthTimeline.jsx` — each draw row should have a "View results" link to `/patient/results/:triageId`
- After lab upload + triage completes → auto-redirect to `/patient/results/:triageId`
- `PatientLoginPage` — first login (no `previu_onboarding_complete` in localStorage) → redirect to `/patient/onboarding`

**Issue 4 — `PatientLayout` named export was `PatientAppShell`**
All 3 new pages were importing `{ PatientLayout }` — doesn't exist. Fixed to `{ PatientAppShell }` in all 3 files. Root cause: `PatientLayout.js` exports `PatientAppShell`, `PatientTopbar`, `PatientSidebar` — no `PatientLayout` export exists.

---

## 🔧 Remaining TODO

- [x] ~~**Wire 3 new Sprint 12 routes in App.js**~~ — ✅ Done
- [x] ~~**Add "My Care Plan" to PatientLayout nav**~~ — ✅ Done
- [ ] **Wire first-login → `/patient/onboarding`** — `PatientLoginPage` should check `previu_onboarding_complete` in localStorage and redirect new users
- [ ] **Wire triage result entry points** — `PatientHealthTimeline` each row → `/patient/results/:triageId`; post-upload auto-redirect to results
- [ ] **Fix care plan description format** — `TriageActionOrchestrator` stores `"ACUTE ALERT | MODERATE | ..."` prefix; should store patient-readable text only
- [ ] **Pre-fill ChatPage from sessionStorage** — `PatientTriageResultPage` sets `sessionStorage('previu_chat_prompt')`; ChatPage not yet reading it on mount
- [ ] **ChatPage.jsx ErrorBoundary wrap** — `ErrorBoundary.jsx` exists but not used in `ChatPage.jsx`
- [ ] **`type: "module"` in package.json** — eliminates Node ES module warning on test runs
- [ ] **Symptom log patient UI** — backend endpoint `POST /api/patients/{id}/symptoms` also missing
- [ ] **application.properties secret cleanup** — backend side (not frontend), hardcoded secrets still committed

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 12 — 16 June 2026

- **`POST /api/public/patients` body shape changed** — now `{ patient: {...}, consentGiven: true }`. Old flat shape returns 422. `RegisterPage.js` updated. Any navigator-created patient flow (via PatientFormPage) does NOT go through `PublicPatientController` — it uses the authenticated navigator endpoint which takes the old flat shape. Do not break that flow.

- **`d.patients` not `d.content`** — `DoctorPortalService.listPatients()` returns `PatientListResponse` which has a `patients` field (not `content`). This was the root cause of the doctor patient list always showing empty. Fixed in `DoctorPatientsPage.jsx` and `tc01-auth.js` (TC-02 was reading the wrong field).

- **Chat SSE event type is `text_delta`** — `ClaudeApiClient.parseSseStream()` rewrites raw Anthropic SSE events from `content_block_delta` → `text_delta` with a flat `text` field. Any code parsing SSE from `/api/chat/message` must use `evt.type === 'text_delta' && evt.text`.

- **Patient login path is `/api/patient-auth/login`** — NOT `/api/auth/patient/login` (that returns 404 — no static resource). The `api/auth/**` rule in SecurityConfig is for navigator/doctor login only.

- **`sessionStorage('previu_chat_prompt')`** — `PatientTriageResultPage` stores a suggested prompt here when the user clicks "Ask HealthBot". ChatPage should read and pre-fill this on mount. Not yet implemented in ChatPage.

- **Throwaway test patients use `crypto.randomUUID()`** — `tc143` uses `crypto.randomUUID().replace(/-/g,'').slice(0,9)` for email uniqueness and `Math.random()` for numeric phone. `Date.now().slice(-9)` caused 409 collisions on same-second re-runs.

- **`useRef(false)` stale-closure guard** — all new patient pages (`PatientCarePlanPage`, `PatientTriageResultPage`, `PatientOnboardingPage`) use `const fetchedRef = useRef(false)` to prevent double-fetch in React Strict Mode / concurrent rendering.

- **`[AUTO]` prefix stripping** — `PatientCarePlanPage` strips `[AUTO] triage:MARKER | ` prefix from action item descriptions. This is an internal label created by `TriageActionOrchestrator` — not patient-facing language.

- **`PatientAppShell` not `PatientLayout`** — `PatientLayout.js` exports three named functions: `PatientTopbar`, `PatientSidebar`, `PatientAppShell`. There is NO `PatientLayout` export. All patient pages must import `{ PatientAppShell }`. Build will fail silently on Vercel if wrong name used. Existing pages (`PatientHealthTimeline`, `PatientPreviuAgePage`) use the correct name — match those.

- **Wiring `previu_onboarding_complete`** — `PatientOnboardingPage` sets `localStorage.setItem('previu_onboarding_complete', 'true')` when the patient completes or skips onboarding. `PatientLoginPage` should read this and redirect first-time patients to `/patient/onboarding`. Not yet implemented.

- **`sessionStorage('previu_chat_prompt')`** — Set by `PatientTriageResultPage` when "Ask HealthBot" is clicked. ChatPage should read `sessionStorage.getItem('previu_chat_prompt')` on mount, pre-fill the input, and then clear it. Not yet implemented in ChatPage.

- **TriageActionOrchestrator description format issue** — AUTO_TRIAGE action items are stored with `"ACUTE ALERT | MODERATE | eGFR critically low..."` format. The `PatientCarePlanPage` strip regex only handles `[AUTO]` prefix. The `"ACUTE ALERT | MODERATE | "` portion is clinical-internal language not appropriate for patients. Fix in `TriageActionOrchestrator` — store clean patient-readable descriptions; priority/severity live in the `priority` enum field.

### Sprint 11 — 15 June 2026 (chat + model)

- **Anthropic model `claude-sonnet-4-6`** — updated from retired `claude-sonnet-4-20250514`. The model string lives in `application.properties` (backend), but any hardcoded string in tests or frontend config must match.

- **HealthBot chat SSE proxy** — `POST /api/chat/message` streams `text_delta` events. Patient JWT required. The `streamChat()` test helper must parse `evt.type === 'text_delta' && evt.text`.

- **DOCTOR role on `/api/chat/message`** — SecurityConfig allows `ADMIN|HEALTH_NAVIGATOR|PATIENT|DOCTOR`. Without DOCTOR, doctor JWTs got 403 on TC-124/125.

### Sprint 10 — 12 June 2026

- **RF model is server-side only** — `POST /api/rf-score`. No client fallback.
- **PreviuAge fetch URL** — `${API_BASE}/previu-age/${patientId}`. NOT double `/api/`.
- **Patient triage history** — `GET /api/patients/{id}/triage-history` with patient JWT. Not `/api/doctor/triage-reports` (403 with patient JWT).
- **Timeline dedup by `healthRecordId`** — not `drawDate`.
- **`BigDecimal` null-safe** — `data.field != null ? parseFloat(data.field).toFixed(1) : '—'`.
- **150s AbortController in `lib.js`** — prevents "fetch failed" on slow Claude responses.

### Sprint 9 — 10 June 2026

- **`API_BASE` constant** — always `process.env.REACT_APP_API_URL || 'https://...railway.app/api'`.
- **Token: `previu_token`** not `'token'`.
- **`drawDate` fallback** — `report.drawDate || report.createdAt`.
