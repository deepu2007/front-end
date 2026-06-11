# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 11 June 2026 (Sprint 10 — integration test suites TC-83–TC-112, TC-63/TC-70 fixes)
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
| Dr Sajuuu John | saju@previu.health | Previu@2026 | DOCTOR | /nav-login |
| Patient | phone + OTP | — | PATIENT | /login |

### Key test patients
| Name | UUID | Notes |
|---|---|---|
| Rahul Dravid | `2a4c01ca-2322-4a62-8a13-bff9cb85fba0` | 5 draws, age=43, eGFR critically low, Previu Age=46.5 |
| Virender Sehwag | `ff151861-8f39-4cf1-91cd-4c1fa1537b23` | First draw. Triaged BEFORE V23 → backfilled to MODERATE. Not a valid first-draw LOW test patient. |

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

---

## 📁 Key File Structure

```
previu-frontend/
├── src/
│   ├── components/
│   │   ├── healthrecords/
│   │   │   └── TriageReportModal.js    ← Sprint 9: RiskTab reads claudeRawResponse.diseaseRisks
│   │   │                                  when available (v5.4 AI-computed risks). Falls back
│   │   │                                  to marker-derived logic for v5.3 records.
│   │   │                                  Organ threat banner when organ_threat.present=true.
│   │   └── doctor/
│   │       └── DoctorTriageView.jsx    ← Sprint 9 additions:
│   │                                      LowConfidenceBanner (amber, first draw)
│   │                                      ProhibitionZoneBanner (red, AI safety)
│   │                                      EscalationSlaBadge (live countdown, 2h SLA)
│   │                                      PreviuAgeWidget (biological age score)
│   │                                      draw-date axis fix (uses drawDate not createdAt)
│   │                                      API_BASE constant at top of file
│   │                                      Token key: previu_token (was 'token')
├── tests/
│   ├── run.js                          ← Sprint 10: suites TC-83–TC-112 registered
│   │                                      14 suites total (was 11)
│   │                                      New: llmclient, biomarker, layer9
│   └── suite/
│       ├── tc83-llmclient.js           ← NEW Sprint 10: TC-83–TC-92
│       │                                  LlmClient migration regression + Layer 9/10 fields
│       │                                  Asserts: risk_level, risk_score, previu_state,
│       │                                  priority_score, priority_score_breakdown (7 components),
│       │                                  claude_suggested_risk_level (audit field)
│       ├── tc93-biomarker-fusion.js    ← NEW Sprint 10: TC-93–TC-102
│       │                                  BiomarkerFusion domain detection (METABOLIC/CVD/ORGAN/NUTRITIONAL)
│       │                                  Full panel vs partial panel, missing_markers field
│       ├── tc103-layer9-priority.js    ← NEW Sprint 10: TC-103–TC-112
│       │                                  Layer 9/10 constitutional correctness
│       │                                  TC-103: CRITICAL floor (no CRITICAL without organ threat)
│       │                                  TC-104: Troponin CRITICAL → RED or CRITICAL
│       │                                  TC-109: previu_state / risk_level consistency
│       │                                  TC-112: regression — saved reports have risk_level
│       └── tc63-gap2-confidence.js     ← UPDATED Sprint 10: TC-65 and TC-70 fixed
│                                          TC-65: scans all patients for post-V23 first-draw
│                                            (drawCount=1 AND confidenceLevel=LOW) instead of
│                                            hardcoding Sehwag (who was backfilled to MODERATE)
│                                          TC-70: tests DoctorDtos field wiring (field exists
│                                            + is valid value), not specific LOW value
```

---

## 🔌 API Surface

### New endpoints (Sprint 9)
```
GET  /api/previu-age/{patientId}          ← Latest Previu Age score (204 if <2 draws)
GET  /api/previu-age/{patientId}/history  ← All scores for YoY trend chart
GET  /api/doctor/critical-escalations?patientId=   ← CRITICAL escalation history
POST /api/doctor/critical-escalations/{id}/acknowledge
```

### `DoctorTriageView.jsx` — API pattern
```js
// API_BASE is defined at top of file — always use this for direct fetch() calls
const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// Token key is 'previu_token' (NOT 'token')
const token = localStorage.getItem('previu_token') || localStorage.getItem('token');
```

### `TriageReportDto` fields (all current)
```
consensusRiskLevel         (LOW / MODERATE / HIGH)
consensusRiskScore         (integer 0–100)
claudeRawResponse          (full JSON string — enables Disease Risk tab)
confidenceLevel            (LOW / MODERATE / HIGH) — Sprint 9
drawCount                  (number of distinct blood draws) — Sprint 9
drawDate                   (actual blood collection date — not triage createdAt) — Sprint 9
prohibitionZoneViolation   (boolean) — Sprint 9
prohibitionZoneDetails     (string) — Sprint 9
escalationStatus           (PENDING / NOTIFIED / ESCALATED / ACKNOWLEDGED) — Sprint 9
escalationNotifiedAt       (ISO datetime) — Sprint 9
```

### Sprint 10 — new fields in triage endpoint response (`POST /api/triage/cardiac`)
```
risk_level                 (Java Layer 10 authoritative — low/moderate/high)
risk_score                 (Java Layer 10 — integer 0–100)
previu_state               (GREEN / WATCHFUL / AMBER / RED / CRITICAL)
priority_score             (Java Layer 9 — float 0.0–1.0)
priority_score_breakdown   (audit object — 7 components + formula + flags)
claude_suggested_risk_level (Claude's original suggestion — preserved for audit)
```

---

## 🧪 Integration Tests

112 tests total (was 82). Run: `node tests/run.js <suite>`

```
auth         TC-01–TC-04    Auth + patient discovery (must run first)
fix1         TC-05–TC-07    Duplicate triage dedup
fix2         TC-08–TC-11    claudeRawResponse / disease risk
fix3         TC-12–TC-17    primaryCondition + regression
sprint1      TC-18–TC-28    Session expiry, action items, notes, sort, parallel
sprint2      TC-29–TC-38    Empty states, prescription lifecycle, PDF, a11y
threshold    TC-39–TC-47    CanonicalThreshold Registry, India thresholds
orchestrator TC-48–TC-52    TriageActionOrchestrator, V20/V21 migrations
escalation   TC-53–TC-62    CRITICAL escalation pipeline (Gap 1)
confidence   TC-63–TC-70    First-draw LOW confidence block (Gap 2)
previuage    TC-71–TC-82    Previu Age engine + Disease Risk + draw-date
llmclient    TC-83–TC-92    LlmClient abstraction (IP Strategy Action #4) ← NEW Sprint 10
biomarker    TC-93–TC-102   BiomarkerFusionService Layer 3 (IP Strategy Gap 2) ← NEW Sprint 10
layer9       TC-103–TC-112  Layer 9/10 Java priority scoring (Constitution §III) ← NEW Sprint 10
```

Run Sprint 10 suites only:
```bash
node tests/run.js llmclient biomarker layer9
```

---

## 🏃 Sprint 9 Summary (10 June 2026)

- Gap 1 — CRITICAL escalation pipeline ✅
- Gap 2 — First-draw LOW confidence block ✅
- Gap 3 — AI Prohibition Zone enforcement ✅
- Gaps 4+6 — South Asian CVD 1.4× + organ threat ⚠ Pending Dr. Ajay sign-off
- Gap 5 — CTA concurrency limit ✅
- Disease Risk tab ✅
- Draw-date axis fix ✅
- Previu Age widget ✅ (partial — display rendering issue pending)

## 🏃 Sprint 10 Summary (11 June 2026)

- **IP Strategy Gap 1 — LlmClient abstraction** ✅
  `ClaudeApiClient` now implements `LlmClient` interface in new `config/llm/` package.
  `TriageService`, `LifestyleRecommendationService`, `ChatService`, `OrchestratorAgent` all
  inject `LlmClient`. Swapping inference providers = one-file change.

- **IP Strategy Gap 2 — BiomarkerFusionService** ✅
  Layer 3 architecture implemented. 5 domains. Confidence weighting. Gap-fill recommendations.
  `WearableBiomarkerAdapter` stub ready for Terra wiring (Sprint 11+).
  18 unit tests passing. Patent filing enabled.

- **Layer 9/10 Java pipeline** ✅ (delivered Sprint 10, live from previous sprint)
  `PreviuPriorityScoreCalculator` + `TriageStateAssigner` + `TriageSubScoreExtractor`.
  Java owns `risk_level` and `risk_score`. Claude suggestion preserved as audit field.

- **TriageSubScoreExtractor acute cardiac fix** ✅
  Legacy fallback (v5.4 no sub_scores): Troponin/BNP now detected from `organ_threat.evidence`
  and `markers[status=critical]`. Score: 0.454 → 0.679 (AMBER → RED). ⚠ Dr. Ajay sign-off pending.

- **Integration tests TC-83–TC-112** ✅ — 30 new tests across 3 suites.

- **TC-65 / TC-70 fixes** ✅
  Root cause: V23 backfilled all pre-existing rows to MODERATE. Sehwag is not a valid first-draw
  LOW test patient. TC-65 now scans for post-V23 first-draw patients. TC-70 tests field wiring.

---

## 🔧 Remaining TODO (Frontend)

### Critical / blocking
- [ ] **Previu Age widget display** — `previuAgeYears`, `ageDeltaYears`, `chronologicalAgeYears`
  not rendering despite data in DB. `toFixed(1)` formatting fix deployed. Still showing
  blank/YTS. Next: check Network tab for `/api/previu-age/{patientId}` response field names.

### Sprint 10/11 roadmap
- [ ] **Longitudinal Health Graph UI** — `PatientHealthTimeline` at `/patient/timeline`
- [ ] **Previu Age in patient portal** — show score + delta (Constitution §VI: primary retention metric)
- [ ] **Wearable connect UI** — patient Terra widget flow (backend PoC Sprint 11)

### Ongoing
- [ ] `PreCallBriefingPage.js` — renders without AppShell (no nav chrome)
- [ ] Doctor mobile bottom tab bar — DoctorBottomTabBar component not built
- [ ] DoctorTriageReportsPage (`/doctor/triage-reports`) — route exists, placeholder only
- [ ] Analytics page at `/doctor/analytics` — stub needed
- [ ] Fix stale comment in `doctorApi.js` — says `doctorId` but passes `doctorEmail`
- [ ] Navigator login — "Forgot password?" fires nothing
- [ ] `@NotBlank` on DoctorActionItem.description (TC-28)

---

## 📐 Conventions & Decisions (Frontend)

> Newest first.

### Sprint 10 — 11 June 2026

- **TC-65 Sehwag is NOT a valid first-draw LOW test patient** — Sehwag was triaged before
  V23 migration ran. V23 backfilled all existing rows to `confidence_level='MODERATE'`.
  TC-65 must scan all patients for `drawCount=1 AND confidenceLevel=LOW` (only exists for
  patients first triaged after V23). Soft-skip is correct if no such patient exists yet.

- **TC-70 tests field wiring, not specific value** — DoctorDtos wiring check:
  assert `'confidenceLevel' in report` + valid enum value. Do NOT assert `=== 'LOW'` in TC-70
  (that's TC-65's job). These are separate concerns.

- **Layer 9/10 response fields** — triage endpoint now returns `previu_state`, `priority_score`,
  `priority_score_breakdown`, `claude_suggested_risk_level` alongside the existing `risk_level`.
  Frontend can use `previu_state` for the 5-state display (GREEN/WATCHFUL/AMBER/RED/CRITICAL)
  in future UI work; `risk_level` (low/moderate/high) continues to drive current badge colours.

- **TC-103 is the clinical safety regression test** — if TC-103 fails (CRITICAL fires without
  organ threat), that is a Constitution §III violation. Treat as P0.

### Sprint 9 — 10 June 2026

- **`API_BASE` constant in DoctorTriageView** — always use for direct `fetch()` calls.
- **Token key is `previu_token`** — widgets using raw `fetch()` must look for this, not `'token'`.
- **BigDecimal from API → always `parseFloat().toFixed(1)`** — Spring serialises BigDecimal as
  full-precision float (e.g. `46.456796380090495`). Always format before display.
- **EscalationSlaBadge cleanup** — `setInterval` must return `clearInterval` in useEffect cleanup.
- **PreviuAgeWidget 204 = no score yet** — not an error. Show fallback message.
- **drawDate fallback chain** — `report.drawDate || report.createdAt`. Never `createdAt` alone.
- **Disease Risk tab source label** — `'· AI-computed from report'` vs `'· Estimated from markers'`.
  Never show both.
