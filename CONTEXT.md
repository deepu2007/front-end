# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 10 July 2026 — Symptom Questionnaire chat integration (Constitution §VIII): `toolRouter.js` gets a new `submit_symptom_answers` handler wired into `executeToolCall()`; `chatService.js` gets a defense-in-depth nudge — detects Claude narrating a save without actually calling the tool (`stop_reason !== 'tool_use'` + save-language regex) and auto-injects one corrective turn, filtered from what the UI renders. New `SymptomLogSection.jsx` component added to `PatientSettingsPage.jsx` as a "📋 Symptom Log" section, mirroring the existing `HealthProfileForm` pattern. See dedicated section below for the full debugging chain — most of the actual root causes for this feature were backend-side, but two real frontend bugs were found and fixed in the process.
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
│   │
│   └── toolRouter.js               ← UPDATED Sprint 14 (9 Jul 2026) + Sprint 13 (27 Jun PM)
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
│
├── pages/
│   ├── PatientLabTestsPage.jsx     ← Shows orders from /api/lab-test-orders
│   │   Orders placed via HealthBot now visible here (Sprint 13 persistence fix)
│   │
│   └── PatientSettingsPage.jsx     ← UPDATED Sprint 14 (9 Jul 2026)
│       NEW: "📋 Symptom Log" <Section>, added right after the existing
│         "🩺 Health Profile" section, same pattern (import + <Section
│         title><Component patient={patient} /></Section>).
│
├── components/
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
| `patients[].contactNumber` | Plain 10 digits |

---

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
