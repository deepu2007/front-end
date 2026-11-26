# Claude Code — working notes for previu-frontend

## Pull requests

**Always open a pull request when one is required — don't stop at pushing the
branch and ask first.** A change is finished when it is reviewable, so after
committing and pushing, create the PR yourself.

Specifically:
- New work on a feature branch → push, then open a PR against `main`.
- Only skip the PR if the user explicitly says not to open one.

There is no PR template in this repo, so write the body directly: what changed,
why, and anything reviewers should check.

### CHECK THE PR IS STILL OPEN BEFORE EVERY PUSH

**Before pushing to any branch that already has a PR, check whether that PR is
merged. Never push to the branch of a merged PR.** A merged PR is finished: it
cannot carry new commits, so the push lands on a branch nobody will merge again
and the work silently never reaches `main`. Nothing fails — the push succeeds,
CI may even run — so it is only noticed when someone reports the change missing
from the deployed app.

    gh pr view <n> --json state,mergedAt      # or the equivalent API call
    git merge-base --is-ancestor <sha> origin/main && echo "already on main"

If the PR is merged, the follow-up is a **fresh change**: branch again from the
latest `main`, cherry-pick or re-apply the work, and open a **new** PR. Do not
reuse the merged branch, and do not force-push it.

This has cost real work more than once, in both repos:

- Frontend #96 was merged, then a follow-up commit was pushed to its branch and
  a PR (#98) opened against that branch rather than `main`. #98 then merged
  *into the already-merged branch*, so neither commit reached `main` — while
  the PR body itself claimed the change was live.
- Backend #102 had the same shape: based on another PR's branch, it merged into
  that stale base instead of `main`, and had to be reopened as #103.

### ALWAYS BASE A PR ON `main`

**Open every PR against `main`, never against another branch.** A PR based on a
branch merges into that branch, and GitHub's automatic retargeting to `main`
cannot be relied on — both incidents above turned on exactly that.

If work genuinely depends on an unmerged PR, say so in the body and let the
dependency be a merge-order note. Do not encode it as the base branch.

**One exception: release promotion.** `uat` and `prod` are protected, long-lived branches, so a
release is a PR from `main` into `uat` or `prod` (merge commit, not squash). That is the only PR
allowed to target another branch; it is based on `main` itself, never on an unmerged feature branch.

## UI enhancements

**The bar is Linear's website or Apple Notes: simple purpose, simple
architecture, simple design, simple implementation.** Every decision should
improve the user experience (UX), developer experience (DX) and agent
experience (AX) at once, without breaking anything.

- Cut taglines, helper text and secondary labels. If a screen needs them to
  make sense, fix the layout instead.
- Prefer deleting to adding: fewer elements, fewer classes, fewer props.
- Reuse the shared classes in `src/index.css`; no new patterns when an existing
  one fits.
- AX: keep semantic HTML, real labels/roles and stable names so agents (and
  assistive tech) can read and drive the screen.

### Design approval comes before implementation

**For every UI enhancement, share the design idea as a screenshot and get the
user's approval before writing the implementation.** Render a quick mock
(static HTML using the real tokens from `src/index.css`, shot with Playwright
at `deviceScaleFactor: 2`), show it, and wait for a yes. Do not build first and
show afterwards. Revise the mock until approved; only then implement.

## Styling

`PREVIU_DESIGN_TOKENS.md` is the authoritative reference and its rules are
non-negotiable: no Tailwind, no component libraries, no hardcoded hex values
(use `var(--token)`), no inline font names.

The design system is one global stylesheet, `src/index.css` — CSS custom
properties on `:root` plus a class library (`.card`, `.btn`, `.badge`,
`.form-*`, `.page-header`, `.tabs-bar`, `.login-*`, `.empty-state`, `.alert`,
`.stat-card`, `.table-wrap`, `.toolbar`, `.card-row`, `.skeleton`, `.meter-*`,
`.avatar`, `.field-*`, …). Prefer those classes over new inline styles; the
Navigator portal pages (`DashboardPage.js`, `PatientListPage.js`,
`PatientDetailPage.js`, `PatientFormPage.js`) are the reference for how each
one is used, and the subscriber/patient/doctor portals are expected to match
them.

**Never give a portal its own stylesheet or token namespace.** The doctor
portal used to carry `DoctorPortal.css` — 747 lines with a private `--dp-*`
namespace, its own colour scale and its own button/badge classes — and it read
as a different product from the navigator portal despite sharing the same
`AppShell`. If a portal needs something the shared system lacks, add it to
`index.css` so every portal gets it, rather than solving it locally.

`npm run check:design` enforces the machine-checkable parts of this (no private
token namespaces repo-wide; no hardcoded hex, inline font names, or private
stylesheet imports in the areas already converged). It runs on every PR via
`.github/workflows/design-system.yml`. Its `CLEAN_GLOBS` list is the set of
files held to the strict rules — extend it as more areas are cleaned up.

## Confidential documents stay out of GitHub

**Design, architecture, IP, strategy, clinical sign-off and investor documents do
not belong in this repository.** That covers the Constitution and clinical
architecture versions, IP strategy and audit documents, threshold sign-off
packages, runbooks with environment detail, sprint plans, gap analyses, and any
`.docx`, `.xlsx`, `.pptx`, `.pdf`, image or standalone `.html` write-up of them.
They live in the company's restricted Google Drive folder (audit F-41).

- Never `git add`, commit or push such a file, and never use `git add -f` to get
  past `.gitignore`. Do not open a PR whose only content is one of these documents.
- When asked to write or update one, produce it as a file outside the commit
  (the session scratchpad) and hand it over, or upload it to the Drive folder when a
  Google Drive connector is available. Say where it ended up.
- Code, migrations, tests and developer docs (README, runbook steps without secrets,
  `CONTEXT.md`) stay in the repo. If unsure which side a document falls on, ask.
- A document that was already committed stays in git history. Removing it from
  history is a separate, deliberate step for the owner; do not attempt it.

## Verifying changes

`npm run lint && npm test && npm run build` — the project is Vite (Vitest for unit
tests, ESLint for lint). Lint has no warnings allowed, and a clean build (no
warnings) is the bar before committing. Vite does not lint during the build, so
run `npm run lint` yourself. Delete the `build/` directory afterwards; it is not
committed.

`npm install` rewrites `package-lock.json`/`yarn.lock`. Revert that churn unless
dependencies genuinely changed.
