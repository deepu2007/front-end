# Previu Doctor Portal — Integration Tests

Hits the live Railway API. No mocking, no build step — plain Node.js with `fetch` (built-in since Node 18).

## Setup

```bash
cd tests/
cp .env.example .env
# fill in DOCTOR_EMAIL + DOCTOR_PASSWORD
node run.js
```

## What it tests

Covers the three fixes deployed on 02 June 2026:

| Fix | Tests |
|---|---|
| Fix 1 — Duplicate triage dedup | TC-01 to TC-04 |
| Fix 2 — Disease Risk / claudeRawResponse | TC-05 to TC-09 |
| Fix 3 — primaryCondition | TC-10 to TC-14 |
| Regression | TC-15 to TC-17 |

## Output

```
Previu Doctor Portal — Integration Tests
API: https://previuagenticplatform-production.up.railway.app/api
─────────────────────────────────────────────────────────────────
✔  TC-01  Login + obtain doctor JWT                          12ms
✔  TC-02  Patient list returns content                       88ms
✔  TC-03  Triage reports — no duplicate health_record_id    134ms
...
─────────────────────────────────────────────────────────────────
17 passed · 0 failed · 0 skipped    total: 1.4s
```

## Running in CI (GitHub Actions)

Add to `.github/workflows/integration.yml`:

```yaml
on:
  push:
    branches: [main]
  workflow_dispatch:

jobs:
  integration:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '20' }
      - run: node tests/run.js
        env:
          PREVIU_API_URL: ${{ secrets.PREVIU_API_URL }}
          DOCTOR_EMAIL:   ${{ secrets.DOCTOR_EMAIL }}
          DOCTOR_PASSWORD: ${{ secrets.DOCTOR_PASSWORD }}
          PATIENT_PHONE: ${{ secrets.PATIENT_PHONE }}
          PATIENT_PASSWORD: ${{ secrets.PATIENT_PASSWORD }}
```
