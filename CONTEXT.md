# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 08 June 2026 (Sprint 8 complete — triage engine, Re-run flow, health records UX)
> Repo: https://github.com/deepu-previu/previu-frontend

---

## 🌐 Live URLs

| Service | URL |
|---|---|
| Frontend (Vercel) | https://previu-nav-app.vercel.app |
| Backend API base | https://previuagenticplatform-production.up.railway.app/api |
| GitHub (frontend) | https://github.com/deepu-previu/previu-frontend |
| GitHub (backend) | https://github.com/deepu-previu/PreviuAgenticPlatform |
| Figma design | https://extra-blurry-23364530.figma.site (Figma Make — doctor portal redesign) |

---

## 👤 Test Users

| Name | Email / Phone | Password | Role | Login URL |
|---|---|---|---|---|
| Deepu Nair | deepu@previu.health | Previu@2026 | ADMIN | /nav-login |
| Rakesh Kumar | rakesh@previu.health | Previu@2026 | ADMIN | /nav-login |
| Patient | phone + OTP | — | PATIENT | /login |

---

## 🏗 Tech Stack

| Layer | Detail |
|---|---|
| Framework | React 18.2 |
| Routing | React Router v6.22 |
| HTTP client | Axios 1.6.7 |
| Styling | Custom CSS design system — no Tailwind, no MUI |
| Fonts | DM Sans (body), Playfair Display (headings), DM Mono, Inter Tight, Cormorant Garamond, JetBrains Mono |
| Auth | JWT stored in `localStorage` as `previu_token` |
| Navigator session | `previu_token` + `previu_user` |
| Patient session | `previu_token` + `previu_patient` |
| ML Model | Random Forest — 50 pure-JS decision trees, in-browser (`RFModel.js`) |
| Payments | Razorpay Standard Checkout (`razorpay.js`) |
| Deploy | Vercel — `npx vercel deploy build --prod` |

---

## 🎨 Design System

### Global tokens — `src/index.css`

```css
/* Brand */
--brand-dark:      #0d1e35   /* navy — header, sidebar */
--brand-accent:    #b8843a   /* gold — CTAs, active tabs */
--brand-logo-from: #5b6ef5   /* logo icon gradient start (Figma redesign) */
--brand-logo-to:   #8b5cf6   /* logo icon gradient end */

/* Surfaces */
--bg-canvas:    #f0ece4   /* cream — page background */
--bg-surface:   #ffffff   /* cards, dp-page */
--bg-subtle:    #f7f4ef   /* warm subtle */
--bg-hover:     #ede8df   /* warm hover */

/* Text */
--text-primary:   #1a1a2e
--text-secondary: #4a5568
--text-muted:     #8a8f9a
--text-inverse:   #ffffff

/* Status */
--green: #2d7a4f   --green-bg: #e8f5ee
--amber: #b8843a   --amber-bg: #fdf3e3
--red:   #c0392b   --red-bg:   #fdecea
--blue:  #0d1e35   --blue-bg:  #e8edf5
--purple: #6c3fa0  --purple-bg: #f3ecfd

/* Typography */
--font-body:    'DM Sans', sans-serif
--font-display: 'Playfair Display', serif
--font-mono:    'DM Mono', monospace

/* Spacing */
--radius-sm: 6px  --radius-md: 10px  --radius-lg: 16px  --radius-xl: 24px
```

### Doctor portal tokens — `src/pages/DoctorPortal.css`

```css
--dp-navy:      #0d1e35    --dp-gold:     #b8843a
--dp-surface:   #ffffff    --dp-cream:    #f0ece4
--dp-muted:     #6b7280    --dp-border:   #e5e1d8
--dp-green:     #1a7a4a    --dp-green-bg: #e8f5ee
--dp-red:       #9b2c2c    --dp-red-bg:   #fdf0f0
--dp-amber:     #7a4f08    --dp-amber-bg: #fef3e2   /* darkened for WCAG AA 5.1:1 */
--dp-blue:      #1a4a7a    --dp-blue-bg:  #eff4fb
--dp-r-sm: 6px  --dp-r-md: 10px  --dp-r-lg: 14px
```

### Triage report tokens — `TriageReportModal.js` (injected via `injectCss()`)

```css
--rpt-navy: #0d1e35   /* aligned with index.css brand */
--rpt-gold: #b8843a   /* aligned */
--rpt-bad:  #9b2c2c   /* aligned with --dp-red */
--rpt-good: #1a7a4a   /* aligned with --dp-green */
--rpt-bg:   #f0ece4   /* aligned with --bg-canvas */
--rpt-fs: "Inter Tight", "DM Sans"
--rpt-ff: "Cormorant Garamond", "Playfair Display"
--rpt-fm: "JetBrains Mono", "DM Mono"
```

### Token discipline rules

- **Always use CSS variables** — no hardcoded hex outside `AVATAR_PALETTES` constants
- Avatar palette uses 6 intentional solid fills `{ bg: '#e91e8c', color: '#fff' }` etc. — documented, not tokens
- `dp-page { background: var(--dp-surface) }` — overrides cream canvas for the doctor portal content area
- New brand colours from Figma go into `index.css :root` as `--brand-*` tokens first

**Mobile breakpoint:** 768px — all pages are mobile-first.

---

## 📁 File Structure

```
previu-frontend/
├── public/index.html               ← All 6 typefaces preloaded (no FOUT)
├── src/
│   ├── index.css                   ← Full design system + mobile responsive
│   ├── index.js
│   ├── App.js                      ← All routes, ToastProvider, PatientProvider, guards
│   │
│   ├── context/
│   │   ├── AuthContext.js          ← useAuth() — navigator/doctor JWT session
│   │   ├── ToastContext.jsx        ← useToast() — toast.success/error/warning/info
│   │   │                             Auto-dismiss 4s (errors 6s). Listens for
│   │   │                             previu:session-expired CustomEvent → amber toast
│   │   └── PatientContext.js       ← usePatient() — patient session
│   │
│   ├── services/
│   │   ├── api.js                  ← Axios instance
│   │   │                             401 + 403 interceptor → fires previu:session-expired
│   │   │                             CustomEvent → ToastProvider shows "session expired"
│   │   │                             → 1.2s delay → role-aware redirect
│   │   │                             (doctor/navigator → /nav-login, patient → /login)
│   │   ├── doctorApi.js
│   │   ├── thresholdApi.js         ← NEW Sprint 8: classifyMarkers(), buildClassifyPayload(),
│   │   │                             buildClassifyPayloadFromClaude(), severityToStatus(),
│   │   │                             buildRegistryResultMap()
│   │   │                             Calls POST /api/threshold/classify
│   │   ├── chatService.js
│   │   ├── toolRouter.js
│   │   └── razorpay.js
│   │
│   ├── components/
│   │   ├── Layout.js               ← Navigator + Doctor AppShell
│   │   │                             PreviuLogo: blue-purple waveform SVG in rounded square
│   │   │                             (gradient: --brand-logo-from → --brand-logo-to)
│   │   │                             DOCTOR sidebar: My Patients, Appointments, Analytics, Settings
│   │   │                             Sidebar bottom: user identity card (avatar + name + role)
│   │   │                             + Sign out
│   │   │                             AvatarMenu dropdown: all inline styles use CSS vars
│   │   │                             DoctorBottomTabBar: mobile 4 tabs
│   │   ├── PatientLayout.js        ← Patient AppShell
│   │   │                             PATIENT_NAV: Chat · My Appointments · Book Appointment
│   │   │                             · Lab Tests (merged — was My Lab Tests + Order Lab Test)
│   │   │                             · Settings
│   │   │                             Footer: "Your health, simplified"
│   │   ├── EmptyState.jsx          ← Icon + title + message + optional CTA button
│   │   │                             Used across doctor portal for empty list/no-triage states
│   │   ├── ErrorBoundary.jsx       ← Class component — catches render errors, shows
│   │   │                             fallback card + "Try again". Wraps DoctorTriageView.
│   │   ├── labtriage/ ...
│   │   ├── healthrecords/
│   │   │   ├── TriageReportModal.js ← Named exports for all 7 tab components +
│   │   │   │                          buildPrintHtml + helpers (rl, fmtDate, parseJson, etc.)
│   │   │   │                          injectCss() injects REPORT_CSS — no runtime font fetch
│   │   │   ├── HealthRecordsTab.js
│   │   │   └── useAutoTriage.js
│   │   └── doctor/
│   │       └── DoctorTriageView.jsx ← Inline triage report viewer (no portal/overlay)
│   │                                  Alt 1 clinical dashboard layout — NO tabs
│   │                                  Always visible: ReportHeader (score ring, PDF btn,
│   │                                    freshness pill, stale warning >90 days, acute alert,
│   │                                    convergence alert, AI summary card)
│   │                                  2-col grid: key findings + disease risk bars
│   │                                  2-col grid: score trajectory mini + action plan top 3
│   │                                  Expandable sections: convergence, lifestyle, notes
│   │                                  Prescription: inside action plan section with divider
│   │                                  Notes: expandable section with aria-live
│   │                                  PDF export via buildPrintHtml (same as navigator)
│   │                                  Props: report, patient, allReports, doctorItems,
│   │                                    notes, onToggleItem, onAddItem, onAddNote
│   │
│   └── pages/
│       ├── LoginPage.js              ← /nav-login
│       ├── PatientLoginPage.jsx      ← /login
│       │
│       ├── DashboardPage.js          ← /dashboard
│       │                               Dynamic page title "Dashboard — Previu"
│       │                               Greeting role fallback: Doctor vs Navigator
│       ├── AppointmentsPage.js       ← /appointments (navigator, paged)
│       ├── DoctorsPage.js, UsersPage.js, PatientListPage.js ...
│       ├── PreCallBriefingPage.js    ← ⚠ renders without AppShell (no nav chrome)
│       │
│       ├── DoctorPatientsPage.jsx    ← /doctor/patients
│       │   FIGMA REDESIGN (03 Jun 2026):
│       │   - Header: title + subtitle + Filter (outlined) + Add Patient (dark)
│       │   - 4 stat cards: icon square + TOTAL PATIENTS / CRITICAL CASES /
│       │     NEW THIS MONTH / ACTIVE TREATMENT + large number + delta % vs last month
│       │     All colours via dp-* tokens (no hardcoded hex)
│       │   - Search box + Triage Priority dropdown + All Patients dropdown
│       │     Client-side filtering by triagePriority and status
│       │   - Table: PATIENT · AGE · LAST VISIT · CONDITION · TRIAGE · ACTIONS
│       │     Patient name on 2 lines + INV-id below
│       │     Age from triageRiskScore (see backend DoctorDtos)
│       │     Triage badge: Critical (HIGH) / Moderate / Low — all via dp- tokens
│       │     "View Details" text link (no chevron)
│       │     No left-border risk accent (Figma has clean rows)
│       │     Avatar: solid saturated fills with white initials (6 colour palette)
│       │   - Sidebar identity card: avatar initial + name + role/specialization
│       │
│       ├── DoctorPatientDetailPage.jsx ← /doctor/patients/:patientId
│       │   No top-level tabs — single DoctorTriageView fills content area
│       │   Passes doctorItems, notes, handlers as props to DoctorTriageView
│       │   Focus management: headingRef on patient name h2 (WCAG 2.4.3)
│       │   Dynamic page title: "Patient Name — Previu"
│       │   Prescription toggle: delayed 3s rollback on failure
│       │   Handlers: handleToggleItem, handleAddItem, handleAddNote
│       │     All fire toast.success/error on completion/failure
│       │
│       ├── DoctorAppointmentsPage.jsx ← /doctor/appointments
│       │   Dynamic page title "Appointments — Previu"
│       │   EmptyState when no appointments
│       │   No "New Appointment" button (doctors don't create appointments)
│       │   Appointment rows are semantic <button> elements
│       │
│       ├── DoctorPortal.css          ← All dp-* tokens, button variants, table styles
│       │                               dp-btn-outline, dp-btn-dark added (Figma buttons)
│       │                               dp-page: background var(--dp-surface), min-height 100%
│       │
│       ├── PatientAppointmentsPage.jsx ← /patient/appointments
│       │   Cancel: inline modal confirmation (no window.confirm)
│       │   "Keep appointment" + "Yes, cancel" (red) buttons
│       │
│       ├── ChatPage.jsx              ← /patient/chat
│       │   ChatSkeleton: 4 message bubble loading animation
│       │   ChatError: contextual error (session expired vs unavailable)
│       │     "Sign in again →" or "Try again" action button
│       │
│       └── DashboardPage.js, PatientSettingsPage.jsx ...
```

---

## 🏃 Sprint Summary (completed)

### Design system unification (03 Jun 2026)
- All 6 typefaces preloaded in `public/index.html` — no FOUT on TriageReportModal open
- TriageReportModal CSS tokens aligned with index.css brand values
- Runtime font injection removed from `injectCss()`
- `--brand-logo-from` / `--brand-logo-to` tokens added for Figma blue-purple gradient
- Zero hardcoded hex values remaining outside AVATAR_PALETTES constants

### Sprint 1 — UX Critical (03 Jun 2026)
- `ToastContext.jsx` — toast.success/error/warning/info, auto-dismiss, session-expired listener
- `ErrorBoundary.jsx` — class component wrapping DoctorTriageView
- `api.js` — 401 + 403 interceptor fires CustomEvent → toast → role-aware redirect
- `App.js` — ToastProvider wired inside AuthProvider
- Dynamic page titles on all doctor pages
- Sub-tab mobile scroll: overflow-x:auto + fade mask + aria keyboard nav
- Prescription/note handlers: toast on success and error

### Sprint 2 — UX Significant (03 Jun 2026)
- `EmptyState.jsx` — icon + reason + CTA, used across doctor portal
- Focus management: headingRef on patient name h2, WCAG 2.4.3
- Prescription toggle: delayed 3s rollback with toast before checkbox flips
- PDF export button in DoctorTriageView ReportHeader (reuses buildPrintHtml)
- `--dp-amber` darkened `#92600a → #7a4f08` (WCAG AA 3.1:1 → 5.1:1)
- Patient rows converted from div to `<button>` (semantic HTML)
- `buildPrintHtml` added to TriageReportModal named exports

### Sprint 3 — Good → Great (03 Jun 2026)
- Data freshness pill in ReportHeader (green age label, amber stale banner >90 days)
- Prescription input: `maxLength=200`, char counter at ≤50, inline empty error on blur
- Trajectory tab: horizontal scroll wrapper (minWidth 560px) — no mobile clip
- `aria-live` on LifestyleTab (polite + aria-busy) and DoctorNotesTab list
- **Keyboard shortcuts (Item 1 — DEFERRED):** implement as `useKeyboardShortcuts` hook in `src/hooks/` — `j/k` patient navigation, `/` search focus, `1–8` sub-tab switching

### Doctor portal — Alt 1 clinical dashboard (03 Jun 2026)
- Replaced 8-tab structure with scrollable clinical dashboard (DoctorTriageView)
- Always visible: alerts, convergence, AI summary
- Two 2-col grids: findings+risk, trajectory+actions
- Expandable sections with `▾/▴` chevron buttons (aria-expanded)
- All original tab components (OverviewTab, MarkersTab, RiskTab, TrajectoryTab,
  ConvergenceTab, ActionPlanTab, LifestyleTab) still rendered inline on expand

### Critical audit fixes (03 Jun 2026)
- Removed Triage Reports from doctor sidebar
- DoctorAppointmentsPage: EmptyState, page title, semantic buttons
- DashboardPage: page title, role-aware greeting fallback
- ChatPage: ChatSkeleton + ChatError replacing bare error banner
- PatientLayout: merged My Lab Tests + Order Lab Test → single "Lab Tests" nav item
- PatientAppointmentsPage: inline cancel confirmation modal (no window.confirm/alert)
- PreCallBriefingPage: ⚠ still renders without AppShell — TODO

### Figma redesign — DoctorPatientsPage (03 Jun 2026)
- Figma source: https://extra-blurry-23364530.figma.site
- Full redesign matching Figma: new header, stat cards with deltas, search+filters,
  6-column table, avatar fills, View Details link, identity card in sidebar
- All colours via dp-*/brand-* tokens (token audit passed)

---

## 🔌 API Surface

### `src/services/api.js`
```js
// Interceptors
// Request: attaches Bearer token
// Response: 401 | 403 → fires previu:session-expired CustomEvent
//           → ToastContext shows "session expired" toast
//           → 1.2s → redirects /nav-login (doctor/navigator) or /login (patient)

appointmentAPI.listUpcomingByPatient(patientId)
appointmentAPI.list(params)
appointmentAPI.create(data)
appointmentAPI.updateStatus(id, status)
appointmentAPI.cancel(id)
appointmentAPI.availableSlots(doctorId, date)
doctorAPI.list/get/create/update/delete(...)
healthRecordAPI.list/get/upload/saveTriage/...
labTestAPI.catalogList/slotsSearch/createOrder/getOrder(...)
labTestOrderAPI.list/get/create/update/refundRequest(...)
navigatorAPI.list/get/create/update/toggleActive/changePassword(...)
preCallBriefingAPI.get(patientId)
paymentAPI.sendPaymentLink(data)
watiAPI.sendActionPlan/sendTemplate(...)
statsAPI.dashboard/appointments/patients()
```

### `src/services/doctorApi.js`
```js
// All calls pass doctorEmail (from useAuth().user.email) — NOT doctorId
doctorPatientAPI.list({ doctorEmail, page, size, search })
doctorPatientAPI.getDetail(patientId, doctorEmail)
triageReportAPI.listByPatient(patientId)
doctorActionItemAPI.listByPatient(patientId)
doctorActionItemAPI.create({ patientId, doctorEmail, description, priority })
doctorActionItemAPI.update(id, { completed })   // PUT /api/doctor/action-items/{id}
doctorNoteAPI.listByPatient(patientId)
doctorNoteAPI.create({ patientId, doctorEmail, content })
// DoctorAppointmentsPage uses api.get directly:
api.get('/doctor/appointments', { params: { doctorEmail, filter } })
// filter = 'upcoming' | 'past' | 'all'
```

⚠ **Known stale comment:** `doctorPatientAPI.list` JSDoc says `doctorId` but passes `doctorEmail`.

---

## 🧪 Integration Tests — `tests/run.js`

52 tests, Node 18+, no npm install needed. Runs on push to main + daily 06:00 UTC.

```
TC-01–TC-04   Auth + patient discovery
TC-05–TC-07   Fix 1 — duplicate triage dedup
TC-08–TC-11   Fix 2 — claudeRawResponse / disease risk
TC-12–TC-15   Fix 3 — primaryCondition
TC-16–TC-17   Regression — nav endpoints
TC-18–TC-28   Sprint 1 — session expiry (401|403), mutation handlers,
               risk score, sort order, parallel load, input validation
TC-29–TC-38   Sprint 2 — empty states, prescription lifecycle,
               toggle round-trip, PDF field completeness, aria fields,
               focus management, sort regression
TC-39–TC-47   Sprint 8 — CanonicalThreshold Registry, India thresholds,
               oncology hold, conditional pending, gender split, auth guard
TC-48–TC-52   Sprint 9 — TriageActionOrchestrator: AUTO_TRIAGE action items,
               V20 migration verify, 401 guard, format check, soft-pass
```

GitHub Actions secrets required: `PREVIU_API_URL`, `DOCTOR_EMAIL`, `DOCTOR_PASSWORD`

---

## 🧠 Intellectual Property — Frontend Responsibilities

> The frontend is the user-facing expression of Previu's IP. Each UI layer maps to a backend IP layer. Reference: Clinical Architecture v9.7 (The Constitution). See backend CONTEXT.md for the full IP architecture.

### What each frontend surface protects

| IP Layer | Backend engine | Frontend surface | Sprint |
|---|---|---|---|
| Layer 1 — Convergence Engine | 7-layer reasoning pipeline | `DoctorTriageView` — convergence panel, risk bars, trajectory; `LabTriageEngine.js` in-browser RF model | ✅ Sprint 8 |
| Layer 2 — India Thresholds | India-calibrated threshold library | Risk colour coding (GREEN/AMBER/RED/CRITICAL), threshold annotations on marker values | ✅ Active |
| Layer 3 — Biomarker Fusion | Terra + lab + subjective | Patient "Connect your wearable" UI, wearable data badge on patient cards | 🔲 Sprint 9 |
| Layer 4 — Navigator OS | Escalation automation | Alert banners, action plan checklist, Uthara lifestyle tab, WhatsApp delivery flow | ✅ Active |
| Layer 5 — Longitudinal Graph | Time-series health record | Trajectory tab, "My Health Timeline" page (Sprint 10), draw-date labels on charts | 🔲 Sprint 10 |

### Disease Risk tab — Layer 1 IP surface *(Sprint 8 outstanding)*

`DoctorPatientDetailPage` Disease Risk tab must render from `claudeRawResponse` (available in `TriageReportDto`) using `LabTriageEngine.js`. This is the primary visual manifestation of the Convergence Engine.

- Parse `claudeRawResponse` JSON for domain risk bars, key findings, convergence status
- Show confidence level when available (backend TODO: add `confidenceLevel` enum to `TriageReportDto`)
- Wrap in `<ErrorBoundary>` — Layer 1 rendering is high-risk

### 6 AI Prohibition Zones — UI must enforce

Never display in any patient-facing or doctor-facing surface:
1. A cancer diagnosis from an elevated marker (state: "elevated marker requires investigation")
2. A diabetes diagnosis from a single draw (state: "blood sugar regulation warrants investigation")
3. A specific medication name in subscriber output
4. Implied symptoms the patient has not reported
5. Reassurance against serious symptoms without "Dr. review required" flag
6. Level C/D evidence presented with same visual weight as Level A/B

These are hardcoded clinical rules from The Constitution §Automation Principles. Any AI text rendered in the UI must be checked against these before display.

### Longitudinal graph — Sprint 10 roadmap

- `PatientHealthTimeline` page at `/patient/timeline` — emotional moat feature
- Draw-date axis on `TrajectoryTab` charts (backend TODO: draw dates in PDF section)
- "Your health story since [join date]" narrative copy in patient portal
- FHIR export button in patient settings (compliance + trust signal)

---

## 🔧 Remaining TODO (Frontend)

- [ ] **Sprint 10 — Longitudinal Health Graph UI** — `PatientHealthTimeline` at `/patient/timeline`; draw-date axis on TrajectoryTab; "My Health Timeline" narrative copy; FHIR export button in patient settings
- [ ] **Disease Risk tab** — render from `claudeRawResponse` + `LabTriageEngine.js`; show confidence level badge; wrap in ErrorBoundary (IP Layer 1 surface — Sprint 8 outstanding)
- [x] **LabTriageEngine.js expanded** — full preventive panel (15 markers, 6 domains). Registry wired via thresholdApi.js. Session persistence (sessionStorage). Re-run on existing records.
- [x] **HealthRecordsTab.js** — Re-run/Run Triage/Re-upload buttons by status+hasExtractedText. Inline draw date + lab name edit. All 5 records visible (was is_latest filtered).
- [x] **useAutoTriage.js** — accepts preExtractedText 5th param, skips Steps 1+2 on re-run path.
- [ ] **Wearable connect UI** — patient "Connect your wearable" flow using Terra widget session (Sprint 9); wearable data badge on patient summary cards
- [ ] `PreCallBriefingPage.js` — renders without AppShell, navigator is stranded without nav chrome
- [ ] Navigator login — "Forgot password?" span fires nothing; needs email reset flow
- [ ] Patient login — no password recovery path (OTP reset flow)
- [ ] Navigator login — remove WhatsApp OTP tab (internal staff only need email/password)
- [ ] DashboardPage — stats show `—` on API failure instead of 0 + retry
- [ ] PatientBookAppointmentPage — 7-day booking window hardcoded; change to 30 days
- [ ] DoctorPatientDetailPage — no report selector for multiple triage reports
- [ ] DoctorTriageReportsPage (`/doctor/triage-reports`) — route exists, not reachable from nav; either restore sidebar item or remove route
- [ ] PatientSettingsPage — wire save actions to ToastContext (currently uses local message state)
- [ ] PatientBookAppointmentPage — empty doctor list has no EmptyState
- [ ] DoctorPatientDetailPage hero — blood type not shown
- [ ] Patient portal footer — "Care navigation made simple" → patient-centric copy
- [ ] Analytics page at `/doctor/analytics` — nav item present, page not yet built (stub needed)
- [ ] Sprint 9 — Wearable Integration (Terra/Health Connect) — patient "Connect your wearable" UI
- [ ] Fix stale comment in `doctorApi.js` — `doctorPatientAPI.list` says `doctorId` but passes `doctorEmail`

---

## 📐 Conventions & Decisions (Frontend)

> Newest first. One entry per decision.

### Sprint 8 — 08 June 2026

- **`thresholdApi.js` is the registry API layer** — all classify calls go through this service, never direct `api.post()`. Maintains `buildClassifyPayload` and `buildClassifyPayloadFromClaude` for text vs manual modes.
- **LabTriageEngine session persistence** — `sessionStorage` keyed by `patientId` (`previu_triage_{id}`). Saves `mode`, `reportText`, `markerValues`, `extractedText`. Clears on `handleClearSession()`. Never persists `File` objects.
- **Re-run button logic** — driven by `processingStatus` + `hasExtractedText` from DTO. Never derive from `extractedText` presence in list payload (omitted for efficiency). Three states: Re-run (TRIAGED+text), Run Triage (EXTRACTED+text), Re-upload (EXTRACTED+no text).
- **`handleRerunTriage` fetches full record** — list DTO omits `extractedText`. Re-run calls `healthRecordAPI.get(patientId, record.id)` to get the text, then passes as 5th arg to `runAutoTriage`.
- **`useAutoTriage` preExtractedText param** — 5th optional param. When provided, Steps 1 (PDF extract) and 2 (saveExtractedText PATCH) are skipped. Stage jumps straight to `CLAUDE`.
- **Draw date edit is inline** — no modal. `RecordRow` local state (`editing`, `editDate`, `editLab`). Save calls `onUpdateMeta` prop → `handleUpdateMeta` in parent → `healthRecordAPI.update()` → local state update. No full reload.
- **Edit button uses text not emoji** — `✎ Edit` not `✏`. Pencil emoji renders as `–` in some browsers.
- **`RFModel.parseMarkersForRF` extended** — TSH, VitD, B12, Haemoglobin, FBS added. These are display-only in RF (contribution=0); severity comes from registry. RF tree logic unchanged.

---

## 🌿 Environment Variables

```bash
REACT_APP_API_URL=https://previuagenticplatform-production.up.railway.app/api
REACT_APP_GOOGLE_CLIENT_ID=<google-oauth-client-id>
REACT_APP_RAZORPAY_KEY_ID=<rzp_test_... or rzp_live_...>
```
