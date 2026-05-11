# Previu Health — Technical Action Plan
> Read alongside `CONTEXT.md` (frontend), `CONTEXT.md` (backend), `CLAUDE.md` (both repos), and `Clinical Architecture v5.7`.
> Work through one item at a time. Mark status as work progresses.
>
> **Actual stack:** Spring Boot 3.2 · Java 17 · PostgreSQL on Railway · React 18 (React Router v6, Axios) · Vercel
> **Auth:** JWT with BCrypt — token stored in frontend `AuthContext.js` as `{id, email, name, firstName, lastName, role}`
> **Deploy:** Backend → Railway (auto-deploy from GitHub `main`) · Frontend → `npx vercel deploy build --prod`
> **Note:** Clinical Architecture references Supabase/Next.js as future vision. All builds here use the actual stack above.
> **Note:** `decisions.md` still has pending decisions (build tool, auth mechanism, styling etc) — these are already resolved in practice. See Current Platform Inventory at the bottom of this file.

---

## How to Use This File
- Reference this at the start of every new chat session alongside the CONTEXT files.
- Update `Status` after each item is completed.
- Each item links to the relevant section of the Clinical Architecture document.

---

## Status Legend
| Symbol | Meaning |
|--------|---------|
| ⬜ | Not started |
| 🔄 | In progress |
| ✅ | Complete |
| 🚫 | Blocked |

---

## Phase 1 — Clinical Data Foundation
> Nothing in the clinical intelligence layer works without this. Build in order.

### Item 1 — Lab Results Ingestion ⬜
**What:** Structured database table and API endpoints to store biomarker values per subscriber per draw date.

**Clinical ref:** Section B3 — `BLOOD_RESULTS` table.

**Stack:** Spring Boot · PostgreSQL · React 18

**Key fields to capture:**
- `result_id`, `patient_id`, `draw_date`, `lab_name`, `panel_tier` (T1 / T2 / T3_360 / ONCOVERYX)
- Individual marker values: `hba1c`, `fasting_glucose`, `fasting_insulin`, `homa_ir`, `tg_hdl_ratio`, `apob_hdl_ratio`, `non_hdl`, `fib4_index`, `alt`, `ast`, `apob`, `hdl`, `ldl`, `triglycerides`, `hs_crp`, `homocysteine`, `egfr`, `uacr`, `tsh`, `vitamin_d`, `b12`, `ferritin`, `uric_acid`, `haemoglobin`, `platelets`, `ggt`, `creatinine`
- `results_json` — full raw result blob for forward compatibility
- `glucose_unit` — `MG_DL` or `MMOL_L` (needed for HOMA-IR unit detection in Item 3)

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] SQL migration `V4__create_lab_results.sql` in `src/main/resources/db/migration/`
- [ ] `LabResult.java` entity in `patient/entity/` — `@ManyToOne` to `Patient`
- [ ] `LabResultDTO.java` in `patient/dto/` — request + response DTOs (never expose entity directly)
- [ ] `LabResultRepository.java` in `patient/repository/`
- [ ] `LabResultService.java` in `patient/service/`
- [ ] `LabResultController.java` in `patient/controller/`
- [ ] `POST /api/patients/{patientId}/lab-results` — submit new result set
- [ ] `GET /api/patients/{patientId}/lab-results` — list all draws (paginated)
- [ ] `GET /api/patients/{patientId}/lab-results/{resultId}` — single draw detail
- [ ] Add route permissions to `SecurityConfig.java`

**Frontend tasks (`src/services/api.js` + `src/pages/PatientDetailPage.js`):**
- [ ] Add `labResultAPI` to `src/services/api.js` — `getLabResults`, `getLabResult`, `createLabResult`
- [ ] Replace placeholder in Health Records tab of `PatientDetailPage.js` with Lab Results UI
- [ ] Manual entry form — all marker fields with appropriate input types and units
- [ ] Result history list — draw date, panel tier, escalation flag (placeholder for now)

**Integration note:** `Patient.java` already has `@OneToMany` relationships — follow the same pattern as `Address` and `PatientAppointment`.

**Dependencies:** None. This is the foundation.

---

### Item 2 — India-Specific Threshold Engine ⬜
**What:** Server-side logic that classifies every marker value as OPTIMAL / GREEN / AMBER / RED / CRITICAL using Previu's India-specific thresholds from the Clinical Architecture.

**Clinical ref:** Section A4 — Master Threshold Table. Section B2 — Mandatory prompt threshold overrides.

**Stack:** Spring Boot service — runs at result save time, no separate process needed.

**Key thresholds to implement (India-specific, NOT Western defaults):**
- Fasting glucose: Optimal <90, Amber 91–99, Red 100–125, Critical ≥126
- HbA1c: Optimal <5.4%, Amber 5.4–5.9%, Red 6.0–6.4%, Critical ≥6.5%
- BMI: Amber ≥23.0 (not 25), Red ≥27.5 (not 30)
- TG/HDL: Optimal <2.0, Amber 2.0–3.0, Red >3.0, Critical >4.0
- ApoB: Optimal <80, Amber 80–100, Red >100, Critical >130
- hs-CRP: Optimal <0.5, Amber 0.5–1.0, Red 1.0–3.0, Critical >3.0
- Vitamin D: Optimal 50–80, Amber 30–49, Red 20–29, Critical <20
- TSH: Optimal 0.5–2.5, Amber 2.5–4.0, Red >4.0 or <0.3
- ALT men: Optimal <25, Amber 25–40, Red 40–80, Critical >80
- Blood pressure: Optimal <120/80, Amber 120–129/80–84, Red 130–139/85–89, Critical ≥140/90
- *(Full table: Clinical Architecture A4)*

**Context-dependent threshold shifts:**
- LDL threshold drops when patient has DM, HTN, or confirmed CVD (high-risk category)
- BP Red threshold applies from 130/80 (not 139/89) for patients with DM or CKD
- Fasting insulin: AMBER only if BMI >23, TG/HDL >2.0, HbA1c ≥5.4%, or family history T2DM

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] `ThresholdService.java` in `patient/service/` — `classifyMarker(String markerName, Double value, Patient patient)` returns `MarkerClassification` enum
- [ ] `MarkerClassification.java` enum — `OPTIMAL, GREEN, AMBER, RED, CRITICAL` in `patient/entity/`
- [ ] Threshold definitions as constants in `ThresholdConfig.java` in `patient/config/` — updatable without redeployment
- [ ] `ThresholdService` called automatically inside `LabResultService.save()` — classification stored per marker on the result row
- [ ] SQL migration `V5__add_threshold_columns.sql` — adds `_classification` columns (e.g. `hba1c_classification VARCHAR(10)`) or stores as JSON in `classifications_json`

**Dependencies:** Item 1 must be complete.

---

### Item 3 — Auto-Derived Ratios ⬜
**What:** Automatically calculate HOMA-IR, TG/HDL, ApoB/HDL, Non-HDL, and FIB-4 whenever a result set is saved.

**Clinical ref:** Section A3 panel architecture. Section B2 prompt — "auto-derived ratios in dashboard."

**Stack:** Logic lives in `LabResultService.java` — called at save time, no separate service needed.

**Formulas:**
- `HOMA-IR = (Fasting Glucose mg/dL × Fasting Insulin µIU/mL) ÷ 405`
  - Unit detection: check `glucose_unit` field on the result. If `MMOL_L`, convert first (× 18)
- `TG/HDL Ratio = Triglycerides ÷ HDL`
- `ApoB/HDL Ratio = ApoB ÷ HDL`
- `Non-HDL = Total Cholesterol − HDL`
- `FIB-4 = (Age × AST) ÷ (Platelets × √ALT)` — only when both ALT and AST are AMBER or above
  - Patient age: `PatientService.java` already computes age from `dateOfBirth` — reuse this

**FIB-4 thresholds:**
- <1.30 = lifestyle protocol
- 1.30–2.67 = fibroscan within 30 days
- >2.67 = hepatology referral within 7 days

**Backend tasks (inside `patient/service/LabResultService.java`):**
- [ ] `calculateDerivedRatios(LabResult result, Patient patient)` — called inside `save()` before persisting
- [ ] Unit detection for glucose — check `glucose_unit` enum field
- [ ] FIB-4 conditional calculation — only fires when ALT classification ≥ AMBER and AST classification ≥ AMBER
- [ ] All derived values stored as columns on the `lab_results` table (add in `V4` migration or separate `V5`)
- [ ] `LabResultDTO` response includes all derived values

**Frontend tasks:**
- [ ] Display derived ratios in a dedicated "Calculated Markers" section in result view
- [ ] TG/HDL labelled as **PRIMARY CARDIOVASCULAR MARKER** with visual emphasis
- [ ] FIB-4 shown only when calculated (ALT + AST both abnormal)

**Dependencies:** Items 1 and 2 must be complete.

---

## Phase 2 — AI Clinical Intelligence
> The core product differentiator. Requires Phase 1 complete.

### Item 4 — AI Report Summariser (Agent 01) ⬜
**What:** Claude API integration that takes a subscriber's result set (anonymised) and generates the 5-part navigator briefing defined in Clinical Architecture v5.7.

**Clinical ref:** Section B1 (Agent 01), Section B2 (mandatory AI prompt v5.7).

**Stack:** Spring Boot `InsightService` → Anthropic Claude API (`claude-sonnet-4-6`) → stored in PostgreSQL.

**Output format (mandatory — from B2):**
1. `RISK_PICTURE` — 2 sentences max, plain language
2. `DIRECTION` — one word (Improving / Stable / Watch / Deteriorating) + one sentence
3. `ONE_ACTION` — single highest-impact next step, specific and timed
4. `NAVIGATOR_BRIEFING` — clinical language, escalation flags, Western vs India divergences
5. `ESCALATION_FLAG` — GREEN / AMBER / RED / CRITICAL (one word)

**Backend tasks (package: `com.healthplatform`):**
- [ ] PII stripping before API call — basic version here (see Item 12 for full implementation). At minimum: replace patient name with anonymous ID, replace exact DOB with age bracket
- [ ] `InsightService.java` in `patient/service/` — assembles anonymised context payload and calls Claude API
- [ ] `AnthropicConfig.java` in `config/` — RestTemplate or WebClient bean for Anthropic API, API key via Railway env var `ANTHROPIC_API_KEY`
- [ ] Implement the full mandatory prompt from Clinical Architecture Section B2 verbatim as a constant in `InsightService`
- [ ] SQL migration `V6__create_claude_insights.sql` — `claude_insights` table with all 5 output fields + `generated_timestamp` + `escalation_flag` + `patient_id`
- [ ] `ClaudeInsight.java` entity + `ClaudeInsightDTO.java`
- [ ] `POST /api/patients/{patientId}/generate-insight` — triggers generation, returns insight
- [ ] `GET /api/patients/{patientId}/insights` — list all insights for patient
- [ ] Add `ANTHROPIC_API_KEY` to Railway environment variables

**Frontend tasks (`src/pages/PatientDetailPage.js`, `src/services/api.js`):**
- [ ] Add `insightAPI` to `src/services/api.js` — `generateInsight`, `getInsights`
- [ ] AI Insight panel in Patient Detail — new tab or section, displays 5-part briefing
- [ ] "Generate Insight" button with loading spinner (API call takes 5–15 seconds)
- [ ] Escalation flag shown as colour-coded badge (green/amber/red)

**Dependencies:** Items 1, 2, 3 must be complete. Item 12 (PII stripping) must be complete before production.

---

### Item 5 — Escalation Detector (Agent 02) ⬜
**What:** Automated scanning of results for RED / CRITICAL / PANIC values. Triggers navigator notifications within the required timeframes defined in the Clinical Architecture.

**Clinical ref:** Section B1 (Agent 02), Section A2k (mandatory review triggers), Section A2l (ONCOVERYX pre-communication pathway).

**Stack:** Spring Boot service triggered on result save. Email via Spring Mail. WhatsApp via existing `WhatsAppTool.java` (WATI).

**Critical timeframes to enforce:**
- ONCOVERYX RED → navigator notification within 2 hours, Dr. Ajay within 2 hours. `oncology_hold_flag = true`. NO subscriber communication until Dr. Ajay confirms.
- HBsAg / Anti-HCV POSITIVE → Dr. Ajay notification within 2 hours
- Multi-marker convergence (3+ RED same pathway) → Dr. Ajay within 24 hours
- Rapid deterioration (marker crosses 2 bands) → Dr. Ajay within 24 hours
- PANIC values (Glucose >400, eGFR <30, platelets <20,000, BP ≥180/120) → emergency pathway

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] SQL migration `V7__create_escalation_alerts.sql` — `escalation_alerts` table: `alert_id`, `patient_id`, `alert_type`, `escalation_level`, `trigger_reason`, `triggered_at`, `acknowledged_at`, `acknowledged_by`
- [ ] `EscalationAlert.java` entity + `EscalationAlertDTO.java`
- [ ] `EscalationService.java` in `patient/service/` — called at end of `LabResultService.save()`. Evaluates all RED/CRITICAL/PANIC rules and pathway convergence
- [ ] `EscalationController.java` in `patient/controller/`
- [ ] `GET /api/escalations/pending` — unacknowledged alerts (navigator dashboard)
- [ ] `PATCH /api/escalations/{id}/acknowledge` — body: `{ notes: "..." }`
- [ ] `oncology_hold_flag` boolean column added to `patients` table via migration — prevents WATI message dispatch
- [ ] Email notification to Dr. Ajay (`ajay@previu.health`) via Spring Mail for mandatory review triggers
- [ ] Use existing `WhatsAppTool.java` for navigator WhatsApp alerts
- [ ] Add route permissions to `SecurityConfig.java`

**Frontend tasks (`src/pages/DashboardPage.js`, `src/pages/PatientListPage.js`):**
- [ ] Escalation alert count badge in Dashboard stats cards
- [ ] Escalation queue page (`/escalations`) — sortable by time elapsed, escalation level
- [ ] Red badge on patient row in `PatientListPage.js` when escalation pending
- [ ] Acknowledge modal with notes field
- [ ] Add `escalationAPI` to `src/services/api.js`

**Dependencies:** Items 1, 2, 3, 4.

---

## Phase 3 — Longitudinal Intelligence
> What separates Previu from a one-time lab report.

### Item 6 — Trend Engine ⬜
**What:** Marker trajectory tracking across consecutive draws. Implements the non-negotiable trend rule: any marker rising across two consecutive draws triggers one level escalation regardless of absolute value.

**Clinical ref:** Section A2 — Trend Rule (Non-Negotiable). Section A2b — Trajectory definitions.

**Stack:** Spring Boot service. Runs when a new result is saved — queries prior draws from `lab_results` table.

**Trajectory states:**
- `REVERSAL` — moved from RED or AMBER to GREEN
- `STABILISATION` — same band across 2+ draws after prior worsening
- `WORSENING` — moved from GREEN to AMBER, or AMBER to RED
- `RAPID_DETERIORATION` — crosses two bands in one draw
- `SILENT_PROGRESSION` — stable AMBER for 3+ draws with no improvement

**Dynamic recheck intervals to enforce:**
- Trajectory reversal confirmed → extend to 6 months
- AMBER first time → 90 days
- AMBER second consecutive, not improving → 60 days + Dr. Ajay loop
- RED any marker → 30–60 days per playbook
- Rapid deterioration → 30 days + Dr. Ajay within 24hr

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] `TrendAnalysisService.java` in `patient/service/` — `analyseMarkerTrend(UUID patientId, String markerName)` queries last 3 draws from `LabResultRepository` and returns `TrajectoryResult`
- [ ] `TrajectoryResult.java` record — `trajectoryState`, `confidenceLevel`, `recommendedRecheckDate`
- [ ] `ConfidenceLevel` enum — `HIGH` (3+ draws, no confounds) / `MODERATE` (2 draws) / `LOW` (first draw)
- [ ] SQL migration `V8__add_trend_columns.sql` — add `trajectory_json` and `next_recheck_date` to `lab_results`
- [ ] Trend-based escalation handed to `EscalationService` — rising trend escalates one level above absolute classification
- [ ] `LabResultRepository.java` — add `findTop3ByPatientIdOrderByDrawDateDesc` query

**Frontend tasks:**
- [ ] Trend arrows (↑ ↓ →) on each marker in result view, colour-coded by trajectory
- [ ] Trajectory label displayed per marker (e.g. "Worsening" in amber)
- [ ] Next recommended recheck date shown on patient Overview tab

**Dependencies:** Items 1, 2, 3 — needs at least 2 draws to be meaningful.

---

### Item 7 — Metabolic Syndrome Auto-Flag ⬜
**What:** Automatically evaluate the 6 Indian metabolic syndrome criteria and flag when 3+ are present. Intervene at 1 criterion (Amber), not 3.

**Clinical ref:** Section A8 (pathway 01), Section A5j (E.P1), Section B2 prompt — metabolic syndrome block.

**Stack:** Spring Boot service called at result save time. Patient `gender` and `dateOfBirth` already on `Patient.java`.

**Indian criteria (flag if 3+ present):**
- Fasting glucose >91 mg/dL
- HOMA-IR >1.5
- Triglycerides >100 mg/dL
- HDL <50 (men) / <60 (women)
- BMI >23 or waist >85cm (men) / >75cm (women)
- BP ≥130/85

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] `MetabolicSyndromeService.java` in `patient/service/`
- [ ] `evaluateCriteria(LabResult result, Patient patient)` returns `MetabolicSyndromeResult` — `criteriaCount`, `criteriaMetList`, `flag`
- [ ] SQL migration adds `metabolic_syndrome_count` (INT) and `metabolic_syndrome_flag` (BOOLEAN) to `lab_results` table
- [ ] 1 criterion → triggers AMBER prevention protocol in `EscalationService`
- [ ] 2 criteria → triggers RED prevention protocol
- [ ] 3+ criteria → escalate to Dr. Ajay within 7 days

**Frontend tasks:**
- [ ] Metabolic Syndrome summary card in Patient Overview tab — criteria count (e.g. "3 of 6"), which criteria met as checklist
- [ ] Traffic light indicator (green/amber/red) based on criteria count

**Dependencies:** Items 1, 2, 3, 5.

---

### Item 8 — Previu Age Calculator (Agent 04) ⬜
**What:** Biological age score across 5 dimensions, presented as a number that changes across draws — the primary subscriber engagement and retention mechanism.

**Clinical ref:** Section A11 (Previu Age table), Section B1 (Agent 04), Section A11b (GREEN protocol).

**Stack:** Spring Boot service. Stores result on `claude_insights` table (already created in Item 4).

**Five dimensions:**
| Dimension | Markers |
|-----------|---------|
| Metabolic Age | Glucose, Insulin, HbA1c, TG, HDL |
| Cardiovascular Age | LDL, ApoB, hs-CRP, Homocysteine, BP |
| Organ Age | ALT, AST, Creatinine/eGFR, UACR |
| Nutritional Age | Vitamin D, B12, Ferritin, Haemoglobin |
| Lifestyle Age | Sleep, Activity, Stress, Diet, Substance exposure |

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] `PreviuAgeService.java` in `patient/service/`
- [ ] Score each dimension: weight markers by clinical significance, compute normalised score vs India-specific optimal ranges
- [ ] Use South Asian biological age algorithm as proxy until 1,000-subscriber dataset is available
- [ ] Add `previu_age`, `metabolic_age`, `cardiovascular_age`, `organ_age`, `nutritional_age` columns to `claude_insights` table via migration
- [ ] Delta calculation — compare `previu_age` to prior insight, surface delta (e.g. +1.4 years / -0.8 years)
- [ ] Called inside `InsightService` alongside AI briefing generation

**Frontend tasks (`src/pages/PatientDetailPage.js`):**
- [ ] Previu Age display on Patient Overview tab — large number with delta badge ("1.4 years younger than last draw")
- [ ] 5-dimension breakdown as horizontal bar chart (use existing design system colours)
- [ ] Previu Age trend line across draws — Recharts `LineChart` (already in React frontend stack)

**Dependencies:** Items 1, 2, 3, 6.

---

## Phase 4 — Navigator Workflow Tools
> Making the navigator more effective per subscriber.

### Item 9 — Navigator Pre-Call Briefing Dashboard ⬜
**What:** Structured view the navigator sees before each call — AI briefing, escalation flags, trend arrows, protocol triggers, recommended actions, and call structure guide.

**Clinical ref:** Section A11 (30-minute call structure), Section B1 (Agent 01 output).

**Stack:** New React page + new backend endpoint. Aggregates data from `lab_results`, `claude_insights`, `escalation_alerts`, `navigator_interactions` tables.

**Dashboard sections:**
1. Escalation flag (large, colour-coded)
2. AI Risk Picture + Direction
3. One Action (highlighted)
4. Marker summary — all markers with RAG badge, trend arrow, delta vs last draw
5. Active protocols — which playbooks are triggered
6. Metabolic syndrome criteria count
7. Recommended 30-minute call structure (from A11)
8. Prior call notes

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] SQL migration `V9__create_navigator_interactions.sql` — `navigator_interactions` table: `interaction_id`, `patient_id`, `navigator_id`, `interaction_date`, `interaction_type`, `notes`, `actions_committed`, `follow_up_date`
- [ ] `NavigatorInteraction.java` entity + DTO
- [ ] `GET /api/patients/{patientId}/pre-call-briefing` — aggregated endpoint returning latest insight + results + trends + escalations + prior notes
- [ ] `POST /api/patients/{patientId}/navigator-interactions` — save call notes
- [ ] `navigator_id` references `Navigator` entity (already exists)

**Frontend tasks:**
- [ ] New page `PreCallBriefingPage.js` in `src/pages/`
- [ ] Route `/patients/:id/pre-call-briefing` in `App.js`
- [ ] "Pre-Call Brief" button on Patient Detail page
- [ ] Print-friendly layout (CSS media query)
- [ ] Call notes textarea — saves on submit via `navigatorInteractionAPI`
- [ ] Add `preBriefingAPI`, `navigatorInteractionAPI` to `src/services/api.js`

**Dependencies:** Items 4, 5, 6, 7, 8.

---

### Item 10 — Add-On Recommender (Agent 03) ⬜
**What:** Cross-references a subscriber's results against T3/360 add-on and ONCOVERYX trigger criteria. Surfaces recommendations to navigator with clinical rationale.

**Clinical ref:** Section A6 — T3/360 Add-On Modules. Section A7 — ONCOVERYX triggers.

**Stack:** Spring Boot service. Rules-based engine, no AI call needed — just evaluates trigger criteria against stored results.

**Add-on triggers to implement:**
- Lp(a): family history cardiac event <60, high QRISK3 despite optimised LDL
- Morning Cortisol: hs-CRP >1.0 without cause, chronic fatigue + abnormal HRV
- DEXA: BMI >23 with suspected normal-weight obesity, all 40+ annually
- ECG: QRISK3 >10%, any 40+ with HTN or DM
- CGM: HbA1c >5.4%, HOMA-IR >1.5
- OGTT: normal fasting glucose + family history T2DM + BMI >23 or HOMA-IR >1.5
- ONCOVERYX: risk profile, family history, clinical flag

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] `AddOnRecommenderService.java` in `patient/service/` — evaluates triggers per result set
- [ ] `AddOnRecommendation.java` DTO — `addOnName`, `triggerReason`, `clinicalRationale`, `priority`
- [ ] `GET /api/patients/{patientId}/add-on-recommendations`
- [ ] Add route to `SecurityConfig.java`

**Frontend tasks:**
- [ ] Add-On Recommendations section in `PreCallBriefingPage.js`
- [ ] Each recommendation shows trigger reason and clinical rationale
- [ ] Navigator can mark each as: Discussed / Accepted / Declined / Deferred — status saved to `navigator_interactions`

**Dependencies:** Items 1, 2, 3, 6, 9.

---

### Item 11 — WhatsApp Draft Generator (Agent 06) ⬜
**What:** Drafts personalised 30-day and 90-day WhatsApp follow-up messages for navigator review before sending via WATI. Messages reference the subscriber's specific markers and committed actions.

**Clinical ref:** Section B1 (Agent 06), Section A2d (subscriber adherence architecture).

**Stack:** Spring Boot `WhatsAppDraftService` → Claude API → draft stored for review → approved draft dispatched via existing `WhatsAppTool.java` (WATI).

**Message types:**
- 30-day check-in — progress on committed action from call notes
- 90-day recheck reminder — upcoming panel date
- Early-win marker reinforcement — specific positive result framing
- Trajectory reversal celebration

**Backend tasks (package: `com.healthplatform`):**
- [ ] `WhatsAppDraftService.java` in `patient/service/` — calls Claude API with anonymised subscriber context + prior call notes to generate message draft
- [ ] SQL migration — add `whatsapp_drafts` table: `draft_id`, `patient_id`, `navigator_id`, `draft_text`, `message_type`, `status` (PENDING / APPROVED / REJECTED / SENT), `created_at`, `sent_at`
- [ ] `POST /api/patients/{patientId}/whatsapp-draft` — generate draft
- [ ] `PATCH /api/whatsapp-drafts/{draftId}/approve` — navigator approves, triggers send via `WhatsAppTool.java`
- [ ] `PATCH /api/whatsapp-drafts/{draftId}/reject`
- [ ] PII stripping applied before Claude API call (same as Item 12)

**Frontend tasks:**
- [ ] WhatsApp Drafts queue on navigator Dashboard — pending approvals count
- [ ] Draft review page — edit text, approve or reject
- [ ] Send confirmation with timestamp shown in patient timeline

**Dependencies:** Items 4, 9. `WhatsAppTool.java` (WATI) already exists.

---

## Phase 5 — Compliance and Governance
> Required before production health data touches any external API. Item 12 is a hard blocker for all Claude API calls.

### Item 12 — PII Stripping Layer ⬜ 🚫 BLOCKER
**What:** Anonymisation service that removes personal identity before every Claude API call. Subscriber identity must never leave Previu infrastructure.

**Clinical ref:** Section B5 — Data Privacy. Section A2 sign-off checklist (Deepu items).

**What gets stripped from every Claude API payload:**
- `firstName`, `lastName` → replaced with `anonymous_id`
- `dateOfBirth` → replaced with age bracket (e.g. "45–50") — `PatientService.java` already computes age, use that
- `phone`, `email` → removed entirely
- `address` fields → replaced with city + state only (e.g. "Bangalore, Karnataka")
- Claude receives: `"Subscriber ID 7734, male, age 45–50, Bangalore urban, Karnataka background..."`

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] `PiiStrippingService.java` in `patient/service/` — `anonymise(Patient patient)` returns `AnonymisedSubscriberContext` DTO
- [ ] `AnonymisedSubscriberContext.java` DTO — contains only clinical + demographic data, no identity
- [ ] `anonymous_id_map` table — maps `patient_id` ↔ `anonymous_id` (internal only, never sent outside)
- [ ] `PiiStrippingService` injected into `InsightService` and `WhatsAppDraftService` — called before every API payload build
- [ ] Audit log entry on every Claude API call — records `anonymous_id` not `patient_id`
- [ ] Integration test — assert no PII fields present in any Claude API request payload

**Dependencies:** None — but Items 4, 5, 11 must not go to production without this complete.

---

### Item 13 — Consent Architecture ⬜
**What:** Four-layer consent capture built into the patient onboarding flow.

**Clinical ref:** Section B5 — Four-layer consent architecture.

**Stack:** Spring Boot + PostgreSQL. Frontend consent step added to existing `PatientFormPage.js` (Add Patient).

**Four layers:**
1. Core service — storing health records and generating insights (required, cannot proceed without)
2. Data sources — receiving results from specific lab (per lab, independently revocable)
3. Sharing — sharing summary with specific doctor on specific date (per instance)
4. Research — anonymised data in population research (optional, no service impact if declined)

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] SQL migration `V10__create_consents.sql` — `consents` table: `consent_id`, `patient_id`, `consent_type` (enum), `granted_date`, `status` (ACTIVE/REVOKED), `revoked_date`, `purpose_code`, `expiry_date`
- [ ] `Consent.java` entity + `ConsentDTO.java`
- [ ] `ConsentService.java` + `ConsentController.java` in `patient/` packages
- [ ] `POST /api/patients/{patientId}/consents`
- [ ] `PATCH /api/patients/{patientId}/consents/{consentId}/revoke`
- [ ] `GET /api/patients/{patientId}/consents`
- [ ] Consent gate in `InsightService` — block insight generation if core consent not present
- [ ] Erasure procedure — `DELETE /api/patients/{patientId}/erase` removes all health data, retains only anonymous audit trail

**Frontend tasks (`src/pages/PatientFormPage.js`, `src/pages/PatientDetailPage.js`):**
- [ ] Consent checkboxes added to Add Patient form (`PatientFormPage.js`)
- [ ] Consent management section in Patient Detail — shows each layer status
- [ ] Revoke button per consent layer

**Dependencies:** Item 1.

---

### Item 14 — Physician Override Table + Dr. Ajay Review Workflow ⬜
**What:** Log every AI recommendation that Dr. Ajay overrides, with rationale. Foundation for AI prompt improvement over time.

**Clinical ref:** Section A2k — Dr. Ajay Override Protocol.

**Stack:** Spring Boot. Accessible only to `ADMIN` or `DOCTOR` roles (matches existing `Navigator.java` role enum).

**What gets logged per override:**
- Original AI recommendation and confidence level
- Overriding clinical decision and rationale
- Date, patient anonymous ID, result draw date
- Outcome at next review

**Backend tasks (package: `com.healthplatform.patient`):**
- [ ] SQL migration `V11__create_physician_overrides.sql`
- [ ] `physician_overrides` table: `override_id`, `insight_id`, `navigator_id`, `original_recommendation`, `override_decision`, `rationale`, `created_at`, `outcome_notes`
- [ ] `PhysicianOverride.java` entity + DTO
- [ ] `POST /api/physician-overrides` — Dr. Ajay submits override (DOCTOR/ADMIN role only)
- [ ] `GET /api/physician-overrides` — review history (ADMIN only)
- [ ] `PATCH /api/physician-overrides/{id}/outcome` — update outcome at next review
- [ ] Add route restrictions to `SecurityConfig.java`

**Frontend tasks:**
- [ ] Override button on AI Insight panel — visible only to `DOCTOR` or `ADMIN` role (check `AuthContext.js`)
- [ ] Override form modal — clinical decision + rationale fields
- [ ] Override history view accessible from Admin menu

**Dependencies:** Items 4, 5.

---

### Item 15 — Immutable Audit Log ⬜
**What:** Append-only audit trail of every data access. No UPDATE or DELETE ever on this table. Required for DPDP compliance.

**Clinical ref:** Section B3 — `AUDIT_LOG` table. Section B5 — Security standards.

**Stack:** Spring Boot. PostgreSQL trigger at DB level prevents any UPDATE/DELETE on this table.

**Fields:** `log_id`, `patient_id`, `accessed_by` (navigator_id), `access_timestamp`, `data_fields_accessed`, `purpose`, `api_call_id`

**Backend tasks (package: `com.healthplatform`):**
- [ ] SQL migration `V12__create_audit_logs.sql` — table + PostgreSQL rule: `CREATE RULE no_update_audit AS ON UPDATE TO audit_logs DO INSTEAD NOTHING` and same for DELETE
- [ ] `AuditLogService.java` in `config/` or `patient/service/` — `log(UUID patientId, String accessedBy, String purpose)`
- [ ] `AuditLogService` injected into every controller that accesses patient data — log on every GET, POST, PUT, PATCH
- [ ] Claude API calls logged with `anonymous_id` not `patient_id`
- [ ] `GET /api/audit-logs?patientId=xxx` — Admin only, add to `SecurityConfig.java`

**Dependencies:** Items 1, 12, 13.

---

## Phase 6 — Automation and Scale
> Reduces navigator workload as subscriber count grows.

### Item 16 — Follow-Up Scheduler (Agent 05) ⬜
**What:** Auto-books 30-day and 90-day WhatsApp check-ins post navigator call.

**Clinical ref:** Section B1 (Agent 05). Section A2b (dynamic recheck intervals).

**Stack:** Spring `@Scheduled` job running nightly. Uses `navigator_interactions` table (created in Item 9) and `WhatsAppTool.java` (already exists).

**Tasks:**
- [ ] `FollowUpSchedulerService.java` in `patient/service/` — `@Scheduled(cron = "0 0 8 * * *")` — runs daily at 8am
- [ ] Queries `navigator_interactions` for calls where 30-day or 90-day follow-up date = today and no follow-up sent
- [ ] Auto-creates follow-up task (triggers Item 11 WhatsApp draft generation)
- [ ] Navigator dashboard — upcoming follow-up queue for next 7 days
- [ ] `GET /api/navigator/follow-up-queue` — returns upcoming follow-ups for logged-in navigator

**Dependencies:** Items 9, 11.

---

### Item 17 — Renewal Trigger (Agent 07) ⬜
**What:** Detects approaching panel anniversary, initiates renewal conversation flow.

**Clinical ref:** Section B1 (Agent 07).

**Stack:** Spring `@Scheduled` job. Queries `lab_results` for `draw_date` approaching recommended recheck date from trend engine.

**Tasks:**
- [ ] `RenewalTriggerService.java` in `patient/service/` — daily scheduled job
- [ ] Queries patients where `next_recheck_date` (from Item 6 trend engine) is within 30 days and no new draw exists
- [ ] Creates renewal task — navigator sees "X patients due for renewal" on Dashboard
- [ ] Triggers WhatsApp draft (via Item 11) for renewal reminder message
- [ ] `renewal_status` field added to `patients` table — `ACTIVE` / `DUE` / `OVERDUE`

**Dependencies:** Items 6, 11, 16.

---

### Item 18 — Referral Tracker (Agent 09) ⬜
**What:** Tracks whether a specialist appointment was booked and attended. Flags navigator at 7 days if not confirmed.

**Clinical ref:** Section B1 (Agent 09). Section A2n — Specialist Escalation Matrix.

**Stack:** Spring Boot + `@Scheduled` 7-day check. Referrals are created by the navigator when an escalation requires specialist involvement.

**Tasks:**
- [ ] SQL migration `V13__create_specialist_referrals.sql` — `specialist_referrals` table: `referral_id`, `patient_id`, `escalation_alert_id` (FK), `specialist_type`, `referred_date`, `appointment_booked` (bool), `appointment_date`, `attended` (bool), `outcome_notes`
- [ ] `SpecialistReferral.java` entity + DTO + service + controller
- [ ] `POST /api/patients/{patientId}/referrals`
- [ ] `PATCH /api/referrals/{id}` — navigator updates booking and attendance status
- [ ] Scheduled 7-day check — if `appointment_booked = false` at 7 days, create new `EscalationAlert` to re-flag navigator
- [ ] Referral history tab in `PatientDetailPage.js`
- [ ] Add `referralAPI` to `src/services/api.js`

**Dependencies:** Items 5, 9.

---

## Migration Sequence Summary
> All migrations run in order via Flyway (or manual SQL in Railway). Never use `ddl-auto=create` or `update`.

| Migration | Creates | Required by |
|-----------|---------|-------------|
| V4 | `lab_results` table | Item 1 |
| V5 | Threshold classification columns on `lab_results` | Item 2 |
| V6 | `claude_insights` table | Item 4 |
| V7 | `escalation_alerts` table + `oncology_hold_flag` on patients | Item 5 |
| V8 | Trend + recheck columns on `lab_results` | Item 6 |
| V9 | `navigator_interactions` table | Item 9 |
| V10 | `consents` table | Item 13 |
| V11 | `physician_overrides` table | Item 14 |
| V12 | `audit_logs` table (immutable) | Item 15 |
| V13 | `specialist_referrals` table | Item 18 |

---

## Dependency Map

```
Items 1 → 2 → 3
              ↓
Items 4, 5 (require 1,2,3)
              ↓
Items 6, 7 (require 1,2,3,5)
              ↓
Item 8 (requires 1,2,3,6)
              ↓
Item 9 (requires 4,5,6,7,8)
              ↓
Items 10, 11 (require 9)
              ↓
Items 16, 17, 18 (require 9,11)

Item 12 — BLOCKER for any Claude API call going to production
Items 13, 14, 15 — Parallel to above, required before launch
```

---

## Current Platform Inventory (Already Built)
> Do not rebuild these — integrate with them.

| Feature | Status | Notes |
|---------|--------|-------|
| Patient CRUD | ✅ | firstName, lastName, email, phone, DOB, bloodType, medicalHistory, allergies, currentMedications, emergencyContact, status |
| Appointments | ✅ | Calendly integration, slot booking, PATCH status, cancel |
| Doctors management | ✅ | Availability toggle |
| User/Navigator management | ✅ | Admin only. Roles: ADMIN, HEALTH_NAVIGATOR, DOCTOR, SUPPORT_STAFF |
| Dashboard stats | ✅ | 8 stat cards — totalActive, totalPatients, newThisMonth, newThisWeek, appointmentsToday, pending, confirmed, thisMonth |
| JWT Auth | ✅ | BCrypt. `AuthContext.js` stores `{id, email, name, firstName, lastName, role}` |
| WATI WhatsApp webhook | ✅ | `POST /webhook/whatsapp` → `OrchestratorAgent.java` |
| Calendly webhook | ✅ | `POST /webhook/calendly` → syncs to `PatientAppointment` |
| Address management | ✅ | HOME/OFFICE/OTHER, isDefault flag |
| Mobile responsive UI | ✅ | Hamburger drawer, card tables, 768px breakpoint |
| Health Records tab | ⬜ | Placeholder in `PatientDetailPage.js` — will become Lab Results in Item 1 |
| Export patients | ⬜ | Button exists in UI but not wired — future item |
| Navigator profile edit | ⬜ | No endpoint yet — noted in backend TODO |
| Appointment confirmation flow | ⬜ | All booked as SCHEDULED — auto-confirm decision pending |

---

## Resolved Stack Decisions
> These were listed as pending in `decisions.md` but are already in use. Do not re-decide.

| Decision | Resolved as |
|----------|-------------|
| Build tool | Maven (`./mvnw`) |
| Auth mechanism | JWT with BCrypt — `JwtAuthenticationFilter.java` |
| State management | React Context API — `AuthContext.js` |
| API client | Axios — all calls via `src/services/api.js` |
| Styling | Custom CSS design system — no Tailwind/MUI. Fonts: DM Sans, Playfair Display, DM Mono |
| DB migrations | Manual SQL migrations in `src/main/resources/db/migration/` — V1, V2, V3 already run |
| Deployment | Backend: Railway (auto from GitHub `main`) · Frontend: Vercel (manual `npx vercel deploy build --prod`) |
| DB hosting | PostgreSQL on Railway managed instance |
| Java version | Java 17 (despite CLAUDE.md template referencing Java 21 — actual runtime is 17) |

---

## Known Issues (from CONTEXT.md)
> Be aware of these when building new features.

- Vercel CLI shows "Unexpected error" after deploy — deployment actually succeeds, check Vercel dashboard to confirm
- GitHub push deployments blocked on Hobby plan when commit author doesn't match Vercel account — always use `npx vercel deploy build --prod`
- `patientCode` not in backend — frontend generates `PRV-XXXXXXXX` from first 8 chars of UUID
- `ddl-auto=validate` — Hibernate validates schema on startup. Every new entity field needs a SQL migration first or the app will fail to start
- Appointment status queries use enum params not strings — `countByStatus(AppointmentStatus.SCHEDULED)` not `countByStatus("SCHEDULED")`
- JPQL queries cannot use fully qualified enum paths — pass enum as `@Param` instead

---

## Environment Variables Reference
> For new items that add env vars — add to Railway (backend) and Vercel (frontend).

| Variable | Where | Purpose | Added by |
|----------|-------|---------|----------|
| `ANTHROPIC_API_KEY` | Railway | Claude API calls | Item 4 |
| `SPRING_MAIL_HOST` | Railway | Email alerts to Dr. Ajay | Item 5 |
| `SPRING_MAIL_USERNAME` | Railway | Email alerts | Item 5 |
| `SPRING_MAIL_PASSWORD` | Railway | Email alerts | Item 5 |

---

## Key Contacts

| Role | Name | Email |
|------|------|-------|
| Founder & CEO | Rakesh Menon | rakesh@previu.health |
| Medical Director | Dr. Ajay Kumar | ajay@previu.health |
| CTO | Deepu Nair | deepu@previu.health |
| Senior Health Navigator | Aswathy Sujith | — |
| Head Nutritionist | Uthara Shravan | — |

---

*Last updated: May 2026 · Based on Clinical Architecture v5.7 · Stack: Spring Boot 3.2 · Java 17 · PostgreSQL (Railway) · React 18 · React Router v6 · Axios · Custom CSS · Vercel*
