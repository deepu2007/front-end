# Previu Platform — Frontend Context

> Single source of truth for the **frontend** repo only.
> Read this at the start of every new frontend chat session.
> Last updated: 24 June 2026 — Sprint 13 (22–24 Jun) — HealthBot lab ordering flow, Thyrocare order fixes, finalMessages sync, timezone IST, panel pricing skuId/skuType/skuName, WATI OTP template fix, 403 session redirect, show_marker_trend diagnostic improvements.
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
| Monicali Yadav | `9d0eb9ec-a6c8-4e83-987d-ba2f5fd2ddcf` | Primary test patient for HealthBot ordering flow. Pincode 560078, JP Nagar. |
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
│   │   └── useChat.js                  ← UPDATED Sprint 13 (24 Jun 2026)
│   │       apiMessages now stores full finalMessages (Anthropic-format with tool_use + tool_result)
│   │       sendChatMessage returns { fullText, finalMessages } — setApiMessages(() => finalMessages)
│   │       capturedMarkerTrend: captures show_marker_trend result in onToolResult
│   │       Widget injected only if dataPoints.length > 0
│   │       403/401 on chat → clears localStorage → redirects to /login?reason=session_expired
│   │       onToolResult: captures result?.type === 'marker_trend' even with empty dataPoints
│   │
│   ├── services/
│   │   ├── chatService.js              ← UPDATED Sprint 13 (24 Jun 2026)
│   │   │   sendChatMessage returns { fullText, finalMessages: conversationMessages }
│   │   │   finalMessages = full Anthropic-format array with all tool_use + tool_result blocks
│   │   │   403/401 handler: clears localStorage, redirects to /login?reason=session_expired
│   │   │   show_marker_trend: never truncated in trimToolResult
│   │   │   pruneOldToolResults: strips tool_result content after 12 messages (not tool_use)
│   │   │   pruneCatalogFromHistory: removes list_catalog results from older turns
│   │   │
│   │   └── toolRouter.js               ← UPDATED Sprint 13 (24 Jun 2026)
│   │       ── Thyrocare slot search ──
│   │       buildSafeSlotRequest: req.timeZone = 'IST' unconditionally (overrides Asia/Kolkata)
│   │       ── Thyrocare order creation ──
│   │       buildCompleteOrderRequest:
│   │         city/state → toUpperCase() (Thyrocare requires BANGALORE/KARNATAKA)
│   │         timeZone: 'IST' in appointment block
│   │         email: deleted if missing @ (empty string causes Thyrocare 500)
│   │         patients[].email: (p.email || o.email).trim() or undefined (never empty string)
│   │         patients[].contactNumber: normalisePatientContactNumber() → plain 10-digit
│   │         documents: { documentPath: 'N/A', documentType: 'N/A' } (not empty strings)
│   │         normaliseSKUId(): strips dots/spaces, uppercases → AAROGYAM12 not AAROGYAM1.2
│   │       ── update_profile ──
│   │         Safe merge: fetch current profile first, merge updates, then PUT
│   │         Prevents age=null crash on partial updates
│   │       ── show_marker_trend ──
│   │         Double-encode guard: JSON.parse twice if still a string
│   │         Returns { type: 'marker_trend', dataPoints: [], availableMarkers: [...] } on empty
│   │         Console logs for debugging marker name matching
│   │
│   ├── components/
│   │   ├── ConsentCapture.jsx
│   │   ├── ErrorBoundary.jsx
│   │   ├── HealthProfileForm.jsx
│   │   ├── PatientLayout.js
│   │   └── features/chat/
│   │       ├── ChatWindow.jsx
│   │       ├── WelcomeBubble.jsx
│   │       ├── MessageBubble.jsx       ← TOOL_LABELS rendering source (not useChat.js)
│   │       │   TOOL_LABELS: { book_appointment, order_lab_test, update_profile,
│   │       │                   show_marker_trend, get_panel_pricing }
│   │       └── MarkerTrendWidget.jsx
```

---

## 🤖 HealthBot Chat — Sprint 13 Architecture

### Critical: `apiMessages` must store full tool history

`apiMessages` (React state) is the message array sent to backend on each turn. It MUST include `tool_use` and `tool_result` blocks, not just plain text. Without this, `wasToolCalled()` in `ChatService.filterToolsForContext()` always returns false → `get_panel_pricing` re-attached every turn.

**Pattern:**
```js
const { finalMessages } = await sendChatMessage({ ... });
setApiMessages(() => finalMessages); // full Anthropic-format array
```

### Tool flow (4-step ordering)
1. `get_panel_pricing` → returns `skuId`, `skuType`, `skuName` + ask for date/time in same message
2. `get_profile` + `get_addresses` + `search_slots` simultaneously → show options
3. Patient confirms → `create_order` immediately (use `skuId`/`skuType`/`skuName` from step 1)
4. "Booked! ✓ Reference: [orderId]"

### Tool schema filtering (backend)
`ChatService.filterToolsForContext()`:
- Removes `get_panel_pricing` after first call (panel pricing done)
- Removes `search_slots` after `create_order` placed
- Requires full tool history in `apiMessages` to work — see above

### Thyrocare field rules (CRITICAL)
| Field | Rule |
|---|---|
| `items[].id` | Use `skuId` from `get_panel_pricing` (e.g. `AAROGYAM12`). NEVER `T2`. |
| `items[].type` | Use `skuType` from `get_panel_pricing` — `SSKU` or `OFFER` only |
| `items[].name` | Use `skuName` from `get_panel_pricing` (Thyrocare catalog name) |
| `timeZone` | Always `IST`. Never `Asia/Kolkata`. Normalised in `buildSafeSlotRequest` + `buildCompleteOrderRequest` |
| `city` / `state` | Always `UPPERCASE` (BANGALORE, KARNATAKA) |
| `patients[].email` | Omit if no valid `@` — empty string causes Thyrocare 500 |
| `patients[].contactNumber` | Plain 10 digits, no `+91-` prefix |
| `documents[].documentPath` | `'N/A'` not `''` |
| `age` | Always an integer (never null — `update_profile` safe merge prevents this) |

---

## ✅ Sprint 13 (22–24 Jun 2026) — Completed

### Thyrocare order flow fixes
- `timeZone: 'IST'` in both `buildSafeSlotRequest` and `buildCompleteOrderRequest`
- `normaliseSKUId()` strips dots/spaces, uppercases
- `city`/`state` uppercased
- `patients[].email` omitted if invalid (was `""` → Thyrocare 500)
- `documents` use `'N/A'` placeholder not empty strings
- `patients[].contactNumber` plain 10-digit via `normalisePatientContactNumber()`
- `addressLine2` populated from `street` when available

### Panel pricing / SKU fix
- `get_panel_pricing` now returns `skuId`, `skuType`, `skuName` from Thyrocare catalog
- `skuType` correctly mapped: catalog `"profile"` → order `"SSKU"`, `"test"` → `"OFFER"`
- `T2` Thyrocare query hardcoded to `"Aarogyam 1.2"` in `PanelDefinitionService` (not `"T2"`)
- Claude instructed to use `skuId`/`skuType`/`skuName`, never panel codes

### apiMessages critical fix
- `sendChatMessage` returns `{ fullText, finalMessages }`
- `useChat.js` sets `setApiMessages(() => finalMessages)` — full tool history preserved
- Fixes `wasToolCalled()` always returning false → `get_panel_pricing` called every turn

### update_profile safe merge
- Fetches current profile before PUT → merges → prevents `age=null` NOT NULL crash

### show_marker_trend improvements
- Double-encode guard on `claudeRawResponse` parse
- Returns `{ type: 'marker_trend', dataPoints: [], availableMarkers }` even on empty (not `{ error }`)
- Console diagnostic logging for marker name matching

### 403 session handling
- `chatService.js` detects 403/401 → clears `localStorage` → redirects to `/login?reason=session_expired`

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
- [ ] **Dr. Ajay sign-off on WelcomeBubble copy** — Patient-facing copy needs clinical review
- [ ] **Add `--teal`, `--teal-bg`, `--teal-dark`, `--yellow-bg` to `index.css`**
- [ ] **`show_marker_trend` widget** — Investigate `claudeRawResponse` marker name matching (availableMarkers diagnostic now returned)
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
- [ ] **`lab_addon_test_pricing.actual_price_inr`** — all 50 tests use estimated prices; Thyrocare per-test rates needed
- [ ] **`LabCatalogSyncService`** — confirm Railway outbound connectivity before production enable

---

## ⚠ Operational Blockers

- [ ] **`previu.doctor.ajay.navigatorId`** — Railway env var still set to Saju's UUID; switch before go-live
- [ ] **`application.properties` secret cleanup** — hardcoded API keys committed; rotate before go-live
- [ ] **WATI `navigator_action_plan` template** — pending Anush approval
- [ ] **Thyrocare sandbox slots** — pincode 560078 has very limited slot availability in sandbox; confirm production availability

---

## 📐 Conventions & Decisions

> Newest first.

### Sprint 13 — 24 June 2026

- **`apiMessages` must store full Anthropic-format messages** — `tool_use` + `tool_result` blocks must be preserved across turns. Storing only plain text causes `wasToolCalled()` to always return false, making `filterToolsForContext` ineffective.

- **`sendChatMessage` returns `{ fullText, finalMessages }`** — `useChat.js` uses `finalMessages` to replace `apiMessages` entirely after each turn.

- **Thyrocare type vocabulary mismatch** — Catalog API returns `"profile"`, `"test"`, `"combo"`. Order API requires `"SSKU"`, `"OFFER"`. Never pass catalog type directly to create_order.

- **Panel code ≠ Thyrocare search query** — Searching Thyrocare catalog with `"T2"` returns wrong SKU. `PanelDefinitionService` has hardcoded `thyrocareSkuQuery` per panel (T2 → `"Aarogyam 1.2"`).

- **`patients[].email = ""` causes Thyrocare 500** — Omit the field entirely (set to `undefined`) rather than sending empty string.

- **`timeZone: 'IST'` must be set unconditionally** — Claude always sends `"Asia/Kolkata"`. Override in both `buildSafeSlotRequest` and `buildCompleteOrderRequest`. No conditional check.

- **Safe merge on `update_profile`** — Always fetch current profile before PUT. Sending partial updates wipes unchanged fields including `age` (NOT NULL constraint).

- **403 on chat = session expiry** — Clear localStorage + redirect to login. Do not show "Chat unavailable" error.

- **Shared `HttpClient` poisoning** — After any timeout, a shared `HttpClient` instance can enter broken state. Use fresh `HttpClient` per call for external APIs (WATI, Claude stream).

### Sprint 13 — 18 June 2026

- **`postLoginRoute()` 3-branch logic** — `previu_onboarding_complete` → chat; skipped → onboarding; neither → onboarding first-time.
- **`refreshPatient()` mandatory after writing `previu_patient`** — Same-tab localStorage writes don't fire `storage` event.
- **`HealthProfileForm` is single source of truth for health profile UI.**
- **`TOOL_LABELS` rendering source is `MessageBubble.jsx`** — not `useChat.js`. Two definitions exist; only `MessageBubble.jsx` is what patients see.

### Sprint 13 — 17 June 2026

- **Chat architecture: thin shell pattern** — `ChatPage.jsx` thin shell. SSE logic in `useChat.js` + `chatService.js`. `ChatWindow.jsx` pure UI.
- **WelcomeBubble is UI-only** — Never in `apiMessages`. Claude never sees it.
- **No `window.confirm()` or `window.alert()`** — Use 2-step inline confirmation.
- **`type="button"` on all `<button>` elements.**

### Sprint 12 — 16 June 2026

- **`POST /api/public/patients` body shape** — `{ patient: {...}, consentGiven: true }`.
- **Chat SSE is `text_delta`** — `ClaudeApiClient` rewrites raw Anthropic events.
- **Patient login path is `/api/patient-auth/login`.**
- **`PatientAppShell` not `PatientLayout`** — Only named export that works.

### Sprint 10–11 — June 2026

- **`API_BASE` constant** — always `process.env.REACT_APP_API_URL || 'https://...railway.app/api'`.
- **Token: `previu_token`** not `'token'`.
- **`useRef(false)` stale-closure guard** — All patient pages use `const fetchedRef = useRef(false)`.
