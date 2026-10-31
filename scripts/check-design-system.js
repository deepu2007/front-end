#!/usr/bin/env node
// scripts/check-design-system.js
//
// Guards the rules in PREVIU_DESIGN_TOKENS.md that are machine-checkable, so a
// portal cannot quietly grow its own parallel design system again.
//
// Background: the doctor portal had accumulated DoctorPortal.css — 747 lines
// with a private `--dp-*` token namespace, its own colour scale, its own
// button/badge classes and inline font names. It rendered as a visibly
// different product from the navigator portal despite sharing the same
// AppShell. Nothing caught it, because the convention lived only in prose.
//
// SCOPE, DELIBERATELY NARROW
// --------------------------
// `CLEAN_GLOBS` lists the areas that are fully converged onto index.css today
// and are therefore held to the strict rules. The rest of src/ still carries
// ~1000 pre-existing hardcoded hex values and inline font names; failing on
// those would make this check permanently red and therefore useless. Clean up
// an area, then add it here — the list is meant to grow.
//
// The private-namespace rule is the exception: it applies repo-wide, because
// re-introducing a `--dp-*`-style fork anywhere is the exact regression this
// exists to prevent.
//
// Usage: node scripts/check-design-system.js

const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');

// Areas fully migrated onto the shared design system. Add to this list as
// other areas are converged.
const CLEAN_GLOBS = [
  'pages/DoctorsPage.js',
  'pages/DoctorPatientsPage.jsx',
  'components/DoctorAvailabilityEditor.jsx',
  'pages/DoctorMyAvailabilityPage.jsx',
  'pages/NavigatorMyAvailabilityPage.jsx',
  'pages/DoctorAvailabilityPage.jsx',
  'pages/DoctorAppointmentsPage.jsx',
  'pages/DoctorAppointmentDetailPage.jsx',
  'pages/DoctorPatientDetailPage.jsx',
  'pages/DoctorHomePage.jsx',
  'components/doctor/PatientSnapshot.jsx',
  'components/doctor/RiskTrendCard.jsx',
  'components/doctor/ConsultHeader.jsx',
  'components/doctor/GlanceStrip.jsx',
  'components/doctor/VisitStepper.jsx',
  'components/doctor/ContextDrawer.jsx',
  'components/doctor/ContextTabs.jsx',
  'components/doctor/AssessmentStep.jsx',
  'components/doctor/OrdersStep.jsx',
  'components/doctor/ReviewStep.jsx',
  'components/doctor/AppointmentDetailsDialog.jsx',
  'components/doctor/ConfirmSignDialog.jsx',
  'components/doctor/ConfirmActionDialog.jsx',
  'components/doctor/ConsultTags.jsx',
  'components/doctor/ConsultationPanel.jsx',
  'components/doctor/PrescriptionBuilder.jsx',
  'components/doctor/NextPatientCard.jsx',
  'components/doctor/LabTestSuggestionPicker.jsx',
  'pages/DoctorTriageReportsPage.jsx',
  'components/doctor/DoctorTriageView.jsx',
  'components/EscalationQueue.jsx',
  'components/ReportReviewCard.jsx',
  'pages/NavigatorEscalationsPage.jsx',
  'pages/ScanQualityPage.jsx',
  'components/HeldReportNotice.jsx',
  'components/doctor/DoctorDocumentsSection.jsx',
  'components/doctor/SafetyStrip.jsx',
  'components/doctor/VisitsTab.jsx',
  'components/doctor/VitalsTab.jsx',
  'components/doctor/VitalsTrendChart.jsx',
  'components/doctor/OpenItemsList.jsx',
  'hooks/useDoctorPatientClinicData.js',
  'components/PrivacyConsentSection.jsx',
  'components/PushNotificationsSection.jsx',
  'components/InstallPrompt.jsx',
  'components/InstallAppSection.jsx',
  'components/QrCode.jsx',
  'pages/InstallPage.jsx',
  'components/doctor/SlideOverDrawer.jsx',
  'pages/BookAppointmentPage.js',
  'pages/PatientBookAppointmentPage.jsx',
  'components/chat/HumanChatWindow.jsx',
  'pages/PatientCareTeamPage.jsx',
  'pages/PatientMessagesInboxPage.jsx',
  'pages/TeamInboxPage.jsx',
  'pages/StaffConversationPage.jsx',
  'pages/SubscriberChatPage.jsx',
  // Patient portal — converged when the new-patient empty states were unified
  // onto .page-shell/.page-head/.empty-state. PatientAppointmentsPage is
  // deliberately NOT here yet: its status colour maps still carry ~10
  // pre-existing hex values that this change did not touch.
  'components/EmptyState.jsx',
  'components/Icon.jsx',
  'components/PageHead.jsx',
  'pages/PatientLabTestsPage.jsx',
  'pages/PatientHealthTimeline.jsx',
  'pages/PatientCarePlanPage.jsx',
  'pages/PatientVisitsPage.jsx',
  'pages/PatientVisitSummaryPage.jsx',
  'components/VisitReadyCard.jsx',
  'pages/PatientRecordsPage.jsx',
  // CTC camp screenings — new in Sep 2026, held to the strict rules from the
  // first commit rather than converged later.
  'utils/ctcScreening.js',
  'pages/CtcScreeningListPage.js',
  'pages/CtcScreeningFormPage.js',
  'pages/CtcScreeningDetailPage.js',
  'pages/ImportScreeningsPage.jsx',
  // Corporate onboarding — new in Oct 2026, held to the strict rules from the first commit.
  'pages/OrganizationsPage.jsx',
  'pages/OrganizationRosterPage.jsx',
  'pages/InvitePage.jsx',
  // Type-ahead chat pickers — converged when their dark-theme bug was fixed
  // (the patient picker's card was hardcoded #fff). NewConversationPicker is
  // NOT here yet: it was deliberately left out of that change.
  'components/chat/PatientSearchPicker.jsx',
  'components/chat/SubscriberSearchPicker.jsx',
  // Hex cleanup pass (Oct 2026) — user-facing screens/components converted to
  // tokens so they follow the light/dark theme. LabTestOrderDetailPage and the
  // lab-triage engine are NOT here: they import their own page-level .css.
  'pages/PreCallBriefingPage.js',
  'pages/WalletLedgerPage.js',
  'pages/PatientSettingsPage.jsx',
  'pages/PatientLabTestOrderDetailPage.jsx',
  'components/features/chat/WelcomeBubble.jsx',
  'components/features/chat/TriageReportCard.jsx',
  'components/chat/NewConversationPicker.jsx',
  'components/healthrecords/IdentityMismatchModal.jsx',
  'components/SymptomLogSection.jsx',
  'context/ToastContext.jsx',
  // Clinic queue / vitals intake — new in Oct 2026, strict from the first commit.
  'pages/ClinicQueuePage.jsx',
  'components/VitalsIntakeForm.jsx',
  'utils/clinicQueue.js',
  'utils/vitalsForm.js',
];

// The one stylesheet allowed to define tokens and the shared class library.
const CANONICAL_STYLESHEET = 'index.css';

const failures = [];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const allFiles = walk(SRC);

function rel(file) {
  return path.relative(SRC, file).split(path.sep).join('/');
}

function lines(file) {
  return fs.readFileSync(file, 'utf8').split('\n');
}

// Strip line comments so a rule name mentioned in prose isn't a violation.
function isComment(line) {
  const t = line.trim();
  return t.startsWith('//') || t.startsWith('*') || t.startsWith('/*');
}

// ── Rule 1 (repo-wide): no private token namespaces ────────────────────────
// A `--xx-` prefix that shadows the canonical tokens is how the last fork
// started. Tokens belong on :root in index.css.
const PRIVATE_NAMESPACES = [/--dp-/];

for (const file of allFiles) {
  if (!/\.(js|jsx|css)$/.test(file)) continue;
  lines(file).forEach((line, i) => {
    if (isComment(line)) return;
    for (const re of PRIVATE_NAMESPACES) {
      if (re.test(line)) {
        failures.push(
          `${rel(file)}:${i + 1}  private token namespace — define tokens on :root in ${CANONICAL_STYLESHEET}\n` +
          `    ${line.trim()}`
        );
      }
    }
  });
}

// ── Rule 2 (clean areas): no hardcoded hex, no inline font names ───────────
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const INLINE_FONT = /(Playfair Display|Fraunces|DM Sans|DM Mono)/;

// ── Rule 2a (repo-wide, since the Oct 2026 hex passes): no hardcoded hex ────
// Every file under src/ is held to the no-hex rule EXCEPT these, each of which
// needs a literal colour for a reason a CSS variable cannot serve:
//   index.css                 defines the tokens themselves
//   TriageReportModal.js      the clinical report is a fixed light "paper"
//   triageReportPrint.js      document with its own --rpt-* palette, mirrored by
//   patientReportPrint.js     (the patient's PDF: same reason — a standalone print
//                             window with a fixed paper palette, no :root tokens)
//   trajectoryPrintParts.js   the Trajectory chart/tiles shared by both PDFs above:
//                             HTML + SVG strings injected into that same print
//                             window, where :root tokens don't exist (and SVG
//                             stroke/fill attributes take literal colours)
//   triageUtils.js            the standalone print/PDF window (a separate
//                             document where :root tokens don't exist) — it must
//                             not flip with the app theme or it would stop
//                             matching the PDF
//   razorpay.js, labTestPayment.js, appointmentPayment.js
//                             Razorpay's checkout SDK takes a literal hex
//   LoginPage.js              WhatsApp's own brand green (third-party brand)
// Add to this list only with a reason; the default answer is a var(--token).
const HEX_EXCEPTIONS = new Set([
  'index.css',
  'components/healthrecords/TriageReportModal.js',
  'utils/triageReportPrint.js',
  'utils/patientReportPrint.js',
  'utils/trajectoryPrintParts.js',
  'utils/triageUtils.js',
  'services/razorpay.js',
  'utils/labTestPayment.js',
  'utils/appointmentPayment.js',
  'pages/LoginPage.js',
]);

for (const file of allFiles) {
  if (!/\.(js|jsx|css)$/.test(file)) continue;
  const r = rel(file);
  if (HEX_EXCEPTIONS.has(r) || CLEAN_GLOBS.includes(r)) continue; // CLEAN_GLOBS reports below
  lines(file).forEach((line, i) => {
    if (isComment(line)) return;
    if (HEX.test(line)) {
      failures.push(`${r}:${i + 1}  hardcoded hex — use a var(--token)\n    ${line.trim()}`);
    }
  });
}

for (const target of CLEAN_GLOBS) {
  const file = path.join(SRC, target);
  if (!fs.existsSync(file)) {
    failures.push(`${target}  listed in CLEAN_GLOBS but does not exist — update the list`);
    continue;
  }
  lines(file).forEach((line, i) => {
    if (isComment(line)) return;
    if (HEX.test(line)) {
      failures.push(
        `${target}:${i + 1}  hardcoded hex — use a var(--token)\n    ${line.trim()}`
      );
    }
    if (INLINE_FONT.test(line)) {
      failures.push(
        `${target}:${i + 1}  inline font name — use var(--font-body) / var(--font-display)\n    ${line.trim()}`
      );
    }
  });
}

// ── Rule 3 (clean areas): no page-level stylesheet imports ────────────────
for (const target of CLEAN_GLOBS) {
  const file = path.join(SRC, target);
  if (!fs.existsSync(file)) continue;
  lines(file).forEach((line, i) => {
    const m = line.match(/import\s+['"](.+\.css)['"]/);
    if (m && !m[1].endsWith(CANONICAL_STYLESHEET)) {
      failures.push(
        `${target}:${i + 1}  imports a private stylesheet (${m[1]}) — put shared styles in ${CANONICAL_STYLESHEET}\n` +
        `    ${line.trim()}`
      );
    }
  });
}

if (failures.length > 0) {
  console.error('\n✖ Design system check failed\n');
  console.error(failures.map(f => `  ${f}`).join('\n\n'));
  console.error(
    `\n${failures.length} violation(s). See PREVIU_DESIGN_TOKENS.md.\n` +
    'One global stylesheet (src/index.css): tokens on :root plus the shared\n' +
    'class library. No per-portal stylesheets, no private token namespaces,\n' +
    'no hardcoded hex, no inline font names.\n'
  );
  process.exit(1);
}

console.log(
  `✔ Design system check passed — ${CLEAN_GLOBS.length} converged file(s) clean, ` +
  'no private token namespaces repo-wide.'
);
