# Previu Design Tokens — Authoritative Reference

> Extracted from `src/index.css` (frontend repo).  
> Upload this to Claude Project. Every Figma → Code session must reference this file.  
> Last updated: June 2026

---

## Styling Rules (non-negotiable)

- **No Tailwind** — Previu uses a custom CSS design system only
- **No component libraries** — no MUI, Ant Design, Chakra, shadcn, etc.
- **No hardcoded hex values** — always use `var(--token-name)` (sole exception: `AVATAR_PALETTES` constants)
- **No inline font names** — always reference via CSS var

---

## Color Tokens

### Brand
```css
--brand-dark:      #0d1e35   /* navy — header, sidebar, primary dark buttons */
--brand-accent:    #b8843a   /* gold — CTAs, active nav tabs, highlights */
--brand-logo-from: #5b6ef5   /* logo icon gradient start */
--brand-logo-to:   #8b5cf6   /* logo icon gradient end */
```

### Surfaces
```css
--bg-canvas:    #f0ece4   /* cream — page background (body, main layout) */
--bg-surface:   #ffffff   /* cards, modals, panels */
--bg-subtle:    #f7f4ef   /* warm subtle — section backgrounds */
--bg-hover:     #ede8df   /* hover state on rows, cards */
```

### Text
```css
--text-primary:   #1a1a2e   /* all body text */
--text-secondary: #4a5568   /* labels, secondary info */
--text-muted:     #8a8f9a   /* placeholders, hints, disabled */
--text-inverse:   #ffffff   /* text on dark/navy backgrounds */
```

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
> parallel token set in `src/pages/DoctorPortal.css`; that file is gone and its
> keepers (this contrast fix, skeleton loaders, stat icon/delta chips, meters,
> avatars, gold focus rings) now live in `index.css` for every portal.

---

## Typography Tokens

```css
--font-body:    'DM Sans', sans-serif        /* all body text, labels, inputs, buttons */
--font-display: 'Playfair Display', serif    /* headings, patient names, hero text */
--font-mono:    'DM Mono', monospace         /* IDs, metrics, code, lab values */
```

### Additional typefaces (loaded in `public/index.html` — no FOUT)
- `Inter Tight` — tight numerical displays
- `Cormorant Garamond` — editorial/luxury accent
- `JetBrains Mono` — code blocks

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

### Border Radius
| Context | Value |
|---|---|
| Cards | `8px` |
| Modals / large panels | `12px` |
| Inputs, small chips | `4px` |
| Buttons | `6px–8px` |
| Avatars | `50%` |
| Tags / badges | `4px–6px` |

### Common Spacing
| Usage | Value |
|---|---|
| Page gutter | `16px` (mobile) / `24px` (desktop) |
| Card padding | `16px–24px` |
| Section gap | `16px` |
| Input height | `40px` (standard) |
| Button height | `36px–40px` |

---

## Button Classes (from `index.css`)

```css
.btn .btn-primary    /* primary — brand-dark bg, white text */
.btn .btn-secondary  /* outlined — brand-dark border and text */
.btn .btn-ghost      /* quiet — muted text, subtle border */
.btn .btn-accent     /* gold CTA */
.btn .btn-danger     /* destructive */
.btn-sm / .btn-lg    /* size modifiers */
```

Usage pattern:
```jsx
<button className="btn btn-primary">Primary Action</button>
<button className="btn btn-ghost">Secondary</button>
```

## Page Wrapper
There is no page wrapper class. Page content sits directly on the canvas
(`--bg-canvas`) inside `AppShell`'s `.main-content`, with `.card` / `.stat-card`
/ `.table-wrap` surfaces on top. The doctor portal used to wrap every screen in
a full-bleed white `.dp-page` panel, which is the main reason its screens read
as a different product; don't reintroduce it.

---

## Layout & Navigation

### Navigator / Doctor AppShell (`Layout.js`)
- Sidebar: `var(--brand-dark)` background
- Logo: blue-purple waveform SVG in rounded square (gradient `--brand-logo-from → --brand-logo-to`)
- Active nav item: `var(--brand-accent)` highlight
- Doctor sidebar nav items: My Patients · Appointments · Analytics · Settings
- Sidebar bottom: user identity card (avatar + name + role) + Sign out

### Patient AppShell (`PatientLayout.js`)
- Patient nav items: Chat · My Appointments · Book Appointment · Lab Tests · Settings
- Footer: "Your health, simplified"

### Breakpoint
```css
@media (max-width: 768px) { /* mobile overrides */ }
```

---

## Shared Components (always reuse — never recreate)

| Component | Location | Use for |
|---|---|---|
| `EmptyState.jsx` | `src/components/` | Any empty list, no-data state |
| `ErrorBoundary.jsx` | `src/components/` | Wrapping high-risk/AI components |
| `Layout.js` | `src/components/` | All navigator/doctor pages |
| `PatientLayout.js` | `src/components/` | All patient portal pages |
| `useToast()` | `src/context/ToastContext.jsx` | All success/error/warning feedback |
| `useAuth()` | `src/context/AuthContext.js` | Navigator/doctor session |
| `usePatient()` | `src/context/PatientContext.js` | Patient session |

### Toast API
```js
const { toast } = useToast();
toast.success('Saved successfully');
toast.error('Something went wrong');
toast.warning('Check this field');
toast.info('FYI message');
// Auto-dismiss: 4s (errors: 6s)
```

---

## Anti-patterns (never do these)

```jsx
// ❌ Hardcoded color
style={{ color: '#0d1e35' }}

// ✅ Use token
style={{ color: 'var(--brand-dark)' }}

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

// ✅ CSS variable
<div style={{ background: 'var(--brand-dark)', color: 'var(--text-inverse)', padding: '16px', borderRadius: '8px' }}>
```
