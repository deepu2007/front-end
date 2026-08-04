# Claude Code — working notes for previu-frontend

## Pull requests

**Always open a pull request when one is required — don't stop at pushing the
branch and ask first.** A change is finished when it is reviewable, so after
committing and pushing, create the PR yourself.

Specifically:
- New work on a feature branch → push, then open a PR against `main`.
- The branch's previous PR was already merged → a merged PR cannot carry new
  commits. Restart the branch from the latest `main` (same branch name) and
  open a **new** PR for the follow-up work.
- Only skip the PR if the user explicitly says not to open one.

There is no PR template in this repo, so write the body directly: what changed,
why, and anything reviewers should check.

## Styling

`PREVIU_DESIGN_TOKENS.md` is the authoritative reference and its rules are
non-negotiable: no Tailwind, no component libraries, no hardcoded hex values
(use `var(--token)`), no inline font names.

The design system is one global stylesheet, `src/index.css` — CSS custom
properties on `:root` plus a class library (`.card`, `.btn`, `.badge`,
`.form-*`, `.page-header`, `.tabs-bar`, `.login-*`, `.empty-state`, `.alert`,
…). Prefer those classes over new inline styles; the Navigator portal pages
(`DashboardPage.js`, `PatientListPage.js`, `PatientDetailPage.js`,
`PatientFormPage.js`) are the reference for how each one is used, and the
subscriber/patient/doctor portals are expected to match them.

## Verifying changes

`CI=true npm run build` — the project is Create React App with no test script,
so a clean build (no warnings) is the bar before committing. Delete the `build/`
directory afterwards; it is not committed.

`npm install` rewrites `package-lock.json`/`yarn.lock`. Revert that churn unless
dependencies genuinely changed.
