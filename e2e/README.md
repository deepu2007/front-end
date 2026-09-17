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
- In CI (`.github/workflows/e2e.yml`), the report and traces are uploaded as
  a build artifact on failure — download it from the failed Actions run.
- `npx playwright test --ui` is the fastest way to watch a spec execute
  step-by-step and time-travel through what the page looked like at each
  action, while authoring or debugging locally.

## Adding a new authenticated spec

Drop it under `e2e/<portal>/authed/`. It'll automatically pick up that
portal's saved session — no login code needed in the spec itself.
