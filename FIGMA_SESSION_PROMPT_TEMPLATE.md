# Figma → Code Session Prompt Template

> Copy the block below and paste it at the **top of every new Claude chat** where you're
> sharing a Figma design for code generation.
> Upload this file to your Claude Project alongside CONTEXT.md and FIGMA_TO_CODE_CHECKLIST.md.

---

## ✂️ COPY FROM HERE

```
## Session Context — Previu Figma → Code

You are generating React JS code for **Previu**, a preventive health platform.
Before writing any code, you must:

1. Read and follow `FIGMA_TO_CODE_CHECKLIST.md` (in project knowledge) — complete every section.
2. Use `PREVIU_DESIGN_TOKENS.md` (in project knowledge) as the single source of truth for all colors, fonts, spacing, and components.
3. Read `CONTEXT.md` (in project knowledge) for the current file structure, sprint history, and coding conventions.

---

### Screen I'm sharing
**Screen name:** [e.g. Patient Dashboard, Navigator Patient List]
**User role:** [Navigator / Doctor / Patient]
**Route:** [e.g. /patient/dashboard]

### Figma frames attached
[ ] Default / happy path
[ ] Loading state
[ ] Empty state
[ ] Error state
[ ] Hover / active states
[ ] Mobile (768px and below)

> If any frame above is NOT attached, flag it before writing code. Do not invent missing states.

---

### Design values (fill from Figma Dev Mode or annotate on screenshot)

**Colors used** (exact hex or Figma token name):
- Background: ___
- Primary text: ___
- Accent / CTA: ___
- Other: ___

**Spacing** (padding / gap / margin — exact px):
- Card padding: ___
- Section gap: ___
- Input height: ___

**Typography**:
- Heading: font ___, size ___, weight ___
- Body: font ___, size ___, weight ___
- Label: font ___, size ___, weight ___

**Border radius**: ___
**Box shadow** (if any): ___

> If any value above is left blank, Claude must flag the gap and state the assumption being made — never silently invent values.

---

### Existing components to reuse (check all that apply)
[ ] `<Layout>` (Navigator/Doctor AppShell)
[ ] `<PatientLayout>` (Patient AppShell)
[ ] `<EmptyState>` (empty list / no data)
[ ] `<ErrorBoundary>` (wrap AI / triage sections)
[ ] `useToast()` (all feedback messages)
[ ] `useAuth()` (navigator session)
[ ] `usePatient()` (patient session)
[ ] `dp-btn`, `dp-btn-outline`, `dp-btn-dark` (button classes)
[ ] `dp-page` (page wrapper)

---

### Constraints
- Custom CSS only — no Tailwind, no MUI, no component libraries
- All colors via `var(--token)` — no hardcoded hex
- All API calls via `src/services/` — no fetch/axios in components
- No `window.alert()` or `window.confirm()` — use inline modals + `useToast()`
- No `AuthContext` or `PatientContext` imported directly — hooks only

---

### Deliverable expected
[ ] New component file(s)
[ ] CSS additions to existing stylesheet
[ ] Updates to existing file (specify): ___
[ ] Gap Report (mandatory — Section 8 of FIGMA_TO_CODE_CHECKLIST.md)

---

### Additional context
[Any specific behaviour, API endpoints, edge cases, or constraints not visible in the Figma frames]
```

## ✂️ END COPY

---

## How to use this template

**Step 1** — Open a new Claude chat in the Previu project.

**Step 2** — Paste the block above at the top of your first message.

**Step 3** — Fill in the bracketed fields `[like this]` before sending.

**Step 4** — Attach your Figma screenshots after the pasted block.

**Step 5** — Send. Claude will work through the checklist, produce the Gap Report, then write the code.

---

## Tips for better Figma exports

- **Use Figma Dev Mode** (Cmd+Shift+D) — copy exact CSS values for spacing, border-radius, and shadows instead of eyeballing screenshots
- **Export all states as separate frames** — name them clearly: `PatientCard_Default`, `PatientCard_Hover`, `PatientCard_Loading`
- **Annotate ambiguous values** on the screenshot before uploading — a quick arrow + number saves an entire iteration
- **Share the Figma link** alongside screenshots when possible: `https://extra-blurry-23364530.figma.site`
