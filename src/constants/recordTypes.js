// src/constants/recordTypes.js
//
// Single source of truth for health_records.record_type — used by the
// patient upload page, the navigator/doctor HealthRecordsTab, and the new
// chat document-type picker (Sprint 15).
//
// 17 Jul 2026: extracted after finding the two existing copies
// (PatientUploadPage.jsx, HealthRecordsTab.js) had already drifted —
// PatientUploadPage.jsx was missing VACCINATION, which HealthRecordsTab.js
// had. Any future record type must be added here once, plus:
//   1. HealthRecord.java's RecordType enum (backend)
//   2. The chk_record_type CHECK constraint (Flyway migration — see V55)
// All three are independent sources of truth that must stay in lockstep.

export const RECORD_TYPES = [
  { value: 'BLOOD_TEST',        label: 'Blood Test',    icon: '🩸', primary: true },
  { value: 'PRESCRIPTION',      label: 'Prescription',  icon: '💊' },
  { value: 'MEDICAL_BILL',      label: 'Medical Bill',  icon: '🧾' },
  { value: 'XRAY',              label: 'X-Ray',         icon: '🫁' },
  { value: 'MRI',               label: 'MRI',           icon: '🧲' },
  { value: 'CT_SCAN',           label: 'CT Scan',       icon: '🖥️' },
  { value: 'ECG',               label: 'ECG',           icon: '💓' },
  { value: 'DISCHARGE_SUMMARY', label: 'Discharge',     icon: '📋' },
  { value: 'VACCINATION',       label: 'Vaccination',   icon: '💉' },
  { value: 'OTHER',             label: 'Other',         icon: '📄' },
];

// A shorter list for low-friction surfaces (chat quick-reply chips) where
// showing all 10 types would be too much — covers what patients actually
// upload most; "Other" always available as a catch-all.
export const RECORD_TYPES_QUICK = RECORD_TYPES.filter(t =>
  ['BLOOD_TEST', 'PRESCRIPTION', 'MEDICAL_BILL', 'XRAY', 'OTHER'].includes(t.value)
);

export const getTypeConfig = (recordType) =>
  RECORD_TYPES.find(t => t.value === recordType) || RECORD_TYPES[RECORD_TYPES.length - 1];
