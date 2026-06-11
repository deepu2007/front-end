# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 10 June 2026 (Sprint 9 complete — Gaps 1–6, Previu Age engine, Disease Risk, draw-date axis, SLA badge)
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
| Virender Sehwag | `ff151861-8f39-4cf1-91cd-4c1fa1537b23` | First draw, confidence=LOW, draw_date=2022-11-09 |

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

## 📁 Key File Structure (Sprint 9 additions in bold)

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
```

---

## 🔌 API Surface (Sprint 9 additions)

### New endpoints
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

### Updated `TriageReportDto` fields (Sprint 9)
```
confidenceLevel        (LOW / MODERATE / HIGH)
drawCount              (number of distinct blood draws)
drawDate               (actual blood collection date — not triage createdAt)
prohibitionZoneViolation  (boolean)
prohibitionZoneDetails    (string)
escalationStatus          (PENDING / NOTIFIED / ESCALATED / ACKNOWLEDGED)
escalationNotifiedAt      (ISO datetime)
```

---

## 🧪 Integration Tests

82 tests total (was 52). Run: `node tests/run.js <suite>`

```
auth          TC-01–TC-04   Auth + patient discovery
confidence    TC-63–TC-70   Gap 2 — first-draw LOW confidence block
escalation    TC-53–TC-62   Gap 1 — CRITICAL escalation pipeline
previuage     TC-71–TC-82   Previu Age engine + Disease Risk + draw-date
```

---

## 🏃 Sprint 9 Summary (10 June 2026)

### Gap 1 — CRITICAL escalation pipeline ✅
- Backend live and verified (TC-53–TC-62 passing)
- Frontend: EscalationSlaBadge in DoctorTriageView shows live 2h countdown
- Badge shows in ReportHeader when escalation not ACKNOWLEDGED

### Gap 2 — First-draw LOW confidence block ✅
- LowConfidenceBanner (amber) in DoctorTriageView
- RiskTab in TriageReportModal uses backend `confidenceLevel` field

### Gap 3 — AI Prohibition Zone enforcement ✅
- ProhibitionZoneBanner (red, role=alert) in DoctorTriageView
- RiskTab shows org threat banner when organ_threat.present=true

### Gaps 4+6 — South Asian CVD 1.4× + organ threat ⚠ Pending Dr. Ajay sign-off
- v5.4 system prompt deployed — Dr. Ajay + Rakesh to validate before go-live
- OrganThreatAssessor Java service deployed (downgrades HIGH without organ threat)

### Gap 5 — CTA concurrency limit ✅
- MAX_CONCURRENT_HIGH_FRICTION_CTAS = 3 enforced in TriageActionOrchestrator

### Disease Risk tab ✅
- RiskTab reads `claudeRawResponse.diseaseRisks` when available (v5.4)
- Falls back to marker-derived logic for legacy records

### Draw-date axis fix ✅
- DoctorTriageView uses `report.drawDate || report.createdAt`
- Trajectory X-axis shows actual blood draw date (not triage creation date)
- Verified: Sehwag shows "10 Nov 2022" correctly

### Previu Age widget ✅ (partial)
- PreviuAgeWidget in DoctorTriageView under "PREVIU AGE" expandable section
- Fetches `GET /api/previu-age/{patientId}` using API_BASE
- Rahul Dravid: 46.5 years biological age, +3.5 delta computed and in DB
- ⚠ **PENDING**: Display rendering issue — BigDecimal values not formatting correctly
  in widget (shows blank/YTS instead of 46.5/+3.5). `toFixed(1)` fix deployed but
  still not rendering. Root cause under investigation — likely stale Vercel cache
  or `data.previuAgeYears` null despite DB having the value.

---

## 🔧 Remaining TODO (Frontend)

### Critical / blocking
- [ ] **Previu Age widget display** — `previuAgeYears`, `ageDeltaYears`, `chronologicalAgeYears`
  not rendering despite data in DB. `toFixed(1)` formatting fix deployed. Still showing
  blank/YTS. Next step: check actual JSON response in browser DevTools Network tab for
  the `/api/previu-age/{patientId}` call. Confirm field names match widget expectations.
  Workaround: query `SELECT * FROM previu_age WHERE patient_id = '2a4c01ca...'` to verify
  DB row, then check Network response to see if API is returning nulls.

### Sprint 10 roadmap
- [ ] **Longitudinal Health Graph UI** — `PatientHealthTimeline` at `/patient/timeline`
- [ ] **Previu Age in patient portal** — show score + delta to patient (The Constitution §VI:
  "primary retention metric"). Design needed.
- [ ] **YoY delta** — will populate after second annual Previu Age score (need 2+ scores)
- [ ] **Wearable connect UI** — patient Terra widget flow (Sprint 9 backend PoC pending)

### Ongoing
- [ ] `PreCallBriefingPage.js` — renders without AppShell (no nav chrome)
- [ ] Doctor mobile bottom tab bar — DoctorBottomTabBar component not built
- [ ] DoctorTriageReportsPage (`/doctor/triage-reports`) — route exists, not reachable
- [ ] Analytics page at `/doctor/analytics` — stub needed
- [ ] Fix stale comment in `doctorApi.js` — says `doctorId` but passes `doctorEmail`
- [ ] Navigator login — "Forgot password?" fires nothing
- [ ] `@NotBlank` on DoctorActionItem.description (TC-28)

---

## 📐 Conventions & Decisions (Frontend)

> Newest first.

### Sprint 9 — 10 June 2026

- **`API_BASE` constant in DoctorTriageView** — defined at top: `process.env.REACT_APP_API_URL || 'https://previuagenticplatform-production.up.railway.app/api'`. Always pass as `apiBase` prop to sub-components that use `fetch()` directly (not Axios).
- **Token key is `previu_token`** — `localStorage.getItem('previu_token')`. Widgets using raw `fetch()` (not Axios) must look for this key, not `'token'`. Axios interceptor handles this automatically via `api.js`.
- **BigDecimal from API → always `parseFloat().toFixed(1)`** — Spring Jackson serializes Java `BigDecimal` as full-precision floats (e.g. `46.456796380090495`). Frontend must call `parseFloat(val).toFixed(1)` before display.
- **EscalationSlaBadge cleanup** — `setInterval` must always return `clearInterval` in useEffect cleanup. Forgetting causes memory leak on triage view unmount.
- **PreviuAgeWidget 204 = no score yet** — `fetch` returns 204 No Content when patient has <2 draws. Widget shows fallback message. Not an error. 200 = score computed and ready.
- **drawDate fallback chain** — `report.drawDate || report.createdAt`. Never use `createdAt` alone for trajectory X-axis — triage creation date ≠ blood draw date.
- **Disease Risk tab source label** — show `'· AI-computed from report'` when `claudeRawResponse.diseaseRisks` is present, `'· Estimated from markers'` for fallback. Never show both simultaneously.

### Sprint 8 — 08 June 2026
- (existing entries unchanged — see original file)
