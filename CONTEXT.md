# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 27 June 2026 — Sprint 13 (25–27 Jun) — Lab ordering end-to-end complete, SKU ID format fix, slot truncation fix, XML leak fix, document placeholder fix, confirmation summary step, tool re-fetch prevention, order visible on /patient/lab-tests.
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
| Dr Sajuu John | sad@saw.com | Pass1234! | DOCTOR | /nav-login |
| Patient (Rahul Dravid) | phone: see below | OTP or password | PATIENT | /login |
| Patient (Sajesh — new) | Registered 17 Jun | — | PATIENT | /login |

**⚠ Doctor test credentials:** `sad@saw.com` / `Pass1234!` — use in `tests/.env` as `DOCTOR_EMAIL` / `DOCTOR_PASSWORD`. This account has 3 patients assigned (Monicali Yadav, Virender Sehwag, Rahul Dravid).

### Key test patients
| Name | UUID | Notes |
|---|---|---|
| Monicali Yadav | `9d0eb9ec-a6c8-4e83-987d-ba2f5fd2ddcf` | Primary test patient for HealthBot ordering flow. Pincode 560078, JP Nagar. Phone 9686836124. |
| Rahul Dravid | `2a4c01ca-2322-4a62-8a13-bff9cb85fba0` | 5 draws, Previu Age=46.8, delta=+3.8. Used in chat tests. Encrypted columns cleared 18 Jun. |
| Virender Sehwag | `ff151861-8f39-4cf1-91cd-4c1fa1537b23` | First draw. V23 backfilled to MODERATE. Not valid for first-draw LOW tests. |

---

## 🏗 Tech Stack

| Layer | Detail |
|---|---|
| Framework | React 18.2 |
| Routing | React Router v6.22 |
| HTTP client | Axios 1.6.7 (navigator portal) · `fetch()` (patient pages) |
| Styling | Custom CSS design system — no Tailwind, no MUI |
| Auth | JWT in `localStorage` as `previu_token` (navigator) · `previu_patient` + `previu_token` (patient) |
| ML Model | Server-side — `POST /api/rf-score` |
| Deploy | Vercel — `npx vercel deploy build --prod` |

---

## 🎨 Design Tokens (key)

```css
--brand-dark: #0d1e35  --brand-accent: #b8843a
--bg-canvas: #f0ece4   --bg-surface: #ffffff  --bg-subtle: #f7f4ef  --bg-hover: #ede8df
--text-primary: #1a1a2e  --text-secondary: #4a5568  --text-muted: #8a8f9a  --text-inverse: #ffffff
--green: #2d7a4f   --green-bg: #e8f5ee
--amber: #b8843a   --amber-bg: #fdf3e3
--red: #c0392b     --red-bg: #fdecea
--blue: #0d1e35    --blue-bg: #e8edf5
--purple: #6c3fa0  --purple-bg: #f3ecfd
--font-body: 'DM Sans'  --font-display: 'Playfair Display'  --font-mono: 'DM Mono'
--radius-md: 10px  --radius-lg: 16px

/* Chat / teal accent (Sprint 13 — add to index.css) */
--teal:      #0d9488
--teal-bg:   #f0fdfa
--teal-dark: #134e4a
--yellow-bg: #fef9c3
```

**⚠ No hardcoded hex values** (except `AVATAR_PALETTES` and SVG gradient stops). Zero Tailwind. Zero MUI.
**⚠ Chat files use inline `const T = { teal: '#0d9488', ... }` pending full var(--token) migration — known tech debt.**

---

## 📁 Key File Structure

```
previu-frontend/
├── src/
│   ├── hooks/
│   │   └── useChat.js                  ← UPDATED Sprint 13 (25–27 Jun 2026)
│   │       apiMessages now stores full finalMessages (Anthropic-format with tool_use + tool_result)
│   │       sendChatMessage returns { fullText, finalMessages } — setApiMessages(() => finalMessages)
│   │       capturedMarkerTrend: captures show_marker_trend result in onToolResult
│   │       Widget injected only if dataPoints.length > 0
│   │       403/401 on chat → clears localStorage → redirects to /login?reason=session_expired
│   │       onToolResult: captures result?.type === 'marker_trend' even with empty dataPoints
│   │       XML strip regex: covers ALL tag variants (see XML leak fix below)
│   │
│   ├── services/
│   │   ├── chatService.js              ← UPDATED Sprint 13 (25–27 Jun 2026)
│   │   │   sendChatMessage returns { fullText, finalMessages: conversationMessages }
│   │   │   finalMessages = full Anthropic-format array with all tool_use + tool_result blocks
│   │   │   403/401 handler: clears localStorage, redirects to /login?reason=session_expired
│   │   │   show_marker_trend: never truncated in trimToolResult
│   │   │   pruneOldToolResults: strips tool_result content after 12 messages (not tool_use)
│   │   │   pruneCatalogFromHistory: removes list_catalog results from older turns
│   │   │   trimToolResult for search_slots:
│   │   │     FIXED: was slice(0,3) → Claude hallucinated missing slots
│   │   │     Now deduplicates by hour, max 15 slots, note says LIST ALL not just first
│   │   │   trimToolResult for get_panel_pricing:
│   │   │     FIXED: now preserves skuId, skuType, skuName (were being stripped)
│   │   │
│   │   └── toolRouter.js               ← UPDATED Sprint 13 (25–27 Jun 2026)
│   │       ── normaliseSKUId ──
│   │         FIXED: trim + toUpperCase ONLY — spaces and dots PRESERVED
│   │         "AAROGYAM 1.2" is correct; "AAROGYAM12" causes "Invalid Test" from Thyrocare
│   │         Applied in both buildSafeSlotRequest and buildCompleteOrderRequest items maps
│   │       ── Thyrocare slot search ──
│   │         buildSafeSlotRequest: req.timeZone = 'IST' unconditionally
│   │         items: whitelist only id/name/type — never spread full catalog item (leaks booleans)
│   │         name: item.skuName || item.name (skuName from get_panel_pricing preferred)
│   │       ── Thyrocare order creation ──
│   │         buildCompleteOrderRequest:
│   │           city/state → toUpperCase()
│   │           timeZone: 'IST' in appointment block
│   │           email: deleted if missing @
│   │           patients[].email: (p.email || o.email).trim() or undefined
│   │           patients[].contactNumber: normalisePatientContactNumber() → plain 10-digit
│   │           documents: { documentPath: 'document-path-if-any', documentType: 'document-type-if-any' }
│   │             ⚠ 'N/A' caused Thyrocare 500 — use PDF sample placeholder values
│   │           items[].id: normaliseSKUId (trim+uppercase, spaces/dots preserved)
│   │           items[].name: item.skuName || item.name
│   │       ── update_profile ──
│   │         Safe merge: fetch current profile first, merge updates, then PUT
│   │       ── show_marker_trend ──
│   │         Double-encode guard, returns availableMarkers on empty
│   │
│   ├── pages/
│   │   └── PatientLabTestsPage.jsx     ← Reads from /api/lab-test-orders?patientId=&page=0&size=20
│   │       Orders placed via HealthBot now appear here (Sprint 13 persistence fix)
│   │
│   └── components/features/chat/
│       ├── ChatWindow.jsx
│       ├── WelcomeBubble.jsx
│       ├── MessageBubble.jsx           ← TOOL_LABELS rendering source
│       │   TOOL_LABELS: { book_appointment, order_lab_test, update_profile,
│       │                   show_marker_trend, get_panel_pricing }
│       └── MarkerTrendWidget.jsx
```

---

## 🤖 HealthBot Chat — Sprint 13 Architecture

### Critical: `apiMessages` must store full tool history

`apiMessages` (React state) is the message array sent to backend on each turn. It MUST include `tool_use` and `tool_result` blocks. Without this, `wasToolCalled()` in `ChatService.filterToolsForContext()` always returns false → `get_panel_pricing` re-attached every turn.

```js
const { finalMessages } = await sendChatMessage({ ... });
setApiMessages(() => finalMessages); // full Anthropic-format array
```

### Tool flow (5-step ordering — updated 27 Jun)
1. `get_panel_pricing` → returns `skuId`, `skuType`, `skuName` + ask for date in same message
2. `get_profile` + `get_addresses` + `search_slots` simultaneously → show ALL available slots
3. Patient picks time → show **confirmation summary** (panel, date/time, address, masked mobile, email) → "Shall I confirm?"
4. Patient confirms → `create_order` immediately (use `skuId`/`skuType`/`skuName` from step 1)
5. "Booked! ✅ Reference: [orderId]. Fast 8–10 hours."

### Tool re-fetch prevention (27 Jun)
Each tool is called exactly once per conversation:
- `get_panel_pricing`: excluded from tool schema after first call (backend `filterToolsForContext`)
- `get_profile` / `get_addresses`: system prompt rule — never re-fetch after Step 2
- `search_slots`: excluded after `create_order` placed

### XML leak fix (27 Jun)
Claude sometimes outputs `<tool_call>`, `<tool_response>`, `</tool_response>` tags in text. These must be stripped client-side. `useChat.js` XML regex covers all variants:
```js
/<function_calls>|<invoke |<function_calling_result>|<tool_call|<tool_response|<\/tool_/
```
System prompt also explicitly prohibits all these tag variants.

### Thyrocare field rules (CRITICAL)
| Field | Rule |
|---|---|
| `items[].id` | Verbatim Thyrocare catalog ID — spaces and dots PRESERVED. `"AAROGYAM 1.2"` not `"AAROGYAM12"` |
| `items[].type` | `SSKU` or `OFFER` only — from `skuType` in `get_panel_pricing` |
| `items[].name` | `skuName` from `get_panel_pricing` preferred over `item.name` |
| `timeZone` | Always `IST`. Never `Asia/Kolkata` |
| `city` / `state` | Always `UPPERCASE` |
| `patients[].email` | Omit if no valid `@` |
| `patients[].contactNumber` | Plain 10 digits, no `+91-` |
| `documents[].documentPath` | `'document-path-if-any'` — NOT `'N/A'` |
| `documents[].documentType` | `'document-type-if-any'` — NOT `'N/A'` |
| `age` | Always integer (safe merge prevents null) |

---

## ✅ Sprint 13 (25–27 Jun 2026) — Completed

### SKU ID format fix
- `normaliseSKUId()`: was stripping dots/spaces → `"AAROGYAM12"` (WRONG). Now trim+uppercase only → `"AAROGYAM 1.2"` (CORRECT)
- Applied in both `buildSafeSlotRequest` and `buildCompleteOrderRequest`
- `items[].name` now uses `item.skuName || item.name` — prefers catalog name from `get_panel_pricing`

### Slot truncation fix (hallucination root cause)
- `trimToolResult` for `search_slots` was `slice(0, 3)` → Claude only saw 3 of 57 slots → hallucinated "only 5 AM available"
- Fix: deduplicate by hour, send up to 15 representative slots
- `get_panel_pricing` trim now preserves `skuId`, `skuType`, `skuName` (were being dropped)

### XML leak fix
- Claude was outputting `<tool_call>` / `<tool_response>` in chat bubbles
- `useChat.js` XML strip regex expanded to cover all tag variants
- System prompt updated to explicitly list prohibited tags

### Document placeholder fix
- `documents[].documentPath = 'N/A'` was causing Thyrocare 500
- Fixed to use PDF sample values: `'document-path-if-any'` / `'document-type-if-any'`

### Confirmation summary before order creation
- New Step 3: show panel, date/time, address (full), masked mobile (first 6 digits hidden), email
- Ask "Shall I confirm the booking?" — only call `create_order` after patient confirms
- Step numbering: 1 pricing → 2 slots → 3 confirm summary → 4 create order → 5 booked

### Tool re-fetch prevention
- Repeated `addresses`, `panel-pricing`, `search` calls reduced (was 3x each)
- System prompt absolute rules: each tool called exactly once
- Backend `wasToolCalledWithAction()` detects sub-actions to exclude already-called tools

### Lab orders visible on /patient/lab-tests
- `POST /api/labtest/orders` now persists to `lab_test_orders` + child tables
- `patientId` resolved via `findByPhone(principal.getName())` — JWT subject is phone
- All 5 tables populated: orders, partners, appointments, patient_details, plans
- `patient_code` format: `PRV-<uuid>` (PRV- prefix required)

---

## ✅ Sprint 13 (22–24 Jun 2026) — Previously Completed

### Thyrocare order flow fixes
- `timeZone: 'IST'` in both slot search and order creation
- `city`/`state` uppercased
- `patients[].email` omitted if invalid
- `patients[].contactNumber` plain 10-digit
- `addressLine2` populated from `street`

### Panel pricing / SKU fix
- `get_panel_pricing` returns `skuId`, `skuType`, `skuName`
- `skuType` mapped: catalog `"profile"` → `"SSKU"`, `"test"` → `"OFFER"`

### apiMessages critical fix
- `sendChatMessage` returns `{ fullText, finalMessages }`
- Full tool history preserved across turns

### update_profile safe merge
- Fetches current profile before PUT → prevents `age=null` crash

### show_marker_trend improvements
- Double-encode guard, `availableMarkers` returned on empty

### 403 session handling
- Detects 403/401 → clears localStorage → redirects to login

---

## ✅ Sprint 13 (18 Jun 2026) — Previously Completed

- `WelcomeBubble.jsx` — teal gradient banner, SVG icons, yellow health tip card
- `ChatWindow.jsx` v4 — Figma redesign, useNavigate, 2-step clear, useMemo separators
- `ChatPage.jsx` — parallel summary fetch, sessionStorage pre-fill, ErrorBoundary
- `HealthProfileForm.jsx` — shared health profile form
- `PatientLayout.js` — "✏️ Complete your profile" nudge
- `RegisterPage.js` — phone pre-fill, validatePhone(), type="tel"

---

## 🔧 Remaining TODO (Sprint 14)

- [ ] **Fix care plan description format** — `TriageActionOrchestrator` stores prefix (backend fix)
- [ ] **Dr. Ajay sign-off on WelcomeBubble copy**
- [ ] **Add `--teal`, `--teal-bg`, `--teal-dark`, `--yellow-bg` to `index.css`**
- [ ] **`show_marker_trend` widget** — Investigate marker name matching
- [ ] **PatientLabTestsPage** — Display panel name, appointment date/time from child tables
- [ ] **PatientLayout.js sidebar → bottom tab bar** — Mobile UX improvement
- [ ] **`type: "module"` in `package.json`**
- [ ] **Switch `previu.doctor.ajay.navigatorId`** — Saju's UUID → Dr. Ajay's actual UUID
- [ ] **Legacy 10-digit phone normalisation** — one-time SQL after Rakesh sign-off
- [ ] **Terra wearable integration** — intern PoC scoped
- [ ] **WATI `navigator_action_plan` template** — pending Anush approval

---

## ⚠ Pre-go-live Sign-offs Required

### Dr. Ajay Kumar
- [ ] **`patient-chat-system-prompt-v1.1.txt`** — system prompt with triage context injection
- [ ] **`show_marker_trend` tool + `MarkerTrendWidget`** — data display only, no clinical interpretation
- [ ] **`get_panel_pricing` tool + `PanelDefinitionService`** — Constitution §1.3

### Rakesh Menon + Dr. Ajay Kumar (joint)
- [ ] **`lab_addon_test_pricing.actual_price_inr`** — all 50 tests use estimated prices
- [ ] **`LabCatalogSyncService`** — confirm Railway outbound connectivity before production enable

---

## ⚠ Operational Blockers

- [ ] **`previu.doctor.ajay.navigatorId`** — Railway env var still set to Saju's UUID
- [ ] **`application.properties` secret cleanup** — hardcoded API keys committed
- [ ] **WATI `navigator_action_plan` template** — pending Anush approval
- [ ] **Thyrocare sandbox slots** — limited availability in sandbox; confirm production

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 13 — 27 June 2026

- **Thyrocare SKU IDs contain spaces and dots** — `"AAROGYAM 1.2"` not `"AAROGYAM12"`. `normaliseSKUId()` must ONLY `trim().toUpperCase()`. Stripping causes `"Invalid Test"` error.

- **`documents` placeholder must match Thyrocare PDF sample** — `'document-path-if-any'` / `'document-type-if-any'`. `'N/A'` causes 500.

- **Slot trimming was root cause of hallucination** — `slice(0, 3)` + "present only the first slot" instruction made Claude tell patients "only 5 AM available" when 7 AM, 8 AM etc. existed. Fix: deduplicate by hour, max 15, instruct Claude to list ALL.

- **`get_panel_pricing` trim must preserve `skuId`/`skuType`/`skuName`** — Previously stripped, causing Claude to fabricate item IDs.

- **Confirmation summary step before `create_order`** — Show panel + address + masked mobile + email. Never go straight to create_order after slot selection.

- **Tool calls repeated 3x** — Root cause: new confirmation turn triggered fresh reasoning loop. Fix: system prompt absolute rules + backend `wasToolCalledWithAction()`.

- **XML tags `<tool_call>` / `<tool_response>` leak into chat** — Regex in `useChat.js` must cover closing `</tool_` tags and `<tool_response` in addition to existing patterns.

- **Lab orders now persist to DB and appear on `/patient/lab-tests`** — Backend `LabTestServiceImpl.persistOrderRecord()` called after successful Thyrocare response. JWT subject is phone → `findByPhone()` resolves `patientId`.

### Sprint 13 — 24 June 2026

- **`apiMessages` must store full Anthropic-format messages** — `tool_use` + `tool_result` blocks must be preserved.
- **`sendChatMessage` returns `{ fullText, finalMessages }`.**
- **Thyrocare type vocabulary mismatch** — Catalog `"profile"` → order `"SSKU"`.
- **Panel code ≠ Thyrocare search query** — `PanelDefinitionService` has hardcoded `thyrocareSkuQuery`.
- **`patients[].email = ""` causes Thyrocare 500** — Omit entirely.
- **`timeZone: 'IST'` must be set unconditionally.**
- **Safe merge on `update_profile`** — Always fetch before PUT.
- **403 on chat = session expiry.**
- **Shared `HttpClient` poisoning** — Fresh instance per call for external APIs.

### Sprint 13 — 18 June 2026
- **`postLoginRoute()` 3-branch logic.**
- **`refreshPatient()` mandatory after writing `previu_patient`.**
- **`TOOL_LABELS` rendering source is `MessageBubble.jsx`.**

### Sprint 13 — 17 June 2026
- **Chat architecture: thin shell pattern.**
- **WelcomeBubble is UI-only — never in `apiMessages`.**
- **`type="button"` on all `<button>` elements.**
- **Token: `previu_token`** not `'token'`.

### Sprint 12 — 16 June 2026
- **`POST /api/public/patients` body shape** — `{ patient: {...}, consentGiven: true }`.
- **Patient login path is `/api/patient-auth/login`.**
- **`PatientAppShell` not `PatientLayout`** — Only named export that works.

### Sprint 10–11 — June 2026
- **`API_BASE` constant** — always `process.env.REACT_APP_API_URL || 'https://...railway.app/api'`.
- **`useRef(false)` stale-closure guard** — All patient pages use `const fetchedRef = useRef(false)`.
