# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 27 June 2026 — Sprint 13 (27 Jun PM) — show_marker_trend multi-marker widget rendering fixed (React 18 stale closure), multi-widget injection (up to 3 charts), CORS GET fix, tool loop 5→8, chatService trim fix, toolRouter debug logs for HbA1c.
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
│
├── services/
│   ├── chatService.js              ← UPDATED Sprint 13 (27 Jun 2026 PM)
│   │   Tool loop: 8 iterations (was 5)
│   │   onToolResult: passes RAW result for show_marker_trend (full dataPoints for widget)
│   │     passes trimmed JSON for all other tools
│   │   trimToolResult for show_marker_trend:
│   │     SENDS COMPACT SUMMARY TO CLAUDE (not full dataPoints — was causing timeout)
│   │     marker_trend_multi: { type, markerNames, summary: { LDL: { drawCount, latestValue } } }
│   │     marker_trend: keeps full dataPoints (single marker — small enough)
│   │   trimToolResult for search_slots: dedup by hour, max 15, note says LIST ALL
│   │   trimToolResult for get_panel_pricing: preserves skuId, skuType, skuName
│   │
│   └── toolRouter.js               ← UPDATED Sprint 13 (27 Jun 2026 PM)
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
│
├── pages/
│   └── PatientLabTestsPage.jsx     ← Shows orders from /api/lab-test-orders
│       Orders placed via HealthBot now visible here (Sprint 13 persistence fix)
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
| `patients[].contactNumber` | Plain 10 digits |

---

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

- [ ] **HbA1c marker name** — check console for `[toolRouter] availableMarkers` log to see exact stored name
- [ ] **PatientLabTestsPage** — show panel name, appointment date from child tables
- [ ] **`show_marker_trend`** — Dr. Ajay sign-off (Constitution §III)
- [ ] **`get_panel_pricing`** — Dr. Ajay sign-off (Constitution §1.3)
- [ ] **PatientLayout sidebar → bottom tab bar** — mobile UX
- [ ] **WATI `navigator_action_plan` template** — Anush
- [ ] **`previu.doctor.ajay.navigatorId`** — switch from Saju's UUID
- [ ] **Add `--teal`, `--teal-bg` to `index.css`**

---

## 📐 Conventions & Decisions

> Newest first.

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
