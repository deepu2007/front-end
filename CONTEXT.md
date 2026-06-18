# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 17 June 2026 — evening (Sprint 13 — chat Figma redesign live, welcome health summary, registration end-to-end fixed. 9 frontend commits today.)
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
| Patient (Rahul Dravid) | phone: see below | OTP or password | PATIENT | /login |
| Patient (Sajesh — new) | Registered 17 Jun | — | PATIENT | /login |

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

/* Chat / teal accent (Sprint 13 — add to index.css) */
--teal:      #0d9488
--teal-bg:   #f0fdfa
--teal-dark: #134e4a
--yellow-bg: #fef9c3

/* Doctor portal (DoctorPortal.css) */
--dp-navy: #0d1e35  --dp-gold: #b8843a  --dp-amber: #7a4f08
--dp-surface: #ffffff  --dp-border: #e5e1d8  --dp-muted: #6b7280
```

**⚠ No hardcoded hex values** (except `AVATAR_PALETTES`). Zero Tailwind. Zero MUI. All colors via `var(--token-name)`.
**⚠ Chat files use inline `const T = { teal: '#0d9488', ... }` pending full var(--token) migration — known tech debt.**

---

## 📁 Key File Structure

```
previu-frontend/
├── src/
│   ├── components/
│   │   ├── ConsentCapture.jsx          ← Sprint 12 — DPDP §6 four-layer consent UI
│   │   │   Used in RegisterPage step 1
│   │   │   CORE_CONSENT_TEXT must match ConsentService.CORE_CONSENT_TEXT exactly
│   │   │   onConsentComplete({ consentGiven, layers }) callback to parent
│   │   │
│   │   ├── ErrorBoundary.jsx           ← Used in ChatPage + DoctorTriageView
│   │   │
│   │   ├── PatientLayout.js            ← Patient AppShell. Exports: PatientAppShell,
│   │   │   PatientTopbar, PatientSidebar. NO PatientLayout export.
│   │   │   Nav items: Chat, My Health Story, My Appointments, Book Appointment,
│   │   │   Lab Tests, My Biological Age, My Care Plan, Settings
│   │   │
│   │   └── features/chat/              ← Sprint 13 — full chat component tree
│   │       ├── ChatWindow.jsx          ← UPDATED Sprint 13 v4 (Figma redesign)
│   │       │   Teal sparkle header, pinned quick actions, 2-step clear confirm,
│   │       │   useNavigate() SPA nav, useMemo date separators, stable timestamps,
│   │       │   "Always verify with your care team." disclaimer
│   │       │   Props: displayMessages, isLoading, onSend, onClear, patient, onClose,
│   │       │          compact, welcomeSummary, initialPrompt
│   │       │
│   │       ├── WelcomeBubble.jsx       ← NEW Sprint 13 v4 (Figma redesign)
│   │       │   Teal gradient banner, SVG icons (SparkleIcon, CheckCircleIcon,
│   │       │   ClipboardIcon, ChartIcon, LightbulbIcon), yellow health tip card,
│   │       │   3-state care plan widget (new/all-done/open), contextual lab widget,
│   │       │   "Now" timestamp, Android GPU transform hint
│   │       │   Props: patient, summaryData, onNavigate
│   │       │   summaryData: { lastResult, openActionItems, totalActionItems,
│   │       │                  previuAge, previuAgeDelta }
│   │       │   ⚠ Dr. Ajay sign-off required on all patient-facing copy
│   │       │
│   │       ├── MessageBubble.jsx       ← Unchanged
│   │       ├── QuickReplyChip.jsx      ← UPDATED Sprint 13: type="button" fix
│   │       │                              (Note: replaced by inline QuickActions in
│   │       │                               ChatWindow — kept as dead code, no build error)
│   │       └── ToolStatusCard.jsx      ← Unchanged
│   │
│   ├── hooks/
│   │   └── useChat.js                  ← Owns displayMessages + apiMessages state
│   │       SSE parsing, tool loop (up to 5 iterations), tool router
│   │       Exports: { displayMessages, isLoading, error, sendMessage, clearChat, TOOL_LABELS }
│   │
│   ├── pages/
│   │   ├── ChatPage.jsx                ← UPDATED Sprint 13
│   │   │   Thin shell: useChat() → ChatWindow
│   │   │   Fetches patient summary on mount (parallel: triage-history, care-plan, previu-age)
│   │   │   Reads + clears sessionStorage('previu_chat_prompt') → passes as initialPrompt
│   │   │   ErrorBoundary wraps ChatWindow (P0 closed Sprint 13)
│   │   │   Patient from: localStorage.getItem('previu_patient') (NOT usePatient())
│   │   │   fetchPatientSummary() returns:
│   │   │     { lastResult, openActionItems, totalActionItems, previuAge, previuAgeDelta }
│   │   │   Field names confirmed from live API:
│   │   │     previuAge → data.previuAgeYears
│   │   │     ageDelta  → data.ageDeltaYears
│   │   │     risk      → result.consensusRiskLevel (camelCase)
│   │   │     care plan → item.completed (boolean, not status enum)
│   │   │
│   │   ├── RegisterPage.js             ← UPDATED Sprint 13 (17 Jun 2026)
│   │   │   Step 1: ConsentCapture, Step 2: registration form
│   │   │   Phone fixes:
│   │   │     - phonePrefilled state: readOnly only when pre-filled from ?phone= URL param
│   │   │     - validatePhone(): accepts 10-digit (6–9 start), +91/91 prefix
│   │   │       returns { phone: '91XXXXXXXXXX' } on success, { error: '...' } on failure
│   │   │       specific error messages (digit count, invalid start digit)
│   │   │     - Normalises to 91XXXXXXXXXX before API call
│   │   │     - type="tel", autoComplete="off", placeholder="9876543210"
│   │   │     - Hint: "No need to add +91 — we handle that for you."
│   │   │   Sends: { patient: { ...form, phone: normalisedPhone, selfRegistered: true },
│   │   │            consentGiven: true }
│   │   │
│   │   ├── PatientOnboardingPage.jsx   ← Sprint 12: /patient/onboarding
│   │   │   3-step: Welcome → Risk intake (Constitution §VIII) → First action CTA
│   │   │   Sets previu_onboarding_complete in localStorage when done
│   │   │   ⚠ First-login redirect not yet wired in PatientLoginPage
│   │   │
│   │   ├── PatientCarePlanPage.jsx     ← Sprint 12: /patient/care-plan
│   │   │   GET /api/patients/{id}/care-plan
│   │   │   Filter: open | completed | all. Strips [AUTO] prefix from descriptions.
│   │   │   Empty state → "Ask HealthBot about next steps"
│   │   │
│   │   ├── PatientTriageResultPage.jsx ← Sprint 12: /patient/results/:triageId?
│   │   │   GET /api/patients/{id}/triage-history → find by triageId or use [0]
│   │   │   RISK_CONFIG: label, meaning, actions[], chatPrompt per state
│   │   │   Stores chatPrompt in sessionStorage('previu_chat_prompt') → ChatPage pre-fill
│   │   │   Emergency 112 notice for HIGH/CRITICAL
│   │   │   ⚠ No entry point from Health Timeline — patient must navigate directly
│   │   │
│   │   ├── PatientHealthTimeline.jsx   ← Sprint 10: /patient/timeline
│   │   │   ⚠ No "View results" link to /patient/results/:triageId (Sprint 14 item)
│   │   │
│   │   ├── PatientPreviuAgePage.jsx    ← Sprint 10: /patient/previu-age
│   │   ├── PatientLoginPage.jsx        ← Login path: /api/patient-auth/login ✅
│   │   │   ⚠ First-login → /patient/onboarding redirect not yet wired (Sprint 14)
│   │   └── DoctorPatientsPage.jsx      ← FIXED Sprint 12: d.patients (not d.content)
│   │
│   ├── services/
│   │   ├── chatService.js              ← SSE streaming + tool loop (book_appointment,
│   │   │   order_lab_test, update_profile). Tool loop up to 5 iterations.
│   │   │   sendChatMessage() manages SSE parsing. DO NOT reimplement in components.
│   │   └── api.js                      ← Axios instance. 401/403 → /nav-login or /login
│   │
│   ├── context/
│   │   ├── AuthContext.js              ← Navigator/Doctor. useAuth() only.
│   │   └── PatientContext.js           ← Patient. usePatient() only.
│   │                                     Note: ChatPage.jsx does NOT use usePatient() —
│   │                                     reads localStorage('previu_patient') directly
│   │                                     to match existing chatService.js pattern.
│   │
│   └── App.js                          ← All routes wired. Sprint 12 routes confirmed:
│                                           /patient/onboarding → PatientOnboardingPage ✅
│                                           /patient/care-plan  → PatientCarePlanPage ✅
│                                           /patient/results/:triageId? → PatientTriageResultPage ✅
│
└── tests/
    ├── lib.js                          ← 150s AbortController timeout on api()
    ├── run.js                          ← sprint13 suite not yet registered
    └── suite/
        ├── tc123-sprint11-chat-pii.js  ← TC-123–132: all 10 passing ✅
        └── tc143-sprint12-patient-features.js ← TC-143–162: 22/24 passing
            ⚠ TC-145/146 fail if orphan throwaway patients in DB:
              DELETE FROM patients WHERE email LIKE 'throwaway+%@previu-test.invalid';
```

---

## 🔌 API Surface (patient-facing)

### Patient portal endpoints
```
POST /api/public/patients              ← Registration. Body: { patient: {...}, consentGiven: true }
                                          Returns 422 CONSENT_REQUIRED if consentGiven != true
                                          Returns 400 if field value too long (not 409)  ← Sprint 13 fix
                                          Returns 409 only for real duplicate phone/email ← Sprint 13 fix
POST /api/patient-auth/login           ← Password login. NOT /api/auth/patient/login (404)
POST /api/patient-auth/send-otp        ← OTP step 1
POST /api/patient-auth/verify-otp      ← OTP step 2
GET  /api/patients/{id}/triage-history ← All triage results. Patient JWT allowed.
GET  /api/patients/{id}/care-plan      ← Navigator action items. Patient JWT allowed.
GET  /api/previu-age/{patientId}        ← Latest Previu Age (204 if <2 draws)
GET  /api/previu-age/{patientId}/history ← All scores oldest-first
POST /api/chat/message                 ← SSE streaming HealthBot. Patient JWT allowed.
```

### API patterns
```js
// API_BASE — always from env, never hardcoded
const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// Patient token
const token = localStorage.getItem('previu_token');

// Patient object (ChatPage reads this directly)
const patient = JSON.parse(localStorage.getItem('previu_patient'));

// PreviuAge — correct field names (Sprint 13 fix):
data.previuAgeYears   // ✅ correct  (was data.previuAge — always undefined)
data.ageDeltaYears    // ✅ correct  (was data.delta     — always undefined)

// Care plan — correct field (Sprint 13 fix):
item.completed        // ✅ boolean  (was item.status === 'PENDING' — always 0 open items)

// Triage risk — correct field (Sprint 13 fix):
result.consensusRiskLevel  // ✅ camelCase  (was result.consensus_risk_level — never matched)

// PreviuAge — no double /api/:
fetch(`${API_BASE}/previu-age/${patientId}`)      // ✅
fetch(`${API_BASE}/api/previu-age/${patientId}`)  // ❌ 500 error

// Chat SSE event type:
evt.type === 'text_delta' && evt.text  // ✅ ClaudeApiClient format
evt.type === 'content_block_delta'     // ❌ raw Anthropic format (never reaches client)

// DoctorPortal response shape:
d.patients || []  // ✅ correct
d.content  || []  // ❌ always empty (Sprint 12 fix)

// Phone normalisation (RegisterPage):
// validatePhone('9876543210')   → { phone: '919876543210' }
// validatePhone('+919876543210') → { phone: '919876543210' }
// validatePhone('919876543210') → { phone: '919876543210' }
// validatePhone('1234567890')   → { error: "must start with 6, 7, 8, or 9" }
```

### RiskLevel enum (backend) — exact values
```
LOW | MODERATE | HIGH | UNKNOWN
```
**No CRITICAL value.** Frontend `RISK_DISPLAY` in `WelcomeBubble.jsx` maps all 4. Fallback is `UNKNOWN` (amber) — NEVER `LOW` (green).

---

## 🧪 Integration Tests

162 tests total. Run: `node tests/run.js <suite>`

| Suite | Tests | Status |
|---|---|---|
| auth | TC-01–TC-04 | ✅ all passing |
| chat | TC-123–TC-132 | ✅ all 10 passing |
| layer11 | TC-133–TC-142 | ✅ all 10 passing |
| sprint12 | TC-143–TC-162 | ⚠ 22/24 passing (TC-145/146 orphan DB rows) |

---

## ✅ Sprint 13 — Completed 17 June 2026

### Chat
- `WelcomeBubble.jsx` — new component, teal gradient banner, health summary widgets
- `ChatWindow.jsx` v4 — Figma redesign, useNavigate, 2-step clear, useMemo separators, stable timestamps
- `ChatPage.jsx` — parallel summary fetch, sessionStorage pre-fill, ErrorBoundary (P0 closed)
- `QuickReplyChip.jsx` — `type="button"` fix
- Risk label fallback: `UNKNOWN` → amber (was `LOW` → green — clinical mislabelling fixed)
- Quick actions pinned outside scroll area (input bar always visible)
- Mobile: 360px/375px/390px/430px tested, no layout issues

### Registration
- `RegisterPage.js` — `phonePrefilled` state (lock bug fix), `validatePhone()`, `type="tel"`, hint text
- Phone format: normalise to `91XXXXXXXXXX` before API call

---

## 🔧 Remaining TODO (Sprint 14)

- [ ] **Wire first-login → `/patient/onboarding`** — Check `previu_onboarding_complete` in `PatientLoginPage`
- [ ] **Wire triage result entry points** — `PatientHealthTimeline` each row → `/patient/results/:triageId`; post-upload auto-redirect
- [ ] **Fix care plan description format** — `TriageActionOrchestrator` stores `"ACUTE ALERT | MODERATE | ..."` prefix (backend fix)
- [ ] **Dr. Ajay sign-off on WelcomeBubble copy** — Patient-facing copy needs clinical review before go-live
- [ ] **Add `--teal`, `--teal-bg`, `--teal-dark`, `--yellow-bg` to `index.css`** — Chat files currently use inline `const T` fallbacks
- [ ] **Symptom log patient UI** — Backend endpoint also missing
- [ ] **`type: "module"` in `package.json`** — Eliminates Node ES module warning on test runs
- [ ] **application.properties secret cleanup** — Backend side

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 13 — 17 June 2026

- **Chat architecture: thin shell pattern** — `ChatPage.jsx` is a thin shell. All SSE logic lives in `useChat.js` + `chatService.js`. `ChatWindow.jsx` is pure UI. DO NOT reimplement SSE parsing in `ChatPage` or `ChatWindow`.

- **WelcomeBubble is UI-only, never in apiMessages** — Welcome content rendered above message list in `ChatWindow.jsx`. Never inserted into `displayMessages` or `apiMessages`. Claude never sees it.

- **`fetchPatientSummary()` graceful degradation** — If any of the 3 parallel API calls fail, chat still opens with empty/null widget data. Never blocks the chat.

- **Phone normalisation canonical format is `91XXXXXXXXXX`** — 12 digits. All new registrations stored this way. Legacy 10-digit records still in DB — `PatientAuthService.normalisePhone()` handles them via multi-format lookup.

- **Care plan 3-state widget logic:**
  - `openActionItems > 0` → "N open" / "Tap to view"
  - `openActionItems === 0 && totalActionItems > 0` → "All done!" / "Great progress 🎉"
  - `totalActionItems === 0` → "Not set up yet" / "Your navigator will add steps soon"

- **`useMemo` for date separators** — `lastDateLabel` must not be mutated during render. Pre-compute via `useMemo([displayMessages.length])`.

- **`msgTimestamps` via `useRef`** — Stable Map. Only set on new messages. Prevents shifting timestamps on re-render.

- **No `window.confirm()` or `window.alert()`** — Banned per FIGMA_TO_CODE_CHECKLIST §5. Use 2-step inline confirmation (see Clear button in ChatWindow).

- **No eslint-disable for `react-hooks/exhaustive-deps`** — Plugin not installed. Build fails if referenced.

- **`type="button"` on all `<button>` elements** — Without this, buttons inside forms trigger submit. Apply to every button, everywhere.

### Sprint 12 — 16 June 2026

- **`POST /api/public/patients` body shape** — `{ patient: {...}, consentGiven: true }`. Old flat shape returns 422.
- **`d.patients` not `d.content`** — DoctorPortal response shape.
- **Chat SSE is `text_delta`** — `ClaudeApiClient` rewrites raw Anthropic events.
- **Patient login path is `/api/patient-auth/login`** — NOT `/api/auth/patient/login`.
- **`sessionStorage('previu_chat_prompt')`** — Set by `PatientTriageResultPage`. Read + cleared by `ChatPage` on mount.
- **`PatientAppShell` not `PatientLayout`** — Only named export that works. Build fails silently on Vercel if wrong name used.

### Sprint 10–11 — June 2026

- **`API_BASE` constant** — always `process.env.REACT_APP_API_URL || 'https://...railway.app/api'`.
- **Token: `previu_token`** not `'token'`.
- **`drawDate` fallback** — `report.drawDate || report.createdAt`.
- **`useRef(false)` stale-closure guard** — All patient pages use `const fetchedRef = useRef(false)` to prevent double-fetch in React Strict Mode.
