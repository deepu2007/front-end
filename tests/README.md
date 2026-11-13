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

## Claude vs deterministic score (`scorecompare`, TC-214–218)

Live comparison of the two scoring paths through the Java API. For each sampled report in
`tests/fixtures/score-compare/` (100 synthetic reports, no patient data) it registers a throwaway
patient, uploads the report text, waits for the server-side triage (real Claude calls), reads the
Claude and deterministic scores from `/triage-history`, then deactivates the patient.

It is Claude-backed (~20 Sonnet calls per report), so it runs only on the nightly schedule and manual
dispatch, or by name:

```bash
SCORECOMPARE_SAMPLE=5 node tests/run.js scorecompare
```

| Env | Default | Meaning |
|---|---|---|
| `SCORECOMPARE_SAMPLE` | 10 | reports to run, evenly spread over the 100 |
| `SCORECOMPARE_MIN_WITHIN_ONE` | 0.70 | min share of reports whose two risk levels differ by at most one tier |
| `SCORECOMPARE_MAX_UNDER` | 0.10 | max share where Claude says HIGH and the deterministic engine says LOW |
| `SCORECOMPARE_TRIAGE_TIMEOUT_S` | 300 | per-report wait for triage |

The two thresholds are provisional starting values, not a clinical standard. Tighten them once a few
nights of results exist. Output: `tests/results/score-compare.json` (uploaded as the `score-compare`
artifact) and a per-report table in the Actions run summary. Needs `NAVIGATOR_EMAIL` /
`NAVIGATOR_PASSWORD` (or an ADMIN `DOCTOR_EMAIL`) to register patients and upload records.

## Claude token + cost report (`llmcost`, TC-220–TC-228)

Proves real Claude calls happen behind the Previu API and reports tokens and approximate USD cost for
(A) blood-report upload/extraction/triage, (B) lifestyle recommendations, (C) AI-assistant use cases
(doctor appointment, lab appointment, casual health chat, upload help). It reads the backend's
`llm_usage_metrics` through `GET /api/admin/llm-usage`; cost is list price x provider-reported tokens.

**It costs real money, so it only runs when asked** — never on push/PR/nightly, and not in `all`:

```bash
npm run test:llm-cost            # = node tests/run.js llmcost   (needs tests/.env)
```

or Actions → "LLM cost report" → Run workflow, or add the `run-llm-cost` label to a PR.
Needs `NAVIGATOR_EMAIL/PASSWORD` (ADMIN or HEALTH_NAVIGATOR) and `PATIENT_PHONE/PASSWORD`.
Knobs: `LLM_COST_REPORTS` (1–3), `LLM_COST_MAX_USD` (default 5, fails above), `LLM_COST_SKIP_CHAT=1`.
Output: `tests/results/llm-cost-report.md|json` (also the Actions step summary and an artifact).
The suite skips itself if the backend has no usage API yet. Fixtures are in `tests/fixtures/llm-cost/`.

## Extraction accuracy (`extractacc`, TC-230–TC-232)

Scores what the deployed backend actually stored for synthetic reports with known ground truth
(`tests/fixtures/extraction-truth.json`, from the backend's `tools/marker-eval`; no patient data): marker found, value
correct, mapped to a registry code, status vs the truth's abnormal flag, spurious markers. It runs end to end through
QA (upload → triage → read back `claudeRawResponse.markers`), so it covers the registry mapping and the Java status
override that the backend's model-only marker-eval cannot.

**Costs real money (~$0.35 per report on QA's Claude key; 20 reports ≈ $7), so it only runs when asked** (not in the
default run, `all` or the nightly): `npm run test:extraction`, or Actions → "Extraction accuracy" → Run workflow.

Judging a backend change (prompt, registry, model):
1. Before the change reaches QA, run the workflow with **Save as baseline** ticked.
2. After QA has redeployed, run it again. The newest baseline is downloaded automatically and the job summary shows
   the paired comparison: markers read correctly before and not now, status changes, per-domain table, gates.

Gates: net regressions ≤ 3 (`EXTRACT_MAX_NET_REGRESSIONS`), status agreement drop ≤ 3 pts (`EXTRACT_MAX_STATUS_DROP`),
value accuracy ≥ 90 % (`EXTRACT_MIN_VALUE_ACC`). These are starting values, not a clinical standard; tune them after a
few real runs. With 20 reports (~340 markers) one or two markers of difference is noise. Other knobs:
`EXTRACT_REPORTS` (default 20), `EXTRACT_CONCURRENCY` (3), `EXTRACT_TRIAGE_TIMEOUT_S` (600), `EXTRACT_BASELINE` (path).
Sampling is deterministic, so two runs score the same reports. Output: `tests/results/extraction-accuracy.json|md`.

### Reproducing the eval, and changing the extraction model

Each result file records what produced it: your label, the backend commit (`GET /health`), the risk-model setting, the
models actually called per step (from the backend's usage rows), calls and estimated cost, the hash of the ground
truth and the report ids scored. Sampling and fixtures are fixed, so a later run scores the same reports.

To evaluate a different extraction model (the backend's `anthropic.api.model`, or another `LlmClient` implementation):
1. **Optional, no deploy, cheap screen:** the backend's `tools/marker-eval` runs the 15 domain prompts straight against any
   OpenAI-compatible endpoint (`run_extraction.py --backend openai --base-url ... --model ...`, temperature 0, 100
   reports; see its README in PreviuAgenticPlatform). Use it to rule models out before deploying anything.
2. **Baseline the current model:** run "Extraction accuracy" with a label (e.g. `sonnet-4-6`) and "Save as baseline";
   commit its JSON to `tests/baselines/` to keep it permanently.
3. **Deploy the model change to QA**, same risk-model mode. Check `GET /health` for the commit and the report's
   "Calls by step and model" line for the model that really ran.
4. **Run again** with the new label (e.g. `gemma-27b`) and `compare_with` = the committed baseline name. The summary
   shows regressions, status changes, per-domain results, models, cost and the gates.
5. **Re-judge later without spending:** `node tests/compare-extraction.js <baseline.json> <candidate.json>`.

Limits to keep in mind: the backend does not set a sampling temperature for extraction, so two runs of the same model
differ by a few markers (the default gates allow 3 net regressions for that reason; run the baseline twice if you need
a measured noise floor). A model that is not reachable through the backend (a self-hosted one) can only be screened
with step 1 until it is wired in.
