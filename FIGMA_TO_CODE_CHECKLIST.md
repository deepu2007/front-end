# Previu — Figma → Code Review Checklist

> Upload this file into your Claude Project folder.
> Claude must complete this checklist **before sharing any code** generated from a Figma design.
> Last updated: June 2026

---

## How to use this checklist

When sharing a Figma design with Claude, paste this instruction at the top of your message:

```
Before writing any code, work through FIGMA_TO_CODE_CHECKLIST.md section by section
and confirm each item. Flag any gaps or assumptions explicitly. Only then write the code.
```

---

## Section 1 — Design Input Quality

Before writing a single line of code, Claude must confirm:

- [ ] **Frames received** — list every Figma frame provided (e.g. Default, Hover, Loading, Empty, Error, Mobile)
- [ ] **Missing states** — explicitly name any states NOT provided in the Figma input that will need to be coded (loading, empty, error, disabled, mobile). Do not silently invent these.
- [ ] **Ambiguous values** — list any spacing, color, or sizing values that are not explicitly readable from the Figma screenshot. State what assumption is being made and ask for confirmation.

> ⚠️ **Rule:** If a Figma frame is not provided, Claude must NOT invent the design for that state. Instead, Claude must flag it and ask Deepu to provide the frame or approve a proposed fallback.

---

## Section 2 — Design Token Compliance (Previu-specific)

Every generated component must use **only** the following tokens from `src/index.css`. No hardcoded hex values, no invented values.

### Brand Colors
| Token | Value | Usage |
|---|---|---|
| `--brand-dark` | `#0d1e35` | Navy — header, sidebar, primary buttons |
| `--brand-accent` | `#b8843a` | Gold — CTAs, active tabs, highlights |
| `--brand-logo-from` | `#5b6ef5` | Logo gradient start |
| `--brand-logo-to` | `#8b5cf6` | Logo gradient end |

### Surface Colors
| Token | Value | Usage |
|---|---|---|
| `--bg-canvas` | `#f0ece4` | Cream page background |
| `--bg-surface` | `#ffffff` | Cards, modal backgrounds |
| `--bg-subtle` | `#f7f4ef` | Warm subtle backgrounds |
| `--bg-hover` | `#ede8df` | Hover states |

### Text Colors
| Token | Value | Usage |
|---|---|---|
| `--text-primary` | `#1a1a2e` | Body text |
| `--text-secondary` | `#4a5568` | Secondary labels |
| `--text-muted` | `#8a8f9a` | Placeholders, hints |
| `--text-inverse` | `#ffffff` | Text on dark backgrounds |

### Status Colors
| Token | Value | Usage |
|---|---|---|
| `--green` / `--green-bg` | `#2d7a4f` / `#e8f5ee` | Success, healthy |
| `--amber` / `--amber-bg` | `#b8843a` / `#fdf3e3` | Warning, moderate risk |
| `--red` / `--red-bg` | `#c0392b` / `#fdecea` | Error, high risk |
| `--blue` / `--blue-bg` | `#0d1e35` / `#e8edf5` | Info |
| `--purple` / `--purple-bg` | `#6c3fa0` / `#f3ecfd` | AI, special |

### Typography
| Token | Typeface | Usage |
|---|---|---|
| `--font-body` | `DM Sans, sans-serif` | All body text, labels, inputs |
| `--font-display` | `Playfair Display, serif` | Headings, hero text |
| `--font-mono` | `DM Mono, monospace` | Code, IDs, metrics |

**Checklist before code is shared:**
- [ ] Zero hardcoded hex values (except inside `AVATAR_PALETTES` constants — that's the only permitted exception)
- [ ] All colors reference CSS variables via `var(--token-name)`
- [ ] Font families reference `var(--font-body)`, `var(--font-display)`, or `var(--font-mono)` — not raw font names inline
- [ ] No Tailwind utility classes — Previu uses a **custom CSS design system only**
- [ ] No MUI or any other component library — custom CSS only

---

## Section 3 — Layout & Spacing

- [ ] **Spacing values match** — compare padding/margin/gap values from Figma against the code. State exact pixel values used.
- [ ] **Border radius** — confirm `border-radius` values match Figma exactly (common Previu values: `8px` cards, `12px` modals, `4px` inputs, `50%` avatars)
- [ ] **Box shadows** — if Figma shows a shadow, the shadow is coded. If not, no shadow is added.
- [ ] **Grid/flex layout** — confirm the layout strategy (grid vs flex, direction, wrap) matches Figma structure, not a simpler approximation
- [ ] **Responsive** — if a mobile frame exists in Figma, the breakpoint behavior is coded. Previu breakpoint: `768px`.

---

## Section 4 — Component States

For every interactive element, confirm all states are implemented:

| Element | States to check |
|---|---|
| Buttons | default, hover, active/pressed, disabled, loading |
| Inputs / textareas | default, focus, filled, error, disabled |
| Cards / list items | default, hover, selected |
| Navigation items | default, active, hover |
| Modals | open, close animation, backdrop |
| Data rows | empty state, loading skeleton, populated |

- [ ] All states from Figma frames are implemented
- [ ] States without Figma frames are flagged (not silently invented)
- [ ] Loading states use skeleton screens, not spinners, unless Figma explicitly shows a spinner

---

## Section 5 — Existing Component Reuse

Before generating new CSS or new components, Claude must check:

- [ ] **`Layout.js`** — does this screen use the Navigator/Doctor AppShell? If yes, it must be wrapped in `<Layout>`, not a standalone shell.
- [ ] **`PatientLayout.js`** — does this screen use the Patient AppShell? If yes, wrapped in `<PatientLayout>`.
- [ ] **`EmptyState.jsx`** — if the screen can have an empty data state, use the existing `EmptyState` component, not a custom one.
- [ ] **`ErrorBoundary.jsx`** — high-risk components (AI chat, triage) must be wrapped in the existing `ErrorBoundary`.
- [ ] **`ToastContext`** — all success/error feedback must use `useToast()` → `toast.success()` / `toast.error()`. No `window.alert()`, no `window.confirm()`.
- [ ] **Existing CSS classes** — check for reusable classes in `index.css` (e.g. `dp-btn`, `dp-btn-outline`, `dp-btn-dark`, `dp-page`) before writing new ones.

---

## Section 6 — React Code Quality (Expert Review)

- [ ] **Functional components only** — no class components (except `ErrorBoundary.jsx` which is intentionally a class component)
- [ ] **No API calls in components** — all fetch/axios calls go through `src/services/`. Never call `fetch()` or `axios` directly inside a component.
- [ ] **`useAuth()` hook only** — never import `AuthContext` directly; only `useAuth()` is exported.
- [ ] **`usePatient()` hook only** — never import `PatientContext` directly.
- [ ] **Stale closure protection** — any async/effect chain that guards against double-firing must use a `ref` (e.g. `autoOpenFiredRef`), not a state variable.
- [ ] **Loading + error states** — every API call has a loading state and an error state rendered in the UI.
- [ ] **No hardcoded API base URLs** — always use the Axios instance from `src/services/api.js`.
- [ ] **Key props on lists** — every `.map()` that renders JSX has a stable, unique `key` prop (never array index as key for data lists).
- [ ] **PropTypes or JSDoc** — complex components must have prop documentation.

---

## Section 7 — Accessibility (WCAG 2.1 AA Minimum)

- [ ] Interactive elements have `aria-label` or visible text
- [ ] Focus is managed on modal open (per `headingRef` pattern in existing codebase)
- [ ] Color contrast meets AA ratios (Previu's `--text-primary` on `--bg-surface` is pre-approved)
- [ ] Sub-tabs with horizontal scroll have `overflow-x: auto` + fade mask + keyboard navigation (existing pattern in CONTEXT.md Sprint 1)
- [ ] Form inputs have associated `<label>` elements

---

## Section 8 — Gap Report (mandatory before code delivery)

Claude must produce a **Gap Report** in this format before sharing any code file:

```
## Gap Report — [Screen Name]

### ✅ Confirmed from Figma
- [list what was clearly visible and implemented exactly]

### ⚠️ Assumptions made
- [item]: Figma value unclear → assumed [value]. Please confirm.

### ❌ Missing Figma frames
- [state name]: No Figma frame provided → [proposed fallback / asking for frame]

### 🔗 Existing components reused
- [component name]: used for [purpose]

### 🚫 Deviations from design tokens
- None (or list any with justification)
```

---

## Appendix — Quick Reference for Claude

**Do not use:**
- Tailwind CSS classes
- MUI, Ant Design, Chakra, or any component library
- Hardcoded hex colors (except `AVATAR_PALETTES`)
- `window.alert()` or `window.confirm()`
- `AuthContext` or `PatientContext` imported directly
- `fetch()` or `axios` called directly in components
- Class components (except `ErrorBoundary.jsx`)
- Array index as `key` in data lists

**Always use:**
- CSS variables via `var(--token-name)`
- `useAuth()` and `usePatient()` hooks
- `useToast()` for all user feedback
- `src/services/` for all API calls
- Existing `EmptyState.jsx`, `ErrorBoundary.jsx`, `Layout.js`, `PatientLayout.js`
- `DM Sans` for body, `Playfair Display` for headings (via CSS vars)
- Refs for stale-closure protection in async effects

**Figma site:** https://extra-blurry-23364530.figma.site (Figma Make — doctor portal redesign)
