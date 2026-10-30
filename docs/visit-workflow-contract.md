# Clinic visit workflow — architecture contract (v1)

Owner: tech architect. Every workstream codes against THIS file. If a contract
needs to change, message the architect; do not diverge silently.

Goal: make the Doctor and Navigator portals usable in a clinic day:
check-in queue → vitals/intake → consultation (diagnosis, advice, next steps,
prescription) → signed visit summary + prescription PDF visible to the patient.

## Reuse (do NOT rebuild)

| Need | Existing thing |
|---|---|
| Next steps for patient | `doctor_action_items` + `CarePlanAssembler` + `GET /api/patients/{id}/care-plan`. Visit next steps are action items with priority `MEDIUM`/`LOW`/`ROUTINE` (URGENT/HIGH are capped at 2 and de-duplicated by the assembler). Lab suggestions keep the `Lab tests suggested:` description prefix (`utils/labTestSuggestion.js`). |
| Doctor-private notes | `doctor_notes` (unchanged; never shown to patients). |
| Vitals storage | `patient_vitals` ledger (V93, entity `PatientVital`, append-only). Extend, do not replace. |
| PDF | `openpdf`, see `invoice/InvoicePdfBuilder.java` for the pattern. |
| Allergies | `Patient.allergies` (free text). Doctor licence: `Doctor.licenseNumber`. |
| Auth | `@PreAuthorize`, `@patientAccess.isSelfOrStaff(#patientId, authentication)`. Roles: DOCTOR, HEALTH_NAVIGATOR, ADMIN, SUPPORT_STAFF. Resolve the calling doctor/navigator the way `DoctorPortalService` does. A doctor may only touch their own appointments/visits/prescriptions (403 otherwise). |

## Pre-assigned Flyway migrations (latest on main is V197 — do not use other numbers)

| Ver | Workstream | Content |
|---|---|---|
| V198 | BE-1 visits | `visits` table; `doctor_action_items.visit_id` nullable UUID |
| V199 | BE-2 vitals | `patient_vitals`: add `visit_id`, `appointment_id`, `recorded_by` (nullable UUID) |
| V200 | BE-3 rx | `prescriptions`, `prescription_items`, `rx_number_seq`, `drug_catalog` (+ starter seed) |
| V201 | BE-4 queue | `patient_appointments`: `arrived_at`, `consultation_started_at`, `queue_token`, `queue_token_seq` handling; new statuses |

Migrations must be idempotent-safe Postgres SQL, never `ddl-auto=update`.

## Data model

### Visit (`visits`) — BE-1
`id, patient_id, appointment_id (unique, nullable), doctor_id (same id space as doctor_action_items.doctor_id), status DRAFT|SIGNED, chief_complaint, current_medicines, diagnosis_text, diagnosis_codes (text[] or json), advice_for_patient (patient-visible), follow_up_weeks, next_steps_json (draft next steps until signed), signed_at, created_at, updated_at`.
Doctor-private notes stay in `doctor_notes`. `advice_for_patient` is the ONLY free text of a visit a patient may see, and only once SIGNED.

### Appointment statuses — BE-4
`SCHEDULED, CONFIRMED, ARRIVED, IN_CONSULTATION, COMPLETED, CANCELLED, NO_SHOW`. Append ARRIVED and IN_CONSULTATION; existing code that switches on status must still compile and behave (check every usage, incl. frontend badge maps handled by FE agents). Queue token format `A` + zero-padded per-day-per-doctor-location sequence, e.g. `A07`.

## REST endpoints

All JSON. Errors use the existing global handler (`ApiError`).
`PatientId`, ids are UUID strings. Timestamps ISO-8601 local date-time as elsewhere in the API.

### Queue — BE-4 (`/api/clinic/queue`, roles HEALTH_NAVIGATOR, SUPPORT_STAFF, ADMIN; doctor-start below is DOCTOR)
- `POST /api/clinic/queue/check-in` `{appointmentId}` → `QueueEntry`. 409 if already ARRIVED+ or CANCELLED/COMPLETED/NO_SHOW. Sets status ARRIVED, arrivedAt, token.
- `POST /api/clinic/queue/walk-in` `{patientId, doctorId, reason?}` → `QueueEntry`. Creates an appointment (today, now, type `WALK_IN`, status ARRIVED).
- `GET /api/clinic/queue?date=YYYY-MM-DD&doctorId=` (date defaults today) → `QueueEntry[]` sorted by arrivedAt then scheduled time. Roles also include DOCTOR (doctor sees only own).
- `POST /api/doctor/appointments/{id}/start-consultation` (DOCTOR/ADMIN, own appointment only) → `QueueEntry`; status ARRIVED→IN_CONSULTATION.
- `GET /api/doctor/queue/next` (DOCTOR) → `QueueEntry | 204` — longest-waiting ARRIVED entry for the calling doctor.

`QueueEntry`: `{appointmentId, patientId, patientName, doctorId, doctorName, status, token, appointmentType, reason, scheduledTime, arrivedAt, consultationStartedAt, waitingMinutes, vitalsRecorded: boolean, latestVitals: VitalsReading|null}`

### Vitals — BE-2
Reading = one measurement session (rows share `measuredAt`).
- `POST /api/clinic/patients/{patientId}/vitals` (DOCTOR, HEALTH_NAVIGATOR, SUPPORT_STAFF, ADMIN) body `{appointmentId?, visitId?, measuredAt?, systolic?, diastolic?, pulse?, spo2?, temperatureC?, weightKg?, heightCm?, waistCm?}` → `VitalsReading` (201). At least one value required; systolic and diastolic only together. Ranges (reject 400 outside): SBP 50–260, DBP 30–160, pulse 20–250, SpO₂ 50–100, temp 30–45 °C, weight 1–400 kg, height 30–250 cm, waist 20–250 cm. Source = `NAVIGATOR` for navigator/support, `CLINIC` for doctor/admin. Append-only: a correction is a new reading.
- `GET /api/clinic/patients/{patientId}/vitals?limit=20` (staff) → `VitalsReading[]` newest first.
- `GET /api/patients/{patientId}/vitals?limit=20` (self or staff) → same shape.
- Persisting vitals MUST NOT fire escalations (open sign-off item in `PatientVital` javadoc).

`VitalsReading`: `{measuredAt, source, recordedByName, appointmentId, visitId, systolic, diastolic, pulse, spo2, temperatureC, weightKg, heightCm, waistCm, bmi (computed, 1dp, null without weight+height), flags: ["BP_HIGH"|"BP_LOW"|"SPO2_LOW"|"FEVER"|"TACHYCARDIA"|"BRADYCARDIA"]}`. Flags are computed on read, informational only: BP_HIGH ≥140 or ≥90; BP_LOW <90 or <60; SPO2_LOW <94; FEVER ≥38.0; TACHYCARDIA >100; BRADYCARDIA <50.
New vital code constants on `PatientVital`: `VITAL.PULSE`, `VITAL.SPO2`, `VITAL.TEMP` (existing SBP/DBP/HEIGHT/WEIGHT/WAIST unchanged).

### Visit — BE-1
- `PUT /api/clinic/visits/by-appointment/{appointmentId}/intake` (DOCTOR, HEALTH_NAVIGATOR, SUPPORT_STAFF, ADMIN) `{chiefComplaint?, currentMedicines?}` → `Visit` (get-or-create DRAFT; never edits a SIGNED visit → 409).
- `POST /api/doctor/visits` `{appointmentId}` (DOCTOR/ADMIN) → `Visit`, idempotent get-or-create, own appointment only.
- `GET /api/doctor/visits/{id}` → `Visit`. `GET /api/doctor/patients/{patientId}/visits` → `Visit[]` newest first.
- `PUT /api/doctor/visits/{id}` `{diagnosisText?, diagnosisCodes?, adviceForPatient?, followUpWeeks?, chiefComplaint?, currentMedicines?, nextSteps?: [{description, priority: MEDIUM|LOW|ROUTINE, dueDate?}]}` → `Visit`. DRAFT only (409 once SIGNED). description ≤ 500 chars.
- `POST /api/doctor/visits/{id}/sign` → `Visit`. Requires non-blank `diagnosisText` (400). Atomically: status SIGNED + signedAt; creates one `doctor_action_item` per next step (source MANUAL, `visit_id` set, doctor = signer; follow-up weeks adds a `Book follow-up appointment (in N weeks)` item exactly like `VisitPanel` does today); marks the appointment COMPLETED when it is ARRIVED/IN_CONSULTATION/CONFIRMED/SCHEDULED. Idempotent: signing a SIGNED visit returns 200 unchanged and creates no duplicates.
- Patient (self or staff, `@patientAccess`): `GET /api/patients/{patientId}/visits` → `VisitListItem[] {visitId, date, doctorName, diagnosisHeadline}` SIGNED only; `GET /api/patients/{patientId}/visits/{visitId}` → `VisitSummary` (404 if not SIGNED or not this patient's).

`Visit` (staff view): `{id, patientId, appointmentId, doctorId, doctorName, status, chiefComplaint, currentMedicines, diagnosisText, diagnosisCodes, adviceForPatient, followUpWeeks, nextSteps, signedAt, createdAt, updatedAt}`.

`VisitSummary` (patient-safe; phase-2 integration assembles vitals/prescription): `{visitId, date, doctorName, doctorSpecialty, clinicName?, diagnosis: string, adviceForPatient, vitals: VitalsReading|null, prescription: PrescriptionSummary|null, nextSteps: [{id, description, priority, dueDate, completed}], followUpWeeks, allergies: string|null}`. Never includes private notes, diagnosis codes' internal flags, or doctor ids.

### Prescription — BE-3
- `GET /api/doctor/drugs?q=` (min 2 chars, ≤20 results) → `[{id, name, strength, form, genericName}]` from `drug_catalog`.
- `POST /api/doctor/prescriptions` `{patientId, visitId?, diagnosisText?, advice?, items: ItemInput[]}` → `Prescription` (DRAFT).
- `PUT /api/doctor/prescriptions/{id}` same body → replaces items (DRAFT only; 409 if SIGNED).
- `GET /api/doctor/prescriptions/{id}`, `GET /api/doctor/patients/{patientId}/prescriptions`.
- `POST /api/doctor/prescriptions/check` `{patientId, drugNames: string[]}` → `{allergyConflicts: [{drug, allergy}], duplicates: [drug]}` advisory only (case-insensitive substring match against `Patient.allergies`; never blocks signing; response must say it is not a substitute for clinical judgement).
- `POST /api/doctor/prescriptions/{id}/sign` → `Prescription` SIGNED. Needs ≥1 item (400). Assigns `rxNumber` `RX-<year>-<6-digit seq>` at sign; immutable after; idempotent.
- `GET /api/doctor/prescriptions/{id}/pdf` → `application/pdf`; DRAFT renders a diagonal "DRAFT" watermark.
- Patient: `GET /api/patients/{patientId}/prescriptions` (SIGNED only), `GET /api/patients/{patientId}/prescriptions/{id}/pdf` (self or staff).
- Public method for phase-2 integration: `PrescriptionService.signAllDraftsForVisit(UUID visitId, UUID doctorId)`.

`ItemInput`: `{drugName (req, ≤120), strength?, form?, dose (req, e.g. "1 tablet"), frequency (req, regex ^\d(\.5)?-\d(\.5)?-\d(\.5)?(-\d(\.5)?)?$ e.g. "1-0-1"), durationDays (1–365), instructions? (≤200)}`. 1–20 items.
`Prescription`: `{id, rxNumber|null, status, patientId, visitId, doctorId, doctorName, doctorLicenseNumber, diagnosisText, advice, items:[{id, position, ...ItemInput}], signedAt, createdAt}`.
`PrescriptionSummary` (patient): `{id, rxNumber, signedAt, items:[{drugName, strength, dose, frequency, durationDays, instructions, plainTiming}], pdfPath}` — `plainTiming` derived: `1-0-0`→"Morning", `0-0-1`→"Night", `1-0-1`→"Morning and night", `1-1-1`→"Morning, afternoon and night".
PDF: letterhead (clinic name from existing config if any, else "Previu"), doctor name + licence, patient, date, Rx number, ℞ table, advice, signature line + "Digitally signed <timestamp>". No QR/legal e-signature claims in v1.

## Frontend ownership & rules

Rules: `CLAUDE.md` + `PREVIU_DESIGN_TOKENS.md` — no Tailwind/libs, no hex, no new stylesheet, use `index.css` classes (add shared classes there if truly needed, with a short comment). `CI=true npm run build` clean, `npm run check:design` clean. Keep edits to shared files (`App.js`, `Layout.js`, `index.css`) minimal and additive. Each workstream owns NEW files, listed below.

| WS | Owns (new files) |
|---|---|
| FE-N navigator | `services/clinicQueueApi.js`, `services/vitalsApi.js`, `pages/ClinicQueuePage.jsx` (route `/clinic/queue`, nav "Today's clinic"), `components/VitalsIntakeForm.jsx` (modal/drawer from queue card + patient page) |
| FE-D doctor | `services/visitApi.js`, `services/prescriptionApi.js`, `components/doctor/ConsultationPanel.jsx`, `components/doctor/PrescriptionBuilder.jsx`, `components/doctor/NextPatientCard.jsx` (on `DoctorHomePage`), extend `VisitPanel` minimally |
| FE-P patient | `services/patientVisitApi.js`, `pages/PatientVisitsPage.jsx`, `pages/PatientVisitSummaryPage.jsx` (routes `/patient/visits`, `/patient/visits/:visitId`), Today-screen card, vitals on timeline if low-risk |

Frontend agents code against the contract via their service module while backend lands in parallel; do not invent fields. Pure logic (formatting, validation, mapping) goes in `utils/*.js` with Jest tests (`CI=true npx react-scripts test --watchAll=false`); UI states (loading/empty/error) required on every screen. Also add the new appointment statuses (`ARRIVED`, `IN_CONSULTATION`) to every status→badge map you encounter.

## Definition of done (per workstream)
1. Compiles/builds clean. 2. Tests listed in your brief written and passing — run them and quote the output. 3. Only your owned files + minimal additive edits to shared ones. 4. One or a few clean commits on your worktree branch with the Co-Authored-By lines from the session attribution. 5. A short hand-off report: what was built, endpoints/files, tests run (counts), deviations from the contract, open risks. Never push; the architect integrates and pushes.
