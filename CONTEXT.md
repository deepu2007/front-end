# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 18 November 2026 — **Backend: the in-house deterministic model is the risk of record; Claude no longer scores.** Claude still extracts markers and writes the explanation text and Layers 11-18, but every risk level, score and state, and the consensus, come from the deterministic verdict. A report it cannot score is held and shown unscored (consensus `UNKNOWN`, no score), never defaulted. Frontend code only had stale comments (updated). **Also fixed:** `src/utils/patientReportPrint.js` no longer prints the staff "Model selection" line ("Claude only", "Both models · escalates via Claude"), which came from the stored `activeModels`/`escalationModel` (configuration, not the scorer that ran) and could be wrong; `useAutoTriage.js` no longer computes a client-side `consensusScore`. The staff Clinical summary now has one "Risk score" card instead of two identical ones, the "Consensus risk" labels read "Risk", and a triage with no score prints "—" instead of "0/100". See the backend `CONTEXT.md`, "Risk of record".
>
> Last updated (previous): 22 August 2026 — **Frontend PRs #53-#57. The lab-order flow, from "which pincode did we actually send?" to "where is my sample being collected?"** All four changes are small; the bugs behind them were not. **(1) The order sent the wrong pincode** (PR #54, `toolRouter.js`) — `create_order` sent the **saved address's** pincode rather than the one the patient had just searched slots for. A patient asking for `333333` got an order for `560078`, and because Thyrocare has slots for the first and not the second, **the failure surfaced as a Thyrocare error rather than as our bug** — which is why it took DevTools payloads to see. The searched pincode is now what travels with the order. Backend added a matching guard (backend #71), on the standing principle that Java owns what the LLM cannot be trusted to hold across turns; the frontend fix is the one that made the correct value available in the first place. **(2) The assistant had no way to save a new address** (PR #55, `toolRouter.js`) — `add_address` was not an action in the `update_profile` handler, so when the assistant was told to collect an address for an unfamiliar pincode it collected one and then had nowhere to put it. Added as a real action alongside the backend enum change (backend #72). **(3) Patients could not see or manage their collection addresses at all** (PR #56, `PatientSettingsPage.jsx`) — no screen in the app listed them, so a patient could not check what we would send Thyrocare, let alone fix it. New "📍 Collection Addresses" section: list, add, edit, make-default, with 6-digit pincode validation and the pincode rendered bold on its own line, because the pincode is the field that decides whether the order is even bookable. **Delete was deliberately left out** — a saved address is referenced by past orders (`collection_address_id`), and deleting one would rewrite what those orders appear to say; the backend snapshot (V87) exists precisely so history stops depending on the mutable row, but until every order carries a snapshot, delete is the wrong affordance to add. **(4) The order detail page showed no address** (PR #57, `PatientLabTestOrderDetailPage.jsx`) — the Appointment card now renders `order.collectionAddress` with the pincode bold, **plus a note when `fromOrderSnapshot === false`**, because orders placed before V87 have no snapshot and the backend is inferring the address from a saved-address FK that may not be the one actually sent. That distinction is shown rather than smoothed over: presenting an inferred address as fact on a page about where someone's blood will be drawn is worse than admitting we only have a best guess. When no address is recorded at all, it says so explicitly instead of rendering an empty card. **Correction worth recording:** my first pass on the pincode fix (backend #72's tool description) covered only the case where *no* saved address matches — so a patient naming a pincode they already had an address for would still have been asked to retype it. The other two cases (exactly one match → show it back and confirm; several → list and ask which) only got written because Deepu asked what the assistant would actually *display*. **Conventions unchanged and re-confirmed:** `CI=true npm run build` with **zero warnings**, `npm run check:design` passing, `build/` deleted afterwards. `PatientSettingsPage.jsx` and `PatientLabTestOrderDetailPage.jsx` are both still **outside** `check:design`'s `CLEAN_GLOBS`, so their pre-existing hardcoded hex values are tolerated — new markup in them followed the shared `.card`/`.btn`/`.form-*` classes anyway, but converging those two files remains separate work and was not folded into these PRs.
>
> Last updated (previous): 19 August 2026 — **Frontend PRs #42-#52. Six threads, and two of them were about believing the evidence rather than the code.** **(1) A "blank screen" chased for a while turned out to be a stale bundle, not a bug** — the deployed JS was an older build than `main`. Fixed the diagnosis first, not the symptom: `vercel.json`'s build command now embeds `REACT_APP_BUILD_SHA` and `REACT_APP_BUILD_TIME`, surfaced by `ErrorBoundary` so the running commit is visible in production (PRs #42, #44). **Two Vercel facts worth keeping: variables in `vercel.json`'s `env` block are NOT interpolated** — `"REACT_APP_BUILD_SHA": "$VERCEL_GIT_COMMIT_SHA"` ships the literal string — so it has to go in `buildCommand`. And **`VERCEL_GIT_COMMIT_TIMESTAMP` does not exist**; use `date -u` in the build command. Once the stamp was live it proved the bundle matched `main`, so the remaining blank screen was a genuine render error — `ErrorBoundary` gained a `root` prop, shows the error detail in production (not just dev), and offers a "Reload page" button, because a white screen with nothing on it is unactionable for a patient and undiagnosable for us. **(2) The doctor dashboard was showing invented statistics** (PR #46) — hardcoded deltas like "+12% from last month" rendered for a brand-new doctor with no history to compare against. Replaced with factual captions describing what each number actually counts ("assigned to you", "triaged critical", "open items, all your patients"). A percentage nobody computed is worse than no percentage. **(3) `GET /api/navigators/me` replaced a `list()` fallback, and closed a real authorization gap** (PRs #45, #48) — both `ProfilePage` and the forced password-change gate resolved "which navigator row am I?" by fetching **every staff member in the system** and searching for themselves, because the JWT subject is the *email* for navigator accounts, not a UUID. That was the only reason `GET /api/navigators` had to stay readable by non-admins — meaning any staff member could enumerate every colleague's email and phone. New `src/utils/currentNavigator.js` (`fetchCurrentNavigator`, `resolveNavigatorId`) uses `/me`; the list endpoint is now admin-only. The fallback was kept for one release so the frontend could deploy ahead of the API, then removed in #48 — once both are live it can only 403 for a non-admin, turning one clear failure into a second doomed request and a vaguer message. **(4) Patients with no password had no way to understand why login failed** (PRs #49, #52) — a self-registered patient has **no password at all** (`RegisterPage` collects no password field) and signs in by WhatsApp OTP, but the Password tab was shown to everyone and just said "Incorrect phone or password". The login-page hint is shown **unconditionally** and deliberately so: making it conditional on whether the account has a password would turn the login page into an **account-enumeration oracle**. The Settings page instead reads `GET /api/patient-auth/me` (authenticated, so no enumeration risk) and adapts — "Set a Password" with the reason named, vs "Password" for a change — falling back to neutral wording if the request fails. **Correction worth recording: I initially reported that these patients had "no route to set a password". They always did** — `/patient/settings` is routed in `App.js` and listed in the patient nav under Account, and `change-password` asks for no current password. The gap was only that the page could not tell which case it was in. **(5) The abandoned "book from WhatsApp" flow removed** (PR #51) — `WelcomePage` (`/welcome?token=`) and `SlotPicker` (`/book?token=`) deleted with their routes. Every backend endpoint they depended on is retired, and `session_tokens` had 0 rows in production, so **that path was never once walked end to end by a real patient**. Both files also hardcoded the Railway production origin with raw `fetch()` instead of going through `services/api.js`, so they pointed at production from *every* environment including staging. `WelcomePage` went too although it was not named: it is the same flow's landing page, unreachable (nothing mints its token), and its primary CTA navigated to `/book`. The `.slot-grid` CSS stayed — `BookAppointmentPage` and `PatientBookAppointmentPage` both still use it. Patients book through `/patient/appointments/book`, unaffected. **(6) `authAPI.register` wrapper dropped** (PR #50) — it called `POST /api/auth/register`, which was deleted backend-side for minting anonymous ADMIN accounts. No component referenced it. **Conventions confirmed this session:** `CI=true npm run build` must compile with **zero warnings** before committing, `npm run check:design` must pass (17 converged files), and `build/` gets deleted afterwards — it is not committed. `PatientSettingsPage` is **not** in `check:design`'s `CLEAN_GLOBS`, so its pre-existing hardcoded hex values are tolerated; converging that page is separate work and should not be folded into an unrelated PR.
>
> **🔭 Carried into Sprint 18 — two frontend items, both blocking Constitution §III Spec 04 from doing anything.** The backend shipped the Feasibility Scoring Engine (PR #69, V86) with **no UI to feed it and no UI to show it**, so it is currently inert: every patient falls back to the default intervention cap and nothing has changed behaviourally.
> **(a) Navigator feasibility intake panel** — 14 checkboxes on the navigator patient-detail page, `PUT /api/patients/{patientId}/feasibility`. **12 of the 14 barriers have no data source anywhere in the system** — no social fields on `patients`, no health-profile entity, and the 20-question symptom questionnaire is purely clinical with not one question about money, shifts, caregiving or household. Spec 04 wants this at **every navigator call**, and mandates the direct question *"Is the cost of any part of this plan a barrier?"* whenever no income band is recorded — the API returns `financialQuestionOutstanding` as that trigger. ⚠ **Submit the FULL barrier set, not a delta**: `PUT` replaces the stored set wholesale on purpose, because a re-assessment has to be able to CLEAR a barrier that no longer applies. A merge would make every barrier permanent once flagged.
> **(b) Display the feasibility score** — verified 19 Aug 2026: **zero references to "feasibility" anywhere in `src/`**. Needs tier, score and `maxConcurrentInterventions` on the navigator/doctor patient view, plus `rawScore` and `burnoutCapApplied` so a score of 20 for a patient with one barrier reads as the emotional-burnout hard cap rather than a bug. Also `accessTier` — and note those `T1`/`T2`/`T3` labels are the Spec 04 **access** tiers, unrelated to the `T1`/`T2`/`T3` lab **panel** codes. ⚠ **STAFF PORTALS ONLY — never the patient portal.** The barriers are a navigator's observations about someone's life (emotional burnout, family resistance, prior adherence failures, low health literacy, lives alone). A patient reading that back about themselves would be harmful, and none of it is information they gave us to return. The backend endpoint requires a staff role and will 403 a patient token; do not build a patient-facing view of it.

> Last updated (previous): 11 August 2026 — Invoice UI + login fixes (PRs #20-21), then the "correction reports" feature line across all three portals (PRs #22-26), plus a hero-card badge closing out that line's discoverability gap. **(1) Invoice UI + login fixes.** `PatientAppointmentsPage`/`PatientLabTestOrderDetailPage`/`PatientSubscriptionPage`/`SubscriberPlanPage` each gained a "Download Invoice"/"⬇ Invoice" button wired to the new backend endpoints (backend PR #10) — same pattern `HealthRecordsTab.js`'s `handleDownload` already established: backend returns a pre-signed `{ downloadUrl }`, frontend does `window.open(url, '_blank', 'noopener')` with a pop-up-blocked check, no PDF bytes ever pass through this frontend's own network layer. `LoginPage.js`: renamed "Sign in with Hospital SSO" → "Sign in with Previu SSO" (it's a Google OAuth button restricted to `@previu.health` accounts, not an actual hospital SAML integration — the label now matches what it is), and added a "Subscriber login →" footer link next to the existing "Customer login →" one — previously the subscriber portal had no discoverable entry point anywhere in the app. Also: `PatientLabTestOrderDetailPage.jsx` dropped its Plan ID/Code fields (internal identifiers with no value to the patient — Plan ID duplicated the plan name shown right above it, Code was an internal reference never meant for display). **(2) Correction reports — the frontend side of the marker-ledger/effective-panel work** (see backend CONTEXT.md for the full backend architecture — `EffectivePanelAssembler`, `MarkerValidityWindow`, the retest-recommendation logic). New `EffectivePanelTab.jsx` (+ `markerStatus.js` for badge-class mapping) renders `GET /api/patients/{patientId}/effective-panel` as three sections — Fresh / Stale ("on file, but aged out" — shown, never hidden) / Never Tested — plus a "🔁 Recommended Retests" card once the backend started returning that field. Mounted in **three separate places, added one portal at a time**: the navigator portal as a new top-level "Current Markers" tab on `PatientDetailPage.js` (PR #22); the doctor portal as an 8th sub-tab on `DoctorTriageView.jsx`, reusing the exact same component with zero portal-specific code (PR #23); the patient portal as its own dedicated page, `PatientCurrentMarkersPage.jsx` at `/patient/markers`, reached via a "View all →" link from `PatientHealthTimeline.jsx` ("My Health Story") rather than a new sidebar item — same "dedicated page, not a nav slot" pattern `PatientPreviuAgePage`/My Biological Age already uses, since the sidebar was deliberately trimmed in an earlier IA cleanup (PR #25). The recommendations card itself was a separate follow-up (PR #24) once the backend field existed — deliberately narrower than Stale+NeverTested combined, since the backend already excludes acute markers and anything without a clinically-reviewed retest window. **(3) `PatientTriageResultPage.jsx` now reads `reportScope`/`riskFloorApplied`** (both already returned by `GET /triage-history`, previously rendered nowhere) — a banner reads "This was a follow-up test, not a full panel" with the marker count and a link to `/patient/markers` when `reportScope === 'FOLLOW_UP'`, plus a separate note when `riskFloorApplied` explaining the shown risk level reflects a carried-over reading, not something this report alone showed (PR #25). Before this, a 2-marker follow-up could read as "Most of your markers are within normal limits" with zero indication of how little was actually measured. **(4) Hero-card "N retests recommended" badge** (PR #26, `PatientDetailPage.js` + `DoctorPatientDetailPage.jsx`) — closes the same discoverability gap for navigators/doctors that (3) closed for patients: both pages now fetch the effective-panel independently on load (same "fetch on its own, a failure here is just no badge, never a page error" pattern `EffectivePanelTab` itself uses) and show a badge on the hero card when `recommendations.length > 0`, so staff no longer have to click into the Current Markers tab just to find out if there's anything to act on.
> Last updated (previous): 28 July 2026 — Navigator wallet UI built end-to-end (booking, cancellation, refunds, a unified transaction ledger), with two rounds of direct UX feedback acted on the same session. **(1) Navigator wallet-only booking** — `BookAppointmentPage.js`/`LabTestFormPage.js` gained a live wallet-balance display and an insufficient-balance guard. **Iterated once on placement, based on direct feedback after the first version shipped**: the balance/warning first lived only in scrollable page content, while the submit button sat in an always-visible sticky footer — a navigator could click "Charge" without ever scrolling far enough to see why it would fail. Fixed with three layers, not one: the button itself now disables and relabels ("Insufficient Wallet Balance") when the balance is known to be short; the warning also appears in the always-visible sticky Order Summary sidebar; and a red line sits directly beside the button in the footer. Centralized the balance fetch into the shared booking hook rather than three separately-fetched copies that could drift out of sync with each other. **(2) `LabTestOrderDetailPage.js` gained a real "Cancel order" button and a "Request refund" form** — the former triggers a genuine Thyrocare cancellation (see backend CONTEXT.md for the multi-round debugging this took) plus an automatic full wallet refund; the latter is a manual, navigator-entered amount for partial refunds, simplified mid-session to a single amount field once the backend dropped its old wallet-vs-Razorpay branching (all refunds go to wallet now, per Deepu's 28 Jul policy decision). **Iterated on the reason-collection UI**: first shipped as `window.prompt()` (functional but visually jarring, native browser dialog), replaced with a proper styled in-app modal — autofocus input, Enter-to-submit, styled Cancel/Confirm buttons — per direct feedback the same session. **(3) Order-tracking timeline fixed after direct feedback that a cancelled order still showed "ORDER PLACED" as the current step, indefinitely.** Root cause: Thyrocare's own tracking array has no concept of "cancelled" at all — `is_current_status` reflects only THEIR pipeline, which simply never updates again once an order is cancelled on our side. Fix inserts a real CANCELLED node directly into the rendered timeline, immediately after whichever step Thyrocare actually reached, rather than a separate banner floating above a row of stale grey circles — the timeline now reads as one continuous story ("reached ASSIGNED, then cancelled") instead of two disconnected pieces of information. **(4) Unified "Transaction History" — same name, same backend endpoint, both patient and navigator sides**, deliberately not two different screens that could disagree with each other. `PatientWalletPage.jsx`'s "Recent activity" renamed to match; updated for the new `WALLET_`-prefixed transaction types plus two new synthetic types (`RAZORPAY_LAB_ORDER`/`RAZORPAY_APPOINTMENT`, representing a gateway-only payment that never touched the wallet at all); added Load More pagination since the merged dataset can now genuinely be longer than one page. **New `WalletLedgerPage.js`** (navigator-facing, reached via a new button on `PatientDetailPage.js`'s existing header-action row) — same data, richer layer: reference links straight to the underlying order/appointment, a gateway column for cross-checking against Razorpay directly, a type filter, and a client-side reconciliation badge (ledger sum vs. stored balance) — deliberately gated to only show once the full history is loaded, rather than risk a misleading "mismatch" on a partial page. **(5) Table styling tightened on `WalletLedgerPage.js`** per direct feedback ("sharper... borders") — darker outer border, a real header separator, and vertical column dividers added throughout, not just a barely-visible row separator. **(6) `api.js` additions**: `labTestAPI.cancelOrder(orderId, reason)`, `appointmentAPI.navigatorBook`, `labTestAPI.navigatorBookOrder`, `walletAPI.getNavigatorConfig`/`navigatorDebit`/`getTransactions` (now unified).
> Last updated (previous): 25 July 2026 — Two real mobile layout bugs found and fixed, both confirmed against actual device behavior rather than assumed from desktop testing. **(1) Triage report modal header hidden behind the iOS status bar** — `TriageReportModal.js`'s `.rpt-overlay` was rendering at `inset:0` with no allowance for the notch/status-bar area; fixed with `padding-top`/`padding-bottom: env(safe-area-inset-*)`, which only resolves to a non-zero value once `viewport-fit=cover` is also present in `public/index.html`'s viewport meta tag — added both together, since one without the other is a no-op. **(2) Two separate mobile bugs, one root cause each, found together**: the app header disappeared after scrolling on mobile Safari, and trend rows on `PatientHealthTimeline.jsx` wrapped mid-phrase. First traced to `100vh` on `.app-shell`/`.main-content` — mobile Safari's dynamic address bar means `100vh` is fixed at the browser's *largest* possible viewport, so once the address bar hides on scroll the actual visible area shrinks below what `100vh` reserved, pushing the header off-screen; fixed with `100dvh`. Second traced to flex items on the timeline rows lacking `flexShrink:0`/`whiteSpace:nowrap`, letting the browser wrap a value like "+4.3 vs actual" across two lines mid-number; fixed by constraining those specific spans.
> Last updated (previous): 20 July 2026 — A brand-new feature end-to-end (three-way human chat), five separate rounds of real mobile bugs found via actual screen recordings/screenshots (not assumed), and a full doctor triage-view redesign. **(1) Chat built from scratch: Patient↔Doctor, Patient↔Navigator, Navigator↔Doctor.** `chatMessagingAPI.js` (REST + a fetch()-based SSE subscriber, since native `EventSource` can\'t carry the JWT `Authorization` header — reuses the exact pattern `chatService.js` already proved out for the AI chat stream), `useHumanChat.js`, `HumanChatWindow.jsx` (shared bubble UI across all three pairs). Three inbox pages — `PatientCareTeamPage.jsx`, `TeamInboxPage.jsx` (Nav↔Doctor), `PatientMessagesInboxPage.jsx` (the "did a patient message me" surface staff were missing entirely) — plus `StaffConversationPage.jsx` for a specific per-patient thread. `NewConversationPicker.jsx` (flat list — doctors/navigators, small bounded sets) and `PatientSearchPicker.jsx` (debounced type-ahead against the *already-existing* `/api/patients/search` endpoint — a navigator\'s patient set is unrestricted and can run into the hundreds per the hiring-ratio docs, so a flat list doesn\'t scale the way it does for the other pairings). **(2) Real bugs found via actual reproduction, not guessed:** patient-search picker crashed the *entire page* on every search (not just "junk" input as first reported) — `PatientDTO.ListResponse`\'s field is `patients`, not `content` (copied from a different pagination convention); fixed the field name and added an `Array.isArray()` guard so a future shape mismatch degrades instead of crashing again. Mobile "auto-select most recent conversation" was silently fighting the mobile back button — the effect re-fired every time `activeId` became `null`, including when Back explicitly cleared it; fixed with a `useRef` guard so it only fires once, on initial load. **(3) Five rounds of real mobile bugs, each confirmed via an actual screenshot or screen recording before fixing:** (a) message bubbles cut off at the viewport edge + composer requiring a manual scroll to reach — missing `minHeight:0`/`minWidth:0` on flex children with `flex:1`/`overflow:auto`, a specific well-known flexbox trap (a flex item\'s default `min-height`/`min-width: auto` refuses to shrink below its own content), applied to `HumanChatWindow.jsx`, then found to also affect the pre-existing AI-assistant `ChatWindow.jsx`/`MessageBubble.jsx` (fixed there too, plus `100vh`→`100dvh` everywhere for mobile Safari\'s dynamic address bar); (b) `WelcomeBubble.jsx`\'s `StatWidget` cards rendering oversized/overlapping on mobile — `flex:\'1 1 0\'` was written for row-mode (equal width split) but never reset when the mobile breakpoint switches to `flex-direction:column`, so it divided available *height* equally instead of sizing to content; same exact bug then found and fixed in `ChatWindow.jsx`\'s `QuickActions` buttons after they went from "overflowing" to "oversized" following an unrelated breakpoint fix — confirmed via a full-repo grep that these were the only two instances of the pattern anywhere in the codebase; (c) the quick-actions column-stacking breakpoint was `max-width:360px`, a width no real phone has (iPhones/most Android are 375-430px) — raised to 480px; (d) SSE connection drops (network blips, or Railway\'s proxy idle-disconnecting a long-lived connection) showed a permanent "Failed to fetch" error with no retry — `useHumanChat.js` now reconnects with backoff (2s/4s/capped 15s), staying silent for the first few attempts since sending/receiving still worked the whole time via plain REST, only showing a softer "Live updates paused" message after 3 failed attempts in a row; (e) added Page Visibility handling on top of that same mechanism — SSE closes while the tab is backgrounded (battery/radio cost on the user\'s device, not a server-side concern) and reconnects + re-fetches history (catching up on anything missed) when it becomes visible again. **(4) Doctor triage view redesigned from accordions to tabs**, reusing the navigator\'s `TriageReportModal.js` tab components directly (`OverviewTab` etc. — imported but never actually wired in before this). Made the navigator\'s own `.rpt-tabs` mobile-friendly too in the process (horizontal scroll + snap, shared via `injectCss()` — the navigator\'s modal had the identical latent mobile risk, just never surfaced). Found and fixed a genuine duplicate: `OverviewTab` already renders its own Acute Alert banner, and the doctor view *also* showed one persistently above the tabs — added an optional `hideAcuteAlert` prop (defaults `false`, so the navigator\'s usage is untouched) rather than removing either copy outright. **Iterated twice on Documents/Notes placement, both times based on direct UX feedback, not assumption:** first added as tabs #8/#9, then — since they\'re reference material about the *patient*, not interpretations of *this specific triage result* — pulled into icon buttons opening a new reusable `SlideOverDrawer.jsx`, first living in the tab bar itself, then moved again to the patient hero card next to the existing Chat button (state lifted from `DoctorTriageView.jsx` up to `DoctorPatientDetailPage.jsx`, `DoctorNotesTab` exported as a named export for reuse there). Also removed a leftover standalone Documents section from before this whole redesign — would have become a third place Documents showed up. **(5) UX review of the AI Assistant conducted via an actual screen recording** (extracted and reviewed 47 frames, not description-based) — found the response to a first "Hi" ends with a literal `---` and a boilerplate disclaimer tacked on after a direct question, read as three unrelated messages glued together. Removed a static "empty-state hint" line per direct request; the actual disclaimer-in-every-first-message instruction lived in the backend prompt (see backend CONTEXT.md) and has since been removed there entirely, pending Rakesh sign-off.
> Last updated (previous): 17 July 2026 — Two patient-facing gaps closed (full report view, chat upload), two "My Documents" pages built, and two real pre-existing production bugs found while testing all of it. **(1) `PatientTriageResultPage.jsx`** gets "View full clinical report" (reuses `TriageReportModal.js` in a new `readOnly` prop mode — hides the WhatsApp Draft button, since that's a navigator-to-patient outreach tool that makes no sense for a patient to trigger on themselves; makes action-plan checkboxes non-interactive, since checking off items wasn't part of what was asked) and "Download original report" (existing presigned-URL download endpoint, just never wired to a patient page). ⚠ Backend `TriageResultController` had zero IDOR guard until this session — see backend CONTEXT.md; this page was the reason it got checked. **(2) Chat-based upload** — new 📎 attach button in `ChatWindow.jsx`; `useChat.js` gets a two-step `stageUpload()`/`confirmUploadType()` flow: attach → a `document_type_picker` widget (chips: 🩸 Blood Test / 💊 Prescription / 🧾 Medical Bill / 🫁 X-Ray / 📄 Other, rendered in `MessageBubble.jsx`) → upload fires with the patient's chosen type, reusing the exact same `useAutoTriage` pipeline the dedicated upload page uses (extraction → Claude → RF → save). A live `upload_status` widget mirrors `TRIAGE_STAGES`. On completion, reuses the *existing* `triage_report_card` widget `download_triage_report` already renders — no new UI for the result itself. Acknowledgement turn uses a fresh `buildTriageContext()` override (the freshly-completed result, not the stale page-load context) so Claude's reply reflects what just happened, not a placeholder — see backend CONTEXT.md for the system-prompt bugs this surfaced. **Iterated once on tagging**: first pass inferred `recordType` from file format alone (PDF→BLOOD_TEST, else→OTHER), silently mistagging non-PDF uploads; replaced with the explicit type-picker above once the mistagging was pointed out. **(3) Fixed a real drift bug found while adding `MEDICAL_BILL`**: `PatientUploadPage.jsx` and `HealthRecordsTab.js` each kept their own copy of the record-type list, and had already diverged — the upload page was missing `VACCINATION`. Extracted both into one `src/constants/recordTypes.js` (also exports `RECORD_TYPES_QUICK`, the 5-item subset used by the chat picker above). **(4) New `PatientRecordsPage.jsx`** at `/patient/records` ("My Documents" in the sidebar, between "My Health Story" and "My Appointments") — found while testing (2) that there was nowhere for a patient to see what they'd already uploaded; the standalone `/records` route was a literal `<Placeholder>` stub. Type-filtered list, download per row, "View report" link wherever `HealthRecordDTO.Response.latestTriage.id` is present (already returned by the existing list endpoint). **(5) New `DoctorDocumentsSection.jsx`** — same gap confirmed on the doctor side: `DoctorPatientDetailPage.jsx` only ever showed the AI triage report, no way to see raw uploaded files. Read-only by design (unlike the navigator's `HealthRecordsTab.js`, which has edit/delete — deliberately not reused here for that reason); wrapped in its own `ErrorBoundary`, matching the existing pattern already used for `DoctorTriageView`. ⚠ Direct feedback after testing: the doctor patient-detail page's overall layout now "looks a little clumsy" with Documents appended below the full report/action-plan/accordions — flagged for a real design pass, not fixed this session. **(6) Two separate real bugs found via actual browser console traces while testing (5), neither caused by this session's own edits**: (a) `DoctorTriageView.jsx` had a genuine pre-existing React Rules-of-Hooks violation — `useCallback`/`useState` declared AFTER a conditional `if (!report) return`, which only crashes once triage data finishes loading asynchronously (first render: fewer hooks fire; later render: more hooks fire; React throws on the mismatch) — this is exactly what the "Triage report could not be displayed" `ErrorBoundary` fallback had been silently catching, for any doctor viewing any patient. Fixed by moving both hooks above the early return, recomputing what `handleDownload` needs from raw props at click time instead of closing over consts that used to be declared after the guard. (b) Separate bug, found via the console trace after (a)'s fix didn't fully resolve it: `TriageReportModal.js`'s `ActionPlanTab` had an unguarded `a.tags.map(...)` — crashed on any action-plan item predating the `tags` field (older patients only; this session's own fresh test uploads always had it). Fixed with `(a.tags || []).map(...)`.
> Last updated (previous): 16 July 2026 — Payment gating built for lab tests and doctor appointments across both chat and self-service flows, plus a deploy-staleness follow-up. **(1) Investigated before building anything**: challenged on why new backend payment code was needed when Anush had already integrated Razorpay — found `src/services/razorpay.js`'s `openRazorpayCheckout()` had zero actual call sites anywhere in the frontend (confirmed by fetching and grepping all ~100 frontend files directly, since GitHub's code-search API turned out to be unreliable for this private repo — returned 0 hits even for a term confirmed to exist). Also found Anush's *other* existing payment flow (`useLabTestBooking.js`'s `handleProceedToPayment`, in the navigator-facing `BookingStepper.jsx`) uses order-less Razorpay Checkout with **no server-side signature verification** — a real, deliberate security tradeoff, not something to silently replicate. Built the more rigorous verify-before-trust pattern instead, after discussing the tradeoff explicitly. **(2) Lab-test payment card** — new `LabTestPaymentCard.jsx` + `src/utils/labTestPayment.js` (orchestrates: create gateway order → `openRazorpayCheckout()`, reused as-is, zero changes → verify + create). Wired into both the chat flow (`toolRouter.js`'s `create_order` now returns a card result instead of calling Thyrocare directly, same "defer the real action to a click" pattern as `download_triage_report`) and `PatientOrderLabTestPage.jsx`'s `placeOrder()`. Two real bugs found via actual chat testing: the card showed a raw Thyrocare SKU name ("AAROGYAM 1.2") instead of the Previu name — traced to `toolRouter.js` trusting whatever name Claude's tool call carried, which can be un-branded depending on which earlier tool result it came from; fixed by resolving properly via `panel-pricing`, matching on `skuId`. Also found (and fixed in all four instances, not just the one reported) a "tap the card above" wording bug — both payment-card tools always render below Claude's text, never above. **(3) Appointment payment card** — new `AppointmentPaymentCard.jsx` + `src/utils/appointmentPayment.js`, deliberately a **separate file** from `labTestPayment.js` rather than one generalised "pay for any resource" function — the two payload shapes (`CreateOrderRequest` vs `AppointmentDTO.CreateRequest`) are different enough that forcing them through one function would need type-branching logic inside it; two small obvious files were judged clearer. Wired into `toolRouter.js`'s `create_appointment` (fetches patient + doctor info for card display, since — unlike lab orders — the create_appointment tool input doesn't carry contact/name details) and `PatientBookAppointmentPage.jsx`. Confirmed `BookAppointmentPage.js` (note: `.js`, not `.jsx` — a real 404 the first time due to the extension mismatch) is the separate navigator-facing booking page and correctly left untouched — not payment-gated by design. **(4) Deploy-staleness follow-up** — after a same-tab-stayed-open incident (SPA client-side routing means a tab that loaded once before a new deploy never re-fetches `index.html`, so the earlier `buildInfo.js`/cache-header fix couldn't help an already-open tab), added `src/utils/versionCheck.js`: polls `/asset-manifest.json` (a CRA build artifact that always lists the current bundle filename) on a 5-min interval AND on tab focus — the focus check is the one that actually matters, since "switching back to a tab left open" is the realistic failure mode. Dispatches a `previu:update-available` CustomEvent on mismatch, reusing the exact same convention already established for `previu:session-expired` rather than inventing a new one. `ToastContext.jsx` extended with a `persistent` option (skips the normal 4-6s auto-dismiss) and an `action` button, rather than building a separate banner component. Deliberately does NOT auto-reload — only ever notifies; forcing a reload mid-task would be worse than the staleness itself. `vercel.json` also got `/asset-manifest.json` added to the no-cache header list, since the poll itself would be pointless against a stale manifest. **(5) Real lesson from a multi-round deploy-mixup investigation**: a payment-flow file's changes appeared to be missing from production despite a "9 files changed" commit summary claiming otherwise — chased cache/CDN/propagation theories for several rounds before going back to the actual source of truth (`git show <sha> -- <file>`), which showed the file's changes genuinely weren't in that commit at all. "N files changed" in a commit summary is not proof every *intended* file was actually staged — worth checking directly rather than assuming, especially for money-handling changes.
> Last updated (previous): 15 July 2026 — Major session: a new patient-chat capability built and iterated three times based on real evidence, plus a chain of lab-test panel-name/order-creation bugs found across two separate ordering flows. **(1) `download_triage_report` chat capability** — patients can ask to download their triage report from chat. Architecture constraint discovered before writing any code: there's no server-generated PDF anywhere in this system — "Download PDF" has always meant building an HTML string, opening a blank window, and calling the browser's native `window.print()`. New `src/utils/triageReportPrint.js` copies the report-building logic verbatim from `TriageReportModal.js` (not refactored out of it, to avoid risking the already-working modal) plus a new `downloadTriageReportPdf(patient, triageResult, triageHistory)` export. **Iterated twice on UX**: v1 had `toolRouter.js` auto-open the print window as a side effect of the tool call; changed to a clickable card (`TriageReportCard.jsx`, new) after re-thinking the UX — `handleDownloadTriageReport` now returns `{type: 'triage_report_card', ...}` instead of calling the print function directly; `useChat.js`/`MessageBubble.jsx` render it (same "tool result → inline widget" pattern as `MarkerTrendWidget`); the actual download only fires on click. Two real bugs found during rollout: Claude initially said "I can't download files" — root cause was backend (`TOOL_INTENT_KEYWORDS` gate, see backend CONTEXT.md), not frontend; separately, Claude's response text kept describing the OLD auto-open behavior ("has been opened... pop-up blocked") after the UX changed — the tool's description on the backend simply hadn't been updated to match, now fixed there. **(2) Lab-test panel-name bug — two separate ordering flows, only one fixed at first.** `useLabTestBooking.js`'s `fetchCatalog()` was switched from `labTestAPI.catalogList()` (raw Thyrocare SKU names/pricing) to `labTestAPI.panelPricing()` (Previu-branded T1/T2 panels) — but this hook turns out to belong to a different, more complex flow (`BookingStepper.jsx`), not the actual patient self-service "Order a Lab Test" page. Confirmed via the user's own Network tab evidence (`GET /labtest/catalog/list` still firing, not `POST /labtest/panel-pricing`) that `PatientOrderLabTestPage.jsx` is a separate, self-contained component that never used the hook — applied the identical `panelPricing()` fix there directly. **Same adapter bug made in BOTH files**: `${p.code} — ${p.name}` produced a visible "T2 — T2 — Standard Panel" duplication, because `PanelDefinitionService`'s registry already stores the name pre-fixed ("T2 — Standard Panel") — fixed both to use `p.name` directly. **Two more real bugs surfaced by actually placing test orders**: Thyrocare's `contactNumber` format requirement (`+YY-XXXXXXXXXX`) wasn't met — `patient.phone` was sent raw with no country code; added `toThyrocareContactNumber()` (India-only, hardcoded `+91`). `refOrderNo` exceeded Thyrocare's 25-char limit by 1 (`"PRV-" + 8-char id + "-" + Date.now()`'s full 13 digits = 26) — fixed to the last 6 digits of `Date.now()`, same pattern already used in `toolRouter.js`'s own `create_order` handler. **(3) Historical order display fixed, no migration needed** — `PatientLabTestsPage.jsx` now prefers a `panel_tier`-derived Previu display name over the raw stored `plan` text; `panel_tier` was already backfilled for existing orders (V54, backend), this was purely a previously-unexposed-data problem, not a data migration. **(4) Deploy/cache observability** — after repeatedly losing time this session to "is the fix actually deployed, or is the browser just caching the old bundle," added explicit `Cache-Control` headers to `vercel.json` (`index.html`: never cache; `/static/*`: cache forever, safe because CRA's content-hashed filenames mean a changed file gets a new URL automatically) plus a build-version marker (`src/buildInfo.js`, wired via Vercel's auto-exposed `VERCEL_GIT_COMMIT_SHA`) logged to console and set on `window.__PREVIU_BUILD__` on every page load — turns "is this deployed?" into a 2-second console check instead of a multi-round diagnostic loop.
> Last updated (previous): 10 July 2026 — Symptom Questionnaire chat integration (Constitution §VIII): `toolRouter.js` gets a new `submit_symptom_answers` handler wired into `executeToolCall()`; `chatService.js` gets a defense-in-depth nudge — detects Claude narrating a save without actually calling the tool (`stop_reason !== 'tool_use'` + save-language regex) and auto-injects one corrective turn, filtered from what the UI renders. New `SymptomLogSection.jsx` component added to `PatientSettingsPage.jsx` as a "📋 Symptom Log" section, mirroring the existing `HealthProfileForm` pattern. See dedicated section below for the full debugging chain — most of the actual root causes for this feature were backend-side, but two real frontend bugs were found and fixed in the process.
> Last updated (previous): 27 June 2026 — Sprint 13 (27 Jun PM) — show_marker_trend multi-marker widget rendering fixed (React 18 stale closure), multi-widget injection (up to 3 charts), CORS GET fix, tool loop 5→8, chatService trim fix, toolRouter debug logs for HbA1c.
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

| Name | Phone | Role |
|---|---|---|
| Monicali Yadav | 9686836124 | PATIENT — primary HealthBot test user, UUID `9d0eb9ec-a6c8-4e83-987d-ba2f5fd2ddcf`, pincode 560078 |
| Virender Sehwag | — | PATIENT — UUID `ff151861-8f39-4cf1-91cd-4c1fa1537b23` |
| Rahul Dravid | — | PATIENT — UUID `2a4c01ca-2322-4a62-8a13-bff9cb85fba0`, 5 draws |
| Deepu Nair | deepu@previu.health | ADMIN |

---

## 🏗 Tech Stack

| Layer | Detail |
|---|---|
| Framework | React 18.2 |
| Routing | React Router v6.22 |
| HTTP client | Axios 1.6.7 (navigator portal) · `fetch()` (patient pages) |
| Auth | JWT in `localStorage` as `previu_token` |
| Deploy | Vercel — `npx vercel deploy build --prod` |

---

## 📁 Key File Structure

```
src/
├── hooks/
│   └── useChat.js                  ← UPDATED Sprint 13 (27 Jun 2026 PM)
│       CRITICAL FIX: capturedMarkerTrend snapshot to const before setDisplayMessages
│         let variable stale closure bug — updater saw null even though value was set
│         Fix: const markerTrendSnapshot = capturedMarkerTrend; capturedMarkerTrend = null;
│         setDisplayMessages uses markerTrendSnapshot (immune to mutation)
│       Multi-marker injection: up to 3 separate widget messages per response
│         sorted by data richness (most draws first)
│       Widget injected in SAME setDisplayMessages call as streaming:false
│         (React 18 batching — separate call gets dropped by setIsLoading(false) re-render)
│       Best-result capture: keeps result with most dataPoints, not just last
│       Tool loop: 8 iterations (increased from 5 for multi-marker headroom)
│       NEW 15 Jul: same capture/snapshot pattern extended to
│         download_triage_report — capturedTriageReportCard, snapshotted
│         before setDisplayMessages for the identical reason (async updater
│         function would otherwise see a stale/nulled ref). Injects a
│         { role: 'triage_report_card', patient, triageResult, triageHistory,
│         reportId, drawDate, riskLevel, riskScore } message, rendered by
│         MessageBubble.jsx as <TriageReportCard>. TOOL_LABELS gets
│         download_triage_report: { emoji: '📄', label: 'Preparing your report…' }.
│
├── services/
│   ├── chatService.js              ← UPDATED Sprint 14 (9 Jul 2026) + Sprint 13 (27 Jun PM)
│   │   NEW (9 Jul): symptom-save nudge detection — if a turn ends with
│   │     stop_reason !== 'tool_use' AND text matches /\bsav(e|ing)\b[^.!?]{0,50}\b(respons|answer|this|what we have|these|your (information|data|progress))/i,
│   │     auto-injects one corrective user-turn telling Claude to actually
│   │     call the tool, then continues the loop instead of terminating.
│   │     Defense-in-depth only — the actual root cause (tools array never
│   │     attached for symptom-intake conversations) was fixed backend-side
│   │     in ChatService.java's needsSymptomIntake() override of the
│   │     TOOL_INTENT_KEYWORDS gate. Guarded to nudge at most once per user
│   │     turn. Nudge message tracked by array INDEX, not a tainted
│   │     property on the message object — that object serializes straight
│   │     into the next Anthropic API request body, and an unrecognized
│   │     field risks breaking schema validation. Stripped from
│   │     finalMessages before returning (patient never typed it, must
│   │     never render as if they did — finalMessages syncs directly into
│   │     the same state used to render chat bubbles).
│   │   Tool loop: 8 iterations (was 5)
│   │   onToolResult: passes RAW result for show_marker_trend (full dataPoints for widget)
│   │     passes trimmed JSON for all other tools
│   │   trimToolResult for show_marker_trend:
│   │     SENDS COMPACT SUMMARY TO CLAUDE (not full dataPoints — was causing timeout)
│   │     marker_trend_multi: { type, markerNames, summary: { LDL: { drawCount, latestValue } } }
│   │     marker_trend: keeps full dataPoints (single marker — small enough)
│   │   trimToolResult for search_slots: dedup by hour, max 15, note says LIST ALL
│   │   trimToolResult for get_panel_pricing: preserves skuId, skuType, skuName
│   │   NEW 15 Jul: trimToolResult for download_triage_report — Claude gets ONLY
│   │     { status, reportId, drawDate, riskLevel, note } — the note field is an
│   │     explicit phrasing template ("Here's your latest report from [date] —
│   │     tap the card above to download it as a PDF") plus explicit "do NOT"
│   │     instructions (don't say "has been opened", don't mention pop-up
│   │     blockers) — this note gets regenerated per-call since the tool
│   │     description alone can get diluted in longer conversations. forWidget
│   │     pass-through extended to include download_triage_report alongside
│   │     show_marker_trend (raw result — full patient/triageResult/
│   │     triageHistory objects — needed for the card's click handler).
│   │   NEW 15 Jul: logs `[chatService] turn result: {stopReason,
│   │     toolUseBlockNames, textPreview}` after every stream parse — added
│   │     while diagnosing "Claude says it can't download files"; confirms
│   │     from the browser console alone whether Claude even attempted a
│   │     tool_use for a given turn, without needing a backend log dive.
│   │
│   └── toolRouter.js               ← UPDATED 22 Aug 2026 (PRs #54, #55) + Sprint 14 (9 Jul 2026) + Sprint 13 (27 Jun PM)
│       22 Aug: create_order sends the SEARCHED pincode, not the saved
│       address's (PR #54); update_profile gained an add_address action,
│       without which the assistant could collect a new address and had
│       nowhere to save it (PR #55).
│       NEW (9 Jul): handleSubmitSymptomAnswers(input, jwt) — maps
│         submit_symptom_answers tool calls to POST /patients/{id}/symptoms.
│         Registered in executeToolCall()'s switch alongside the existing
│         handlers. No confirmation step (unlike handleUpdateProfile) —
│         recording a conversational answer is lower-stakes than mutating
│         existing profile data.
│       apiGet: NO Content-Type header (GET + Content-Type triggers CORS preflight → 403)
│         uses authGetHeaders(jwt) — Authorization only
│         30s AbortController timeout to prevent indefinite hanging
│       handleShowMarkerTrend: accepts markerName (string) OR markerNames (array)
│         fetches triage history ONCE regardless of marker count
│         returns marker_trend (single) or marker_trend_multi (multiple)
│         availableMarkers logged for HbA1c name debugging
│       Marker fuzzy match: mName.includes(nameLower) || nameLower.includes(mName.split(' ')[0])
│         HbA1c: stored as "HbA1c" in claudeRawResponse (triage prompt uses exact report name)
│         ⚠ Haemoglobin ≠ HbA1c — completely different markers. No alias between them.
│       NEW 15 Jul: handleDownloadTriageReport(input, jwt) — fetches patient +
│         triage-history (sorted DESC, confirmed against the actual backend
│         query rather than assumed — [0] is genuinely the latest). Iterated
│         twice: v1 called downloadTriageReportPdf() directly inside this
│         handler (auto-opened the print window as a side effect of the tool
│         call); v2 (current) returns { type: 'triage_report_card', patient,
│         triageResult, triageHistory, reportId, drawDate, riskLevel,
│         riskScore } instead — the actual print/download only fires when the
│         patient clicks the rendered card (TriageReportCard.jsx). Added
│         unconditional console.log at the top of executeToolCall() (every
│         tool name + input, regardless of which one) while diagnosing the
│         "can't download" report — confirmed the dispatcher was being
│         reached correctly; root cause was the backend keyword gate, not
│         this file.
│       UPDATED 16 Jul: create_order case rewritten — was calling
│         POST /labtest/orders directly; now builds the order payload as
│         before but returns { type: 'lab_test_payment_card', patient,
│         panelName, testCode, orderPayload } instead. panelName resolved
│         via a NEW panel-pricing lookup by skuId (async, awaited inside
│         this already-async handler) rather than trusting whatever name
│         Claude's tool call carried — that was a real bug found via actual
│         chat testing (card showed "AAROGYAM 1.2" instead of the Previu name).
│       UPDATED 16 Jul: create_appointment case rewritten the same way —
│         returns { type: 'appointment_payment_card', patient, doctorId,
│         doctorName, appointmentType, appointmentPayload }. Fetches patient
│         + doctor info via apiGet (Promise.all) for card display, since
│         unlike lab orders, create_appointment's tool input never carried
│         contact/name details in the first place.
│
├── utils/
│   ├── labTestPayment.js          ← NEW 16 Jul 2026
│   │   payAndCreateLabTestOrder({ patientId, panelCode, testCode, panelName,
│   │     patientName, patientEmail, patientPhone, orderPayload, paymentMode,
│   │     countryCode, subscriptionPlanId }) — orchestrates: POST
│   │     /payments/lab-test/create-order (server resolves the amount) →
│   │     openRazorpayCheckout() (razorpay.js, UNCHANGED, reused as-is) →
│   │     POST /labtest/orders/pay-and-create (verify + create). Confirmed
│   │     with Deepu: standard Razorpay Checkout modal, not a custom panel —
│   │     that's why "communicate success back to chat" was never actually a
│   │     separate problem to solve; openRazorpayCheckout() is a plain async
│   │     function, the caller gets the result in the same call stack.
│   │   Distinct failure reasons returned: payment_cancelled / payment_failed
│   │     / create_order_failed / order_creation_failed — the last one means
│   │     payment ALREADY succeeded and only the subsequent Thyrocare
│   │     call/DB write failed; UI must NOT invite a naive retry there
│   │     (could mean paying twice) — shows a support-contact message instead.
│   ├── appointmentPayment.js      ← NEW 16 Jul 2026
│   │   Same orchestration as labTestPayment.js, for doctor appointments.
│   │     Deliberately a SEPARATE file, not one generalised "pay for any
│   │     resource" function — CreateOrderRequest vs AppointmentDTO
│   │     .CreateRequest are different enough shapes that forcing both
│   │     through one function would need type-branching inside it.
││   └── triageReportPrint.js        ← NEW 15 Jul 2026
│       Copied verbatim from TriageReportModal.js (buildPrintHtml, buildMarkers,
│         parseJson, parseList, rl, riskColor/riskTint/statusCls, fmtDate/fmtLong)
│         — deliberately NOT refactored out of the modal, to avoid any risk to
│         that already-working, heavily-relied-on code path while adding a new
│         caller. New export: downloadTriageReportPdf(patient, triageResult,
│         triageHistory) — same window.open()/print() mechanism as the
│         modal's handleDownload, but as a standalone function operating on
│         plain data instead of component props/state. Returns
│         { success: true } or { success: false, reason: 'popup_blocked' |
│         'no_data' } so callers can react (TriageReportCard shows an inline
│         error instead of a blocking alert()).
│       ⚠ There is no server-generated PDF anywhere in this system — this
│         function's entire job is: build an HTML string, open a blank
│         window, inject it, call the browser's native print(). Any future
│         "why does download X open a print dialog instead of downloading a
│         file" question traces back to this.
│
├── pages/
│   ├── PatientLabTestsPage.jsx     ← Shows orders from /api/lab-test-orders
│   │   Orders placed via HealthBot now visible here (Sprint 13 persistence fix)
│   │   NEW 15 Jul: PANEL_TIER_DISPLAY_NAMES lookup (T1/T2/T3/ONCOVERYX → Previu
│   │     display name, matching PanelDefinitionService's registry exactly).
│   │     panelName derivation now prefers this over the raw stored order.plan
│   │     text — fixes historical orders (pre-fix "AAROGYAM 1.1"/"AAROGYAM 1.2"
│   │     entries) without any destructive data migration, since panel_tier was
│   │     already backfilled backend-side (V54). Falls back to order.plan →
│   │     order.testCode → short ID for any SKU that never resolved to a
│   │     known panel_tier.
│   │
│   ├── PatientOrderLabTestPage.jsx  ← Route: /patient/lab-tests/order — UPDATED 15 Jul 2026
│   │   This is the patient SELF-SERVICE ordering page — a separate,
│   │     self-contained component, NOT the same flow as useLabTestBooking.js
│   │     (that hook belongs to BookingStepper.jsx, a different/more complex
│   │     flow). Confirmed via the user's own Network tab evidence that this
│   │     page's catalog fetch was still hitting GET /labtest/catalog/list —
│   │     the earlier useLabTestBooking.js fix never reached here at all.
│   │   Catalog fetch switched from labTestAPI.catalogList() to
│   │     labTestAPI.panelPricing({patientId, panels: ['T1','T2']}), adapted
│   │     into the exact shape the existing render code expects (id/name/
│   │     rate.sellingPrice/flags.isFastingRequired/noOfTestsIncluded/type) —
│   │     no other rendering changes needed. T3/ONCOVERYX deliberately
│   │     excluded — T3 requires Dr. Ajay clinical review before ordering
│   │     (PanelPricingController's own explicit warning), ONCOVERYX has its
│   │     own separate unresolved Constitution §XII sign-off.
│   │   name: p.name used directly (NOT `${p.code} — ${p.name}`) — same
│   │     duplicate-prefix bug as useLabTestBooking.js, found via the actual
│   │     "T2 — T2 — Standard Panel" rendered in the UI. PanelDefinitionService's
│   │     registry already stores the name pre-fixed ("T2 — Standard Panel").
│   │   toThyrocareContactNumber(rawPhone) — new helper. Thyrocare's create-order
│   │     API requires '+YY-XXXXXXXXXX'; patient.phone was being sent raw with
│   │     no country code, causing a 400. Strips non-digits, takes the last 10,
│   │     prefixes +91 (India-only platform, hardcoded like the existing IST
│   │     timezone assumption elsewhere in this same file). Fails safe to
│   │     empty string if the input doesn't have 10 digits — lets Thyrocare's
│   │     own validation catch anything genuinely malformed.
│   │   refOrderNo: was `PRV-${patient.id.slice(-8)}-${Date.now()}` — "PRV-" (4)
│   │     + 8 + "-" (1) + Date.now()'s full 13 digits = 26 chars, one over
│   │     Thyrocare's 25-char ref_order_id limit (confirmed via the actual 400
│   │     error). Fixed to the last 6 digits of Date.now(), matching the
│   │     pattern already used in toolRouter.js's own create_order handler —
│   │     19 chars, safely under the limit.
│   │
│   └── PatientSettingsPage.jsx     ← UPDATED 22 Aug 2026 (PR #56) + Sprint 14 (9 Jul 2026)
│       22 Aug: "📍 Collection Addresses" section — list/add/edit/make-default,
│       BLANK_ADDRESS + loadAddresses, 6-digit pincode validation, pincode bold
│       on its own line. Delete deliberately omitted (past orders reference an
│       address by FK; deleting one rewrites what those orders appear to say).
│       NEW: "📋 Symptom Log" <Section>, added right after the existing
│         "🩺 Health Profile" section, same pattern (import + <Section
│         title><Component patient={patient} /></Section>).
│
├── components/
│   ├── features/chat/TriageReportCard.jsx  ← NEW 15 Jul 2026
│   │   Clickable document-style card rendered in chat for
│   │     download_triage_report — NOT a pixel-accurate PDF page thumbnail
│   │     (no html2canvas or similar rendering library in this project; no
│   │     server PDF to render a preview from anyway). Shows patient initials,
│   │     report ID, draw date, risk-level badge (color-coded), risk score.
│   │     Click/Enter/Space calls downloadTriageReportPdf() from
│   │     triageReportPrint.js — inline error states (not blocking alert())
│   │     for popup_blocked/failed, mirroring the modal's own defensive
│   │     pattern but adapted to the chat UI.
│   │
│   ├── features/chat/LabTestPaymentCard.jsx  ← NEW 16 Jul 2026
│   │     Click → payAndCreateLabTestOrder() (labTestPayment.js). States:
│   │       idle → processing → success/failed, with retry only offered for
│   │       cancelled/failed payment (not for the post-payment
│   │       order-creation-failed case — see labTestPayment.js's note above).
│   │
│   ├── features/chat/AppointmentPaymentCard.jsx  ← NEW 16 Jul 2026
│   │     Same shape as LabTestPaymentCard.jsx, for appointments.
│   │
│   └── SymptomLogSection.jsx      ← NEW Sprint 14 (9 Jul 2026)
│       20-question bank transcribed verbatim from
│         Previu_Symptom_Questionnaire_v1.0.docx via direct python-docx
│         extraction — pandoc's table-to-markdown conversion badly mangled
│         the text on the first attempt, caught before building on
│         corrupted data.
│       GET/POST to /api/patients/{id}/symptoms — view current answers
│         grouped by category (A-H), update any answer inline.
│       Section H (women's health) only rendered if patient.gender === 'FEMALE'.
│       Color coding matches the questionnaire's own ✓/~/! scale:
│         green=NONE, yellow/orange=MONITOR, red=FLAG.
│       CRITICAL flags (PMB, new lump) shown as a read-only banner — NOT
│         dismissable from this UI, only a navigator/Dr. Ajay follow-up
│         clears those.
│       Q7 (FAST/stroke) self-service answer of "Currently experiencing
│         this" triggers a blocking window.alert telling the patient to
│         call 112 immediately before the answer even saves.
│       ⚠ KNOWN, UNRESOLVED OVERLAP: Q14/Q15 ask the same clinical facts
│         as HealthProfileForm's existing FAMILY_CONDITIONS chips ("Heart
│         attack before age 55", "Type 2 Diabetes") via a completely
│         separate mechanism (patient_risk_modifiers structured columns vs.
│         patient.medicalHistory parsed string). Flagged inline in the UI
│         copy; not resolved — needs a product decision on source of truth.
│
└── components/features/chat/
    ├── ChatWindow.jsx
    ├── MessageBubble.jsx           ← renders role='marker_trend' → MarkerTrendWidget
    └── MarkerTrendWidget.jsx       ← sparkline + delta + draw table
        Props: data[], markerName, unit
        Shows "No historical data" when data.length === 0
```

---

## 🤖 HealthBot Chat Architecture

### Tool flow (5-step ordering)
1. `get_panel_pricing` → returns `skuId`, `skuType`, `skuName` + ask for date
2. `get_profile` + `get_addresses` + `search_slots` simultaneously → show ALL slots (deduped by hour)
3. Patient picks time → **confirmation summary** (panel, date/time, address, masked mobile, email)
4. Patient confirms → `create_order`
5. "Booked! ✅ Reference: [orderId]"

### show_marker_trend flow
- Claude calls ONCE with `markerNames: ["LDL", "HDL", "hs-CRP", "Triglycerides", "HbA1c"]`
- `toolRouter.js` fetches triage-history once, extracts all markers
- Returns `marker_trend_multi` with `results` map
- `chatService.js` sends compact summary to Claude, raw result to `onToolResult`
- `useChat.js` injects up to 3 `marker_trend` widget messages (one per marker with data)
- Each renders as a `MarkerTrendWidget` card with sparkline

### Critical React 18 patterns
```js
// CORRECT — snapshot let variable before setState
const markerTrendSnapshot = capturedMarkerTrend;  // freeze reference
capturedMarkerTrend = null;                        // clear immediately
setDisplayMessages(prev => {
  // use markerTrendSnapshot — immune to mutation
});

// WRONG — stale closure bug
setDisplayMessages(prev => {
  if (capturedMarkerTrend) { ... }  // may be null by the time React runs this
});
```

### Thyrocare field rules (CRITICAL)
| Field | Rule |
|---|---|
| `items[].id` | Verbatim with spaces/dots: `"AAROGYAM 1.2"` not `"AAROGYAM12"` |
| `items[].type` | `SSKU` or `OFFER` only |
| `timeZone` | `IST` always |
| `city`/`state` | UPPERCASE |
| `documents[].documentPath` | `'document-path-if-any'` NOT `'N/A'` |
| `patients[].contactNumber` / top-level `contactNumber` | `+YY-XXXXXXXXXX` (country code + 10 digits) — confirmed 15 Jul via actual Thyrocare 400: "contactNumber must be in format '+YY-XXXXXXXXXX'". Previous "Plain 10 digits" row here was wrong — worked in some flows only because they'd never actually been exercised with a real create_order call end-to-end. See `PatientOrderLabTestPage.jsx`'s `toThyrocareContactNumber()` for the India-only (`+91`) normalizer. |
| `pincode` (slots **and** order) | **Must be the pincode the slots were searched with — never the saved address's** (PR #54, 22 Aug 2026). Thyrocare validates the order's pincode against its own serviceability, so sending a different one than was searched produces a Thyrocare-side rejection that reads like their problem, not ours. A patient asking for `333333` had an order created for `560078` because `create_order` reached for `isDefault` instead. If the patient names a pincode with no matching saved address, collect one and save it via `update_profile` → `add_address`; if exactly one matches, **show it back for confirmation rather than asking them to retype an address we already hold**. |
| `attributes.refOrderNo` | Max 25 characters — confirmed via actual Thyrocare 400. A full 13-digit `Date.now()` timestamp pushes most `PRV-{8char}-{timestamp}` patterns 1+ chars over; use `Date.now().toString().slice(-6)` instead (19 chars total), matching `toolRouter.js`'s own `create_order` handler. |

---

---

## ✅ Lab-Order Address & Pincode (22 Aug 2026, PRs #54-#57) — Completed

### Pincode sent with the order (PR #54, `toolRouter.js`)
- `create_order` now sends the pincode the patient **searched slots with**, not the saved address's.
- The old behaviour reached for the `isDefault` address, so a request for one pincode produced an order for another — and Thyrocare rejected it, which made it look like a partner problem. Diagnosed from actual DevTools tool_use payloads, not inference.

### `add_address` action (PR #55, `toolRouter.js`)
- New action on the `update_profile` handler. Before this the assistant could be told to collect an address for an unfamiliar pincode and had **no tool to save it** — it would gather the details and drop them.

### Patient collection-address management (PR #56, `PatientSettingsPage.jsx`)
- New "📍 Collection Addresses" section: list, add, edit, make-default. `BLANK_ADDRESS` constant + `loadAddresses`, 6-digit pincode validation.
- Pincode rendered **bold on its own line** — it is the field that decides whether an order is bookable at all.
- **Delete deliberately omitted.** Past orders reference an address by FK (`collection_address_id`), so deleting one would change what those orders appear to say. The backend snapshot (V87) is what eventually makes history independent of the mutable row; until every order carries one, delete is the wrong affordance.

### Collection address on the order (PR #57, `PatientLabTestOrderDetailPage.jsx`)
- Appointment card renders `order.collectionAddress`, pincode bold.
- **Shows a note when `fromOrderSnapshot === false`** — orders placed before V87 have no snapshot, so the backend is inferring the address from an FK that may not be the one actually sent to Thyrocare. Presenting a guess as fact on a page about where someone's blood will be drawn is worse than saying we only have a best guess.
- Explicit message when no address is recorded, rather than an empty card.

---

## ✅ Invoices, Login Fixes & Correction Reports (Aug 2026, PRs #20-26) — Completed

### Invoice UI + login fixes (PRs #20-21)
- `PatientAppointmentsPage.jsx`: "⬇ Invoice" button on each COMPLETED appointment card
- `PatientLabTestOrderDetailPage.jsx`: "Download Invoice" button in the Payment card (shown when a Razorpay payment id is present); also dropped Plan ID/Code fields (internal identifiers, no patient-facing value)
- `PatientSubscriptionPage.jsx` / `SubscriberPlanPage.jsx`: "Download Invoice" on the active plan block
- All four: pre-signed-URL `window.open()` pattern, no PDF bytes through this frontend's network layer — matches `HealthRecordsTab.js`'s `handleDownload`
- `LoginPage.js`: "Sign in with Hospital SSO" → "Sign in with Previu SSO" (it's `@previu.health`-restricted Google OAuth, not real SAML SSO); added "Subscriber login →" link (previously zero discoverable entry point to the subscriber portal)

### Current Markers — EffectivePanelTab, mounted in 3 portals one at a time (PRs #22, #23, #25)
- `EffectivePanelTab.jsx` + `markerStatus.js` (new) — renders `GET /api/patients/{patientId}/effective-panel`: Fresh / Stale ("aged out, shown not hidden") / Never Tested sections
- Navigator (PR #22): new top-level "Current Markers" tab on `PatientDetailPage.js`
- Doctor (PR #23): 8th sub-tab on `DoctorTriageView.jsx` — same component, zero portal-specific code
- Patient (PR #25): dedicated page `PatientCurrentMarkersPage.jsx` at `/patient/markers`, reached via a "View all →" link from `PatientHealthTimeline.jsx` ("My Health Story") — deliberately NOT a new sidebar item, same pattern as My Biological Age, since the patient sidebar was already trimmed in an earlier IA cleanup

### Gap-fill recommendations surfaced (PR #24)
- "🔁 Recommended Retests" card added to `EffectivePanelTab.jsx` once the backend's `EffectivePanel.recommendations` field existed
- Deliberately narrower than Stale+NeverTested — backend already excludes acute markers + anything without a clinically-reviewed retest window, so nothing further needed filtering client-side

### Follow-up-report banner on `PatientTriageResultPage.jsx` (PR #25)
- Reads `reportScope`/`riskFloorApplied` from `GET /triage-history` (`TriageResultDTO.Response` — both fields already returned, previously rendered nowhere)
- `reportScope === 'FOLLOW_UP'` → banner: "This was a follow-up test, not a full panel", marker count, link to `/patient/markers`
- `riskFloorApplied === true` → separate note explaining the shown risk level reflects a carried-over reading, not something this report alone showed
- Before this: a 2-marker follow-up could read as "Most of your markers are within normal limits" with zero indication of how little was actually measured

### Hero-card "N retests recommended" badge (PR #26)
- `PatientDetailPage.js` (navigator) + `DoctorPatientDetailPage.jsx` (doctor) each fetch the effective-panel independently on load, show a badge on the hero card when `recommendations.length > 0`
- Closes the discoverability gap for staff that the PR #25 banner closed for patients — previously had to open the Current Markers tab just to find out if there was anything to act on
- Same "fetch on its own, a failed fetch is just no badge, never a page error" pattern `EffectivePanelTab` itself uses for the same endpoint

## ✅ Sprint 18 (20 Jul 2026) — Completed

### Two-way human chat (new feature, all 3 pairs)
- `chatMessagingAPI.js`, `useHumanChat.js`, `HumanChatWindow.jsx` (shared bubble UI)
- `PatientCareTeamPage.jsx`, `TeamInboxPage.jsx`, `PatientMessagesInboxPage.jsx`, `StaffConversationPage.jsx`
- `NewConversationPicker.jsx` (flat list) + `PatientSearchPicker.jsx` (type-ahead, reuses existing `/api/patients/search`)
- Real bugs fixed: patient-search picker's `.patients` vs `.content` field-name crash (page-wide, not junk-input-specific); mobile auto-select fighting the back button (`useRef` guard, fires once on load only)

### Mobile — five rounds of real bugs, each confirmed via screenshot/recording first
- `minHeight:0`/`minWidth:0` missing on flex chat containers — bubbles cut off, composer unreachable (`HumanChatWindow.jsx`, then found + fixed in the pre-existing `ChatWindow.jsx`/`MessageBubble.jsx` too)
- `100vh` → `100dvh` everywhere in the chat height calculations
- `flex:'1 1 0'` not reset for column mode — `WelcomeBubble.jsx`'s `StatWidget` and `ChatWindow.jsx`'s `QuickActions` both hit this (confirmed via full-repo grep: only these two instances anywhere)
- Quick-actions column breakpoint `360px` → `480px` (360 matches no real phone width)
- SSE reconnect-with-backoff + Page Visibility close/reconnect (`useHumanChat.js`)

### Doctor triage view — accordions → tabs
- `DoctorTriageView.jsx` reuses `TriageReportModal.js`'s tab components directly (`OverviewTab` now actually wired in, was imported-but-unused before)
- Navigator's own `.rpt-tabs` made mobile-friendly too (shared via `injectCss()`)
- Fixed duplicate Acute Alert banner (`hideAcuteAlert` prop on `OverviewTab`, defaults `false`)
- Documents/Notes: tabs → tab-bar icons + `SlideOverDrawer.jsx` → moved again to the patient hero card next to Chat (two rounds of direct UX feedback, not first-guess)
- Removed a leftover standalone Documents section from before this redesign

### AI Assistant UX review
- Reviewed via an actual screen recording (47 extracted frames), not a description
- Found the response-ending `---` + disclaimer non-sequitur — see backend CONTEXT.md for the actual fix (prompt-level, disclaimer removed entirely pending Rakesh sign-off)
- Removed a static empty-state hint line per direct request

## ✅ Sprint 17 (17 Jul 2026) — Completed

### Patient full triage report + raw file download
- `PatientTriageResultPage.jsx` — "View full clinical report" (reuses `TriageReportModal.js` in new `readOnly` mode) + "Download original report" (existing presigned-URL endpoint, newly wired to a patient page)
- `TriageReportModal.js` — new `readOnly` prop hides the WhatsApp Draft button and disables action-plan checkbox interaction for patient viewers
- ⚠ Backend `TriageResultController` found to have zero IDOR guard while confirming this page was safe to build — fixed, see backend CONTEXT.md

### Chat-based upload (new)
- 📎 attach button in `ChatWindow.jsx`; `useChat.js`'s `stageUpload()`/`confirmUploadType()` two-step flow
- New `document_type_picker` and `upload_status` widgets in `MessageBubble.jsx`; reuses the existing `triage_report_card` widget for the result
- Reuses `useAutoTriage` (same pipeline as the dedicated upload page) — no new backend endpoint
- Iterated once: replaced format-only `recordType` guessing with an explicit type-picker after the mistagging was flagged

### Record types
- New `MEDICAL_BILL` type — `HealthRecord.RecordType` + `chk_record_type` CHECK constraint (V56, after V55's constraint-name assumption failed against production — see backend CONTEXT.md)
- New shared `src/constants/recordTypes.js` — fixed a real drift bug (`PatientUploadPage.jsx` was missing `VACCINATION`, which `HealthRecordsTab.js` had)

### Two new "My Documents" pages
- `PatientRecordsPage.jsx` (new) at `/patient/records` — patient-facing document list, type filter chips, download, "View report" links
- `DoctorDocumentsSection.jsx` (new) — read-only equivalent added to `DoctorPatientDetailPage.jsx`, deliberately not reusing the navigator's edit/delete-capable `HealthRecordsTab.js`
- ⚠ Feedback after testing: doctor patient-detail page layout now "looks a little clumsy" with Documents appended at the bottom — flagged for a design pass, not addressed this session

### Two real pre-existing bugs found while testing the above (neither caused by this session)
- `DoctorTriageView.jsx` — genuine React Rules-of-Hooks violation (`useCallback`/`useState` declared after a conditional early return); crashed for any doctor viewing any patient once triage data loaded asynchronously. Fixed by moving both hooks above the guard.
- `TriageReportModal.js`'s `ActionPlanTab` — unguarded `a.tags.map(...)`, crashed on legacy action-plan items missing that field. Fixed with `(a.tags || []).map(...)`.

### Tests
- `PatientAccessGuardTest.java` + `TriageResultControllerSecurityWiringTest.java` (backend) — see backend CONTEXT.md

## ✅ Sprint 16 (16 Jul 2026) — Completed

### Payment gating — lab tests + doctor appointments, chat + self-service
- Investigated Anush's existing Razorpay work first (found via full-file grep, not GitHub code search, which was unreliable) — `openRazorpayCheckout()` existed but was never called anywhere; a separate existing flow (`useLabTestBooking.js`) uses order-less Checkout with no server-side verification, a deliberate tradeoff discussed before building the more rigorous version
- New `LabTestPaymentCard.jsx`/`labTestPayment.js` and `AppointmentPaymentCard.jsx`/`appointmentPayment.js` (kept as two separate files, not one generalised function)
- Wired into `toolRouter.js` (both `create_order` and `create_appointment` now return a card result instead of calling the backend directly), `PatientOrderLabTestPage.jsx`, and `PatientBookAppointmentPage.jsx`
- Confirmed `BookAppointmentPage.js` (navigator-facing, `.js` not `.jsx`) correctly untouched — not payment-gated by design
- Two real bugs found via actual testing: card showing a raw Thyrocare SKU name instead of the Previu name (fixed via panel-pricing lookup); a "tap the card above" wording bug found in all four instruction locations across both cards, not just the one reported

### Deploy-staleness follow-up
- `src/utils/versionCheck.js` (new) — polls `/asset-manifest.json` on interval + tab focus, dispatches `previu:update-available`
- `ToastContext.jsx` extended with a persistent, actionable toast variant, reusing the existing `previu:session-expired` CustomEvent convention
- `vercel.json` — added `/asset-manifest.json` to the no-cache header list

## ✅ Sprint 15 (15 Jul 2026) — Completed

### `download_triage_report` chat capability (new)
- `toolRouter.js`'s `handleDownloadTriageReport` + new `src/utils/triageReportPrint.js` (copied from `TriageReportModal.js`, not refactored out of it)
- Iterated from auto-open-on-tool-call to a clickable card (`TriageReportCard.jsx`, new) after reconsidering the UX — `useChat.js`/`MessageBubble.jsx` render it via the same pattern as `MarkerTrendWidget`
- Two real bugs found and fixed: Claude initially couldn't call the tool at all (backend keyword-gate issue, see backend `CONTEXT.md`); Claude's response text described the old auto-open behavior after the UX changed (backend tool description was stale, now fixed)

### Lab-test panel-name / order-creation bug chain
- `useLabTestBooking.js` (BookingStepper flow) and `PatientOrderLabTestPage.jsx` (patient self-service page) — **two separate components**, both needed the same `catalogList()` → `panelPricing()` fix independently; the first fix didn't reach the second page at all, found via the user's own Network tab evidence
- Same `${p.code} — ${p.name}` duplicate-prefix bug made in both files' adapters, fixed in both
- `toThyrocareContactNumber()` added — Thyrocare's `+YY-XXXXXXXXXX` format requirement wasn't being met
- `refOrderNo` length fix — 26 chars vs Thyrocare's 25-char limit, from using `Date.now()`'s full 13 digits instead of a trimmed 6

### Historical data display (no migration)
- `PatientLabTestsPage.jsx` now uses `panel_tier` (already backfilled backend-side) to show correct Previu panel names for orders placed before the panel-name fix

### Deploy/cache observability
- `vercel.json`: explicit `Cache-Control` headers (`index.html` never cached, `/static/*` cached forever)
- `src/buildInfo.js` (new) + `src/index.js`: build SHA logged to console + `window.__PREVIU_BUILD__` on every page load

## ✅ Sprint 14 (9-10 Jul 2026) — Completed

### Symptom Questionnaire chat integration
- `submit_symptom_answers` tool handler added to `toolRouter.js`, wired into `executeToolCall()`
- `chatService.js` gets a defense-in-depth save-nudge — auto-corrects Claude narrating a save without calling the tool
- New `SymptomLogSection.jsx` component + "📋 Symptom Log" section on `PatientSettingsPage.jsx`
- **Note**: the actual root-cause bugs for "chat asks but never saves" and "repeats already-answered questions" were backend-side (`ChatService.java`'s tool-attachment gate and completion-tracking logic) — see backend `CONTEXT.md` for the full debugging chain. Frontend's role was the nudge safety-net and the Settings UI.

## ✅ Sprint 13 (27 Jun 2026 PM) — Completed

### show_marker_trend widget — end-to-end working
- LDL, HDL, hs-CRP charts rendering ✅
- HbA1c pending — debug logs added to confirm exact stored marker name
- Multi-marker: up to 3 separate widget cards injected per response
- React 18 stale closure bug fixed — `capturedMarkerTrend` snapshot pattern

### CORS fix for apiGet
- GET requests must not send `Content-Type: application/json`
- Triggers CORS preflight → server returns 403 → tool fails silently
- Fixed: `authGetHeaders(jwt)` — Authorization only

### Tool result trimming
- `show_marker_trend` full dataPoints were being sent to Claude (50-100KB) → continuation timeout
- Now: compact summary to Claude, raw result to widget via separate `onToolResult` path

### chatService filename fix
- File was committed as `chatService .js` (trailing space) → build failure
- Fixed: `git mv "src/services/chatService .js" "src/services/chatService.js"`

---

## ✅ Sprint 13 (27 Jun 2026 AM) — Completed

- Lab orders persisting to all 5 tables ✅
- `/patient/lab-tests` shows chat-ordered tests ✅
- `patient_code = PRV-<uuid>`, `external_patient_ref = raw UUID` ✅
- Webhook matching on `partner_order_id` ✅
- Confirmation summary step before order creation ✅
- Slot truncation fix — 57 slots deduped to 15 by hour ✅
- XML leak fix — `<tool_call>` / `<tool_response>` stripped ✅
- Document placeholder fix — `'document-path-if-any'` ✅

---

## 🔧 Remaining TODO

- [ ] **`submit_symptom_answers`** — Dr. Ajay sign-off (Constitution §VIII), same as the other clinical tools below
- [ ] **HealthProfileForm / SymptomLogSection family-history overlap** — Q14/Q15 duplicate FAMILY_CONDITIONS chips via a separate mechanism; needs a product decision on source of truth, not a frontend-only fix
- [ ] **HbA1c marker name** — check console for `[toolRouter] availableMarkers` log to see exact stored name
- [ ] **PatientLabTestsPage** — show panel name, appointment date from child tables
- [ ] **`show_marker_trend`** — Dr. Ajay sign-off (Constitution §III)
- [ ] **`get_panel_pricing`** — Dr. Ajay sign-off (Constitution §1.3)
- [ ] **PatientLayout sidebar → bottom tab bar** — mobile UX
- [ ] **WATI `navigator_action_plan` template** — Anush
- [ ] **`previu.doctor.ajay.navigatorId`** — switch from Saju's UUID
- [ ] **Add `--teal`, `--teal-bg` to `index.css`**
- [ ] **Show the lab-order status timeline** (22 Aug 2026) — the backend now records every status event append-only (V88, backend PR #77), including partner webhooks that changed nothing. Nothing in this repo reads it. A patient-facing timeline on `PatientLabTestOrderDetailPage.jsx` is the obvious use; a staff-facing one is more valuable sooner, since `status_changed = false` rows are the diagnostic signal for a broken partner-status mapping. **Needs a backend read endpoint first** — the repository and table exist, no controller exposes them.
- [ ] **Delete a collection address** (22 Aug 2026) — deliberately left out of PR #56, see the completed section above. Revisit once every order carries a V87 address snapshot, at which point deleting a saved address no longer rewrites order history. Likely shape: soft-hide rather than a hard `DELETE`.
- [ ] **Converge `PatientSettingsPage.jsx` and `PatientLabTestOrderDetailPage.jsx` onto the design system** — both are outside `check:design`'s `CLEAN_GLOBS` and carry pre-existing hardcoded hex values. Separate work; should not ride along on a feature PR (it would make the diff unreviewable and the two changes inseparable if either needs reverting).

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 14 — 9 Jul 2026

- **Nudge messages must never taint the message object sent back to the API** — a first attempt marked the synthetic symptom-save nudge with `__synthetic: true` directly on the message object. That object serializes straight into the next Anthropic API request body — an unrecognized field risks breaking schema validation. Fixed by tracking the nudge's array index separately instead of touching the object.
- **`finalMessages` syncs directly into the UI's rendered chat state** — anything synthetic added to `conversationMessages` for the API round-trip (like a corrective nudge) must be filtered out before returning, or it renders as a fake chat bubble attributed to the patient.
- **Text-only prompt instructions are not reliable for forcing tool calls** — confirmed via network tab (`stop_reason: "end_turn"`, zero `tool_use` blocks) that Claude can narrate "let me save this" without actually invoking the available tool, even when explicitly instructed that narration isn't sufficient. Needed a code-level detection + retry, not just stronger wording.

### Sprint 13 — 27 June 2026 (PM)

- **React 18 stale closure in `setDisplayMessages` updater** — any `let` variable set in an async callback must be snapshot to `const` before calling setState. The updater function runs after the async event loop tick; by then, `let` variables may be mutated. Pattern: `const snap = myLet; myLet = null; setState(prev => use snap)`.

- **`show_marker_trend` multi-widget** — up to 3 `marker_trend` messages injected per response, one per marker with data. Sorted by drawCount descending.

- **`trimToolResult` for `show_marker_trend` is dual-path** — compact JSON to Claude (prevents continuation timeout), raw object to `onToolResult` (full dataPoints for widget). These are separate code paths — changing one does not affect the other.

- **`apiGet` must not send `Content-Type`** — GET with Content-Type triggers CORS preflight. `authGetHeaders(jwt)` has Authorization only. `authHeaders(jwt)` (which includes Content-Type) is for POST/PUT only.

- **`chatService.js` filename trailing space** — if build fails with "Cannot resolve chatService", check for trailing space in filename. Fix: `git mv "chatService .js" "chatService.js"`.

- **Haemoglobin ≠ HbA1c** — completely different markers. Haemoglobin measures red blood cell protein (anaemia). HbA1c (Glycated Haemoglobin A1c) measures 3-month blood sugar average (diabetes). Never alias one to the other.

### Sprint 13 — 27 June 2026 (AM)
- **JWT subject is phone** — `findByPhone()` always.
- **Thyrocare SKU IDs**: spaces and dots preserved.
- **Slot truncation**: was root cause of Claude hallucination ("only 5AM available").
- **Lab orders now persist** — `LabTestServiceImpl.persistOrderRecord()` after Thyrocare success.

### Sprint 13 — 24 June 2026
- **`apiMessages` must store full Anthropic-format messages** — tool_use + tool_result blocks.
- **`sendChatMessage` returns `{ fullText, finalMessages }`.**
- **`patients[].email = ""` causes Thyrocare 500** — omit entirely.
- **Shared `HttpClient` poisoning** — fresh instance per call.

### Sprint 13 — 18–17 June 2026
- **`postLoginRoute()` 3-branch logic.**
- **`TOOL_LABELS` rendering source is `MessageBubble.jsx`.**
- **`type="button"` on all `<button>` elements.**
- **Token: `previu_token`** not `'token'`.
