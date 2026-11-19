# Previu UI Regression Suite (Playwright)

Drives the real, rendered frontend in a browser — Navigator, patient, and
subscriber portals. Complements `tests/` (API-level, no browser) rather than
replacing it.

## Setup

```bash
npm install
cp e2e/.env.example e2e/.env   # fill in credentials you have
npm start                       # in one terminal — or point PREVIU_BASE_URL at a deployed URL
```

## Running

```bash
# Logged-out specs (login pages, validation) — no credentials required
npx playwright test --project=chromium

# Everything, including the authenticated examples (needs .env credentials)
npx playwright test

# Watch it run
npx playwright test --headed
npx playwright test --ui

# One portal
npx playwright test e2e/navigator
```

## Structure

```
e2e/
  pages/            Page Object classes — one per login page
  setup/            Logs in once per portal, saves session to e2e/.auth/*.json
  navigator/
    login.spec.js       logged-out: renders, tab switching, bad credentials
    authed/*.spec.js    reuses the saved navigator session — no login step
  patient/          same shape
  subscriber/       same shape
```

Any credential pair left unset in `.env` skips (not fails) that portal's
real-login test and its `authed/` specs — a contributor with no credentials
still gets full coverage of the logged-out flows.

## Tracking failures

- `npx playwright show-report` opens the HTML report (screenshots, video,
  and a full trace for anything that failed) after a local run.
- Which suite runs where: **pull requests** run the mocked suite only (`.github/workflows/mocked-e2e.yml`: this
  commit's build, every API call mocked, no secrets). The deployed-site suite below (`e2e.yml`) logs in with real QA
  accounts, so it runs only after the QA deploy of a push to `main`, nightly and by hand, never on a pull request and
  never against a PR preview. `integration.yml` and `security-tests.yml` follow the same rule.
- In CI (`.github/workflows/e2e.yml`), the report and traces are uploaded as
  a build artifact on failure — download it from the failed Actions run.
- `npx playwright test --ui` is the fastest way to watch a spec execute
  step-by-step and time-travel through what the page looked like at each
  action, while authoring or debugging locally.

## Adding a new authenticated spec

Drop it under `e2e/<portal>/authed/`. It'll automatically pick up that
portal's saved session — no login code needed in the spec itself.

## Walkthrough screenshots (separate suite)

`playwright.walkthrough.config.js` + `e2e/walkthrough/*.walkthrough.js` capture the screens used in the product
walkthrough deck (`docs/walkthrough`) from the deployed app, with the deck's red numbered call-outs drawn on.
It is not part of the regression suite (the default config never matches `*.walkthrough.js`).

```bash
npm run e2e:walkthrough                                                       # patient (phone), navigator, doctor
npx playwright test -c playwright.walkthrough.config.js --project=walkthrough-doctor
```

- Output: `e2e/walkthrough/screenshots/<slide-image-name>.png` (gitignored), named after the deck's images so a
  capture can replace the simulated-backend one with the same name.
- **Read-only.** It opens pages and expands panels but never submits, books, pays, orders or uploads, so it is safe
  against QA. The register, upload, booking, payment and order-a-test slides create data or charges and are not
  automated; capture those by hand.
- Needs the regression suite's credentials plus `DOCTOR_EMAIL` / `DOCTOR_PASSWORD`. A portal without credentials is
  skipped. A screen the QA account has no data for (no appointment, no pending AI report review, no doctor-flagged
  marker) is skipped with the reason, not failed.
- Optional `WALKTHROUGH_NAVIGATOR_EMAIL` / `WALKTHROUGH_NAVIGATOR_PASSWORD` (secrets): a navigator login used only by this
  suite, for the navigator who has the patient the doctor reviewed (the AI report review and the flagged-markers card
  only show for a navigator's own patients). Without them it uses `NAVIGATOR_EMAIL` / `NAVIGATOR_PASSWORD`.
- Optional `WALKTHROUGH_PATIENT` (a repository *variable*, not a secret): a search term for the navigator's patient (for
  example `Niranjan`), so the doctor-flagged-markers screen opens the patient the doctor picked markers on instead of
  the first one in the list.
- The workflow also pushes the images to the `walkthrough/qa-screenshots` branch (images only, one commit, force-pushed each
  run), so they can be fetched with `git fetch origin walkthrough/qa-screenshots` instead of downloading the artifact zip.
- In CI: run the **Walkthrough screenshots (Playwright)** workflow manually (Actions > Run workflow) and download the
  `walkthrough-screenshots` artifact. It needs the `DOCTOR_EMAIL` and `DOCTOR_PASSWORD` repository secrets.

## Mocked clinic-visit suite (no backend, no credentials)

`e2e/mocked/` drives the clinic-visit screens (navigator queue + vitals, doctor next-patient / consultation /
prescription, patient visit summaries) in a real Chromium against the local CRA build. Every API call is answered by
the stateful mock in `e2e/mocked/mockApi.js` (bodies per `docs/visit-workflow-contract.md`, fixtures in
`e2e/mocked/fixtures.js`); an unmocked API request fails the test. Separate from the deployed-app config above.

```bash
npm run test:e2e:mocked                  # builds build/ if stale, serves it on :4173, runs e2e/mocked/**
npm run test:e2e:mocked -- -g "queue"    # extra args go to playwright
MOCKED_SHOT_DIR=/some/dir npm run test:e2e:mocked   # where qa-*.png screenshots go
```

The doctor appointment page (`/doctor/appointments/:id`, v2: sticky header, glance strip, four-step flow, context drawer) is covered by
`doctor-consultation.spec.js` (flow, autosave, sign), `doctor-prescription.spec.js` (the builder on `?step=prescription`) and
`doctor-consultation-v2-{tier1,steps,review,drawer,menu-states,responsive,a11y}.spec.js`, which share the seeding and locators in
`consult-helpers.js` (`openConsult(page, api, {step, status, vitals, allergies, visit, rx, context, ...})`).

The doctor's patient record (`/doctor/patients/:id`) is covered by `doctor-patient-record.spec.js` (first pass) and
`doctor-patient-record-{safety,tiles,visits,vitals,isolation,responsive,a11y}.spec.js`, which share the seeding, failure and
contrast helpers in `patient-record-helpers.js` (`openRecord(page, api, {now, allergies, prescriptions, vitalsList, items, ...}, tweak)`;
pass `now: FIXED_NOW` to pin the browser clock so medicine and staleness boundaries are exact on any date).
`doctor-consultation-sign-autosave.spec.js` guards the Sign & complete button against the autosave (see the PR notes).
