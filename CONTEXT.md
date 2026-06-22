# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 18 June 2026 — Sprint 13 (18 Jun) — patient login onboarding redirect, results entry points, register link, consent page bg fix, skip-onboarding nudge, health profile settings section, PatientContext refreshPatient fix, EncryptedStringConverter hardening.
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
| Rahul Dravid | `2a4c01ca-2322-4a62-8a13-bff9cb85fba0` | 5 draws, Previu Age=46.8, delta=+3.8. Used in chat tests. Encrypted columns cleared 18 Jun (key rotation). |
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

**⚠ No hardcoded hex values** (except `AVATAR_PALETTES` and SVG gradient stops in `PreviuLogo`). Zero Tailwind. Zero MUI. All colors via `var(--token-name)`.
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
│   │   │   Fonts: var(--font-body) throughout ✅ confirmed 18 Jun
│   │   │   onConsentComplete({ consentGiven, layers }) callback to parent
│   │   │
│   │   ├── ErrorBoundary.jsx           ← Used in ChatPage + DoctorTriageView
│   │   │
│   │   ├── HealthProfileForm.jsx       ← NEW Sprint 13 (18 Jun 2026)
│   │   │   Shared health profile form. Used by PatientSettingsPage + PatientOnboardingPage.
│   │   │   Props: patient, initialData, onSave, onSkip, onBack, saveLabel, compact
│   │   │   Manages: conditions chips, family history chips, medications, allergies
│   │   │   API: PUT /api/patients/{id} with medicalHistory, allergies, currentMedications
│   │   │   parseConditionsFromHistory(): reverse-parses "Conditions: X. Family history: Y."
│   │   │   buildMedHistory(): constructs the string for storage
│   │   │   onSkip: sets previu_onboarding_skipped, removes previu_onboarding_complete
│   │   │   ⚠ File must be in src/components/ — use git mv if accidentally in src/pages/
│   │   │
│   │   ├── PatientLayout.js            ← UPDATED Sprint 13 (18 Jun 2026)
│   │   │   Patient AppShell. Exports: PatientAppShell, PatientTopbar, PatientSidebar.
│   │   │   NO PatientLayout export.
│   │   │   Nav items: Chat, My Health Story, My Appointments, Book Appointment,
│   │   │   Lab Tests, My Biological Age, My Care Plan, Settings
│   │   │   NEW: "✏️ Complete your profile" nudge nav item — visible when
│   │   │     previu_onboarding_skipped='true' AND previu_onboarding_complete not set
│   │   │     Gold left-border, under "Profile" section heading. Disappears on completion.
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
│   │       │   Teal gradient banner, SVG icons, yellow health tip card,
│   │       │   3-state care plan widget, contextual lab widget, "Now" timestamp
│   │       │   Props: patient, summaryData, onNavigate
│   │       │   summaryData: { lastResult, openActionItems, totalActionItems,
│   │       │                  previuAge, previuAgeDelta }
│   │       │   ⚠ Dr. Ajay sign-off required on all patient-facing copy
│   │       │
│   │       ├── MessageBubble.jsx       ← Unchanged
│   │       ├── QuickReplyChip.jsx      ← UPDATED Sprint 13: type="button" fix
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
│   │   │
│   │   ├── PatientLoginPage.jsx        ← UPDATED Sprint 13 (18 Jun 2026)
│   │   │   Login path: /api/patient-auth/login ✅
│   │   │   postLoginRoute(): 3-branch logic:
│   │   │     previu_onboarding_complete='true'  → /patient/chat
│   │   │     previu_onboarding_skipped='true'   → /patient/onboarding (nudge)
│   │   │     neither                            → /patient/onboarding (first-time)
│   │   │   handleAuthSuccess(): calls refreshPatient() BEFORE navigate()
│   │   │     fixes PatientContext null on first-login (same-tab localStorage fix)
│   │   │   ChangePasswordScreen.onDone: also uses postLoginRoute()
│   │   │   Register link: "New to Previu? Create your account →" → /register
│   │   │   Staff link: "Are you a navigator or doctor? Staff login →" → /nav-login
│   │   │   imports usePatient() for refreshPatient destructure
│   │   │
│   │   ├── RegisterPage.js             ← UPDATED Sprint 13 (18 Jun 2026)
│   │   │   Step 1: ConsentCapture, Step 2: registration form
│   │   │   Background: dark navy gradient (matches PatientLoginPage) ← 18 Jun fix
│   │   │     was: var(--bg-canvas) (cream) — now: linear-gradient(135deg, var(--brand-dark)...)
│   │   │   Phone: validatePhone(), normalise to 91XXXXXXXXXX before API call
│   │   │   Sends: { patient: { ...form, selfRegistered: true }, consentGiven: true }
│   │   │
│   │   ├── PatientOnboardingPage.jsx   ← UPDATED Sprint 13 (18 Jun 2026)
│   │   │   3-step: Welcome → Risk intake (Constitution §VIII) → First action CTA
│   │   │   ONBOARDING_STORAGE_KEY  = 'previu_onboarding_complete'
│   │   │   ONBOARDING_SKIPPED_KEY  = 'previu_onboarding_skipped'  ← NEW 18 Jun
│   │   │   RiskIntakeStep: now delegates to <HealthProfileForm> (no duplication)
│   │   │     CONDITIONS + FAMILY_CONDITIONS constants moved to HealthProfileForm.jsx
│   │   │   Skip behaviour:
│   │   │     "Skip for now" → sets SKIPPED, removes COMPLETE, calls onNext(skipped:true)
│   │   │     "Go to dashboard" / finish() → sets COMPLETE, removes SKIPPED
│   │   │   ⚠ previu_onboarding_complete only set on genuine completion paths
│   │   │
│   │   ├── PatientSettingsPage.jsx     ← UPDATED Sprint 13 (18 Jun 2026)
│   │   │   Sections: ✏️ Edit Profile | 🔑 Change Password | 🩺 Health Profile (NEW)
│   │   │   Health Profile section:
│   │   │     GET /api/patients/{id} on mount → pre-populates HealthProfileForm
│   │   │     Uses <HealthProfileForm> with initialData={healthData}, compact prop
│   │   │     healthLoading gate: shows spinner until data loads
│   │   │     Saves via PUT /api/patients/{id}. Updates take effect on next triage.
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
│   │   │
│   │   ├── PatientHealthTimeline.jsx   ← UPDATED Sprint 13 (18 Jun 2026)
│   │   │   RiskTimeline rows: each row now has "View full report →" button
│   │   │     onClick → navigate(`/patient/results/${triageId}`)
│   │   │   useNavigate added (was missing)
│   │   │   onViewReport prop wired through RiskTimeline → main page handleViewReport
│   │   │   Deduplication: keeps latest triage per healthRecordId
│   │   │
│   │   ├── PatientPreviuAgePage.jsx    ← Sprint 10: /patient/previu-age
│   │   └── DoctorPatientsPage.jsx      ← FIXED Sprint 12: d.patients (not d.content)
│   │
│   ├── services/
│   │   ├── chatService.js              ← SSE streaming + tool loop
│   │   └── api.js                      ← Axios instance. 401/403 → /nav-login or /login
│   │
│   ├── context/
│   │   ├── AuthContext.js              ← Navigator/Doctor. useAuth() only.
│   │   └── PatientContext.js           ← UPDATED Sprint 13 (18 Jun 2026)
│   │       usePatient() → { patient, logout, refreshPatient }
│   │       refreshPatient(): re-reads previu_patient from localStorage + calls setPatient()
│   │       WHY: same-tab localStorage writes don't fire window 'storage' event.
│   │       PatientLoginPage calls refreshPatient() after writing previu_patient so
│   │       child components (PatientOnboardingPage) get non-null patient.id immediately.
│   │       Note: ChatPage.jsx does NOT use usePatient() — reads localStorage directly.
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
                                          Returns 400 if field value too long  ← Sprint 13 fix
                                          Returns 409 only for real duplicate  ← Sprint 13 fix
POST /api/patient-auth/login           ← Password login. NOT /api/auth/patient/login (404)
POST /api/patient-auth/send-otp        ← OTP step 1
POST /api/patient-auth/verify-otp      ← OTP step 2
GET  /api/patients/{id}                ← Full patient record. PATIENT JWT allowed.
PUT  /api/patients/{id}                ← Update profile + health fields. PATIENT JWT allowed.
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

// HealthProfileForm initialData shape (from GET /api/patients/{id}):
{
  medicalHistory:     string,  // "Conditions: X, Y. Family history: A, B."
  allergies:          string,
  currentMedications: string,
}
// ⚠ initialData.medications is undefined — form falls back to initialData.currentMedications

// Chat SSE event type:
evt.type === 'text_delta' && evt.text  // ✅ ClaudeApiClient format
evt.type === 'content_block_delta'     // ❌ raw Anthropic format (never reaches client)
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

## ✅ Sprint 13 (18 Jun 2026) — Completed Today

### Patient Login Flow
- `PatientLoginPage.jsx` — `postLoginRoute()` 3-branch logic (complete/skipped/new)
- `PatientLoginPage.jsx` — `refreshPatient()` called after localStorage write (null patient.id bug fix)
- `PatientLoginPage.jsx` — "New to Previu? Create your account →" register link added
- `PatientContext.js` — `refreshPatient()` function exposed in Provider value

### Onboarding
- `PatientOnboardingPage.jsx` — `ONBOARDING_SKIPPED_KEY` constant added
- Skip → sets `previu_onboarding_skipped` only (not complete); last-login nudge back to onboarding
- Genuine completion → sets `previu_onboarding_complete` + removes skipped flag
- `RiskIntakeStep` refactored to use `<HealthProfileForm>` (no code duplication)

### Health Profile
- `HealthProfileForm.jsx` — new shared component (`src/components/`)
- `PatientSettingsPage.jsx` — new "🩺 Health Profile" section with pre-populated fields
- `PatientLayout.js` — "✏️ Complete your profile" nudge in sidebar when skipped

### Timeline & Results
- `PatientHealthTimeline.jsx` — "View full report →" on every risk row → `/patient/results/:triageId`

### Registration
- `RegisterPage.js` — background changed to dark navy gradient (matches login page)
- `ConsentCapture.jsx` fonts confirmed correct (var(--font-body) throughout)

### Backend hardening (committed to PreviuAgenticPlatform)
- `EncryptedStringConverter.java` — explicit `log.error()` on decrypt failure instead of silent Hibernate fallback

### Encryption incident — 18 Jun 2026
- Original `APP_ENCRYPTION_KEY` lost during secret rotation on 15 Jun
- Encrypted columns (`medicalHistory`, `allergies`, `currentMedications`) showed ciphertext in UI
- **Resolution:** NULL'd encrypted columns for test patients via SQL. Current Railway key is now the active key for all new writes. `DataMigrationService` re-encrypt step N/A (no legacy ciphertext remains).
- ⚠ If new patients report ciphertext in Settings: check `APP_ENCRYPTION_KEY` matches the key active when their data was written

---

## ✅ Sprint 13 (17 Jun 2026) — Completed Yesterday

### Chat
- `WelcomeBubble.jsx` — new component, teal gradient banner, health summary widgets
- `ChatWindow.jsx` v4 — Figma redesign, useNavigate, 2-step clear, useMemo separators
- `ChatPage.jsx` — parallel summary fetch, sessionStorage pre-fill, ErrorBoundary
- Risk label fallback: `UNKNOWN` → amber (was `LOW` → green — clinical mislabelling fixed)

### Registration
- `RegisterPage.js` — `phonePrefilled` state, `validatePhone()`, `type="tel"`, hint text

---

## 🔧 Remaining TODO (Sprint 14)

- [ ] **Fix care plan description format** — `TriageActionOrchestrator` stores `"ACUTE ALERT | MODERATE | ..."` prefix (backend fix)
- [ ] **Dr. Ajay sign-off on WelcomeBubble copy** — Patient-facing copy needs clinical review before go-live
- [ ] **Add `--teal`, `--teal-bg`, `--teal-dark`, `--yellow-bg` to `index.css`** — Chat files currently use inline `const T` fallbacks
- [ ] **Symptom log patient UI** — Backend endpoint also missing
- [ ] **`type: "module"` in `package.json`** — Eliminates Node ES module warning on test runs
- [ ] **application.properties secret cleanup** — Backend side
- [ ] **Switch `previu.doctor.ajay.navigatorId`** — Saju's UUID → Dr. Ajay's actual UUID before go-live
- [ ] **Legacy 10-digit phone normalisation** — one-time SQL after Rakesh sign-off
- [ ] **Terra wearable integration** — intern PoC scoped

---

## ⚠ Pre-go-live Sign-offs Required (Dr. Ajay Kumar)

> These features are **code-complete and deployed** but MUST NOT be enabled in production without explicit Dr. Ajay sign-off. Each touches patient-facing clinical content governed by The Constitution §III.

- [ ] **`patient-chat-system-prompt-v1.1.txt`** — Injects latest triage result, risk score, key findings, Previu Age, and care plan count into the HealthBot system prompt. Enables Claude to answer questions about the patient's own results. Sprint 13 (18 Jun 2026).
  - File: `src/main/resources/prompts/patient-chat-system-prompt-v1.1.txt`
  - Ref: The Constitution §III — AI boundaries

- [ ] **`show_marker_trend` tool + `MarkerTrendWidget`** — When patient asks "show me my LDL trend", Claude calls `show_marker_trend`. Frontend renders an inline sparkline chart with historical marker values per draw. Tool description explicitly prohibits clinical interpretation — data display only. Sprint 13 (20 Jun 2026).
  - Files: `ChatService.java` (tool schema + keywords), `toolRouter.js` (handler), `MarkerTrendWidget.jsx` (widget), `MessageBubble.jsx` (render), `useChat.js` (injection)
  - Ref: The Constitution §III — AI Prohibition Zones; §I.1 — Six Prohibition Zones
  - Widget shows "Raw lab values. Always verify with your care team." disclaimer

**Sign-off process:** Share the tool description text + a screenshot of the feature on the test patient with Dr. Ajay. Once confirmed in writing, remove the `⚠ PENDING` flag from the relevant files and tick this checklist.

---

## ⚠ Commercial Sign-offs Required (Rakesh Menon + Dr. Ajay Kumar)

- [ ] **`lab_addon_test_pricing` — actual per-test prices from Thyrocare** (Sprint 13, 22 Jun 2026)
  - Table seeded with `estimated_price_inr` from market research (Troponin ₹799, Lp(a) ₹999, etc.)
  - `actual_price_inr` column is NULL until Thyrocare confirms their per-test collection rates
  - `PanelDefinitionService.getAddOnTests()` uses `COALESCE(actual_price_inr, estimated_price_inr)` — patients currently see estimates
  - **Action:** Rakesh to get per-test pricing from Thyrocare account manager → update `actual_price_inr` via SQL → Dr. Ajay to confirm clinical appropriateness of add-on list
  - File: `V37__create_lab_addon_test_pricing.sql` (seed data)
  - File: `LabCatalogSyncService.java` (sync + DB lookup)

- [ ] **`lab_partner_catalog` scheduled sync sign-off** (Sprint 13, 22 Jun 2026)
  - `LabCatalogSyncService` runs every 4 hours, syncs Thyrocare SKUs to `lab_partner_catalog` table
  - Replaces in-memory 10-min cache (dies on Railway restart)
  - **Action:** Rakesh to confirm Railway has stable outbound connectivity to Thyrocare sandbox/production before enabling in production
  - The `@Scheduled` sync is safe — it only reads from Thyrocare, never writes orders

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 13 — 18 June 2026

- **`postLoginRoute()` 3-branch logic** — `previu_onboarding_complete` → chat; `previu_onboarding_skipped` → onboarding (nudge); neither → onboarding (first-time). Never route skipped patients to chat on login.

- **`refreshPatient()` is mandatory after writing `previu_patient`** — Same-tab localStorage writes don't fire the `storage` event. `PatientContext` won't re-initialise without an explicit `refreshPatient()` call. Forgetting this causes `patient.id = null` in all child components until page reload.

- **`HealthProfileForm` is the single source of truth for health profile UI** — Do not duplicate CONDITIONS, FAMILY_CONDITIONS, chip logic, or PUT /api/patients logic. Always use `<HealthProfileForm>` in both settings and onboarding contexts.

- **Skip ≠ Complete** — `previu_onboarding_skipped` and `previu_onboarding_complete` are separate keys. Only `complete` gates the post-login route to chat. Skip routes patient back to onboarding on every subsequent login until they complete it.

- **`git mv src/pages/HealthProfileForm.jsx src/components/HealthProfileForm.jsx`** — If the file lands in pages/ by mistake, always use `git mv` (not delete+create) to preserve history.

- **RegisterPage background must match LoginPage** — Both use `linear-gradient(135deg, var(--brand-dark) 0%, #0a1a2e 60%, #152844 100%)`. The two gradient stop hex values (`#0a1a2e`, `#152844`) are the only permitted hardcoded hex in these files.

- **`EncryptedStringConverter` decrypt failure = ERROR log, not silent** — Added explicit catch for `EncryptionException` in `convertToEntityAttribute`. If you see `APP_ENCRYPTION_KEY mismatch likely` in Railway logs, the key in Railway doesn't match what was used to encrypt existing rows. Do NOT rotate the key until `DataMigrationService` re-encrypts all rows with the new key first.

### Sprint 13 — 17 June 2026

- **Chat architecture: thin shell pattern** — `ChatPage.jsx` is a thin shell. All SSE logic lives in `useChat.js` + `chatService.js`. `ChatWindow.jsx` is pure UI. DO NOT reimplement SSE parsing in `ChatPage` or `ChatWindow`.

- **WelcomeBubble is UI-only, never in apiMessages** — Welcome content rendered above message list. Never inserted into `displayMessages` or `apiMessages`. Claude never sees it.

- **`fetchPatientSummary()` graceful degradation** — If any of the 3 parallel API calls fail, chat still opens with empty/null widget data. Never blocks the chat.

- **Phone normalisation canonical format is `91XXXXXXXXXX`** — 12 digits. All new registrations stored this way.

- **`useMemo` for date separators** — `lastDateLabel` must not be mutated during render.

- **No `window.confirm()` or `window.alert()`** — Banned per FIGMA_TO_CODE_CHECKLIST §5. Use 2-step inline confirmation.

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
