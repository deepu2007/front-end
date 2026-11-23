# Decisions Log

> Tracks architectural decisions, conventions, and important context across Claude sessions.
> Newest entries at the top.
> Last updated: 18 May 2026

---

## How to use this file
- Add entries at the top (newest first)
- At end of each Claude session: *"Summarize decisions from this session for decisions.md"*
- Copy output here, commit, re-upload to Claude Project

---

## May 2026 — Sprint 3 (Pre-Call Briefing Dashboard)

### Appointment entity field names
`PatientAppointment` uses `appointmentDate (LocalDate)` + `appointmentTime` — NOT a combined
`scheduledAt (LocalDateTime)`. The `PreCallBriefingService` combines these:
```java
LocalDateTime scheduledAt = appt.getAppointmentDate().atTime(appt.getAppointmentTime());
```
Never assume `scheduledAt` — always check entity before writing JPA derived queries.

### Trajectory direction threshold
5-point delta chosen to avoid false signals from noise:
- IMPROVING: `delta ≤ -5` (score went down — risk decreased)
- STABLE: `-5 < delta < 5`
- WORSENING: `delta ≥ 5` (score went up — risk increased)
- Risk score is 0–100 where higher = worse.

### Pre-Call Briefing pending actions
Read from `action_plan_json` + `action_plan_checked_json` on `TriageResult`.
An item is pending if its `id` key is absent from `checkedState` OR `checked == false`.
Returns empty list (never null) if either JSON field is absent.

### AppointmentRepository query pattern
Always use `@Query` for appointment lookups — not derived method names.
Derived names are fragile with the multi-field date+time pattern.
Exclude CANCELLED + COMPLETED in all "upcoming" queries.

---

## May 2026 — Sprint 2 (Layer 3 Lifestyle Recommendation Engine)

### Async pattern for lifestyle generation
`@Async("lifestyleExecutor")` with named executor from `AsyncConfig`.
Re-fetch `TriageResult` inside the async method via repository — the object passed in
may be detached after the parent `@Transactional` commits.
Non-fatal: any exception is caught and logged. Triage is already saved.

### Anthropic rate limit workaround
Free tier: 10,000 tokens/min. Triage prompt consumes ~8,000–9,000 tokens.
Lifestyle call delayed 65 seconds via `Thread.sleep(65_000)` to ensure fresh window.
**Remove this delay** when upgrading to a paid Anthropic plan (100k tokens/min).

### Lifestyle CSS injection
`LifestyleTab` CSS appended to the existing `REPORT_CSS` template literal in
`TriageReportModal.js` — same `_cssInjected` module flag. Do not create a separate
`<style>` injection for new tabs — always append to `REPORT_CSS`.

### Tab numbering
Previu Smart Report tabs are numbered 01–07. New tabs always append at the end.
Tab 07 Lifestyle added Sprint 2. Next tab would be 08.

### lifestyleGeneratedAt in DTO
`lifestyleGeneratedAt` was missing from `TriageResultDTO.Response` — added Sprint 2.
Always ensure `TriageResultDTO.Response` reflects all fields the frontend needs.
`toTriageResponse()` in `HealthRecordService` is the single source of truth for mapping.

---

## May 2026 — Sprint 1 (Action Plan Persistence)

### AuthContext — useAuth() hook pattern
`AuthContext.js` exports `useAuth()` hook, NOT the context object.
Correct: `import { useAuth } from '../../context/AuthContext'`
Wrong: `import { AuthContext } from '../../context/AuthContext'`
The context is private to the module — this is intentional encapsulation.

### Navigator ID from JWT
Backend login response does not include `id` field.
`AuthContext.login()` decodes it from the JWT payload via `atob(token.split('.')[1])`.
Fallback chain: `payload.id || payload.userId || payload.sub` (sub = email).
Long-term fix: add `id` claim to JWT in `JwtAuthenticationFilter`.

### useAuth() scope in portal components
`useAuth()` must be called at the **parent modal level** (`TriageReportModal`), not inside
conditionally-rendered child components (`ActionPlanTab`). Pass as prop instead.
Reason: conditional rendering may cause context to be unavailable when tab first mounts.

### Action plan checkbox persistence
- Debounce: 800ms before PATCH fires — prevents hammering the API on rapid toggles
- Non-blocking: save failure only logs a warning — navigator UI not disrupted
- Last-write-wins: safe because only one navigator works a record at a time
- `checkedBy`: stores navigator email (from JWT sub) or UUID once JWT claim is added

### Action plan item IDs
Stable string IDs used as checkbox keys: `"acute"`, `"rec"`, `"miss"`, `"follow"`.
Never use array index as key — items can be absent (e.g. no acute alert).

### triageUtils.js location
`src/utils/triageUtils.js` — pure functions, no React imports.
Used by: `useAutoTriage.js`, `TriageReportModal.js`, future: PDF export, WhatsApp draft.
Never duplicate action plan logic — always import from this file.

### V6 migration
`action_plan_json TEXT` + `action_plan_checked_json TEXT` added to `triage_results`.
Both nullable — existing rows valid with NULL. No backfill needed.
`action_plan_json` populated at triage save time (atomic). `action_plan_checked_json`
starts NULL, written on first checkbox toggle.

### TriageResultRepository — findPagedByPatientId
Added `Page<TriageResult> findPagedByPatientId(UUID patientId, Pageable pageable)`.
Use this in all new code — the existing unbounded `findByPatientIdOrderByCreatedAtDesc`
kept for backward compat only. Default page size: 12 (3 years of quarterly draws).

---

## Architecture Decisions (Established)

### Build tools
- Backend: Maven
- Frontend: Vite 8 + Vitest + ESLint (moved off Create React App / react-scripts in Nov 2026, finding F-12). `REACT_APP_*` env names and the `build/` + `/static/...` output layout were kept on purpose, so Vercel settings did not change.

### Auth
- JWT with BCrypt passwords
- Stateless sessions (`SessionCreationPolicy.STATELESS`)
- 401 → auto-logout via Axios response interceptor

### State management
- React Context API (`AuthContext`) for auth state
- Local component state for UI — no Redux/Zustand
- Server state managed via `useEffect` + `useState` (no React Query)

### API client
- Axios with a shared instance in `src/services/api.js`
- JWT attached via request interceptor
- All API methods grouped by domain: `patientAPI`, `healthRecordAPI`, `preCallBriefingAPI` etc.

### Styling
- Custom CSS design system in `index.css`
- CSS variables: `--brand-dark`, `--brand-accent`, `--brand-green`, `--bg-canvas`, `--bg-surface`
- No Tailwind, no MUI, no CSS Modules
- Report CSS prefixed `rpt-`, briefing CSS prefixed `pcb-` — namespace prevents collisions

### DB migrations
- Flyway (not Liquibase)
- `validate-on-migrate=false` — permanent (V4/V5 applied manually with checksum -1)
- `out-of-order=true` — permanent
- Next available slot: V7

### Deployment
- Frontend: Vercel (manual `npx vercel deploy build --prod`)
- Backend: Railway (auto-deploy from GitHub `main`)
- No Docker Compose in local dev — connect to Railway DB directly via env vars

### Controllers — thin pattern
Controllers delegate ALL logic to services. No business logic, no mapping logic in controllers.
Mapping lives in `HealthRecordService.toTriageResponse()` — single source of truth.

### Security pattern — ownership checks
Every triage/health-record endpoint validates `patientId` owns `resourceId` via
`healthRecordRepository.findByIdAndPatient_Id()` before reading or writing.
Never skip this check — it is the primary data isolation boundary.

### Enum columns
Plain `VARCHAR` — NOT PostgreSQL custom enum types.
`@Enumerated(EnumType.STRING)` works correctly with `VARCHAR`.
Never use `columnDefinition` or `AttributeConverter` for enums.

### Anthropic API calls
Always proxied through Spring Boot backend — never called directly from the browser.
API key stored in Railway environment variable `anthropic.api.key`.
Never hardcode the key.

### Random Forest
50-tree pure-JS implementation runs in-browser (`RFModel.js`).
Architecture note: should eventually move to backend for security + versioning,
but in-browser is acceptable for MVP.

---

## Open Questions

- [ ] Should RF model move to backend? (security + versioning concern)
- [ ] WhatsApp draft — send via WATI webhook or WATI API directly?
- [ ] Wearable integration — Terra Phase 1 scope: which providers first?
- [ ] Should `lifestyle_recommendation` be regenerated on each triage or only on first?
