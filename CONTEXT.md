# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 12 June 2026 (Sprint 10 complete — RF server-side, Previu Age live, My Health Timeline, routing fixes, AMBER guard, BiomarkerFusion wired)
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
| Dr Sajuuu John | saju@previu.health | Previu@2026 | DOCTOR | /nav-login |
| Patient | phone + OTP | — | PATIENT | /login |

### Key test patients
| Name | UUID | Notes |
|---|---|---|
| Rahul Dravid | `2a4c01ca-2322-4a62-8a13-bff9cb85fba0` | 5 draws, age=43, Previu Age=46.8, delta=+3.8, eGFR critically low |
| Virender Sehwag | `ff151861-8f39-4cf1-91cd-4c1fa1537b23` | First draw. Backfilled to MODERATE by V23. Not a valid first-draw LOW test patient. |

---

## 🏗 Tech Stack

| Layer | Detail |
|---|---|
| Framework | React 18.2 |
| Routing | React Router v6.22 |
| HTTP client | Axios 1.6.7 |
| Styling | Custom CSS design system — no Tailwind, no MUI |
| Auth | JWT stored in `localStorage` as `previu_token` |
| ML Model | **Server-side** — `POST /api/rf-score` (RFModel.js deleted Sprint 10) |
| Deploy | Vercel — `npx vercel deploy build --prod` |

---

## 🎨 Design Tokens (key)

```css
--brand-dark: #0d1e35  --brand-accent: #b8843a
--bg-canvas: #f0ece4   --bg-surface: #ffffff  --bg-subtle: #f7f4ef
--text-primary: #1a1a2e  --text-secondary: #4a5568  --text-muted: #8a8f9a
--green: #2d7a4f  --amber: #b8843a  --red: #c0392b  --purple: #6c3fa0
--font-body: 'DM Sans'  --font-display: 'Playfair Display'  --font-mono: 'DM Mono'
--radius-md: 10px  --radius-lg: 16px

/* Doctor portal (DoctorPortal.css) */
--dp-navy: #0d1e35  --dp-gold: #b8843a  --dp-amber: #7a4f08
--dp-surface: #ffffff  --dp-border: #e5e1d8  --dp-muted: #6b7280
```

---

## 📁 Key File Structure

```
previu-frontend/
├── src/
│   ├── components/
│   │   ├── labtriage/
│   │   │   ├── LabTriageEngine.js      ← Sprint 10: RF → POST /api/rf-score
│   │   │   │                              extractRfFeatures() inlined, FEATURE_IMPORTANCE inlined
│   │   │   └── RFModel.js              ← DELETED Sprint 10 (git rm — IP protection)
│   │   ├── healthrecords/
│   │   │   └── useAutoTriage.js        ← Sprint 10: RF → POST /api/rf-score, no fallback
│   │   ├── doctor/
│   │   │   └── DoctorTriageView.jsx    ← Sprint 10: PreviuAgeWidget fetch fixed (double /api/ bug)
│   │   │                                  null-safe deltaVal, lifestyle proxy disclosure
│   │   └── PatientLayout.js            ← Sprint 10: My Health Story + My Biological Age nav items
│   ├── pages/
│   │   ├── PatientHealthTimeline.jsx   ← NEW Sprint 10: /patient/timeline
│   │   │                                  IP Strategy Layer 5 Action #12 — "emotional moat"
│   │   │                                  Section 1: Previu Age trajectory + sparkline
│   │   │                                  Section 2: Risk per draw (deduped by healthRecordId)
│   │   │                                  Section 3: Marker trends (2+ draws, non-normal)
│   │   │                                  Uses GET /api/patients/{id}/triage-history (patient JWT)
│   │   ├── PatientPreviuAgePage.jsx    ← NEW Sprint 10: /patient/previu-age
│   │   │                                  Biological age, delta, YoY, 5 dimension bars
│   │   ├── DoctorTriageReportsPage.jsx ← Sprint 10: PreviuAgeSummary widget added at top
│   │   │                                  route /doctor/triage-reports now live (was Placeholder)
│   │   └── PreCallBriefingPage.js      ← Sprint 10: wrapped in AppShell
│   └── App.js                          ← Sprint 10: /patient/timeline, /patient/previu-age added
│                                          /doctor/triage-reports fixed (was Placeholder)
└── tests/
    ├── lib.js                          ← Sprint 10: 150s AbortController timeout on api()
    └── suite/
        ├── tc83-llmclient.js           ← TC-83–TC-92 ✅
        ├── tc93-biomarker-fusion.js    ← TC-93–TC-102 ✅
        └── tc103-layer9-priority.js    ← TC-103–TC-112 ✅
```

---

## 🔌 API Surface

### Patient endpoints (patient JWT)
```
GET  /api/previu-age/{patientId}              ← Latest Previu Age (204 if <2 draws)
GET  /api/previu-age/{patientId}/history      ← All scores oldest-first
GET  /api/patients/{patientId}/triage-history ← All triage results — patient JWT ✅
                                                 ⚠ NOT /api/doctor/triage-reports (DOCTOR only → 403)
```

### RF Scoring
```
POST /api/rf-score     ← 47-tree RF (was in-browser RFModel.js)
```

### API pattern
```js
const API_BASE = process.env.REACT_APP_API_URL
  || 'https://previuagenticplatform-production.up.railway.app/api';

// ⚠ PreviuAgeWidget: ${API_BASE}/previu-age/${patientId}
// NOT ${API_BASE}/api/previu-age/... (double /api/ = 500 error)

const token = localStorage.getItem('previu_token') || localStorage.getItem('token');
```

---

## 🧪 Integration Tests

112 tests. Run: `node tests/run.js <suite>`

| Suite | Tests | Status |
|---|---|---|
| auth | TC-01–TC-04 | ✅ |
| llmclient | TC-83–TC-92 | ✅ |
| biomarker | TC-93–TC-102 | ✅ |
| layer9 | TC-103–TC-112 | ✅ |

```bash
node tests/run.js auth llmclient biomarker layer9
# 44 passing, 0 failing
```

TC-103/TC-109 previously timed out (190s/84s). Fixed by 150s AbortController in `lib.js`.

---

## 🏃 Sprint 10 Summary (12 June 2026)

### RF model server-side ✅
- `RFModel.js` deleted — 47 trees no longer in JS bundle (IP protection)
- `useAutoTriage.js` + `LabTriageEngine.js` call `POST /api/rf-score`
- `extractRfFeatures()` inlined — no fallback

### Previu Age widget live ✅
- Doctor portal: 46.8 yrs, +3.8 delta, 5 dimensions, lifestyle disclosure
- `/api/api/` double-prefix bug fixed
- `deltaVal` null-safe — N/A not blank when `chronologicalAgeYears` null

### Patient portal — IP Layer 5 ✅
- `PatientHealthTimeline` — `/patient/timeline` — "My Health Story"
- `PatientPreviuAgePage` — `/patient/previu-age` — "My Biological Age"
- Both in patient nav (HEALTH section)
- Dedup by `healthRecordId` (not `drawDate`) in timeline

### Routing fixes ✅
- `/doctor/triage-reports` — live (was Placeholder)
- `PreCallBriefingPage` — AppShell wrapper added

### BiomarkerFusion wired ✅ (backend)
### Second consecutive AMBER guard ✅ (backend)
### MAX_TOKENS 2500 → 4000 ✅ (backend — TC-102 fix)

---

## 🔧 Remaining TODO

- [ ] **`git rm src/components/labtriage/RFModel.js`** — still in repo, IP exposure
- [ ] **WATI `sendTemplate`** — pending Anush template approval
- [ ] **`previu.doctor.ajay.navigatorId`** → Dr. Ajay's UUID (Railway env)
- [ ] **`ESCALATION_DOCTOR_PHONE`** → Dr. Ajay's number (Railway env)
- [ ] Doctor mobile bottom tab bar
- [ ] Symptom log patient UI
- [ ] Disease Risk tab ErrorBoundary wrap

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 10 — 12 June 2026

- **RF model is server-side only** — `POST /api/rf-score`. No client fallback. Silent fallback gives false clinical confidence.

- **`extractRfFeatures(claudeMarkers)`** — inline in `useAutoTriage.js` + `LabTriageEngine.js`. Substring match on marker names. Replaces deleted `parseMarkersForRF` from `RFModel.js`.

- **`PreviuAgeWidget` fetch URL** — `${API_BASE}/previu-age/${patientId}`. NOT `${API_BASE}/api/previu-age/...`. `API_BASE` already ends with `/api`.

- **Patient triage history** — `GET /api/patients/{id}/triage-history` with patient JWT. `/api/doctor/triage-reports` requires DOCTOR/NAVIGATOR/ADMIN — patient JWT gets 403.

- **Timeline dedup by `healthRecordId`** — not `drawDate`. Multiple uploads same day = different `healthRecordId`. Re-runs same record = same `healthRecordId`, keep latest `createdAt`.

- **`BigDecimal` null-safe** — `data.field != null ? parseFloat(data.field).toFixed(1) : '—'`. Never `parseFloat(val ?? 0)` — hides null as `0.0`.

- **150s AbortController in `lib.js`** — all `api()` calls. Prevents "fetch failed" on slow Claude responses. Clean error: "Request timed out after 150s — Claude may be under load. Retry."

- **`DoctorTriageReportsPage` route fixed** — `DoctorTriageReportsPage` was imported on line 50 of App.js but route still rendered `<Placeholder>`. One-line fix.

### Sprint 10 — 11 June 2026

- **TC-65 Sehwag not valid first-draw LOW** — V23 backfilled all to MODERATE. Scan for `drawCount=1 AND confidenceLevel=LOW`.
- **TC-103 is P0 clinical safety test** — CRITICAL without organ threat = Constitution §III violation.
- **Layer 9/10 fields** — `previu_state` (5 states), `priority_score`, `priority_score_breakdown`, `claude_suggested_risk_level` in triage response.

### Sprint 9 — 10 June 2026

- **`API_BASE` constant** — always `process.env.REACT_APP_API_URL || 'https://...railway.app/api'`.
- **Token: `previu_token`** not `'token'`.
- **`BigDecimal`** → `parseFloat().toFixed(1)` before display.
- **`PreviuAgeWidget` 204** = no score yet (not error).
- **`drawDate` fallback** — `report.drawDate || report.createdAt`.
