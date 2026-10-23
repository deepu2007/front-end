# Previu Design Tokens — Authoritative Reference

> Extracted from `src/index.css` (frontend repo).
> Upload this to Claude Project. Every Figma → Code session must reference this file.
> Last updated: September 2026

**`src/index.css` is the source of truth, not this file.** This is a
hand-maintained mirror kept for reference and for pasting into design sessions,
so where the two disagree, the stylesheet wins. If you change `index.css`,
change this too — it went three months out of date once and started actively
misleading people (it claimed cards were `8px`, badges `4–6px` and inputs
`40px` tall; none of those were true).

---

## Where the design system lives

| File | Role |
|---|---|
| `src/index.css` | **The system.** 43 tokens on `:root` + ~200 shared classes. The only shared stylesheet. |
| `PREVIU_DESIGN_TOKENS.md` | This file — reference mirror. |
| `scripts/check-design-system.js` | Enforcement — `npm run check:design`. |
| `.github/workflows/design-system.yml` | Runs the check on every PR and every push to `main`. |

### Styling Rules (non-negotiable)

- **No Tailwind** — Previu uses a custom CSS design system only
- **No component libraries** — no MUI, Ant Design, Chakra, shadcn, etc.
- **No hardcoded hex values** — always use `var(--token-name)`
- **No inline font names** — always reference via CSS var
- **No per-portal stylesheet or token namespace** — if a portal needs something
  the shared system lacks, add it to `index.css` so every portal gets it

### What the check actually enforces

1. **Repo-wide:** no private token namespaces (`--dp-*`). This is the
   regression it exists to prevent — see the retired-namespace note below.
2. **Repo-wide (since the Oct 2026 hex passes):** no hardcoded hex anywhere
   under `src/` except the small `HEX_EXCEPTIONS` list in
   `scripts/check-design-system.js`, each entry with a stated reason: the
   token definitions in `index.css`; the clinical report and its print/PDF
   window (a fixed light "paper" document with its own `--rpt-*` palette that
   must match the PDF and not flip with the app theme), including the patient's
   PDF builder `utils/patientReportPrint.js` (same reason: a standalone print
   window with no `:root` tokens); Razorpay's checkout
   SDK (takes a literal hex); and WhatsApp's own brand green.
3. **`CLEAN_GLOBS` only:** no inline font names (`Fraunces` / `Playfair Display` /
   `DM Sans` / `DM Mono` as literals) and no page-level `.css` imports.
   `CLEAN_GLOBS` is the converged set for those two rules and is **meant to
   grow**.

Do not add to `HEX_EXCEPTIONS` to make a PR green; the answer is a
`var(--token)`, or a new token in `index.css`.

Three page-level stylesheets survive outside the system and are legal only
because their files are not in `CLEAN_GLOBS`; rule 3 would reject them the
moment they were added:

    src/components/labtriage/labtriage.css
    src/pages/LabTestFormPage.css
    src/pages/LabTestOrderDetailPage.css

---

## Color Tokens

### Brand
```css
--brand-dark:      #0d1e35   /* navy — topbar, sidebar, primary dark buttons */
--brand-navy:      #152844   /* sidebar lighter shade */
--brand-blue:      #0d1e35   /* alias of --brand-dark: primary action */
--brand-accent:    #b8843a   /* gold — CTAs, active nav, eyebrows, focus rings */
--brand-gold:      #b8843a   /* alias of --brand-accent */
--brand-light:     #f5ead8   /* light gold tint — icon badges, soft fills */
--brand-green:     #2d7a4f   /* logo green */
--brand-logo-from: #5b6ef5   /* logo icon gradient start */
--brand-logo-to:   #8b5cf6   /* logo icon gradient end */
```

### Surfaces
```css
--bg-canvas:    #f0ece4   /* cream — page background (body, .main-content) */
--bg-surface:   #ffffff   /* cards, modals, panels */
--bg-subtle:    #f7f4ef   /* warm subtle — section backgrounds, skeletons */
--bg-hover:     #ede8df   /* hover state on rows, cards */
```

### Text
```css
--text-primary:   #1a1a2e   /* all body text, headings */
--text-secondary: #4a5568   /* labels, secondary info, subtitles */
--text-muted:     #8a8f9a   /* placeholders, hints, disabled */
--text-inverse:   #ffffff   /* text on dark/navy backgrounds */
```

### Borders
```css
--border:        #ddd8cf   /* warm border — cards, inputs, dividers */
--border-strong: #b8b0a4   /* emphasis border */
```

Use `var(--border)` with **no fallback**. `var(--border, #ddd8cf)` was
scattered around the patient portal; the fallback can never fire (the token is
always defined on `:root`) and it trips the hex rule the moment its file is
converged.

### Status & Semantic
```css
--green:      #2d7a4f   --green-bg:  #e8f5ee   /* success, healthy, LOW risk */
--amber:      #b8843a   --amber-bg:  #fdf3e3   /* warning, moderate risk */
--red:        #c0392b   --red-bg:    #fdecea   /* error, high risk, destructive */
--blue:       #0d1e35   --blue-bg:   #e8edf5   /* info, neutral */
--purple:     #6c3fa0   --purple-bg: #f3ecfd   /* AI, special/premium */
```

### Text-on-tint variant
`--amber` on `--amber-bg` is only 2.98:1, which fails WCAG AA for the 11px
badge text that uses it. Use `--amber-text` whenever amber is the *text* colour
on a tinted background; keep `--amber` for decorative fills, borders and icons.
```css
--amber-text: #7a4f08   /* 6.5:1 on --amber-bg */
```

> Retired: the `--dp-*` namespace. The doctor portal used to define its own
> parallel token set in `src/pages/DoctorPortal.css` — 747 lines with its own
> colour scale and its own button/badge classes — and read as a different
> product despite sharing the same `AppShell`. That file is gone and its
> keepers (this contrast fix, skeleton loaders, stat icon/delta chips, meters,
> avatars, gold focus rings) now live in `index.css` for every portal. Rule 1
> of the design check exists solely to stop it coming back.

> Retired: `AVATAR_PALETTES`. This file used to name it as the one place a
> hardcoded hex was allowed. It no longer exists — avatar tints are the
> `.avatar--t1` … `.avatar--t5` classes, which map onto the status `-bg` pairs
> above. There is now **no** exception to the no-hex rule.

---

## Typography Tokens

```css
--font-body:    'DM Sans', sans-serif        /* all body text, labels, inputs, buttons */
--font-display: 'Fraunces', Georgia, serif    /* headings, patient names, hero text */
--font-mono:    'DM Mono', monospace         /* IDs, metrics, code, lab values */
```

### Additional typefaces (loaded in `public/index.html` — no FOUT)
- `Inter Tight` — tight numerical displays
- `Cormorant Garamond` — editorial/luxury accent
- `JetBrains Mono` — code blocks

These three have **no token**. They are loaded but must be referenced
deliberately; there is no `var()` for them, and writing the family name inline
fails the design check in a converged file. If you need one routinely, give it
a token first.

Fraunces is a variable font (weights 400–700, optical-size axis). Loaded in
`public/index.html` together with DM Sans and DM Mono. Playfair Display was
the display face before and is no longer loaded — don't reference it. Inter
Tight, Cormorant Garamond and JetBrains Mono exist only for the AI report modal
and printed reports; they load non-blocking and must not be used in the app UI.

### Usage rules
| Context | Font | Weight |
|---|---|---|
| Page headings (h1, h2) | `var(--font-display)` | 600–700 |
| Section headings (h3, h4) | `var(--font-body)` | 600 |
| Body text, labels | `var(--font-body)` | 400 |
| Buttons | `var(--font-body)` | 500–600 |
| IDs, scores, lab values | `var(--font-mono)` | 400 |

---

## Spacing & Shape

### Radius tokens
```css
--radius-sm:  6px    /* buttons, inputs, selects, textareas, alerts */
--radius-md: 10px    /* cards, stat cards, panels */
--radius-lg: 16px    /* large panels, framed empty states, modals */
--radius-xl: 24px    /* login card */
```

Badges and pills are **not** on the scale — `.badge` uses `border-radius: 99px`
and avatars use `50%`.

### Shadow tokens
```css
--shadow-sm:  0 1px 3px rgba(13,30,53,0.06), 0 1px 2px rgba(13,30,53,0.04)
--shadow-md:  0 4px 12px rgba(13,30,53,0.10), 0 2px 4px rgba(13,30,53,0.05)
--shadow-lg:  0 12px 32px rgba(13,30,53,0.14), 0 4px 8px rgba(13,30,53,0.07)
--shadow-xl:  0 24px 64px rgba(13,30,53,0.18)
```
`sm` is the default resting elevation, `md` for hover, `lg` for drawers and
modals, `xl` for the login card only.

### Layout tokens
```css
--sidebar-w: 228px   /* → 0px at ≤768px, where the sidebar becomes a drawer */
--topbar-h:   58px   /* → 52px at ≤768px */
```

Both are re-declared inside `@media (max-width: 768px)`, so anything that reads
them adapts automatically — never hardcode either value.

### Actual component metrics
Read from `index.css` rather than assumed. Prefer the class over reproducing
these numbers inline.

| Element | Radius | Padding | Font size |
|---|---|---|---|
| `.card` | `--radius-md` | `22px` | — |
| `.stat-card` | `--radius-md` | `18px 20px` | — |
| `.btn` | `--radius-sm` | `9px 18px` | `13px` |
| `.form-input` / `.form-select` / `.form-textarea` | `--radius-sm` | `9px 12px` | `13px` |
| `.badge` | `99px` (pill) | `3px 10px` | `11px` |
| `.login-card` | `--radius-xl` | `44px` | — |
| `.empty-state--panel` | `--radius-lg` | `52px 32px` | — |
| `.main-content` | — | `28px 32px` | — |

---

## Class library

Grouped as `index.css` groups them. Prefer these over new inline styles. The
Navigator portal pages (`DashboardPage.js`, `PatientListPage.js`,
`PatientDetailPage.js`, `PatientFormPage.js`) are the reference for how each is
used; the subscriber, patient and doctor portals are expected to match them.

### Shell & navigation
`.app-shell` · `.topbar` (`-logo`, `-breadcrumb`, `-actions`, `-actions-sep`,
`-icon-btn`, `-avatar`, `-upload`) · `.sidebar` (`.sidebar-section`,
`.nav-item[.active]`, `.nav-badge`, `.sidebar-plan-card`,
`.sidebar-person-card*`) · `.sidebar-overlay` · `.main-content`
(`--doctor`) · `.navigator-chip*` · `.doctor-bottom-tabs` · `.hamburger-btn`
(`--desktop-only`)

### Page structure
`.page-shell` (`--wide`) · `.page-head` (`__text`, `__eyebrow`, `__title`,
`__sub`, `__actions`) · `.page-header` (`.page-title`, `.page-subtitle`,
`.page-actions`) · `.back-link`

`.page-shell` is the one content column: `max-width: 680px`, centred, with
bottom breathing room. `.main-content` already supplies the outer padding, so
never add a second `margin: 0 auto` wrapper of your own — six patient pages
each repeated `maxWidth: 680, margin: 0 auto, padding: 24px 16px 60px` inline
and two of them forgot, which is why their titles started at a different x.

`.page-head` and `.page-header` are **different things** and both are current:
`.page-head` is the eyebrow/`h1`/subtitle/actions block used by the patient
portal via `PageHead.jsx`; `.page-header` is the older navigator-portal header
row. Don't mix them on one page.

> Superseded: this file used to say "there is no page wrapper class". That was
> true when written and is not now. It also warned against reintroducing the
> doctor portal's full-bleed white `.dp-page` panel — that warning still
> stands. `.page-shell` constrains width only; it paints no surface.

### Surfaces & data display
`.card` (`.card-title`) · `.stat-card` (`--alert`, `.stats-row`,
`.stat-card-head`, `.stat-icon--blue|red|green|amber|purple`, `.stat-label`,
`.stat-value`, `.stat-change--up|down`, `.stat-change-note`) ·
`.table-wrap` · `.table-footer` · `.stack-table` · `.cell-stack` ·
`.detail-grid` (`-span`) · `.card-list` / `.card-row` (`-divider`, `-body`,
`-title`, `-meta`) · `.date-chip` (`-day`, `-month`) · `.doc-row` (`.doc-icon`,
`.doc-name`, `.doc-meta`, `.doc-actions`) · `.address-card[.primary]` ·
`.timeline` (`.tl-item`, `.tl-dot`, `.tl-date`, `.tl-title`, `.tl-desc`) ·
`.meter-list` (`-head`, `-value`, `-pct`, `-track`, `-fill`) ·
`.field-group` (`.field-label`, `.field-text`) · `.mono` · `.chat-pane`

### Controls
`.btn` + `.btn-primary` (navy) · `.btn-secondary` (outlined) · `.btn-ghost`
(quiet) · `.btn-accent` (gold CTA) · `.btn-danger` · `.btn-sm` / `.btn-lg`

```jsx
<button className="btn btn-primary">Primary Action</button>
<button className="btn btn-accent">+ Order Lab Test</button>
<button className="btn btn-ghost">Secondary</button>
```

`.form-section` (`-title`) · `.form-grid[.three-col]` · `.form-full` ·
`.form-split` · `.form-group` · `.form-label` · `.form-input[.readonly]` ·
`.form-select` · `.form-textarea` · `.form-actions` · `.toolbar` ·
`.search-input-wrap` / `.search-input` · `.tabs-bar` / `.tab-btn[.active]` /
`.tab-count` · `.pagination` / `.page-btn[.active]` ·
`.calendar-header` / `.calendar-grid` / `.cal-day[.header|.past|.today|.available|.selected|.has-dot]` ·
`.slot-grid` / `.slot[.available|.taken|.selected]`

### Status & feedback
`.badge` + `.badge-active|pending|inactive|confirmed|purple|upcoming|critical|high|moderate|low|unknown`
· `.badge-prose` (overflow guard) · `.alert` +
`.alert-error|success|info|warning` · `.toast-stack` · `.notif-*` (bell panel,
`.notif-item--critical|urgent|high|info`) · `.avatar` (`--sm`, `--t1`…`--t5`)

Use `.alert.alert-error` for an inline error block. Several pages hand-rolled
one with inline `#fee2e2` / `#c0392b`, which is both off-palette and a hex
violation.

### Empty, loading & motion
`.empty-state` (`--panel`, and its children `.empty-icon`,
`.empty-icon--badge`, `.empty-title`, `.empty-desc`, `.empty-actions`,
`.empty-link`, `.empty-hint`) · `.skeleton` (`-list`, `--row`, `--hero`,
`--tabs`, `--body`) · `.loading-state` / `.spinner` · `.fade-in-up` +
`.delay-1`…`.delay-4`

`.empty-state--panel` is **opt-in**. The bare class is for empty states
rendered *inside* a card, where the panel's surface and border would nest
inside the one already there.

### Patient portal specifics
`.patient-hero` (`.patient-avatar-lg`, `.patient-name-lg`, `.patient-meta-lg`,
`.patient-hero-actions`) · `.patient-gate*` (profile completion gate) ·
`.login-*` (`-page`, `-card`, `-logo-area`, `-wordmark`, `-tagline`, `-title`,
`-sub`, `-input`, `-btn`, `-divider`, `-sso-btn`)

---

## Accessibility built into the system

- **Focus rings.** `.btn`, `.page-btn`, `.tab-btn`, `.card-row` and
  `.search-input` all get `outline: 2px solid var(--brand-accent)` with a 2px
  offset on `:focus-visible`. Promoted out of the doctor portal's private
  stylesheet so it is the shared default. Anything newly interactive should
  match it.
- **Contrast.** `--amber-text` exists for the WCAG AA failure described above.
  `.avatar--t3` already uses it.
- **Reduced motion.** `@media (prefers-reduced-motion: reduce)` replaces the
  deep-linked settings sections' highlight animation with a static ring. Any
  new attention-drawing animation needs the same treatment.
- **Real headings.** Page titles must be an `h1` — use `PageHead`, which emits
  one. My Health Story shipped its title as a `<div>` and had no `h1` at all,
  so a screen reader announced no heading for the patient's own record.
- **Real buttons.** A `<span>` with an `onClick` is not keyboard reachable.
  Two patient pages used one as a "link" in an empty state; `EmptyState`'s
  `action` / `secondaryAction` render real buttons.

---

## Layout & Navigation

### Navigator / Doctor / Admin AppShell (`Layout.js`)
- Sidebar: `var(--brand-dark)` background, `var(--brand-accent)` active item
- Logo: blue-purple waveform SVG in a rounded square
  (gradient `--brand-logo-from` → `--brand-logo-to`)
- Nav is role-filtered from one list (`hideForDoctor` / `doctorOnly` /
  `adminOnly` / `navigatorOrAdminOnly`):
  - **Navigator / Admin:** Dashboard · Patients · Appointments · Lab Tests ·
    Doctors · Users *(admin)* · Import Patients · Team Chat ·
    Patient Messages · Settings
  - **Doctor:** My Patients · Appointments · Analytics · Team Chat ·
    Patient Messages · Settings
- Doctor mobile: `.doctor-bottom-tabs` — Patients · Appointments · Analytics ·
  Settings
- Sidebar bottom: user identity card (avatar + name + role) + Sign out

### Patient AppShell (`PatientLayout.js`)
- Nav: Previu Assistant · **Health:** My Health Story · My Documents ·
  Lab Tests · Care Team · My Appointments · My Care Plan · **Account:**
  Wallet & Billing · Settings
- Every patient page passes `breadcrumbs` to `PatientAppShell`
- Renders `MissingGenderBanner` and `ProfileCompletionGate`

> Nav items are still emoji (📈 🗂️ 🧪 🩺 📅 📋). This is the largest remaining
> inconsistency with the rest of the system, which is on stroke SVGs — see
> `EmptyStateIcon.jsx` for the pattern to follow if these are converted.

### Subscriber AppShell (`SubscriberLayout.js`)

### Breakpoints
```css
@media (max-width: 1100px) { /* one rule  */ }
@media (max-width:  768px) { /* the main mobile breakpoint — 62 rules */ }
@media (min-width:  769px) { /* desktop-only counterparts */ }
@media (max-width:  640px) { /* small-phone empty state / page head sizing */ }
@media (max-width:  420px) { /* one narrow-phone rule */ }
@media (prefers-reduced-motion: reduce) { /* see Accessibility */ }
```
768px is *the* breakpoint. Treat the others as exceptions, not a scale.

---

## Shared Components (always reuse — never recreate)

| Component | Location | Use for |
|---|---|---|
| `PageHead.jsx` | `src/components/` | Every page title — eyebrow, `h1`, subtitle, actions slot |
| `EmptyState.jsx` | `src/components/` | Any empty list or no-data state |
| `EmptyStateIcon.jsx` | `src/components/` | The 20px stroke glyph set used by `EmptyState` |
| `ErrorBoundary.jsx` | `src/components/` | Wrapping high-risk/AI components |
| `Layout.js` | `src/components/` | All navigator / doctor / admin pages |
| `PatientLayout.js` | `src/components/` | All patient portal pages (`PatientAppShell`) |
| `SubscriberLayout.js` | `src/components/` | All subscriber portal pages (`SubscriberAppShell`) |
| `AccountMenu.jsx` | `src/components/` | Topbar avatar menu |
| `NotificationBell.jsx` | `src/components/` | Topbar notification panel |
| `RiskBadge.jsx` / `PlanBadge.jsx` | `src/components/` | Risk tier and plan chips |
| `useToast()` | `src/context/ToastContext.jsx` | All success/error/warning feedback |
| `useAuth()` | `src/context/AuthContext.js` | Navigator / doctor / admin session |
| `usePatient()` | `src/context/PatientContext.js` | Patient session |
| `useSubscriber()` | `src/context/SubscriberContext.js` | Subscriber session |

### PageHead API
```jsx
<PageHead
  eyebrow="Your health journey"
  title="My Lab Tests"
  subtitle="Track your home collection orders, from booking to results."
  actions={<button className="btn btn-accent" onClick={…}>+ Order Lab Test</button>}
/>
```

### EmptyState API
```jsx
<EmptyState
  framed                       // draw the surface panel. FALSE by default —
                               // omit when rendering inside a card
  icon="vial"                  // a name from EMPTY_ICON_NAMES → SVG badge:
                               // clipboard · vial · folder · trend · people ·
                               // calendar · inbox
                               // any other string renders as an emoji, which is
                               // what existing non-patient call sites still pass
  title="No lab tests booked yet"
  message="Order a panel and a phlebotomist comes to you."
  action={{ label: 'Order a lab test', onClick: … }}
  secondaryAction={{ label: 'Upload an existing report', onClick: … }}
  hint="Home collection across India, usually within 48 hours."
  compact                      // tighter padding, for small in-card states
/>
```

Add icons to `EmptyStateIcon.jsx` sparingly: a shared set earns its keep by
staying small enough that every glyph looks related. Stroke-only,
`currentColor`, `1.6px`, on the 20px grid — and check a new glyph at size, not
just in the file. The first `vial` was 3 units wide and rendered as a bare
vertical stroke.

### Toast API
```js
const { toast } = useToast();     // NOTE the destructuring — see below
toast.success('Saved successfully');
toast.error('Something went wrong');
toast.warning('Check this field');
toast.info('FYI message');
// Auto-dismiss: 4s (errors: 6s). options.persistent never auto-dismisses.
```

`useToast()` returns the context object `{ toast }`, so
`const toast = useToast()` is **wrong** — it binds the wrapper, and
`toast.error(...)` is then `undefined`, throwing a `TypeError` from inside the
error handler that called it. The failure is invisible in normal use because it
only fires on an error path.

---

## Verifying a change

```bash
npm run check:design        # design system rules
CI=true npm run build       # CRA; no test script, so a clean build with
                            # NO warnings is the bar before committing
rm -rf build                # not committed
```

`npm install` rewrites `package-lock.json` / `yarn.lock`. Revert that churn
unless dependencies genuinely changed.

---

## Anti-patterns (never do these)

```jsx
// ❌ Hardcoded color
style={{ color: '#0d1e35' }}
// ✅ Use token
style={{ color: 'var(--brand-dark)' }}

// ❌ Token with a fallback — the fallback can never fire, and it's a hex
style={{ border: '1px solid var(--border, #ddd8cf)' }}
// ✅
style={{ border: '1px solid var(--border)' }}

// ❌ Re-centring a column that .page-shell already centres
<div style={{ maxWidth: 680, margin: '0 auto', padding: '24px 16px 60px' }}>
// ✅
<div className="page-shell">

// ❌ A page title that isn't a heading
<div style={{ fontSize: 24 }}>Your health story</div>
// ✅
<PageHead title="Your health story" />

// ❌ A span pretending to be a link
<span onClick={go} style={{ color: 'var(--brand-accent)' }}>Order one now →</span>
// ✅
<button className="btn btn-primary" onClick={go}>Order a lab test</button>

// ❌ Emoji as a UI icon in the patient portal
<div style={{ fontSize: 40 }}>🧬</div>
// ✅
<EmptyState icon="trend" … />

// ❌ Wrong toast binding — throws from inside the error handler
const toast = useToast();
// ✅
const { toast } = useToast();

// ❌ Direct context import
import { AuthContext } from '../../context/AuthContext';
// ✅ Hook only
import { useAuth } from '../../context/AuthContext';

// ❌ fetch/axios in component
const res = await axios.get('/api/patients');
// ✅ Service layer
import { getPatients } from '../../services/doctorApi';

// ❌ window.alert / window.confirm
window.confirm('Are you sure?');
// ✅ Inline modal + useToast
toast.error('Action failed');

// ❌ Tailwind class
<div className="bg-blue-900 text-white p-4 rounded-lg">
// ✅ Shared class, or tokens if genuinely one-off
<div className="card">
```
